/** Lecture des nombres et des mesures du texte. Tout ce qui n'est pas lu en entier est refusé, jamais deviné. */
import type { Mesure, Unite } from './ir.ts'

const UNITES: Record<string, number> = {
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: 11,
  douze: 12,
  treize: 13,
  quatorze: 14,
  quinze: 15,
  seize: 16,
}
const DIZAINES: Record<string, number> = { vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 }

/** Nombre de 1 à 99 écrit en lettres. */
function sousCent(mots: string[]): number | null {
  const m = mots.join(' ')
  if (UNITES[m]) return UNITES[m]
  if (DIZAINES[m]) return DIZAINES[m]
  const compose = (base: number, reste: string[]): number | null => {
    if (reste.length === 0) return base
    const et = reste[0] === 'et'
    const suite = (et ? reste.slice(1) : reste).join(' ')
    const n =
      suite === 'dix sept' ? 17 : suite === 'dix huit' ? 18 : suite === 'dix neuf' ? 19 : UNITES[suite]
    if (!n) return null
    // « et » ne se dit qu'avec un et onze : « vingt et un », « soixante et onze ».
    if (et !== (n === 1 || n === 11)) return null
    if (n >= 10 && base !== 60 && base !== 80) return null
    return base + n
  }
  if (mots[0] === 'dix' && mots.length === 2) {
    const n = UNITES[mots[1] ?? '']
    return n && n >= 7 && n <= 9 ? 10 + n : null
  }
  if (mots[0] === 'quatre' && (mots[1] === 'vingt' || mots[1] === 'vingts')) {
    if (mots.length === 2) return 80
    // « quatre-vingt-un » et « quatre-vingt-onze » s'écrivent sans « et ».
    const suite = mots.slice(2)
    const n = suite.length === 2 && suite[0] === 'dix' ? sousCent(suite) : UNITES[suite.join(' ')]
    return n && !suite.includes('et') ? 80 + n : null
  }
  const base = DIZAINES[mots[0] ?? '']
  return base ? compose(base, mots.slice(1)) : null
}

/** Nombre entier écrit en lettres, jusqu'à 999 999. `null` si un seul mot n'est pas compris. */
export function lireLettres(texte: string): number | null {
  const mots = texte
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean)
  if (!mots.length) return null
  const sousMille = (m: string[]): number | null => {
    const i = m.findIndex((x) => x === 'cent' || x === 'cents')
    if (i < 0) return sousCent(m)
    const tete = i === 0 ? 1 : i === 1 ? (UNITES[m[0] ?? ''] ?? null) : null
    if (tete === null || (i === 1 && (tete < 2 || tete > 9))) return null
    if (i === m.length - 1) return tete * 100
    const reste = sousCent(m.slice(i + 1))
    return reste === null ? null : tete * 100 + reste
  }
  const k = mots.indexOf('mille')
  if (k < 0) return sousMille(mots)
  const tete = k === 0 ? 1 : sousMille(mots.slice(0, k))
  if (tete === null || (k > 0 && tete === 1)) return null
  if (k === mots.length - 1) return tete * 1000
  const reste = sousMille(mots.slice(k + 1))
  return reste === null ? null : tete * 1000 + reste
}

/** Nombre en chiffres, en dix-millièmes. Les espaces ne séparent que des groupes de trois chiffres. */
function lireChiffres(texte: string): bigint | null {
  const m = /^(\d{1,3}(?: \d{3})+|\d+)(?:,(\d{1,4}))?$/.exec(texte)
  if (!m) return null
  return BigInt((m[1] ?? '').replaceAll(' ', '')) * 10_000n + BigInt((m[2] ?? '').padEnd(4, '0'))
}

const NOMBRE = String.raw`\d[\d ]*(?:,\d+)?|[a-zé]+(?:[ -][a-zé]+){0,8}?`
const FORMES: { suffixe: string; unite: Unite; echelle: bigint }[] = [
  { suffixe: String.raw` ?(?:€|euros?)`, unite: 'centime', echelle: 100n },
  // « p. 100 » est l'ancienne écriture de « % ».
  { suffixe: String.raw` ?(?:%|p\. 100|pour cent)`, unite: 'millionième', echelle: 10_000n },
  { suffixe: ' jours?', unite: 'jour', echelle: 1n },
  { suffixe: ' mois', unite: 'mois', echelle: 1n },
  { suffixe: ' ans?', unite: 'an', echelle: 1n },
  { suffixe: ' heures?', unite: 'heure', echelle: 1n },
  { suffixe: ' points?', unite: 'point', echelle: 1n },
  { suffixe: '', unite: 'unité', echelle: 1n },
]

const CLASSES = ['première', 'deuxième', 'troisième', 'quatrième', 'cinquième']
/** « quatrième classe », « 4e classe », « 5 e classe » : cinq classes de contraventions, pas une de plus. */
export function lireClasse(texte: string, decalage: number): Mesure | null {
  const m = /^(?:([1-5]) ?(?:e|ème|re)|(\p{L}+)) classe$/u.exec(texte)
  if (!m) return null
  const valeur = m[1] ? Number(m[1]) : CLASSES.indexOf(m[2] ?? '') + 1
  if (!valeur || /re classe$/.test(texte) !== (valeur === 1)) return null
  return { valeur, unite: 'classe', passage: { debut: decalage, fin: decalage + texte.length } }
}

