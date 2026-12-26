/** Texte source : article épinglé, segments exacts, constantes et mots qui posent une condition. Aucune interprétation. */
import { decouper, relever } from '@bugdeloi/core/fiche'
import { CODES, normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import { citationsLitterales } from '@bugdeloi/core/renvois'
import { lireMesure } from '../../noyau/src/nombres.ts'
import type { Citation } from './contrat.ts'

export interface Renvoi {
  segment: string
  texte: string
  /** Versions de LEGI que le renvoi vise. Vide : non résolu, et la règle ne peut pas être admise. */
  cibles: { legiarti: string; sha256: string }[]
}
export interface Source {
  legiarti: string
  num: string
  code: string
  date_debut: string
  date_fin: string | null
  html: string
  sha256: string
  note: boolean
  renvois: Renvoi[]
}
export interface Segment {
  id: string
  texte: string
  sha256: string
}

/** Partition du texte : la réunion des segments redonne le texte normalisé, sinon l'article est refusé. */
export function segmenter(source: Pick<Source, 'html' | 'sha256' | 'legiarti'>): Segment[] {
  const texte = normalizeLegalText(source.html)
  if (sha256Hex(texte) !== source.sha256)
    throw new Error(`${source.legiarti} : texte différent de son empreinte LEGI`)
  const segments = decouper(source.html).map((s) => ({ ...s, sha256: sha256Hex(s.texte) }))
  // Seuls l'espace et le séparateur de cellules de tableau peuvent différer.
  const nu = (t: string) => t.replace(/[\s|]+/g, '')
  if (nu(segments.map((s) => s.texte).join('')) !== nu(texte))
    throw new Error(`${source.legiarti} : le découpage perd une partie du texte`)
  return segments
}

export interface Zone {
  debut: number
  fin: number
}
/** Place d'une citation dans son segment, ou pourquoi elle n'en a pas. */
export function situer(c: Citation, segments: Segment[]): Zone | string {
  const s = segments.find((x) => x.id === c.s)
  if (!s) return `segment ${c.s} inconnu`
  const places: number[] = []
  for (let i = s.texte.indexOf(c.t); i >= 0; i = s.texte.indexOf(c.t, i + 1)) places.push(i)
  if (!places.length) return `« ${c.t} » ne figure pas dans ${c.s}`
  if (places.length > 1 && !c.n) return `« ${c.t} » figure ${places.length} fois dans ${c.s} : ajoute « n »`
  const debut = places[(c.n ?? 1) - 1]
  if (debut === undefined) return `« ${c.t} » : rang ${c.n} absent de ${c.s}`
  const fin = debut + c.t.length
  const lettre = /[\p{L}\p{N}]/u
  if (
    (lettre.test(s.texte[debut - 1] ?? '') && lettre.test(c.t[0] ?? '')) ||
    (lettre.test(s.texte[fin] ?? '') && lettre.test(c.t.at(-1) ?? ''))
  )
    return `« ${c.t} » coupe un mot de ${c.s}`
  return { debut, fin }
}
export const chevauchement = (a: Zone, b: Zone) =>
  Math.max(0, Math.min(a.fin, b.fin) - Math.max(a.debut, b.debut))

// ─── Constantes ─────────────────────────────────────────────────────────────────────────────────

export type Unite = 'centime' | 'part' | 'jour' | 'mois' | 'heure' | 'nombre' | 'date'
/** Valeur exacte `n / d`. Une année vaut douze mois, une semaine sept jours ; une date est un nombre de jours. */
export interface Constante {
  unite: Unite
  n: bigint
  d: bigint
}
const MOIS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
]
const FRACTIONS: Record<string, [bigint, bigint]> = {
  'la moitié': [1n, 2n],
  'un tiers': [1n, 3n],
  'deux tiers': [2n, 3n],
  'un quart': [1n, 4n],
  'trois quarts': [3n, 4n],
  'un cinquième': [1n, 5n],
  'un dixième': [1n, 10n],
  'le double': [2n, 1n],
  'le triple': [3n, 1n],
}
export const jourDe = (iso: string): number | null => {
  const t = /^\d{4}-\d\d-\d\d$/.test(iso) ? Date.parse(`${iso}T00:00:00Z`) : Number.NaN
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== iso ? null : t / 86_400_000
}
export const isoDe = (j: number) => new Date(j * 86_400_000).toISOString().slice(0, 10)

