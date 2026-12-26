/**
 * Sens d'une règle sur des données partielles, écrit une seconde fois en Catala par `catala.ts` : les deux écritures sont
 * comparées sur chaque essai. Z3 cherche les règles mortes, les contradictions et les cas oubliés.
 */
import { installerSolveur } from '../../noyau/src/solveur.ts'
import {
  type Fait,
  type Formule,
  faitsDe,
  type Proposition,
  type Regle,
  type Terme,
  termes,
} from './contrat.ts'
import { type Constante, isoDe, jourDe, lireConstante, type Unite } from './source.ts'

export class Incompatible extends Error {}

/** Donnée d'un essai : booléen, date ISO, nombre décimal écrit en texte (« 199,5 » ou « 199.5 »), ou inconnue. */
export type Donnee = boolean | string | null
export type Donnees = Record<string, Donnee>
type Q = { n: bigint; d: bigint }
export interface Valeur extends Q {
  unite: Unite
}

const abs = (x: bigint) => (x < 0n ? -x : x)
const pgcd = (a: bigint, b: bigint): bigint => (b ? pgcd(b, a % b) : abs(a))
export const q = (n: bigint, d = 1n): Q => {
  const g = pgcd(n, d) || 1n
  return d < 0n ? { n: -n / g, d: -d / g } : { n: n / g, d: d / g }
}
const somme = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d)
const oppose = (a: Q) => q(-a.n, a.d)
export const compare = (a: Q, b: Q) => {
  const x = a.n * b.d - b.n * a.d
  return x < 0n ? -1 : x > 0n ? 1 : 0
}
/** Arrondi au plus proche, la moitié s'éloignant de zéro : celui de Catala pour `argent * décimal`. */
const arrondi = (a: Q): Q => q(((a.n < 0n ? -1n : 1n) * (2n * abs(a.n) + a.d)) / (2n * a.d))

/** Unité d'un fait et facteur pour s'y ramener : une année compte douze mois, une semaine sept jours. */
export function unite(f: Fait): { unite: Unite; k: bigint } {
  if (f.nature === 'montant') return { unite: 'centime', k: 100n }
  if (f.nature === 'taux') return { unite: 'part', k: 1n }
  if (f.nature === 'date') return { unite: 'date', k: 1n }
  const u = (f.unite ?? '').toLowerCase()
  if (/^jours?$/.test(u)) return { unite: 'jour', k: 1n }
  if (/^semaines?$/.test(u)) return { unite: 'jour', k: 7n }
  if (/^mois$/.test(u)) return { unite: 'mois', k: 1n }
  if (/^trimestres?$/.test(u)) return { unite: 'mois', k: 3n }
  if (/^(?:ans?|années?)$/.test(u)) return { unite: 'mois', k: 12n }
  if (/^heures?$/.test(u)) return { unite: 'heure', k: 1n }
  return { unite: 'nombre', k: 1n }
}

export function lireDonnee(f: Fait, x: Donnee): boolean | Valeur | null {
  if (x === null) return null
  if (f.nature === 'oui_non') return typeof x === 'boolean' ? x : null
  if (typeof x === 'boolean') return null
  if (f.nature === 'date') {
    const j = jourDe(x)
    return j === null ? null : { unite: 'date', n: BigInt(j), d: 1n }
  }
  const m = /^(-?)(\d+)(?:[.,](\d{1,8}))?(%?)$/.exec(x.replace(/[\s€]/g, ''))
  if (!m) return null
  const ech = 10n ** BigInt((m[3] ?? '').length)
  const n = BigInt((m[1] ?? '') + (m[2] ?? '') + (m[3] ?? ''))
  const { unite: u, k } = unite(f)
  // Catala représente un montant par un nombre entier de centimes.
  if (u === 'centime' && (n * k) % ech !== 0n) return null
  // Un taux s'écrit en pour cent dans un essai, avec ou sans le signe.
  return { unite: u, ...q(n * k, ech * (f.nature === 'taux' ? 100n : 1n)) }
}