/** Lit `texte` en entier comme une mesure. `decalage` est sa position dans l'article. */
export function lireMesure(texte: string, decalage: number): Mesure | null {
  for (const { suffixe, unite, echelle } of FORMES) {
    const m = new RegExp(`^(${NOMBRE})${suffixe}$`).exec(texte)
    if (!m?.[1]) continue
    const chiffres = lireChiffres(m[1].trim())
    const lettres = chiffres === null ? lireLettres(m[1]) : null
    const n = chiffres ?? (lettres === null ? null : BigInt(lettres) * 10_000n)
    if (n === null) return null
    const mis = n * echelle
    // Une valeur plus fine que l'unité (0,001 €) serait arrondie : elle est refusée.
    if (mis % 10_000n !== 0n) return null
    const valeur = Number(mis / 10_000n)
    if (!Number.isSafeInteger(valeur)) return null
    return { valeur, unite, passage: { debut: decalage, fin: decalage + texte.length } }
  }
  return null
}

const PETITS = [
  '',
  'un',
  'deux',
  'trois',
  'quatre',
  'cinq',
  'six',
  'sept',
  'huit',
  'neuf',
  'dix',
  'onze',
  'douze',
  'treize',
  'quatorze',
  'quinze',
  'seize',
  'dix-sept',
  'dix-huit',
  'dix-neuf',
]
/** Écriture en lettres, de 1 à 999 999. */
export function ecrireLettres(x: number): string {
  if (x >= 1000) {
    const k = Math.floor(x / 1000)
    const tete = k === 1 ? 'mille' : `${ecrireLettres(k).replace(/(cent|vingt)s$/, '$1')} mille`
    return x % 1000 ? `${tete} ${ecrireLettres(x % 1000)}` : tete
  }
  if (x >= 100) {
    const c = Math.floor(x / 100)
    const tete = c === 1 ? 'cent' : `${PETITS[c]} cent`
    return x % 100 ? `${tete} ${ecrireLettres(x % 100)}` : c === 1 ? tete : `${tete}s`
  }
  if (x < 20) return PETITS[x] ?? ''
  if (x < 70) {
    const [d, u] = [Math.floor(x / 10), x % 10]
    const nom = ['vingt', 'trente', 'quarante', 'cinquante', 'soixante'][d - 2]
    return u === 0 ? `${nom}` : u === 1 ? `${nom} et un` : `${nom}-${PETITS[u]}`
  }
  if (x < 80) return x === 71 ? 'soixante et onze' : `soixante-${PETITS[x - 60]}`
  return x === 80 ? 'quatre-vingts' : `quatre-vingt-${PETITS[x - 80]}`
}

const NOMS_UNITES: Record<Unite, string[]> = {
  centime: [' euros', ' euro', ' €', '€'],
  millionième: [' %', '%', ' p. 100', ' pour cent'],
  jour: [' jours', ' jour'],
  mois: [' mois'],
  an: [' ans', ' an'],
  heure: [' heures', ' heure'],
  point: [' points', ' point'],
  unité: [''],
  classe: [' classe'],
}
/** Toutes les écritures admises d'une mesure. */
export function ecrireMots(m: Mesure): string[] {
  if (m.unite === 'classe') {
    const n = m.valeur
    const suffixes = n === 1 ? ['re', ' re'] : ['e', ' e', 'ème', ' ème']
    const rang = { 1: 'première', 2: 'deuxième', 3: 'troisième', 4: 'quatrième', 5: 'cinquième' }[n]
    return [...(rang ? [`${rang} classe`] : []), ...suffixes.map((s) => `${n}${s} classe`)]
  }
  const echelle = m.unite === 'centime' ? 100 : m.unite === 'millionième' ? 10_000 : 1
  const [entiere, reste] = [Math.floor(m.valeur / echelle), m.valeur % echelle]
  const groupes = String(entiere).replace(/\B(?=(\d{3})+$)/g, ' ')
  const fractions: string[] = []
  if (reste) {
    const plein = String(reste).padStart(String(echelle).length - 1, '0')
    // « 13,50 » et « 13,5 » se valent.
    for (let f = plein; f; f = f.endsWith('0') ? f.slice(0, -1) : '') fractions.push(`,${f}`)
  }
  const nombres = reste ? fractions.flatMap((f) => [groupes + f, entiere + f]) : [groupes, String(entiere)]
  if (!reste && entiere > 0 && entiere < 1_000_000) {
    const l = ecrireLettres(entiere)
    nombres.push(l, l.replace(/(?<=^|et )un$/, 'une').replace(/\bun$/, 'une'))
  }
  return nombres.flatMap((x) => NOMS_UNITES[m.unite].map((u) => x + u))
}
