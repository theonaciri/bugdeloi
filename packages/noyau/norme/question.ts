/** La question posée à un document. Elle vient souvent d'un fichier : elle est lue aussi strictement que le document. */
import type { Document, Partie } from './format.ts'
import { lireJour, lireQ } from './nombre.ts'

export type Observation =
  | { etat: 'survenu'; date: string | null }
  | { etat: 'non_survenu' }
  /** L'acte est projeté. Il n'a pas eu lieu, et son auteur demande ce qu'il lui manque. */
  | { etat: 'envisage' }
  | { quantite: string }
  | { valeur: string }
  | { juge: boolean }
export interface Disposition {
  code: string
  article: string
}
/**
 * Ce que l'interprète tient de LEGI, et de personne d'autre : ni l'auteur du document, ni celui qui pose la question ne disent où se trouve un article ni
 * jusqu'à quand le droit a été contrôlé.
 */
export interface Contexte {
  /** Dernier jour où LEGI a été lue. Le droit d'après n'est pas connu. */
  controle_au: string
  /** Par code, puis par numéro : les versions, avec leurs divisions du livre à la section. */
  articles: Record<
    string,
    Record<string, { partie: Partie | null; chemin: string[]; date_debut: string; date_fin: string | null }[]>
  >
}
export interface Question {
  /** Jour dont on applique le droit. */
  droit: string
  /** Jour de l'observation. Il peut suivre celui du droit. */
  au: string
  /** `null` : la disposition en jeu n'est pas dite. */
  disposition: Disposition | null
  /** Un fait absent de cette table est inconnu : jamais faux, jamais nul. */
  faits: Record<string, Observation>
}

/** « L243-4 », « R200-3 », « 197 », « 199 quater B ». Ni point, ni espace après la lettre. */
export const NUMERO =
  /^(?:[LRDA]\d+(?:-\d+)*|\d+(?: (?:bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies))?(?: [A-Z]{1,2})?)$/

const refuser = (m: string): never => {
  throw new RangeError(`question refusée : ${m}`)
}
const exact = (x: unknown, ou: string, cles: string[]): Record<string, unknown> => {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return refuser(`${ou}, objet attendu`)
  const o = x as Record<string, unknown>
  const ecart = [
    ...Object.keys(o).filter((k) => !cles.includes(k)),
    ...cles.filter((k) => !Object.hasOwn(o, k)),
  ]
  return ecart.length ? refuser(`${ou}, champ « ${ecart[0]} » inconnu ou absent`) : o
}
const jour = (x: unknown, ou: string): number =>
  (typeof x === 'string' ? lireJour(x) : null) ?? refuser(`${ou}, date illisible`)

/** Refuse toute variante, tout champ et tout type imprévus. « inconnu » ne s'écrit pas : on omet le fait. */
export function lireQuestion(x: unknown, d: Document): Question {
  const o = exact(x, 'question', ['droit', 'au', 'disposition', 'faits'])
  jour(o.droit, 'droit')
  const au = jour(o.au, 'au')
  if (o.disposition !== null) {
    const p = exact(o.disposition, 'disposition', ['code', 'article'])
    if (typeof p.code !== 'string' || !p.code) refuser('disposition, code attendu')
    if (typeof p.article !== 'string' || !NUMERO.test(p.article))
      refuser(`disposition, article « ${String(p.article)} » : numéro sans point attendu`)
  }
  if (!o.faits || typeof o.faits !== 'object' || Array.isArray(o.faits)) refuser('faits, objet attendu')
  const faits = new Map(d.faits.map((f) => [f.id, f]))
  for (const [id, v] of Object.entries(o.faits as Record<string, unknown>)) {
    const f = faits.get(id) ?? refuser(`« ${id} », fait inconnu`)
    if (f.genre === 'evenement') {
      const etat = v && typeof v === 'object' ? (v as Record<string, unknown>).etat : undefined
      const e = exact(v, id, etat === 'survenu' ? ['etat', 'date'] : ['etat'])
      if (!['survenu', 'non_survenu', 'envisage'].includes(etat as string))
        refuser(`« ${id} », état d'événement inconnu`)
      if (etat === 'survenu' && e.date !== null && jour(e.date, id) > au)
        refuser(`« ${id} », date postérieure à l'observation`)
    } else if (f.genre === 'quantite') {
      const e = exact(v, id, ['quantite'])
      if (typeof e.quantite !== 'string' || !lireQ(e.quantite)) refuser(`« ${id} », quantité illisible`)
    } else if (f.genre === 'etat') {
      const e = exact(v, id, ['valeur'])
      if (!f.valeurs.some((y) => y.id === e.valeur))
        refuser(`« ${id} », état « ${String(e.valeur)} » inconnu`)
    } else if (typeof exact(v, id, ['juge']).juge !== 'boolean') refuser(`« ${id} », appréciation illisible`)
  }
  return x as Question
}
