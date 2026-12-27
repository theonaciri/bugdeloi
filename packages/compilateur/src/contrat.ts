/**
 * Contrat de la représentation intermédiaire : ce qu'un article pose, règle par règle, et d'où vient chaque élément.
 * Ce n'est pas un langage de calcul : Catala calcule. Référence : docs/COMPILATEUR.md.
 */

/** À changer dès que le sens d'une règle, d'un contrôle ou du Catala engendré change : tout est alors recalculé. */
export const VERSION = '23'

/** Mots exacts du segment `s`. Un passage répété se distingue par `n`, son rang à partir de 1. */
export interface Citation {
  s: string
  t: string
  n?: number
}

export const NATURES = ['oui_non', 'montant', 'taux', 'nombre', 'date'] as const
export type Nature = (typeof NATURES)[number]

/** Donnée que l'appelant fournit. Pour `oui_non`, vrai veut dire « les mots cités, tels qu'écrits, sont exacts ». */
export interface Fait {
  id: string
  cite: Citation
  nature: Nature
  /** Obligatoire pour `nombre` : jour, mois, an, heure, personne… */
  unite?: string
  /** Le texte emploie une notion que seul un juge ou une autorité apprécie. */
  appreciation?: boolean
}

export type Terme =
  | { fait: string }
  | { mesure: Citation }
  | { plus: [Terme, Terme] }
  | { moins: [Terme, Terme] }
  | { fois: [Terme, Terme] }
  | { min: [Terme, Terme] }
  | { max: [Terme, Terme] }
  /** Date décalée d'une durée citée : `sens` 1 après, -1 avant. */
  | { decale: Terme; de: Citation; sens: 1 | -1 }

export const COMPARATEURS = ['<', '<=', '>', '>=', '='] as const
export type Comparateur = (typeof COMPARATEURS)[number]

export type Formule =
  | { vrai: string }
  | { non: Formule }
  | { et: Formule[] }
  | { ou: Formule[] }
  | { cmp: Comparateur; a: Terme; b: Terme }

export const GENRES = [
  'obligation',
  'interdiction',
  'faculte',
  'droit',
  'statut',
  'sanction',
  'valeur',
] as const
export type Genre = (typeof GENRES)[number]

export const BORNES = ['exacte', 'minimum', 'maximum'] as const

/** Ce que l'effet fait, à quoi et comment. Un rôle par passage, un acte par règle. */
export interface Acte {
  /** Verbe plein, avec son auxiliaire ou son modal : « peut être créée », « est notifiée ». */
  verbe: Citation
  /**
   * Ce sur quoi porte l'acte. Au passif, ce qui est créé, fixé ou notifié. Pour un statut (« ces articles s'appliquent au recouvrement »), ce dont on
   * dit quelque chose : ces articles ; « au recouvrement » est le bénéficiaire. Sans objet, la règle n'est qu'un fragment.
   */
  objet: Citation | null
  /** Celui qui agit, quand ce n'est pas le destinataire : « l'employeur » qui verse, pour un droit du salarié. */
  acteur?: Citation
  /** Pour un statut, ce à quoi l'objet est rattaché ou assimilé : « à l'employeur » ne reçoit rien. */
  beneficiaire?: Citation
  lieu?: Citation
  /** Cité sans être calculé : la règle reste réservée, sauf si une condition ou une mesure de cette règle reprend ces mots. */
  moment?: Citation
  maniere?: Citation
}

export interface Regle {
  cle: string
  genre: Genre
  /** Mots qui énoncent l'effet. Pour `valeur`, la grandeur fixée. */
  effet: Citation
  /** Absent pour `valeur`, dont l'effet est la grandeur fixée. */
  acte?: Acte | null
  destinataire: Citation | null
  /** `null` : le texte ne pose aucune condition. */
  si: Formule | null
  sauf: { cite: Citation; si: Formule }[]
  /** Seulement pour `valeur`. */
  calcul: Terme | null
  /** Ce que vaut `calcul` : la valeur elle-même, ou la limite que le texte pose (« au moins », « ne peut excéder »). */
  borne?: (typeof BORNES)[number]
  /** Deux lectures du texte qui changent la réponse. Une règle incertaine n'est jamais admise. */
  incertitudes: { cite: Citation; lectures: [string, string] }[]
}