export function lireConstante(texte: string): Constante | null {
  const t = texte.toLowerCase()
  const f = FRACTIONS[t]
  if (f) return { unite: 'part', n: f[0], d: f[1] }
  const date = /^(1er|\d{1,2}) (\p{L}+) (\d{4})$/u.exec(t)
  if (date) {
    const m = MOIS.indexOf(date[2] ?? '') + 1
    const j = jourDe(
      `${date[3]}-${String(m).padStart(2, '0')}-${String(Number.parseInt(date[1] ?? '', 10)).padStart(2, '0')}`,
    )
    return j === null ? null : { unite: 'date', n: BigInt(j), d: 1n }
  }
  // Le lecteur du noyau connaît jours, mois, ans, heures, euros et taux : les autres unités s'y ramènent.
  const autre = /^(.+) (semaines?|trimestres?|semestres?|années?)$/u.exec(t)
  if (autre) {
    const n = lireMesure(autre[1] ?? '', 0)
    if (n?.unite !== 'unité') return null
    const [unite, k] = autre[2]?.startsWith('sema')
      ? (['jour', 7] as const)
      : autre[2]?.startsWith('tri')
        ? (['mois', 3] as const)
        : autre[2]?.startsWith('seme')
          ? (['mois', 6] as const)
          : (['mois', 12] as const)
    return { unite, n: BigInt(n.valeur * k), d: 1n }
  }
  const gros = /^(.+?) (millions?|milliards?) d'euros?$/u.exec(t)
  if (gros) {
    const n = lireMesure(`${gros[1]} €`, 0)
    const k = gros[2]?.startsWith('million') ? 1_000_000n : 1_000_000_000n
    return n?.unite === 'centime' ? { unite: 'centime', n: BigInt(n.valeur) * k, d: 1n } : null
  }
  const m = lireMesure(t, 0)
  if (!m) return null
  const n = BigInt(m.valeur)
  if (m.unite === 'centime') return { unite: 'centime', n, d: 1n }
  if (m.unite === 'millionième') return { unite: 'part', n, d: 1_000_000n }
  if (m.unite === 'an') return { unite: 'mois', n: n * 12n, d: 1n }
  if (m.unite === 'jour' || m.unite === 'mois' || m.unite === 'heure') return { unite: m.unite, n, d: 1n }
  return m.unite === 'unité' ? { unite: 'nombre', n, d: 1n } : null
}

const DATE = String.raw`((?:1er|\d{1,2}) \p{L}+ \d{4})`
/** La note entière, et rien d'autre : un texte qui fixe la date d'effet de tout l'article, sans personne ni situation à part. */
const ENTREE_EN_VIGUEUR = new RegExp(
  String.raw`^Conformément (?:à|au|aux) [^,;:.]{3,160}?, (?:ces|les présentes) dispositions(?:, dans leur rédaction (?:résultant|issue) d[^,;:.]{3,80},)? (?:entrent en vigueur (?:le|au|à compter du)|entrent en vigueur immédiatement, soit le|sont applicables à compter du) ${DATE}\.?$`,
  'u',
)
/**
 * Une note de LEGI reste à lire, sauf si elle est vide ou redit la date d'effet que LEGI donne déjà. Une date postérieure au
 * début de la version, une exception ou une seconde phrase la laisse à lire.
 */
export function noteALire(html: string | null | undefined, date_debut: string): boolean {
  const t = normalizeLegalText(html ?? '')
  if (!t) return false
  if (/(?<![\p{L}])(?:sauf|réserves?|dérogation|préjudice|exception|toutefois|hormis)(?![\p{L}])/iu.test(t))
    return true
  const d = lireConstante(ENTREE_EN_VIGUEUR.exec(t)?.[1] ?? '')
  const debut = jourDe(date_debut)
  return !(d?.unite === 'date' && debut !== null && d.n <= BigInt(debut))
}