/** Type d'un terme, ou `Incompatible` : aucune conversion n'est supposée. */
export function typer(t: Terme, faits: Map<string, Fait>): Unite {
  if ('fait' in t) {
    const f = faits.get(t.fait)
    if (!f) throw new Incompatible(`fait « ${t.fait} » non déclaré`)
    if (f.nature === 'oui_non') throw new Incompatible(`« ${t.fait} » est un oui ou non, pas une quantité`)
    return unite(f).unite
  }
  if ('mesure' in t) return constante(t.mesure.t).unite
  if ('decale' in t) {
    const c = constante(t.de.t)
    if (typer(t.decale, faits) !== 'date' || (c.unite !== 'jour' && c.unite !== 'mois'))
      throw new Incompatible(`« ${t.de.t} » ne décale pas une date`)
    return 'date'
  }
  const [op, [a, b]] = Object.entries(t)[0] as [string, [Terme, Terme]]
  const [x, y] = [typer(a, faits), typer(b, faits)]
  if (op === 'fois') {
    if (x === 'date' || y === 'date' || (x === 'centime' && y === 'centime'))
      throw new Incompatible(`produit de ${x} et ${y}`)
    if (x === 'centime' || y === 'centime') return 'centime'
    if (x === 'part' || x === 'nombre') return y
    if (y === 'part' || y === 'nombre') return x
    throw new Incompatible(`produit de ${x} et ${y}`)
  }
  if (op === 'moins' && x === 'date' && y === 'date') return 'jour'
  if (x !== y || (x === 'date' && (op === 'plus' || op === 'moins')))
    throw new Incompatible(`${op} entre ${x} et ${y}`)
  return x
}
export function constante(t: string): Constante {
  const c = lireConstante(t)
  if (!c)
    throw new Incompatible(
      `« ${t} » n'est pas une constante lisible : cite le nombre et son unité, sans autre mot`,
    )
  return c
}
export function typerFormule(f: Formule, faits: Map<string, Fait>): void {
  if ('vrai' in f) {
    if (faits.get(f.vrai)?.nature !== 'oui_non')
      throw new Incompatible(`« ${f.vrai} » n'est pas un fait oui ou non`)
  } else if ('non' in f) typerFormule(f.non, faits)
  else if ('cmp' in f) {
    const [a, b] = [typer(f.a, faits), typer(f.b, faits)]
    if (a !== b) throw new Incompatible(`comparaison entre ${a} et ${b}`)
  } else for (const g of 'et' in f ? f.et : f.ou) typerFormule(g, faits)
}

/** Fin de mois : 31 janvier plus un mois donne le dernier jour de février, comme `Date.ajout_arrondi_inférieur`. */
export function decaler(jour: number, mois: number): number {
  const d = new Date(jour * 86_400_000)
  const cible = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + mois, 1))
  const dernier = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate()
  cible.setUTCDate(Math.min(d.getUTCDate(), dernier))
  return cible.getTime() / 86_400_000
}

export type Monde = Map<string, boolean | Valeur | null>
export const monde = (faits: Fait[], d: Donnees): Monde =>
  new Map(faits.map((f) => [f.id, lireDonnee(f, d[f.id] ?? null)]))

export function calculer(t: Terme, m: Monde): Valeur | null {
  if ('fait' in t) {
    const v = m.get(t.fait)
    return v && typeof v === 'object' ? v : null
  }
  if ('mesure' in t) return { ...constante(t.mesure.t) }
  if ('decale' in t) {
    const a = calculer(t.decale, m)
    const c = constante(t.de.t)
    if (!a) return null
    const n = Number(c.n) * t.sens
    return { unite: 'date', d: 1n, n: c.unite === 'jour' ? a.n + BigInt(n) : BigInt(decaler(Number(a.n), n)) }
  }
  const [op, [x, y]] = Object.entries(t)[0] as [string, [Terme, Terme]]
  const [a, b] = [calculer(x, m), calculer(y, m)]
  if (!a || !b) return null
  if (op === 'fois') {
    const p = q(a.n * b.n, a.d * b.d)
    const u =
      a.unite === 'centime' || b.unite === 'centime'
        ? 'centime'
        : a.unite === 'part' || a.unite === 'nombre'
          ? b.unite
          : a.unite
    return { unite: u, ...(u === 'centime' ? arrondi(p) : p) }
  }
  if (op === 'min' || op === 'max') return compare(a, b) < 0 === (op === 'min') ? a : b
  return { unite: a.unite === 'date' ? 'jour' : a.unite, ...somme(a, op === 'moins' ? oppose(b) : b) }
}

