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
  articles: Record<string, Record<string, VersionSituee[]>>
}
export interface VersionSituee {
  partie: Partie | null
  chemin: string[]
  /** Toutes les divisions de l'article sont là. Sinon, un niveau absent est inconnu : il ne prouve pas que l'article est ailleurs. */
  complet: boolean
  date_debut: string
  date_fin: string | null
}
/** Contexte relu et figé. Seul `lireContexte` en produit : un contexte contradictoire ne donne aucune réponse. */
export type ContexteLu = Contexte & { readonly [LU]: true }
declare const LU: unique symbol
const lus = new WeakSet<object>()
const figer = <T>(x: T): T => {
  if (x && typeof x === 'object') for (const e of Object.values(x)) figer(e)
  return Object.freeze(x)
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

/** « livre II », « chapitre 3 », « section 3 bis ». */
export const DIVISION =
  /^(?:livre|titre|chapitre|section|sous-section|paragraphe) (?:[IVXLC]+|\d+)(?: (?:bis|ter|quater))?$/

const NIVEAUX = ['livre', 'titre', 'chapitre', 'section', 'sous-section', 'paragraphe']
export const niveau = (division: string): number => NIVEAUX.indexOf(division.split(' ')[0] ?? '')
/** Du plus large au plus étroit, un niveau une seule fois. */
export const ordonne = (chemin: string[]): boolean =>
  chemin.every((e, i) => i === 0 || niveau(chemin[i - 1] ?? '') < niveau(e))

/** LEGI contient des périodes vides ou qui se chevauchent. Deux versions un même jour : on refuse, on ne choisit pas. */
export function lireContexte(x: unknown): ContexteLu {
  const copie = structuredClone(x)
  const o = exact(copie, 'contexte', ['controle_au', 'articles'])
  jour(o.controle_au, 'contexte')
  if (!o.articles || typeof o.articles !== 'object' || Array.isArray(o.articles))
    refuser('contexte, articles attendus')
  for (const [code, l] of Object.entries(o.articles as Record<string, unknown>)) {
    if (!l || typeof l !== 'object' || Array.isArray(l)) refuser(`contexte, ${code} : articles attendus`)
    for (const [num, versions] of Object.entries(l as Record<string, unknown>)) {
      const ou = `contexte, ${code} ${num}`
      if (!NUMERO.test(num)) refuser(`${ou} : numéro illisible`)
      if (!Array.isArray(versions) || !versions.length) refuser(`${ou} : versions attendues`)
      const periodes = (versions as unknown[])
        .map((y) => {
          const w = exact(y, ou, ['partie', 'chemin', 'complet', 'date_debut', 'date_fin'])
          if (![null, 'legislative', 'reglementaire'].includes(w.partie as null))
            refuser(`${ou} : partie inconnue`)
          if (!Array.isArray(w.chemin) || w.chemin.some((e) => typeof e !== 'string' || !DIVISION.test(e)))
            refuser(`${ou} : division illisible`)
          if (!ordonne(w.chemin as string[])) refuser(`${ou} : divisions en désordre ou répétées`)
          if (typeof w.complet !== 'boolean') refuser(`${ou} : « complet » attendu`)
          const [a, b] = [
            jour(w.date_debut, ou),
            w.date_fin === null ? Number.POSITIVE_INFINITY : jour(w.date_fin, ou),
          ]
          if (a >= b) refuser(`${ou} : période vide`)
          return [a, b] as const
        })
        .sort((s, t) => s[0] - t[0])
      if (periodes.some((y, i) => i > 0 && y[0] < (periodes[i - 1]?.[1] ?? 0)))
        refuser(`${ou} : deux versions le même jour`)
    }
  }
  const lu = figer(copie) as ContexteLu
  lus.add(lu)
  return lu
}
export const estLu = (x: object): x is ContexteLu => lus.has(x)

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