export const STATUTS = ['regle', 'sans_effet', 'ambigu', 'non_formalisable'] as const
export type Statut = (typeof STATUTS)[number]
export interface Lecture {
  s: string
  statut: Statut
  motif: string
}

export interface Proposition {
  segments: Lecture[]
  faits: Fait[]
  regles: Regle[]
}

/** Un diagnostic vise une règle, un segment, ou toute la proposition. Rien n'est corrigé en silence. */
export interface Diagnostic {
  code: string
  message: string
  regle?: string
  segment?: string
}

// ─── Lecture d'une réponse d'agent : toute forme inattendue est refusée ─────────────────────────

class Refus extends Error {}
const refuser = (ou: string, quoi: string): never => {
  throw new Refus(`${ou} : ${quoi}`)
}
type Objet = Record<string, unknown>
function objet(x: unknown, ou: string, cles: string[]): Objet {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return refuser(ou, 'objet attendu')
  const inconnue = Object.keys(x).find((k) => !cles.includes(k))
  if (inconnue) refuser(ou, `champ inconnu « ${inconnue} »`)
  return x as Objet
}
const liste = (x: unknown, ou: string, max: number): unknown[] =>
  Array.isArray(x) && x.length <= max ? x : refuser(ou, `liste d'au plus ${max} éléments attendue`)
const mots = (x: unknown, ou: string): string =>
  typeof x === 'string' && x.trim() && x.length <= 2000 ? x : refuser(ou, 'texte attendu')
const parmi = <T extends string>(x: unknown, l: readonly T[], ou: string): T =>
  l.includes(x as T) ? (x as T) : refuser(ou, `attendu : ${l.join(', ')}`)
const ident = (x: unknown, ou: string): string =>
  typeof x === 'string' && /^[a-z][a-z0-9_]{0,47}$/.test(x)
    ? x
    : refuser(ou, 'identifiant attendu : minuscules sans accent, chiffres et _')

export function lireCitation(x: unknown, ou: string): Citation {
  const o = objet(x, ou, ['s', 't', 'n'])
  const c: Citation = { s: mots(o.s, `${ou}.s`), t: mots(o.t, `${ou}.t`) }
  if (o.n !== undefined && o.n !== null) {
    if (!Number.isSafeInteger(o.n) || (o.n as number) < 1) refuser(`${ou}.n`, 'rang entier attendu')
    c.n = o.n as number
  }
  return c
}

function lireTerme(x: unknown, ou: string, p = 0): Terme {
  if (p > 12) refuser(ou, 'calcul trop profond')
  const o = objet(x, ou, ['fait', 'mesure', 'plus', 'moins', 'fois', 'min', 'max', 'decale', 'de', 'sens'])
  if ('decale' in o)
    return {
      decale: lireTerme(o.decale, `${ou}.decale`, p + 1),
      de: lireCitation(o.de, `${ou}.de`),
      sens: o.sens === 1 || o.sens === -1 ? o.sens : refuser(`${ou}.sens`, '1 ou -1'),
    }
  const cles = Object.keys(o)
  if (cles.length !== 1) refuser(ou, 'une seule opération par terme')
  if ('fait' in o) return { fait: ident(o.fait, `${ou}.fait`) }
  if ('mesure' in o) return { mesure: lireCitation(o.mesure, `${ou}.mesure`) }
  const op = parmi(cles[0], ['plus', 'moins', 'fois', 'min', 'max'] as const, ou)
  const l = liste(o[op], `${ou}.${op}`, 2)
  if (l.length !== 2) refuser(`${ou}.${op}`, 'deux termes attendus')
  const deux = l.map((t, i) => lireTerme(t, `${ou}.${op}[${i}]`, p + 1)) as [Terme, Terme]
  return { [op]: deux } as unknown as Terme
}