/** Vrai, faux, ou `null` quand une donnée inconnue empêche de conclure. */
export function evaluer(f: Formule, m: Monde): boolean | null {
  if ('vrai' in f) {
    const v = m.get(f.vrai)
    return typeof v === 'boolean' ? v : null
  }
  if ('non' in f) {
    const v = evaluer(f.non, m)
    return v === null ? null : !v
  }
  if ('cmp' in f) {
    const [a, b] = [calculer(f.a, m), calculer(f.b, m)]
    if (!a || !b) return null
    const c = compare(a, b)
    return { '<': c < 0, '<=': c <= 0, '>': c > 0, '>=': c >= 0, '=': c === 0 }[f.cmp]
  }
  const conj = 'et' in f
  const l = (conj ? f.et : f.ou).map((g) => evaluer(g, m))
  return l.includes(!conj) ? !conj : l.includes(null) ? null : conj
}

export type Issue = 'applicable' | 'non_applicable' | 'indeterminee'
export const garde = (r: Regle): Formule => {
  const l: Formule[] = [...(r.si ? [r.si] : []), ...r.sauf.map((e) => ({ non: e.si }))]
  return { et: l }
}
export function appliquer(r: Regle, m: Monde): { issue: Issue; valeur: Valeur | null } {
  const v = evaluer(garde(r), m)
  return {
    issue: v === null ? 'indeterminee' : v ? 'applicable' : 'non_applicable',
    valeur: v && r.calcul ? calculer(r.calcul, m) : null,
  }
}

export const ecrireValeur = (v: Valeur): string => {
  if (v.unite === 'date') return isoDe(Number(v.n))
  const x = Number(v.n) / Number(v.d)
  return v.unite === 'centime'
    ? `${(x / 100).toFixed(2)} €`
    : v.unite === 'part'
      ? `${x * 100} %`
      : `${x} ${v.unite}`
}

// ─── Solveur ────────────────────────────────────────────────────────────────────────────────────

const smtQ = (a: Q) => (a.n < 0n ? `(- (/ ${-a.n}.0 ${a.d}.0))` : `(/ ${a.n}.0 ${a.d}.0)`)
const smtEntier = (n: number) => (n < 0 ? `(- ${-n})` : String(n))
/** Un produit en euros est arrondi au centime, et une date décalée de mois varie : l'un et l'autre deviennent
 * une valeur quelconque de l'intervalle possible. `unsat` reste vrai, `sat` se rejoue. */
class Ecriture {
  libres: string[] = []
  terme(t: Terme, faits: Map<string, Fait>): string {
    if ('fait' in t) {
      const f = faits.get(t.fait) as Fait
      const k = unite(f).k
      const nom = f.nature === 'date' ? `(to_real |${t.fait}|)` : `|${t.fait}|`
      return f.nature === 'montant' || k === 1n ? nom : `(* ${k}.0 ${nom})`
    }
    if ('mesure' in t) return smtQ(constante(t.mesure.t))
    if ('decale' in t) {
      const c = constante(t.de.t)
      const a = this.terme(t.decale, faits)
      const n = Number(c.n)
      if (c.unite === 'jour') return `(${t.sens > 0 ? '+' : '-'} ${a} ${n}.0)`
      const x = `|decale ${this.libres.length}|`
      const [bas, haut] = [Math.floor(n * 30.4) - 3, Math.ceil(n * 30.5) + 3]
      const ecart = t.sens > 0 ? `(- ${x} ${a})` : `(- ${a} ${x})`
      this.libres.push(`(declare-const ${x} Real)\n(assert (<= ${bas}.0 ${ecart} ${haut}.0))`)
      return x
    }
    const [op, [x, y]] = Object.entries(t)[0] as [string, [Terme, Terme]]
    const [a, b] = [this.terme(x, faits), this.terme(y, faits)]
    if (op === 'min' || op === 'max') return `(ite (${op === 'min' ? '<=' : '>='} ${a} ${b}) ${a} ${b})`
    if (op === 'fois' && typer(t, faits) === 'centime') {
      const v = `|arrondi ${this.libres.length}|`
      this.libres.push(
        `(declare-const ${v} Real)\n(assert (is_int ${v}))\n(assert (<= (- 0.5) (- ${v} (* ${a} ${b})) 0.5))`,
      )
      return v
    }
    return `(${{ plus: '+', moins: '-', fois: '*' }[op]} ${a} ${b})`
  }
  formule(f: Formule, faits: Map<string, Fait>): string {
    if ('vrai' in f) return `|${f.vrai}|`
    if ('non' in f) return `(not ${this.formule(f.non, faits)})`
    if ('cmp' in f) return `(${f.cmp} ${this.terme(f.a, faits)} ${this.terme(f.b, faits)})`
    const l = 'et' in f ? f.et : f.ou
    if (!l.length) return 'et' in f ? 'true' : 'false'
    return `(${'et' in f ? 'and' : 'or'} ${l.map((g) => this.formule(g, faits)).join(' ')})`
  }
}

