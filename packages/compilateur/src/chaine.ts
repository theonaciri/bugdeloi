/** La chaîne : proposer et éprouver en parallèle, vérifier sans modèle, reprendre au plus deux fois, juger règle par règle. */
import { chmodSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInSandbox } from '@bugdeloi/runner'
import { type Appeler, extraire, Indisponible, type Profil } from './agents.ts'
import { programme } from './catala.ts'
import {
  type AEprouver,
  EPROUVER,
  PROPOSER,
  questionArticle,
  questionComplement,
  questionReprise,
  REPRENDRE,
} from './consignes.ts'
import {
  type Diagnostic,
  faitsDe,
  lireProposition,
  type Proposition,
  type Regle,
  VERSION,
} from './contrat.ts'
import { controler, renvoisDe, segmentsDe } from './controle.ts'
import { confronter, type Essai, lireEssais, type Resultat } from './essais.ts'
import { type Jugement, juger, type Pieces } from './etats.ts'
import { type Analyse, analyser, type Donnees, situations } from './logique.ts'
import { canonique, empreinte, type Magasin, type Travail } from './magasin.ts'
import { constantesDuTexte, ouvertures, type Segment, type Source, segmenter } from './source.ts'

export const REPRISES = 2
/** Passages supplémentaires de l'essayeur sur les règles sans verdict. */
export const COMPLEMENTS = 2

/** Catégorie mécanique d'un article : elle sert à comparer les modèles à travail égal, jamais à juger le droit. */
export function categoriser(s: Source): string {
  const l = segmenter(s)
  if (/(?:€|euros?|%|p\. 100|pour cent)/.test(l.map((x) => x.texte).join(' '))) return 'calcul'
  if (l.some((x) => constantesDuTexte(x).length)) return 'delai_ou_seuil'
  if (l.some((x) => ouvertures(x.texte).some((o) => o.exception))) return 'exception'
  if (l.some((x) => ouvertures(x.texte).length)) return 'condition'
  return s.renvois.length ? 'renvoi' : 'norme_simple'
}

/** Règles bien formées : les autres ne peuvent être ni calculées ni compilées. */
const FATALS = ['FAIT', 'CITATION', 'CONSTANTE', 'TYPE']
export const saines = (p: Proposition, d: Diagnostic[]): Proposition => ({
  ...p,
  regles: p.regles.filter((r) => !d.some((x) => x.regle === r.cle && FATALS.includes(x.code))),
})

export function engendrer(source: Source, p: Proposition, a: Analyse) {
  const cas = new Map<string, Donnees[]>()
  for (const r of p.regles) {
    const t = a.temoins.get(r.cle)
    cas.set(
      r.cle,
      situations(
        r,
        p.faits,
        [t?.oui, t?.non].filter((x) => x !== undefined),
      ),
    )
  }
  return {
    texte: programme(source, p.regles, p.faits, cas),
    situations: [...cas.values()].reduce((n, l) => n + l.length, 0),
  }
}

