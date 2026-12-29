import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { avisEnVigueur, CLES, lireVerdict, type Revue } from './verdict.ts'

/**
 * Avis et attestations V2 (docs/review/avis-v2.md). Un bloc V2 lie son signataire à un changement exact : dépôt, PR, commit, base,
 * diff et politique de relecture. Il existe en deux rôles : `relecteur`, qui juge, et `auteur`, qui reconnaît avoir contribué.
 * Les deux nomment toutes les familles qui ont contribué : chacune doit signer comme auteur, et aucune ne peut relire.
 */
export type Role = 'auteur' | 'relecteur'
export interface Cible {
  depot: string
  pr: number
  commit: string
  /** Dernier commit de la branche visée, contenu dans `commit`. */
  base: string
  /** Empreinte de `empreinteDiff`. */
  diff: string
  /** Empreinte de `empreintePolitique`. */
  politique: string
  /** Familles qui ont contribué, triées, sans doublon. */
  auteurs: readonly string[]
}
export interface Avis extends Cible {
  role: Role
  famille: string
  avis: 'favorable' | 'defavorable'
  defauts: number
  /** Secondes UTC, « 2026-12-29T20:00:00Z ». */
  date: string
}

/** Entrée d'un arbre Git : chemin, mode et empreinte du contenu. */
export interface Entree {
  path: string
  mode: string
  sha: string
}

/** Règles et consignes qui décident d'une fusion. Leur changement périme tous les avis. */
export const POLITIQUE = [
  'docs/review/avis-v2.md',
  'docs/review/consignes-corpus.md',
  'docs/review/corpus.md',
  'docs/review/fusion-authentifiee.md',
  'scripts/fusion-authentifiee.ts',
  'scripts/lib/avis.ts',
  'scripts/lib/verdict.ts',
  'scripts/review-gate-independent.ts',
] as const

const sha256 = (lignes: readonly unknown[]) =>
  createHash('sha256').update(JSON.stringify(lignes)).digest('hex')
const ordre = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Empreinte de tout ce qui change entre deux arbres : chemins, modes et contenus, avant et après. */
export function empreinteDiff(base: readonly Entree[], tete: readonly Entree[]): string {
  const avant = new Map(base.map((e) => [e.path, e]))
  const apres = new Map(tete.map((e) => [e.path, e]))
  const lignes = [...new Set([...avant.keys(), ...apres.keys()])].sort(ordre).flatMap((path) => {
    const a = avant.get(path)
    const b = apres.get(path)
    return a?.sha === b?.sha && a?.mode === b?.mode
      ? []
      : [[path, a?.mode ?? null, a?.sha ?? null, b?.mode ?? null, b?.sha ?? null]]
  })
  return sha256(lignes)
}

/** Empreinte de la politique en vigueur sur la base, ou null si une de ses pièces manque. */
export function empreintePolitique(base: readonly Entree[]): string | null {
  const parChemin = new Map(base.map((e) => [e.path, e.sha]))
  const lignes = POLITIQUE.map((p) => [p, parChemin.get(p) ?? null])
  return lignes.some(([, sha]) => sha === null) ? null : sha256(lignes)
}

const NOM = { auteur: 'AUTEUR', relecteur: 'VERDICT' } as const
const debut = (role: Role) => `-----BEGIN BUGDELOI ${NOM[role]} V2-----`
const fin = (role: Role) => `-----END BUGDELOI ${NOM[role]} V2-----`
const pied = (role: Role) =>
  new RegExp(
    `(?:^|\\n)(${debut(role)}\\ndepot: ([\\w.-]+/[\\w.-]+)\\npr: ([1-9]\\d{0,8})\\ncommit: ([0-9a-f]{40})\\nbase: ([0-9a-f]{40})\\n` +
      `diff: ([0-9a-f]{64})\\npolitique: ([0-9a-f]{64})\\nauteurs: ([a-z-]+(?:,[a-z-]+)*)\\nfamille: ([a-z-]+)\\n` +
      `avis: (favorable|defavorable)\\ndefauts: (0|[1-9]\\d{0,2})\\ndate: (\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ)\\n)` +
      `signature: ([A-Za-z0-9+/]{86}==)\\n${fin(role)}\\s*$`,
  )
const PIEDS = { auteur: pied('auteur'), relecteur: pied('relecteur') }

const charge = (a: Avis) =>
  `${debut(a.role)}\ndepot: ${a.depot}\npr: ${a.pr}\ncommit: ${a.commit}\nbase: ${a.base}\ndiff: ${a.diff}\npolitique: ${a.politique}\n` +
  `auteurs: ${a.auteurs.join(',')}\nfamille: ${a.famille}\navis: ${a.avis}\ndefauts: ${a.defauts}\ndate: ${a.date}\n`

