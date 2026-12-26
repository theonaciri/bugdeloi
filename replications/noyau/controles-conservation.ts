/** Contrôles de la référence de conservation, sans effet à l'import. */
import { sha256Hex } from '../../packages/core/src/legi.ts'
import type { Certificat } from '../../packages/noyau/src/certificat.ts'
import type { Formule } from '../../packages/noyau/src/formule.ts'
import { type Obligation, obligations } from '../../packages/noyau/src/preuves.ts'
import { programmer } from '../../packages/noyau/src/semantique.ts'
import { prouver } from '../../packages/noyau/src/solveur.ts'

/** Mêmes altérations que l'essai du noyau : opérateur, borne décalée, membre oublié. */
export function alterations(f: Formule): Formule[] {
  if (f.f === 'cmp') {
    const autre = { '<': '<=', '<=': '<', '>': '>=', '>=': '>', '=': '<=' } as const
    return [{ ...f, op: autre[f.op] }]
  }
  if (f.f === 'non') return alterations(f.a).map((a) => ({ f: 'non', a }))
  if (f.f === 'var') return []
  return [
    ...f.l.map((_, i): Formule => ({ f: f.f, l: f.l.filter((__, k) => k !== i) })),
    ...f.l.flatMap((x, i) =>
      alterations(x).map((y): Formule => ({ f: f.f, l: f.l.map((z, k) => (k === i ? y : z)) })),
    ),
  ]
}
/** Prouve chaque obligation. Une seule qui ne tient pas arrête tout : une référence ne décrit que des garanties réelles. */
export async function tenir(liste: readonly Obligation[]) {
  const reponses = await prouver(liste)
  return liste.map((o, i) => {
    const r = reponses[i]
    if (!r?.tenue) throw new Error(`Obligation non tenue : ${o.id}, réponse ${r?.reponse ?? 'absente'}`)
    return { id: o.id, enonce: o.enonce, attendu: o.attendu, reponse: r.reponse, question: sha256Hex(o.smt) }
  })
}
/** Empreintes recalculées depuis le contenu. Celles qu'écrit le certificat ne servent qu'à être comparées. */
export function empreintes(c: Certificat, programme: string) {
  const recalculees = {
    representation: sha256Hex(JSON.stringify(c.representation)),
    obligations: sha256Hex(JSON.stringify(obligations(programmer(c.representation.primitives)))),
    programme: sha256Hex(programme),
  }
  for (const [nom, valeur] of Object.entries(recalculees))
    if (c.empreintes[nom as keyof typeof recalculees] !== valeur)
      throw new Error(`${c.article.legiarti} : ${nom} différent de son empreinte`)
  return recalculees
}

export interface Alteration {
  id: string
  issue: 'refusée' | 'sans effet' | 'indéterminée' | 'MANQUÉE'
  /** Obligations dont l'échec est démontré : le solveur a répondu le contraire de ce qui est attendu. */
  par: string[]
  /** Obligations que le solveur n'a pas tranchées dans son budget. Elles ne démontrent rien, et dépendent de la machine. */
  non_tranchees: string[]
}
type Reponse = { id: string; tenue: boolean; reponse: string }

/**
 * Issue d'une altération. Un silence du solveur n'est jamais compté comme un refus démontré : si les deux versions répondent toujours
 * la même chose, l'altération est sans effet, quoi qu'il n'ait pas su prouver d'autre.
 */
export function classer(id: string, egale: Reponse | undefined, reponses: readonly Reponse[]): Alteration {
  const non_tranchees = reponses.filter((r) => r.reponse === 'unknown').map((r) => r.id)
  const par = reponses.filter((r) => !r.tenue && r.reponse !== 'unknown').map((r) => `${r.id} : ${r.reponse}`)
  if (par.length) return { id, issue: 'refusée', par, non_tranchees }
  if (egale?.tenue) return { id, issue: 'sans effet', par, non_tranchees }
  if (non_tranchees.length || !egale || egale.reponse === 'unknown')
    return { id, issue: 'indéterminée', par, non_tranchees }
  return { id, issue: 'MANQUÉE', par, non_tranchees }
}

/**
 * Compare un recalcul à la référence. `contraires` : deux réponses démontrées s'opposent, ou une altération a disparu.
 * `indecis` : l'issue n'a pas pu être retrouvée ici, faute de réponse du solveur. Les autres silences sont sans conséquence.
 */
export function comparer(reference: readonly Alteration[], ici: readonly Alteration[]) {
  const contraires: string[] = []
  const indecis: string[] = []
  const nom = (x: string) => x.replace(/ : \w+$/, '')
  if (reference.map((a) => a.id).join('\n') !== ici.map((a) => a.id).join('\n'))
    return { contraires: ['liste des altérations différente'], indecis }
  reference.forEach((r, i) => {
    const a = ici[i] as Alteration
    const muet = (x: string) => a.non_tranchees.includes(nom(x)) || r.non_tranchees.includes(nom(x))
    const opposes = [
      ...r.par.filter((x) => !a.par.includes(x)),
      ...a.par.filter((x) => !r.par.includes(x)),
    ].filter((x) => !muet(x))
    if (opposes.length) contraires.push(`${a.id} : ${opposes.join(', ')}`)
    else if (r.issue !== a.issue)
      (r.issue === 'indéterminée' ||
      a.issue === 'indéterminée' ||
      a.non_tranchees.length ||
      r.non_tranchees.length
        ? indecis
        : contraires
      ).push(`${a.id} : ${r.issue} → ${a.issue}`)
  })
  return { contraires, indecis }
}

/** Fichiers de questions, reconstruits depuis la référence : nom, contenu et réponse attendue de chacun. */
export const nomQuestion = (legiarti: string, p: { id: string; attendu: string }) =>
  `${legiarti}.${sha256Hex(p.id).slice(0, 10)}.${p.attendu}.smt2`
const [AVANT, APRES] = ['(set-logic ALL)\n', '\n(check-sat)\n']
export const texteQuestion = (o: { id: string; enonce: string; smt: string }) =>
  `; ${o.id}\n; ${o.enonce}\n${AVANT}${o.smt}${APRES}`

export interface Manifeste {
  articles: {
    legiarti: string
    preuves: { id: string; enonce: string; attendu: string; question: string }[]
  }[]
}
/**
 * Contrôle un dossier de questions contre la référence, avant toute preuve. Prouver la question qu'on a reçue ne dit rien si elle a été
 * remplacée. Rend chaque écart : question absente, en trop, ou dont le texte n'est pas celui de la référence.
 */
export function controlerQuestions(m: Manifeste, fichiers: ReadonlyMap<string, string>): string[] {
  const attendus = new Map(
    m.articles.flatMap((a) => a.preuves.map((p) => [nomQuestion(a.legiarti, p), p] as const)),
  )
  if (attendus.size === 0) return ['la référence ne contient aucune question']
  return [
    ...[...attendus].flatMap(([nom, p]) => {
      const lu = fichiers.get(nom)
      if (lu === undefined) return [`${nom} : absente`]
      const entete = `; ${p.id}\n; ${p.enonce}\n${AVANT}`
      const intacte =
        lu.startsWith(entete) &&
        lu.endsWith(APRES) &&
        sha256Hex(lu.slice(entete.length, -APRES.length)) === p.question
      return intacte ? [] : [`${nom} : différente de la référence`]
    }),
    ...[...fichiers.keys()].filter((f) => !attendus.has(f)).map((f) => `${f} : en trop`),
  ]
}