function lireFormule(x: unknown, ou: string, p = 0): Formule {
  if (p > 12) refuser(ou, 'condition trop profonde')
  const o = objet(x, ou, ['vrai', 'non', 'et', 'ou', 'cmp', 'a', 'b'])
  if ('cmp' in o)
    return {
      cmp: parmi(o.cmp, COMPARATEURS, `${ou}.cmp`),
      a: lireTerme(o.a, `${ou}.a`),
      b: lireTerme(o.b, `${ou}.b`),
    }
  if (Object.keys(o).length !== 1) refuser(ou, 'une seule opération par condition')
  if ('vrai' in o) return { vrai: ident(o.vrai, `${ou}.vrai`) }
  if ('non' in o) return { non: lireFormule(o.non, `${ou}.non`, p + 1) }
  const op = 'et' in o ? 'et' : 'ou'
  const l = liste(o[op], `${ou}.${op}`, 24)
  if (!l.length) refuser(`${ou}.${op}`, 'au moins une condition attendue')
  const suite = l.map((f, i) => lireFormule(f, `${ou}.${op}[${i}]`, p + 1))
  return op === 'et' ? { et: suite } : { ou: suite }
}

function lireActe(x: unknown, ou: string): Acte {
  const o = objet(x, ou, ['verbe', 'objet', 'acteur', 'beneficiaire', 'lieu', 'moment', 'maniere'])
  const a: Acte = {
    verbe: lireCitation(o.verbe, `${ou}.verbe`),
    objet: o.objet ? lireCitation(o.objet, `${ou}.objet`) : null,
  }
  for (const r of ['acteur', 'beneficiaire', 'lieu', 'moment', 'maniere'] as const)
    if (o[r]) a[r] = lireCitation(o[r], `${ou}.${r}`)
  return a
}

function lireRegle(x: unknown, ou: string): Regle {
  const o = objet(x, ou, [
    'cle',
    'genre',
    'effet',
    'acte',
    'destinataire',
    'si',
    'sauf',
    'calcul',
    'borne',
    'incertitudes',
  ])
  const genre = parmi(o.genre, GENRES, `${ou}.genre`)
  const calcul = o.calcul === null || o.calcul === undefined ? null : lireTerme(o.calcul, `${ou}.calcul`)
  if ((genre === 'valeur') !== (calcul !== null))
    refuser(ou, '« calcul » va avec le genre « valeur », et lui seul')
  return {
    cle: ident(o.cle, `${ou}.cle`),
    genre,
    effet: lireCitation(o.effet, `${ou}.effet`),
    ...(o.acte ? { acte: lireActe(o.acte, `${ou}.acte`) } : {}),
    destinataire: o.destinataire ? lireCitation(o.destinataire, `${ou}.destinataire`) : null,
    si: o.si === null || o.si === undefined ? null : lireFormule(o.si, `${ou}.si`),
    sauf: liste(o.sauf ?? [], `${ou}.sauf`, 12).map((e, i) => {
      const u = objet(e, `${ou}.sauf[${i}]`, ['cite', 'si'])
      return {
        cite: lireCitation(u.cite, `${ou}.sauf[${i}].cite`),
        si: lireFormule(u.si, `${ou}.sauf[${i}].si`),
      }
    }),
    calcul,
    ...(calcul ? { borne: parmi(o.borne ?? 'exacte', BORNES, `${ou}.borne`) } : {}),
    incertitudes: liste(o.incertitudes ?? [], `${ou}.incertitudes`, 8).map((e, i) => {
      const u = objet(e, `${ou}.incertitudes[${i}]`, ['cite', 'lectures'])
      const l = liste(u.lectures, `${ou}.incertitudes[${i}].lectures`, 2)
      return {
        cite: lireCitation(u.cite, `${ou}.incertitudes[${i}].cite`),
        lectures: [mots(l[0], `${ou}.lectures`), mots(l[1], `${ou}.lectures`)],
      }
    }),
  }
}

export type Lu<T> = { ok: true; valeur: T } | { ok: false; message: string }
export function essayer<T>(f: () => T): Lu<T> {
  try {
    return { ok: true, valeur: f() }
  } catch (e) {
    if (e instanceof Refus) return { ok: false, message: e.message }
    throw e
  }
}