const canonique = (familles: readonly string[]) => [...new Set(familles)].sort(ordre)

/** Bloc signé, à placer en dernier dans le corps d'une revue. Refuse un auteur qui relit et un non-contributeur qui atteste. */
export function signerAvis(a: Avis, clePrivee: string): string {
  if (canonique(a.auteurs).join() !== a.auteurs.join()) throw new Error('Auteurs non triés ou répétés')
  if ((a.role === 'auteur') !== a.auteurs.includes(a.famille))
    throw new Error(
      a.role === 'auteur' ? 'Ta famille ne figure pas parmi les auteurs' : 'Une famille auteur ne relit pas',
    )
  const texte = charge(a)
  const bloc = `${texte}signature: ${sign(null, Buffer.from(texte), createPrivateKey(clePrivee)).toString('base64')}\n${fin(a.role)}`
  if (!PIEDS[a.role].test(bloc)) throw new Error('Avis mal formé')
  return bloc
}

type Cles = Readonly<Record<string, readonly string[]>>
const MISE_EN_FORME = /^\s*(?:```|~~~)|<[a-z!/?]/im

/** Bloc V2 authentifié d'un corps de revue pour ce rôle, ou null. Mêmes précautions que la V1. */
export function lireAvis(corps: string, role: Role, cles: Cles = CLES): Avis | null {
  const texte = corps.replace(/\r\n/g, '\n')
  const m = PIEDS[role].exec(texte)
  if (!m || (texte.match(/-----BEGIN BUGDELOI /g) ?? []).length !== 1) return null
  if (MISE_EN_FORME.test(texte.slice(0, m.index))) return null
  const [
    ,
    signe = '',
    depot = '',
    pr,
    commit = '',
    base = '',
    diff = '',
    politique = '',
    liste = '',
    famille = '',
  ] = m
  const [avis, defauts, date = '', signature = ''] = m.slice(10)
  const auteurs = liste.split(',')
  if (canonique(auteurs).join() !== liste || (role === 'auteur') !== auteurs.includes(famille)) return null
  if (Number.isNaN(Date.parse(date)) || !Object.hasOwn(cles, famille)) return null
  const vrai = cles[famille]?.some((c) =>
    verify(
      null,
      Buffer.from(signe),
      createPublicKey({ key: Buffer.from(c, 'base64'), format: 'der', type: 'spki' }),
      Buffer.from(signature, 'base64'),
    ),
  )
  if (!vrai) return null
  return {
    role,
    depot,
    pr: Number(pr),
    commit,
    base,
    diff,
    politique,
    auteurs,
    famille,
    avis: avis as Avis['avis'],
    defauts: Number(defauts),
    date,
  }
}

const TENTE = {
  auteur: /BUGDELOI AUTEUR/i,
  // Un verdict V1 ne lie ni la base ni le diff : il n'autorise rien ici, et un avis V2 doit lui être postérieur.
  relecteur: /BUGDELOI VERDICT|BugDeLoi-Local-Review:/i,
}

/** Le bloc vise exactement ce changement. */
export const vise = (a: Cible, c: Cible) =>
  a.depot === c.depot &&
  a.pr === c.pr &&
  a.commit === c.commit &&
  a.base === c.base &&
  a.diff === c.diff &&
  a.politique === c.politique &&
  a.auteurs.join() === c.auteurs.join()

/**
 * Où en est une famille, dans un rôle, sur ce changement exact :
 * `accord` en vigueur et sans défaut ; `perime` s'il vise un autre changement ou compte des défauts ;
 * `retire` si elle a signé sur cette PR, ou refusé en V1, et que rien n'est en vigueur ; `absent` si elle n'a rien signé.
 */
export function position(
  revues: readonly Revue[],
  c: Cible,
  role: Role,
  famille: string,
  cles: Cles = CLES,
): 'accord' | 'perime' | 'retire' | 'absent' {
  const lire = (corps: string) => lireAvis(corps, role, cles)
  const tente = (corps: string) => TENTE[role].test(corps)
  const dernier = avisEnVigueur(revues, { depot: c.depot, pr: c.pr, famille }, cles, lire, tente)
  if (dernier) return dernier.verdict.defauts === 0 && vise(dernier.verdict, c) ? 'accord' : 'perime'
  const surPr = (a: { famille: string; pr: number; depot: string } | null) =>
    a?.famille === famille && a.pr === c.pr && a.depot === c.depot
  const aSigne = revues.some((r) => {
    if (surPr(lire(r.body))) return true
    // Un refus V1 reste celui de sa famille : l'avis favorable d'une autre ne le lève pas.
    const v1 = role === 'relecteur' ? lireVerdict(r.body, cles) : null
    return v1?.avis === 'defavorable' && surPr(v1)
  })
  return aSigne ? 'retire' : 'absent'
}
