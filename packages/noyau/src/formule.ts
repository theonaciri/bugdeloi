/**
 * Formules sur des données partielles. Un même arbre donne le Catala publié, la version SMT et la valeur de référence :
 * ce que le solveur prouve est ce que le programme exécute.
 */

export type Terme = { t: 'var'; nom: string } | { t: 'plus'; a: Terme; n: number } | { t: 'n'; n: number }
export type Formule =
  | { f: 'var'; nom: string }
  | { f: 'non'; a: Formule }
  | { f: 'et' | 'ou'; l: Formule[] }
  | { f: 'cmp'; op: '<' | '<=' | '>' | '>=' | '='; a: Terme; b: Terme }

export const v = (nom: string): Formule => ({ f: 'var', nom })
export const non = (a: Formule): Formule => ({ f: 'non', a })
export const et = (...l: Formule[]): Formule => (l.length === 1 ? (l[0] as Formule) : { f: 'et', l })
export const ou = (...l: Formule[]): Formule => (l.length === 1 ? (l[0] as Formule) : { f: 'ou', l })
export const val = (nom: string): Terme => ({ t: 'var', nom })
export const plus = (a: Terme, n: number): Terme => (n === 0 ? a : { t: 'plus', a, n })
export const n = (x: number): Terme => ({ t: 'n', n: x })
export const cmp = (a: Terme, op: '<' | '<=' | '>' | '>=' | '=', b: Terme): Formule => ({
  f: 'cmp',
  op,
  a,
  b,
})

/** Nature d'une donnée d'entrée. Chacune, sauf la date d'observation, peut être inconnue. */
export type Nature =
  | 'date'
  /** Événement : inconnu, non accompli, accompli sans date connue, accompli à une date. */
  | 'fait'
  /** Oui, non ou inconnu. */
  | 'ternaire'
  | 'argent'
  | 'décimal'
  | 'entier'

export interface Entree {
  nom: string
  nature: Nature
  sens: string
}

/** Facteur entre une quantité lue dans le texte et l'entier que le solveur manipule. */
export const ECHELLE = { argent: 100, décimal: 1_000_000, entier: 1 } as const

/** Variables dérivées d'une entrée, seules visibles des formules. */
export const derivees = (e: Entree): { nom: string; type: 'booléen' | 'nombre' }[] => {
  if (e.nature === 'date') return [{ nom: e.nom, type: 'nombre' }]
  if (e.nature === 'fait')
    return [
      ...['ignoré', 'non_accompli', 'daté'].map((s) => ({ nom: `${e.nom}_${s}`, type: 'booléen' as const })),
      { nom: `${e.nom}_date`, type: 'nombre' },
    ]
  if (e.nature === 'ternaire')
    return ['peut_être_vrai', 'peut_être_faux'].map((s) => ({
      nom: `${e.nom}_${s}`,
      type: 'booléen' as const,
    }))
  return [
    { nom: `${e.nom}_connu`, type: 'booléen' },
    { nom: `${e.nom}_valeur`, type: 'nombre' },
  ]
}

export type Valeur =
  | { nature: 'date'; jour: number }
  | { nature: 'fait'; etat: 'inconnu' | 'non' | 'sans_date' }
  | { nature: 'fait'; etat: 'date'; jour: number }
  | { nature: 'ternaire'; vrai: boolean | null }
  | { nature: 'argent' | 'décimal' | 'entier'; n: number | null }
export type Donnees = Record<string, Valeur>

/** Valeur neutre donnée à une date ou à un nombre absents. Aucune formule ne la lit sans avoir testé la présence. */
export const NEUTRE = 0