export const lireProposition = (x: unknown): Lu<Proposition> =>
  essayer(() => {
    const o = objet(x, 'proposition', ['segments', 'faits', 'regles'])
    const p: Proposition = {
      segments: liste(o.segments, 'segments', 120).map((e, i) => {
        const u = objet(e, `segments[${i}]`, ['s', 'statut', 'motif'])
        return {
          s: mots(u.s, `segments[${i}].s`),
          statut: parmi(u.statut, STATUTS, `segments[${i}].statut`),
          motif: typeof u.motif === 'string' ? u.motif.slice(0, 500) : '',
        }
      }),
      faits: liste(o.faits, 'faits', 80).map((e, i) => {
        const u = objet(e, `faits[${i}]`, ['id', 'cite', 'nature', 'unite', 'appreciation'])
        const f: Fait = {
          id: ident(u.id, `faits[${i}].id`),
          cite: lireCitation(u.cite, `faits[${i}].cite`),
          nature: parmi(u.nature, NATURES, `faits[${i}].nature`),
        }
        if (f.nature === 'nombre') f.unite = mots(u.unite, `faits[${i}].unite`)
        if (u.appreciation === true) f.appreciation = true
        return f
      }),
      regles: liste(o.regles, 'regles', 60).map((e, i) => lireRegle(e, `regles[${i}]`)),
    }
    const double = (l: string[]) => l.find((v, i) => l.indexOf(v) !== i)
    const d =
      double(p.faits.map((f) => f.id)) ??
      double(p.regles.map((r) => r.cle)) ??
      double(p.segments.map((s) => s.s))
    if (d) refuser('proposition', `« ${d} » apparaît deux fois`)
    return p
  })

// ─── Parcours ───────────────────────────────────────────────────────────────────────────────────

export function termes(f: Formule): Terme[] {
  if ('cmp' in f) return [f.a, f.b]
  if ('non' in f) return termes(f.non)
  if ('et' in f) return f.et.flatMap(termes)
  if ('ou' in f) return f.ou.flatMap(termes)
  return []
}
export function booleens(f: Formule): string[] {
  if ('vrai' in f) return [f.vrai]
  if ('non' in f) return booleens(f.non)
  if ('et' in f) return f.et.flatMap(booleens)
  if ('ou' in f) return f.ou.flatMap(booleens)
  return []
}
export function sousTermes(t: Terme): Terme[] {
  if ('decale' in t) return [t, ...sousTermes(t.decale)]
  if ('fait' in t || 'mesure' in t) return [t]
  return [t, ...(Object.values(t)[0] as Terme[]).flatMap(sousTermes)]
}
const formules = (r: Regle): Formule[] => [...(r.si ? [r.si] : []), ...r.sauf.map((e) => e.si)]
const tous = (r: Regle): Terme[] =>
  [...formules(r).flatMap(termes), ...(r.calcul ? [r.calcul] : [])].flatMap(sousTermes)

export const faitsDe = (r: Regle): string[] => [
  ...new Set([...formules(r).flatMap(booleens), ...tous(r).flatMap((t) => ('fait' in t ? [t.fait] : []))]),
]
export const mesuresDe = (r: Regle): Citation[] =>
  tous(r).flatMap((t) => ('mesure' in t ? [t.mesure] : 'decale' in t ? [t.de] : []))

/** Toutes les citations d'une règle, faits compris : elles disent de quels segments elle dépend. */
export const citationsDe = (r: Regle, faits: Fait[]): Citation[] => [
  r.effet,
  ...(r.acte ? Object.values(r.acte).filter((c) => c !== null && c !== undefined) : []),
  ...(r.destinataire ? [r.destinataire] : []),
  ...r.sauf.map((e) => e.cite),
  ...r.incertitudes.map((e) => e.cite),
  ...mesuresDe(r),
  ...faitsDe(r).flatMap((id) => faits.find((f) => f.id === id)?.cite ?? []),
]