export interface Question {
  id: string
  faits: string[]
  poser: (e: Ecriture, faits: Map<string, Fait>) => string
}
export type Reponse = { etat: 'sat'; donnees: Donnees } | { etat: 'unsat' | 'unknown' }

const EFFORT = 5_000_000
/**
 * Étendue des recherches. Trop étroite, elle fait passer pour impossible une règle qui s'applique : « avant 2015 »,
 * « plus de 43 millions d'euros ». Dates de 1800 à 2200 ; montants jusqu'à mille milliards d'euros, en centimes.
 */
const JOURS = [jourDe('1800-01-01'), jourDe('2200-01-01')].map((j) => smtEntier(j as number))
const MAXIMUM = 10n ** 14n
/** Pose toutes les questions dans un seul processus, chacune sur un état vierge. */
export async function interroger(questions: Question[], liste: Fait[]): Promise<Map<string, Reponse>> {
  const sortie = new Map<string, Reponse>()
  if (!questions.length) return sortie
  const faits = new Map(liste.map((f) => [f.id, f]))
  const script = questions.map((x) => {
    const e = new Ecriture()
    const but = x.poser(e, faits)
    const vars = x.faits.map((id) => {
      const f = faits.get(id) as Fait
      const v = `|${id}|`
      if (f.nature === 'oui_non') return `(declare-const ${v} Bool)`
      if (f.nature === 'date') return `(declare-const ${v} Int)\n(assert (<= ${JOURS[0]} ${v} ${JOURS[1]}))`
      // Un montant est en centimes entiers. Un nombre peut être fractionnaire, comme pour l'évaluateur : « 200,5 heures ».
      const entier = f.nature !== 'montant' ? '' : `\n(assert (is_int ${v}))`
      return `(declare-const ${v} Real)\n(assert (<= 0.0 ${v} ${MAXIMUM}.0))${entier}`
    })
    const lire = x.faits.length ? `(get-value (${x.faits.map((f) => `|${f}|`).join(' ')}))` : ''
    return `(reset)\n(set-option :rlimit ${EFFORT})\n${vars.join('\n')}\n${e.libres.join('\n')}\n(assert ${but})\n(check-sat)\n${lire}\n(echo "@@")`
  })
  const p = Bun.spawn([await installerSolveur(), '-in', '-smt2'], {
    stdin: new Blob([script.join('\n')]),
    stdout: 'pipe',
    stderr: 'ignore',
  })
  const blocs = (await new Response(p.stdout).text()).split('@@')
  await p.exited
  questions.forEach((x, i) => {
    const b = (blocs[i] ?? '').trim()
    const etat = b.split(/\s/)[0]
    if (etat !== 'sat') {
      if (etat !== 'unsat' && etat !== 'unknown')
        throw new Error(`Réponse inattendue de Z3 (${x.id}) : ${b.slice(0, 300)}`)
      sortie.set(x.id, { etat })
      return
    }
    const donnees: Donnees = {}
    for (const m of b.matchAll(
      /\(\|?([a-z][a-z0-9_]*)\|? (true|false|-?\d+(?:\.\d+)?|\((?:[^()]|\([^()]*\))*\))\)/g,
    )) {
      const f = faits.get(m[1] ?? '')
      if (!f) continue
      const v = m[2] ?? ''
      if (f.nature === 'oui_non') donnees[f.id] = v === 'true'
      else {
        const nb = [...v.matchAll(/\d+(?:\.\d+)?/g)].map((z) => Number(z[0]))
        const x = (v.includes('(-') ? -1 : 1) * (v.includes('/') ? (nb[0] ?? 0) / (nb[1] ?? 1) : (nb[0] ?? 0))
        donnees[f.id] =
          f.nature === 'date'
            ? isoDe(x)
            : f.nature === 'montant'
              ? (x / 100).toFixed(2)
              : f.nature === 'taux'
                ? String(Number((x * 100).toFixed(6)))
                : String(Number(x.toFixed(6)))
      }
    }
    sortie.set(x.id, { etat, donnees })
  })
  return sortie
}

/** Même passage de la loi. Les mêmes mots à un autre alinéa (« une amende fiscale ») désignent souvent une autre grandeur. */
const memes = (a: Regle, b: Regle) =>
  a.effet.s === b.effet.s &&
  essentiel(a.effet.t) === essentiel(b.effet.t) &&
  (a.effet.n ?? 1) === (b.effet.n ?? 1)