const simple = (t: string) => t.toLowerCase().replace(/’/g, "'")
const TITRES = Object.values(CODES).map((c) => simple(c.title))
/** Ce qui prolonge un nom de code : « code du travail maritime », « code de la route et du … ». */
const PROLONGE = /^(?:[\p{L}-]| (?:et )?(?:de|du|des|d'|maritime|applicable)(?![\p{L}]))/u
/**
 * « Du même code » : remplacé par le code cité avant. Chaque mention d'un code qui précède doit être le titre entier d'un code
 * suivi, et toutes doivent être le même. Un code inconnu, « le présent code » ou deux codes : le texte est rendu tel quel.
 */
export function memeCode(t: string): string {
  return t.replace(/du même code/g, (mots, i: number) => {
    const avant = simple(t.slice(0, i)).replaceAll('du même code', '')
    const noms = [...avant.matchAll(/(?<![\p{L}])codes?(?![\p{L}])/gu)].map((m) => {
      const suite = avant.slice(m.index)
      return TITRES.find((x) => suite.startsWith(x) && !PROLONGE.test(suite.slice(x.length)))
    })
    return noms.length && noms.every((x) => x && x === noms[0]) ? `du ${noms[0]}` : mots
  })
}

// ─── Ce que toute proposition doit expliquer ────────────────────────────────────────────────────

/** Mots qui ouvrent une condition ou une exception : un fait utilisé par une règle doit suivre chacun. */
const OUVERTURE =
  /(?<![\p{L}])(?:(?:lorsqu|dès lors qu|pour autant qu|en cas d)'|(?:lorsque|quand|au cas où|si|s'ils?|en cas d[eu]|sous (?:la |les )?réserves?|dans la limite|sans préjudice|à défaut|à (?:la )?condition|dès lors que|pour autant que|dans la mesure où)(?![\p{L}]))/giu
const EXCEPTION =
  /(?<![\p{L}])(?:(?:à moins qu|à l'exception d|à l'exclusion d)'|(?:sauf|toutefois|à moins que|à l'exception d(?:e|u|es)|à l'exclusion d(?:e|u|es)|hormis|par dérogation|nonobstant)(?![\p{L}]))/giu

/** Mots de temps et de restriction : ils peuvent rester dans l'effet cité, mais une règle doit les porter quelque part. */
const NUANCE =
  /(?<![\p{L}])(?:après|avant|préalablement|préalable|uniquement|exclusivement|seulement|pour l'application)(?![\p{L}])/giu
export const nuances = (t: string): (Zone & { mot: string })[] =>
  [...t.matchAll(NUANCE)].map((m) => ({ mot: m[0], debut: m.index, fin: m.index + m[0].length }))

export const ouvertures = (t: string): (Zone & { mot: string; exception: boolean })[] =>
  [
    ...[...t.matchAll(OUVERTURE)].map((m) => ({
      mot: m[0],
      debut: m.index,
      fin: m.index + m[0].length,
      exception: false,
    })),
    ...[...t.matchAll(EXCEPTION)].map((m) => ({
      mot: m[0],
      debut: m.index,
      fin: m.index + m[0].length,
      exception: true,
    })),
  ].sort((a, b) => a.debut - b.debut)

export function constantesDuTexte(s: Segment): (Zone & { texte: string })[] {
  const vues: (Zone & { texte: string })[] = []
  let depuis = 0
  for (const m of relever([s])) {
    const debut = s.texte.indexOf(m.texte, depuis)
    if (debut < 0) continue
    depuis = debut + m.texte.length
    vues.push({ debut, fin: depuis, texte: m.texte })
  }
  return vues
}
export const renvoisDuTexte = (s: Segment): string[] => citationsLitterales(s.texte)