export function environnement(d: Donnees): Record<string, boolean | number> {
  const env: Record<string, boolean | number> = {}
  for (const [nom, x] of Object.entries(d)) {
    if (x.nature === 'date') env[nom] = x.jour
    else if (x.nature === 'fait') {
      env[`${nom}_ignoré`] = x.etat === 'inconnu'
      env[`${nom}_non_accompli`] = x.etat === 'non'
      env[`${nom}_daté`] = x.etat === 'date'
      env[`${nom}_date`] = x.etat === 'date' ? x.jour : NEUTRE
    } else if (x.nature === 'ternaire') {
      env[`${nom}_peut_être_vrai`] = x.vrai !== false
      env[`${nom}_peut_être_faux`] = x.vrai !== true
    } else {
      env[`${nom}_connu`] = x.n !== null
      env[`${nom}_valeur`] = x.n ?? NEUTRE
    }
  }
  return env
}

export function evaluer(f: Formule, env: Record<string, boolean | number>): boolean {
  const lire = (nom: string) => {
    const x = env[nom]
    if (x === undefined) throw new Error(`Variable absente : ${nom}`)
    return x
  }
  const terme = (t: Terme): number =>
    t.t === 'n' ? t.n : t.t === 'plus' ? terme(t.a) + t.n : (lire(t.nom) as number)
  switch (f.f) {
    case 'var':
      return lire(f.nom) as boolean
    case 'non':
      return !evaluer(f.a, env)
    case 'et':
      return f.l.every((x) => evaluer(x, env))
    case 'ou':
      return f.l.some((x) => evaluer(x, env))
    case 'cmp': {
      const [a, b] = [terme(f.a), terme(f.b)]
      return f.op === '<'
        ? a < b
        : f.op === '<='
          ? a <= b
          : f.op === '>'
            ? a > b
            : f.op === '>='
              ? a >= b
              : a === b
    }
  }
}

// ─── Écriture SMT ───────────────────────────────────────────────────────────────────────────────

const smtEntier = (x: number) => (x < 0 ? `(- ${-x})` : String(x))
export const smtTerme = (t: Terme): string =>
  t.t === 'n' ? smtEntier(t.n) : t.t === 'plus' ? `(+ ${smtTerme(t.a)} ${smtEntier(t.n)})` : `|${t.nom}|`
export function smt(f: Formule): string {
  switch (f.f) {
    case 'var':
      return `|${f.nom}|`
    case 'non':
      return `(not ${smt(f.a)})`
    case 'et':
      return f.l.length ? `(and ${f.l.map(smt).join(' ')})` : 'true'
    case 'ou':
      return f.l.length ? `(or ${f.l.map(smt).join(' ')})` : 'false'
    case 'cmp':
      return `(${f.op} ${smtTerme(f.a)} ${smtTerme(f.b)})`
  }
}

/** Déclarations d'une entrée : ses états bruts, puis les variables dérivées, définies comme dans le Catala. */
export function smtEntree(e: Entree): string[] {
  const q = (s: string) => `|${e.nom}${s}|`
  if (e.nature === 'date') return [`(declare-const ${q('')} Int)`]
  if (e.nature === 'fait')
    return [
      `(declare-const ${q(' état')} Int)`,
      `(declare-const ${q(' jour')} Int)`,
      `(assert (<= 0 ${q(' état')} 3))`,
      `(define-fun ${q('_ignoré')} () Bool (= ${q(' état')} 0))`,
      `(define-fun ${q('_non_accompli')} () Bool (= ${q(' état')} 1))`,
      `(define-fun ${q('_daté')} () Bool (= ${q(' état')} 3))`,
      `(define-fun ${q('_date')} () Int (ite (= ${q(' état')} 3) ${q(' jour')} ${NEUTRE}))`,
    ]
  if (e.nature === 'ternaire')
    return [
      `(declare-const ${q(' état')} Int)`,
      `(assert (<= 0 ${q(' état')} 2))`,
      `(define-fun ${q('_peut_être_vrai')} () Bool (not (= ${q(' état')} 1)))`,
      `(define-fun ${q('_peut_être_faux')} () Bool (not (= ${q(' état')} 2)))`,
    ]
  return [
    `(declare-const ${q('_connu')} Bool)`,
    `(declare-const ${q(' brut')} Int)`,
    `(define-fun ${q('_valeur')} () Int (ite ${q('_connu')} ${q(' brut')} ${NEUTRE}))`,
  ]
}
