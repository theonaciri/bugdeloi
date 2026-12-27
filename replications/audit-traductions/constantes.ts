/** Constantes d'un code Catala absentes du texte de l'article : lecture des nombres en chiffres et en lettres. */
import { nombres } from '../../packages/core/src/fiche.ts'
import type { Ligne } from './lecture.ts'

const UNITES: Record<string, number> = {
  zéro: 0,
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
  vingt: 20,
  vingts: 20,
  trente: 30,
  quarante: 40,
  cinquante: 50,
  soixante: 60,
}
const ORDINAUX: Record<string, number> = {
  premier: 1,
  première: 1,
  second: 2,
  seconde: 2,
  deuxième: 2,
  troisième: 3,
  quatrième: 4,
  cinquième: 5,
  sixième: 6,
  septième: 7,
  huitième: 8,
  neuvième: 9,
  dixième: 10,
  douzième: 12,
  douzièmes: 12,
  quinzième: 15,
  vingtième: 20,
  trentième: 30,
  centième: 100,
}
/** Mots qui valent un nombre, ou une valeur calendaire que le texte n'écrit pas en chiffres. */
const FRACTIONS: Record<string, number[]> = {
  moitié: [0.5, 2],
  demi: [0.5, 2],
  demie: [0.5, 2],
  tiers: [1 / 3, 2 / 3, 3],
  quart: [0.25, 4],
  quarts: [0.25, 0.75, 4],
  double: [2],
  triple: [3],
  quintuple: [5],
  décuple: [10],
  semestre: [6],
  semestriel: [6],
  semestrielle: [6],
  trimestre: [3, 4],
  trimestres: [3, 4],
  trimestriel: [3],
  trimestrielle: [3],
  semaine: [7],
  semaines: [7],
  hebdomadaire: [7],
  quinzaine: [15],
  huitaine: [8],
  décade: [10],
  plusieurs: [2],
  douzaine: [12],
}

/** Nombres écrits en lettres (« quatre-vingt-dix », « deux cent mille »). */
export function nombresEnLettres(texte: string): number[] {
  const mots = texte.toLowerCase().match(/[\p{L}]+/gu) ?? []
  const lus: number[] = []
  let total = 0
  let courant = 0
  let ouvert = false
  const clore = () => {
    if (ouvert) lus.push(total + courant)
    total = 0
    courant = 0
    ouvert = false
  }
  for (const mot of mots) {
    const unite = UNITES[mot]
    if (unite !== undefined) {
      lus.push(unite)
      if (unite === 20 && courant % 100 === 4) courant += 76
      else courant += unite
      ouvert = true
    } else if (/^cents?$/.test(mot)) {
      courant = (courant || 1) * 100
      ouvert = true
    } else if (mot === 'mille') {
      total += (courant || 1) * 1000
      courant = 0
      ouvert = true
    } else if (/^millions?$/.test(mot)) {
      total = (total + (courant || 1)) * 1_000_000
      courant = 0
      ouvert = true
    } else if (mot !== 'et') clore()
  }
  clore()
  return lus
}

const ROMAINS: Record<string, number> = { I: 1, V: 5, X: 10, L: 50 }
function romain(s: string): number {
  return [...s].reduce((somme, c, i) => {
    const v = ROMAINS[c] ?? 0
    return somme + (v < (ROMAINS[s[i + 1] ?? ''] ?? 0) ? -v : v)
  }, 0)
}

const cle = (n: number) => Number(n.toPrecision(9)).toString()

const MOIS = 'janvier février mars avril mai juin juillet août septembre octobre novembre décembre'.split(' ')

/**
 * Valeurs que le texte autorise, avec les seules conversions courantes : pour cent, mois et années, semaines, millions,
 * « un cinquième », rang d'un mois nommé, et n - 1 (« quinze jours » dont le premier compte).
 */
export function valeursDuTexte(texte: string): Set<string> {
  // LEGI écrit parfois « 2, 55 mètres » : l'espace après la virgule décimale est retirée en plus.
  const base = [
    ...[...texte.matchAll(/(\d+), (\d+)/g)].map((m) => Number(`${m[1]}.${m[2]}`)),
    ...nombres(texte).map((n) => Number(n.replace(',', '.'))),
    ...nombresEnLettres(texte),
    ...[...texte.matchAll(/(?<![\p{L}\p{N}])([IVXL]+)(?![\p{L}\p{N}])/gu)].map((m) => romain(m[1] ?? '')),
  ]
  for (const mot of texte.toLowerCase().match(/[\p{L}]+/gu) ?? []) {
    base.push(...(FRACTIONS[mot] ?? []))
    const rang = ORDINAUX[mot] ?? ORDINAUX[mot.replace(/s$/, '')]
    if (rang) base.push(rang, 1 / rang)
    const mois = MOIS.indexOf(mot) + 1
    if (mois) base.push(mois)
  }
  // « 66 2/3 p. 100 », « 1/12 » : la fraction entière et ses termes.
  for (const m of texte.matchAll(/(?:(\d+)\s+)?(\d+)\/(\d+)/g))
    base.push(Number(m[1] ?? 0) + Number(m[2]) / Number(m[3]))
  const permises = new Set<string>()
  for (const v of base)
    for (const w of [
      v,
      v / 100,
      v / 1000,
      1 - v / 100,
      1 + v / 100,
      v * 12,
      v / 12,
      v * 1e6,
      v * 1e3,
      v * 7,
      v - 1,
    ])
      permises.add(cle(w))
  return permises
}

export interface Constante {
  ligne: number
  valeur: string
  code: string
}

/** Écritures de calcul sans portée juridique : majorité `2 * voix`, centimes `* 100,0`, jour et mois d'une date. */
const TECHNIQUE = [
  /(?<![\d,])2(?:,0)? \* [\p{L}(]/gu,
  /[*/] 100,0(?!\d)/g,
  /accès_(?:mois|jour) de [\p{L}\p{N}_.]+\)?\s*=\s*\d+/gu,
  /depuis_année_mois_jour de (?:\([^()]*(?:\([^()]*\)[^()]*)*\)|[\p{L}\p{N}_.]+),\s*\d+,\s*\d+/gu,
  /\[[01]; [12]; [23][^\]]*\]/g,
  // Codes internes d'un état : « Absent : 2 », « agréé_état = 3 ».
  /^.*-- Absent : \d\)?\s*$/g,
  /[ée]tat = \d/g,
]

/** Constantes des règles, hors 0, 1 et dates `|AAAA-MM-JJ|`, dont la valeur n'est pas dans le texte. */
export function constantesAbsentes(regles: Ligne[], texte: string): Constante[] {
  const permises = valeursDuTexte(texte)
  const absentes: Constante[] = []
  for (const l of regles) {
    let code = l.code.replace(/\|\d{4}-\d{2}-\d{2}\|/g, ' ')
    for (const motif of TECHNIQUE) code = code.replace(motif, ' ')
    const litteraux =
      /(?<![\p{L}\p{N}_,.])(\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)(?:,\d+)?|\d+(?:,\d+)?)(\s*%)?(?![\p{L}_])/gu
    for (const m of code.matchAll(litteraux)) {
      const n = Number((m[1] ?? '').replace(/[ \u00a0\u202f]/g, '').replace(',', '.'))
      if (n === 0 || n === 1) continue
      const valeurs = m[2] ? [n, n / 100] : [n]
      if (!valeurs.some((v) => permises.has(cle(v))))
        absentes.push({ ligne: l.n, valeur: m[0].trim(), code: l.code.trim() })
    }
  }
  return absentes
}
