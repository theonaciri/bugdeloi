import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'

/**
 * Clés publiques Ed25519 des relecteurs, par famille de modèles. Toutes les familles écrivent sur GitHub avec le même compte :
 * seule la clé privée, gardée par chaque relecteur, dit qui parle. Sans clé enregistrée, une famille ne peut autoriser aucune fusion.
 * Ajouter une clé exige une revue « garde-fous » : le mainteneur vérifie qu'elle vient bien du relecteur.
 */
export const CLES: Readonly<Record<string, readonly string[]>> = {
  anthropic: ['MCowBQYDK2VwAyEAnZ7L8YAhilWQhlvwap/IlbipageCJ1/Tp+NQkG+ZRlo='],
  // openai : en attente de la clé publique de Dot. D'ici là, aucun train ne peut être fusionné.
}

export type Verdict = {
  depot: string
  pr: number
  commit: string
  famille: string
  avis: 'favorable' | 'defavorable'
  defauts: number
  /** Secondes UTC, « 2026-12-26T20:00:00Z ». */
  date: string
}

const DEBUT = '-----BEGIN BUGDELOI VERDICT-----'
const FIN = '-----END BUGDELOI VERDICT-----'
const PIED = new RegExp(
  `(?:^|\\n)(${DEBUT}\\ndepot: ([\\w.-]+/[\\w.-]+)\\npr: ([1-9]\\d{0,8})\\ncommit: ([0-9a-f]{40})\\nfamille: ([a-z-]+)\\n` +
    `avis: (favorable|defavorable)\\ndefauts: (0|[1-9]\\d{0,2})\\ndate: (\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ)\\n)signature: ([A-Za-z0-9+/]{86}==)\\n${FIN}\\s*$`,
)

/** Texte couvert par la signature. */
const charge = (v: Verdict) =>
  `${DEBUT}\ndepot: ${v.depot}\npr: ${v.pr}\ncommit: ${v.commit}\nfamille: ${v.famille}\navis: ${v.avis}\ndefauts: ${v.defauts}\ndate: ${v.date}\n`

const clePublique = (cle: string) =>
  createPublicKey({ key: Buffer.from(cle, 'base64'), format: 'der', type: 'spki' })

/** Pied de revue signé, à placer tel quel en dernier dans le corps de la revue. */
export function signer(v: Verdict, clePrivee: string): string {
  const pied = `${charge(v)}signature: ${sign(null, Buffer.from(charge(v)), createPrivateKey(clePrivee)).toString('base64')}\n${FIN}`
  if (!PIED.test(pied)) throw new Error('Verdict mal formé')
  return pied
}

/** Le corps tente un verdict : ancien format, bloc cité ou mal formé compris. */
export const tenteUnVerdict = (corps: string) => /BUGDELOI VERDICT|BugDeLoi-Local-Review:/i.test(corps)

/** Bloc de code ou balise HTML : un pied placé après eux peut n'être qu'un exemple, ou être caché au lecteur. */
const MISE_EN_FORME = /^\s*(?:```|~~~)|<[a-z!/?]/im

/**
 * Verdict authentifié d'un corps de revue, ou null. Le bloc doit clore le corps. Plutôt que d'interpréter le Markdown, on refuse tout
 * corps qui contient un bloc de code ou du HTML : une revue signée n'en a pas besoin.
 */
export function lireVerdict(
  corps: string,
  cles: Readonly<Record<string, readonly string[]>> = CLES,
): Verdict | null {
  const texte = corps.replace(/\r\n/g, '\n')
  const m = PIED.exec(texte)
  if (!m || texte.split(DEBUT).length !== 2) return null
  if (MISE_EN_FORME.test(texte.slice(0, m.index))) return null
  const [, signe = '', depot = '', pr, commit = '', famille = '', avis, defauts, date = '', signature = ''] =
    m
  if (Number.isNaN(Date.parse(date)) || !Object.hasOwn(cles, famille)) return null
  const vrai = cles[famille]?.some((c) =>
    verify(null, Buffer.from(signe), clePublique(c), Buffer.from(signature, 'base64')),
  )
  if (!vrai) return null
  return {
    depot,
    pr: Number(pr),
    commit,
    famille,
    avis: avis as Verdict['avis'],
    defauts: Number(defauts),
    date,
  }
}

/**
 * Avis en vigueur d'une famille sur une PR, tous commits confondus : l'appelant contrôle le commit retenu. Revues données dans l'ordre de publication. La date signée départage : republier un
 * ancien avis favorable n'efface pas l'avis défavorable qui l'a suivi. Une tentative illisible publiée après lui le suspend.
 *
 * Le compte partagé peut réécrire le corps d'une revue, mais GitHub garde la date de modification et n'efface pas une revue déposée. Une
 * revue modifiée ne vaut donc plus rien et suspend l'avis : elle a pu contenir une révocation.
 */
export function avisEnVigueur<
  T extends { body: string; commit?: { oid: string } | null; lastEditedAt?: string | null },
>(
  revues: readonly T[],
  cible: { depot: string; pr: number; famille: string },
  cles: Readonly<Record<string, readonly string[]>> = CLES,
): { verdict: Verdict; revue: T } | null {
  let retenu: { verdict: Verdict; revue: T } | null = null
  let suspendu = false
  for (const revue of revues) {
    const verdict = revue.lastEditedAt ? null : lireVerdict(revue.body, cles)
    if (!verdict) {
      if (revue.lastEditedAt || tenteUnVerdict(revue.body)) suspendu = true
      continue
    }
    if (
      verdict.depot !== cible.depot ||
      verdict.pr !== cible.pr ||
      verdict.famille !== cible.famille ||
      // Une revue GitHub porte sur un commit : l'avis signé doit viser le même.
      (revue.commit !== undefined && revue.commit?.oid !== verdict.commit)
    )
      continue
    if (retenu && verdict.date < retenu.verdict.date) continue
    // À date égale, l'avis défavorable l'emporte.
    if (retenu && verdict.date === retenu.verdict.date && retenu.verdict.avis === 'defavorable') continue
    // Seul un avis plus récent que le précédent lève la suspension.
    if (!retenu || verdict.date > retenu.verdict.date) suspendu = false
    retenu = { verdict, revue }
  }
  return suspendu ? null : retenu
}