/** Exécute un programme dans Catala. Rend les règles dont tous les essais passent ; une panne n'est pas un verdict. */
export async function executer(texte: string, cles: string[]): Promise<Set<string>> {
  if (!cles.length) return new Set()
  const dossier = mkdtempSync(join(tmpdir(), 'bdl-compilateur-'))
  try {
    chmodSync(dossier, 0o755)
    await Bun.write(join(dossier, 'programme.catala_fr'), texte)
    const r = await runInSandbox({
      workdir: dossier,
      command: ['clerk', 'test', '--color=never', 'programme.catala_fr'],
      timeoutMs: 120_000,
      memoryMb: 2048,
      cpus: 1,
      network: false,
    })
    if (r.timedOut || r.exitCode >= 125) throw new Error(`Catala : panne (code ${r.exitCode})`)
    const sortie = r.stdout + r.stderr
    if (r.exitCode === 0) {
      if (!/ALL TESTS PASSED/.test(sortie)) throw new Error('Catala : aucun essai exécuté')
      return new Set(cles)
    }
    // Sans scope fautif nommé, la compilation a échoué : aucune règle n'est exécutable.
    const fautives = cles.filter((c) => new RegExp(`Essais_${c}(?![a-z0-9_])`).test(sortie))
    return new Set(fautives.length ? cles.filter((c) => !fautives.includes(c)) : [])
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
}

/** Tout ce dont une règle dépend. Une empreinte identique n'est ni relue, ni recompilée, ni rééprouvée. */
export function empreinteRegle(r: Regle, p: Proposition, source: Source): string {
  const seg = new Map(segmenter(source).map((s) => [s.id, s.sha256]))
  return empreinte({
    version: VERSION,
    regle: r,
    faits: p.faits.filter((f) => faitsDe(r).includes(f.id)),
    segments: segmentsDe(r, p).map((s) => [s, seg.get(s) ?? null]),
    renvois: renvoisDe(r, p, source),
    debut: source.date_debut,
  })
}

export interface Rapport {
  version: string
  source: string
  proposition: string
  essais: string
  reveles: number[]
  diagnostics: Diagnostic[]
  resultats: Resultat[]
  anomalies: Analyse['anomalies']
  jugements: (Jugement & { empreinte: string })[]
  programme: string
  situations: number
  duree_ms: number
}

/** `connus` : diagnostics d'une représentation plus large, dont `p` est la partie admise (lots publiés). */
export const rejeter =
  (p: Proposition, essais: Essai[], segments: Segment[], reveles: number[]) =>
  (voisine: Regle): boolean =>
    confronter(
      { ...p, regles: p.regles.map((r) => (r.cle === voisine.cle ? voisine : r)) },
      essais,
      segments,
    ).some(
      (x) =>
        x.regles.includes(voisine.cle) &&
        !reveles.includes(x.essai) &&
        // Rejeter une règle voisine est une preuve : un essai abîmé n'en apporte pas.
        !x.abime &&
        (x.verdict === 'contraire' || x.verdict === 'condition_absente'),
    )

export async function verifier(
  source: Source,
  p: Proposition,
  essais: Essai[],
  reveles: number[],
  connus?: Diagnostic[],
) {
  const segments = segmenter(source)
  const diagnostics = connus ?? controler(p, source, segments)
  const s = saines(p, diagnostics)
  const analyse = await analyser(s)
  const code = engendrer(source, s, analyse)
  const catala = await executer(
    code.texte,
    s.regles.map((r) => r.cle),
  )
  const resultats = confronter(s, essais, segments)
  const pieces: Pieces = {
    proposition: p,
    diagnostics,
    analyse,
    resultats,
    catala,
    reveles,
    rejete: rejeter(s, essais, segments, reveles),
  }
  const jugements = p.regles.map((r) =>
    s.regles.includes(r)
      ? juger(r, pieces)
      : {
          cle: r.cle,
          etat: 'refusee' as const,
          motifs: diagnostics.filter((d) => d.regle === r.cle).map((d) => `${d.code} : ${d.message}`),
        },
  )
  return { segments, diagnostics, analyse, code, catala, resultats, jugements }
}

/** Remplace, ajoute ou retire des éléments : tout ce que la reprise ne nomme pas reste identique. */
export function reprendre(p: Proposition, x: unknown) {
  const o = (x ?? {}) as Record<string, unknown>
  const retirer = Array.isArray(o.retirer) ? o.retirer : []
  const fondre = <T>(avant: T[], apres: unknown, id: (e: T) => string): T[] => {
    const l = (Array.isArray(apres) ? apres : []) as T[]
    const neufs = new Map(l.map((e) => [id(e), e]))
    const suite = avant.filter((e) => !retirer.includes(id(e))).map((e) => neufs.get(id(e)) ?? e)
    return [...suite, ...l.filter((e) => !avant.some((a) => id(a) === id(e)))]
  }
  return lireProposition({
    segments: fondre(p.segments, o.segments, (e) => e?.s),
    faits: fondre(p.faits, o.faits, (e) => e?.id),
    regles: fondre(p.regles, o.regles, (e) => e?.cle),
  })
}

export interface Equipe {
  auteur: (categorie: string, reprise: number) => Profil
  essayeur: (categorie: string) => Profil
  appeler: Appeler
}

interface Entree extends Record<string, unknown> {
  source: string
  tour: number
  proposition?: string | null
  essais?: string
  reveles?: number[]
  defauts?: Diagnostic[]
  /** Complément d'essais : effets et mots de la loi à renseigner, pour les règles que rien n'a encore confirmées. */
  effets?: AEprouver[]
  complements?: number
}
interface Depot {
  proposition: Proposition | null
  brut: string | null
  erreur: string | null
  famille: string
}
interface Cahier {
  essais: Essai[]
  famille: string
}

export async function soumettre(m: Magasin, source: Source): Promise<boolean> {
  segmenter(source)
  const sha = await m.deposer('source', source)
  const c = categoriser(source)
  const a = await m.demander('proposer', source.legiarti, c, { source: sha, tour: 0, version: VERSION })
  // Demandé en même temps : l'auteur des essais ne peut pas avoir vu une proposition qui n'existe pas.
  const b = await m.demander('eprouver', source.legiarti, c, { source: sha, version: VERSION })
  return a || b
}

/** La vérification part dès que la proposition et les essais du même texte existent, dans n'importe quel ordre. */
async function reunir(m: Magasin, t: Travail, e: Entree, proposition: string | null) {
  const [cahier] =
    await m.sql`select sortie from travail where article = ${t.article} and genre = 'eprouver' and entree->>'source' = ${e.source} and sortie is not null order by fini desc limit 1`
  const [depot] = proposition
    ? [{ sortie: proposition, entree: e }]
    : await m.sql`select sortie, entree from travail where article = ${t.article} and genre in ('proposer', 'reparer') and entree->>'source' = ${e.source} and sortie is not null order by fini desc limit 1`
  if (!cahier || !depot) return
  const d = depot.entree as Entree
  await m.demander('verifier', t.article, t.categorie, {
    source: e.source,
    proposition: depot.sortie,
    essais: cahier.sortie,
    tour: d.tour ?? 0,
    reveles: d.reveles ?? [],
    complements: d.complements ?? 0,
    version: VERSION,
  })
}

async function rediger(m: Magasin, q: Equipe, t: Travail) {
  const e = t.entree as unknown as Entree
  const source = await m.lire<Source>(e.source)
  const segments = segmenter(source)
  const profil = q.auteur(t.categorie, e.tour)
  const avant = e.proposition ? await m.lire<Depot>(e.proposition) : null
  const { texte, mesure } =
    t.genre === 'proposer'
      ? await q.appeler(profil, PROPOSER, questionArticle(source.num, segments))
      : await q.appeler(
          profil,
          REPRENDRE,
          questionReprise(
            source.num,
            segments,
            avant?.proposition ?? null,
            e.defauts ?? [],
            avant?.brut ?? null,
          ),
        )
  const x = extraire(texte)
  const lu = avant?.proposition ? reprendre(avant.proposition, x) : lireProposition(x)
  const depot: Depot = {
    proposition: lu.ok ? lu.valeur : (avant?.proposition ?? null),
    brut: lu.ok ? null : texte,
    erreur: lu.ok ? null : lu.message,
    famille: profil.famille,
  }
  const sha = await m.deposer('proposition', depot)
  await m.noter('appel', t.article, t.genre, { ...mesure, categorie: t.categorie, tour: e.tour })
  if (!(await m.finir(t, sha))) return
  await reunir(m, t, e, sha)
}

async function eprouver(m: Magasin, q: Equipe, t: Travail) {
  const e = t.entree as unknown as Entree
  const source = await m.lire<Source>(e.source)
  const profil = q.essayeur(t.categorie)
  const segments = segmenter(source)
  const question = e.effets
    ? questionComplement(source.num, segments, e.effets)
    : questionArticle(source.num, segments)
  const { texte, mesure } = await q.appeler(profil, EPROUVER, question)
  await m.noter('appel', t.article, t.genre, { ...mesure, categorie: t.categorie, tour: 0 })
  const x = extraire(texte)
  const recus = (x as { essais?: unknown })?.essais
  // Une réponse hors format se redemande : lue comme « aucun essai », elle effacerait des objections.
  if (!Array.isArray(recus) || recus.length > 80) throw new Error('essais illisibles')
  const lu = lireEssais(x)
  if (!lu.ok) throw new Error(`essais illisibles : ${lu.message}`)
  await m.noter('essais', t.article, t.genre, {
    recus: recus.length,
    illisibles: lu.valeur.filter((y) => y.illisible).length,
  })
  const avant = e.essais ? await m.lire<Cahier>(e.essais) : null
  if (avant && avant.famille !== profil.famille) throw new Error('un cahier n’a qu’une famille')
  // Les anciens rangs ne bougent pas : un essai déjà montré le reste.
  const cahier: Cahier = {
    essais: [...(avant?.essais ?? []), ...lu.valeur],
    famille: profil.famille,
  }
  const sha = await m.deposer('essais', cahier)
  if (!(await m.finir(t, sha))) return
  if (!e.effets) return await reunir(m, t, e, null)
  await m.demander('verifier', t.article, t.categorie, {
    source: e.source,
    proposition: e.proposition,
    essais: sha,
    tour: e.tour,
    reveles: e.reveles,
    complements: (e.complements ?? 0) + 1,
    version: VERSION,
  })
}

async function controlerDepot(m: Magasin, t: Travail) {
  const debut = performance.now()
  const e = t.entree as unknown as Entree & { proposition: string; essais: string; reveles: number[] }
  const [source, depot, cahier] = await Promise.all([
    m.lire<Source>(e.source),
    m.lire<Depot>(e.proposition),
    m.lire<Cahier>(e.essais),
  ])
  if (depot.famille === cahier.famille) throw new Error('auteur et essayeur de la même famille')
  const p = depot.proposition ?? { segments: [], faits: [], regles: [] }
  const v = await verifier(source, p, cahier.essais, e.reveles)
  const rapport: Rapport = {
    version: VERSION,
    source: e.source,
    proposition: e.proposition,
    essais: e.essais,
    reveles: e.reveles,
    diagnostics: v.diagnostics,
    resultats: v.resultats,
    anomalies: v.analyse.anomalies,
    jugements: v.jugements.map((j) => ({
      ...j,
      empreinte: empreinteRegle(p.regles.find((r) => r.cle === j.cle) as Regle, p, source),
    })),
    programme: empreinte(v.code.texte),
    situations: v.code.situations,
    duree_ms: Math.round(performance.now() - debut),
  }
  const sha = await m.deposer('rapport', rapport)
  const note = { tour: e.tour, duree_ms: rapport.duree_ms, situations: rapport.situations }
  if (!(await m.conclure(t, sha, rapport.jugements, note))) return
  // Seuls les essais qui contredisent sont montrés ; les autres gardent leur valeur.
  const contraires = v.resultats.filter((r) => r.verdict === 'contraire' || r.verdict === 'condition_absente')
  // Pour un effet oublié, on ne montre que ses mots : la situation et la réponse attendue restent cachées.
  const oublies = [...new Set(v.resultats.filter((r) => r.verdict === 'regle_absente').map((r) => r.detail))]
  const defauts: Diagnostic[] = [
    ...(depot.erreur ? [{ code: 'FORME', message: depot.erreur }] : []),
    ...v.diagnostics.filter((d) => !['RENVOI', 'AMBIGU', 'NON_CALCULE', 'PREALABLE'].includes(d.code)),
    ...v.jugements.flatMap((j) =>
      j.motifs
        .filter((x) => /^(?:MORTE|SANS_FREIN|CATALA|CONFLIT)/.test(x))
        .map((x) => ({ code: 'REGLE', message: x, regle: j.cle })),
    ),
    ...oublies.map((message) => ({ code: 'EFFET_OUBLIE', message })),
    ...contraires.map((r) => {
      const x = cahier.essais[r.essai] as Essai
      const s = x.situation.map((d) => `« ${d.cite.t} » = ${d.valeur}`).join(', ')
      return {
        code: 'ESSAI',
        regle: r.regles[0],
        message: `${r.verdict}. Pour l'effet « ${x.effet.t} » (${x.effet.s}), avec ${s || 'aucune condition'}, une lecture indépendante attend « ${x.attendu} »${x.resultat ? ` et ${x.resultat}` : ''} : ${x.pourquoi}`,
      }
    }),
  ]
  if (defauts.length && e.tour < REPRISES) {
    await m.demander('reparer', t.article, t.categorie, {
      source: e.source,
      proposition: e.proposition,
      tour: e.tour + 1,
      // Un moment non calculé ne justifie pas à lui seul une reprise : le texte ne permet pas toujours mieux.
      defauts: [...defauts, ...v.diagnostics.filter((d) => d.code === 'NON_CALCULE')],
      reveles: [...new Set([...e.reveles, ...contraires.map((r) => r.essai)])],
      complements: e.complements ?? 0,
      version: VERSION,
    })
    return
  }
  // La proposition ne bougera plus : les règles sans verdict reçoivent d'autres essais, deux fois au plus.
  const effets = v.jugements
    .filter((j) => j.etat === 'a_eprouver')
    .flatMap((j): AEprouver[] => {
      const r = p.regles.find((x) => x.cle === j.cle)
      if (!r) return []
      return [
        { effet: r.effet, mots: faitsDe(r).flatMap((id) => p.faits.find((f) => f.id === id)?.cite ?? []) },
      ]
    })
  if (effets.length && (e.complements ?? 0) < COMPLEMENTS)
    await m.demander('eprouver', t.article, t.categorie, {
      source: e.source,
      proposition: e.proposition,
      essais: e.essais,
      tour: e.tour,
      reveles: e.reveles,
      complements: e.complements ?? 0,
      effets,
      version: VERSION,
    })
}

/** Vide la file. `agents` et `machines` bornent séparément les appels aux modèles et les vérifications. */
export async function tourner(
  m: Magasin,
  q: Equipe,
  o: { agents: number; machines: number; plafond: number },
) {
  let arret: string | null = null
  const pauses = new Map<string, number>()
  const boucle = async (genres: Travail['genre'][]) => {
    for (;;) {
      // Les vérifications n'appellent aucun modèle : elles vont au bout de ce qui est déjà déposé.
      const seulesVerifications = genres.length === 1 && genres[0] === 'verifier'
      if (arret && !seulesVerifications) return
      const t = await m.prendre(
        genres.filter((g) => (pauses.get(g) ?? 0) < Date.now()),
        o.plafond,
      )
      if (!t) {
        const [r] =
          await m.sql`select count(*)::int as n from travail where fini is null${arret ? m.sql` and genre = 'verifier'` : m.sql``}`
        if (!r?.n) return
        await Bun.sleep(300)
        continue
      }
      try {
        if (t.genre === 'verifier') await controlerDepot(m, t)
        else if (t.genre === 'eprouver') await eprouver(m, q, t)
        else await rediger(m, q, t)
      } catch (x) {
        if (x instanceof Indisponible) {
          await m.reporter(t, x.message, x.attenteMs)
          // Seul le travail de ce fournisseur attend ; au-delà d'un quart d'heure, un prochain passage reprendra la file.
          if (x.attenteMs > 900_000) arret = x.message
          for (const g of t.genre === 'eprouver'
            ? (['eprouver'] as const)
            : (['proposer', 'reparer'] as const))
            pauses.set(g, Date.now() + x.attenteMs)
        } else await m.echouer(t, x instanceof Error ? x.message : String(x))
      }
    }
  }
  await Promise.all([
    ...Array.from({ length: o.agents }, () => boucle(['proposer', 'eprouver', 'reparer'])),
    ...Array.from({ length: o.machines }, () => boucle(['verifier'])),
  ])
  return arret
}

/**
 * Nouveau texte d'un article, ou nouvelle version d'un article qu'il vise. Une règle survit si les mots de chaque segment
 * qu'elle cite, et chaque renvoi de ces segments, sont inchangés, même si un alinéa inséré les a déplacés.
 */
export function transposer(
  p: Proposition,
  avant: Source,
  apres: Source,
): { gardees: Proposition; touchees: string[] } {
  const [a, b] = [segmenter(avant), segmenter(apres)]
  const pris = new Set<string>()
  const lieu = new Map<string, string>()
  for (const s of a) {
    const jumeaux = b.filter((x) => x.sha256 === s.sha256 && !pris.has(x.id))
    const j = jumeaux.find((x) => x.id === s.id) ?? jumeaux[0]
    if (!j) continue
    pris.add(j.id)
    lieu.set(s.id, j.id)
  }
  const renvois = (x: Source, s: string) =>
    canonique(x.renvois.filter((r) => r.segment === s).map((r) => [r.texte, r.cibles]))
  const intact = (s: string) => {
    const n = lieu.get(s)
    return n !== undefined && renvois(avant, s) === renvois(apres, n)
  }
  // Une date d'effet nouvelle change la période où la règle vaut, même à texte égal.
  const memeDate = avant.date_debut === apres.date_debut && avant.note === apres.note
  const garde = p.regles.filter((r) => memeDate && segmentsDe(r, p).every(intact))
  const deplacer = <T>(x: T): T =>
    JSON.parse(JSON.stringify(x), (_, v) =>
      v && typeof v === 'object' && typeof v.s === 'string' && typeof v.t === 'string'
        ? { ...v, s: lieu.get(v.s) ?? v.s }
        : v,
    )
  const utiles = new Set(garde.flatMap(faitsDe))
  return {
    gardees: {
      segments: p.segments.filter((x) => intact(x.s)).map((x) => ({ ...x, s: lieu.get(x.s) as string })),
      faits: p.faits.filter((f) => utiles.has(f.id)).map(deplacer),
      regles: garde.map(deplacer),
    },
    touchees: p.regles.filter((r) => !garde.includes(r)).map((r) => r.cle),
  }
}

/** Articles dont un renvoi vise une version qui n'est plus celle lue : à relire, eux seuls. */
export const dependants = (sources: Source[], legiarti: string, sha256: string) =>
  sources.filter((s) =>
    s.renvois.some((r) => r.cibles.some((c) => c.legiarti === legiarti && c.sha256 !== sha256)),
  )