/**
 * « Le conseil comporte 33 membres » et « conseil comporte 33 membres » parlent du même effet. Seul l'article défini s'efface :
 * « son indemnité » et « leur indemnité » visent deux personnes.
 */
const essentiel = (t: string) =>
  t
    .toLowerCase()
    .replace(/^(?:(?:le|la|les)\s+|l')/u, '')
    .replace(/[\s.,;:]+$/u, '')
const OPPOSES: [string, string][] = [
  ['obligation', 'interdiction'],
  ['interdiction', 'faculte'],
  ['interdiction', 'droit'],
]

export interface Anomalie {
  type: 'CONFLIT' | 'VIDE'
  regles: string[]
  /** Situation rejouée hors du solveur : elle montre réellement l'anomalie dans la représentation. */
  temoin: Donnees
}
export interface Analyse {
  /** Règles qui ne s'appliquent jamais, donc mal lues ou contradictoires en elles-mêmes. */
  mortes: string[]
  /** Règles conditionnelles qui s'appliquent toujours : une condition a perdu son effet. */
  sans_frein: string[]
  /** Règles pour lesquelles le solveur n'a pas conclu : rien n'est établi, dans aucun sens. */
  indecises: string[]
  anomalies: Anomalie[]
  temoins: Map<string, { oui?: Donnees; non?: Donnees }>
}

export async function analyser(p: Proposition): Promise<Analyse> {
  const questions: Question[] = []
  for (const r of p.regles) {
    questions.push({ id: `oui ${r.cle}`, faits: faitsDe(r), poser: (e, f) => e.formule(garde(r), f) })
    if (r.si || r.sauf.length)
      questions.push({
        id: `non ${r.cle}`,
        faits: faitsDe(r),
        poser: (e, f) => `(not ${e.formule(garde(r), f)})`,
      })
  }
  const groupes = p.regles
    .filter((r, i, l) => r.calcul && l.findIndex((x) => x.calcul && memes(x, r)) === i)
    .map((r) => p.regles.filter((x) => x.calcul && memes(x, r)))
    .filter((g) => g.length > 1)
  const paires = p.regles.flatMap((a, i) =>
    p.regles.slice(i + 1).flatMap((b) => {
      const valeurs = a.calcul && b.calcul
      const normes = OPPOSES.some(
        ([x, y]) => (a.genre === x && b.genre === y) || (a.genre === y && b.genre === x),
      )
      return memes(a, b) && (valeurs || normes) ? [[a, b] as const] : []
    }),
  )
  const union = (l: readonly Regle[]) => [...new Set(l.flatMap(faitsDe))]
  for (const [a, b] of paires)
    questions.push({
      id: `conflit ${a.cle} ${b.cle}`,
      faits: union([a, b]),
      poser: (e, f) => {
        const base = `${e.formule(garde(a), f)} ${e.formule(garde(b), f)}`
        return a.calcul && b.calcul
          ? `(and ${base} (not (= ${e.terme(a.calcul, f)} ${e.terme(b.calcul, f)})))`
          : `(and ${base})`
      },
    })
  for (const g of groupes)
    questions.push({
      id: `vide ${g[0]?.cle}`,
      faits: union(g),
      poser: (e, f) => `(not (or ${g.map((r) => e.formule(garde(r), f)).join(' ')}))`,
    })
  const rep = await interroger(questions, p.faits)
  const a: Analyse = { mortes: [], sans_frein: [], indecises: [], anomalies: [], temoins: new Map() }
  const rejoue = (d: Donnees, l: readonly Regle[]) => l.map((r) => appliquer(r, monde(p.faits, d)))
  for (const r of p.regles) {
    const [oui, non] = [rep.get(`oui ${r.cle}`), rep.get(`non ${r.cle}`)]
    if (oui?.etat === 'unsat') a.mortes.push(r.cle)
    if (non?.etat === 'unsat') a.sans_frein.push(r.cle)
    if (oui?.etat === 'unknown' || non?.etat === 'unknown') a.indecises.push(r.cle)
    a.temoins.set(r.cle, {
      ...(oui?.etat === 'sat' ? { oui: oui.donnees } : {}),
      ...(non?.etat === 'sat' ? { non: non.donnees } : {}),
    })
  }
  for (const [x, y] of paires) {
    const v = rep.get(`conflit ${x.cle} ${y.cle}`)
    if (v?.etat !== 'sat') continue
    const [i, j] = rejoue(v.donnees, [x, y])
    const differents = !i?.valeur || !j?.valeur || compare(i.valeur, j.valeur) !== 0
    if (i?.issue === 'applicable' && j?.issue === 'applicable' && differents)
      a.anomalies.push({ type: 'CONFLIT', regles: [x.cle, y.cle], temoin: v.donnees })
  }
  for (const g of groupes) {
    const v = rep.get(`vide ${g[0]?.cle}`)
    if (v?.etat === 'sat' && rejoue(v.donnees, g).every((i) => i.issue === 'non_applicable'))
      a.anomalies.push({ type: 'VIDE', regles: g.map((r) => r.cle), temoin: v.donnees })
  }
  return a
}

// ─── Situations d'essai ─────────────────────────────────────────────────────────────────────────

const pas = (f: Fait): Q =>
  f.nature === 'montant' ? q(1n) : f.nature === 'taux' ? q(1n, 10_000n) : q(unite(f).k)
function redire(f: Fait, v: Q): string | null {
  if (f.nature === 'date') return v.d === 1n ? isoDe(Number(v.n)) : null
  if (v.n < 0n) return null
  const x = Number(v.n) / Number(v.d)
  if (f.nature === 'montant') return v.d === 1n ? (x / 100).toFixed(2) : null
  const s = f.nature === 'taux' ? Number((x * 100).toFixed(6)) : x / Number(unite(f).k)
  return Number.isInteger(s * 1_000_000) ? String(s) : null
}
const comparaisons = (f: Formule): Extract<Formule, { cmp: unknown }>[] =>
  'cmp' in f
    ? [f]
    : 'non' in f
      ? comparaisons(f.non)
      : 'vrai' in f
        ? []
        : ('et' in f ? f.et : f.ou).flatMap(comparaisons)

/** Autour de chaque situation trouvée : un fait changé à la fois, chaque seuil juste avant, dessus et juste après. */
export function situations(r: Regle, faits: Fait[], bases: Donnees[], max = 40): Donnees[] {
  const utiles = faits.filter((f) => faitsDe(r).includes(f.id))
  const vues = new Map<string, Donnees>()
  const ajouter = (d: Donnees) => vues.set(JSON.stringify(utiles.map((f) => d[f.id] ?? null)), d)
  for (const b of bases) ajouter(b)
  // Le solveur répond volontiers zéro : un calcul s'essaie aussi sur des valeurs quelconques.
  const comparees = JSON.stringify(comparaisons(garde(r)))
  for (const b of bases)
    for (const k of r.calcul ? [1, 2] : []) {
      const d = { ...b }
      for (const f of utiles)
        if (f.nature !== 'oui_non' && f.nature !== 'date' && !comparees.includes(`"fait":"${f.id}"`))
          d[f.id] =
            f.nature === 'montant' ? `${k * 1234}.57` : f.nature === 'taux' ? `${k * 7}.5` : String(k * 3)
      ajouter(d)
    }
  if (utiles.length) ajouter(Object.fromEntries(utiles.map((f) => [f.id, null])))
  for (const b of bases)
    for (const f of utiles) {
      ajouter({ ...b, [f.id]: null })
      if (f.nature === 'oui_non') {
        ajouter({ ...b, [f.id]: !b[f.id] })
        continue
      }
      for (const c of comparaisons(garde(r))) {
        if (!termes(c).some((t) => JSON.stringify(t).includes(`"fait":"${f.id}"`))) continue
        const ecart = (d: Donnees) => {
          const m = monde(faits, d)
          const [x, y] = [calculer(c.a, m), calculer(c.b, m)]
          return x && y ? somme(x, oppose(y)) : null
        }
        const e = ecart(b)
        const v = lireDonnee(f, b[f.id] ?? null)
        if (!e || !v || typeof v === 'boolean') continue
        for (const s of [-1n, 1n])
          for (const k of [-1n, 0n, 1n]) {
            const p = pas(f)
            const x = redire(f, somme(somme(v, q(e.n * s, e.d)), q(p.n * k, p.d)))
            if (x === null) continue
            const d = { ...b, [f.id]: x }
            const n = ecart(d)
            if (n && compare(q(abs(n.n), n.d), q(p.n * 40n, p.d)) <= 0) ajouter(d)
          }
      }
    }
  return [...vues.values()].slice(0, max)
}
