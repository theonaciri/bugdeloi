/** Outils communs de l'épreuve d'expressivité : lot, citations, schémas fermés, empreintes, écriture stable. Aucun appel à un modèle, aucun réseau. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha256Hex } from '../../packages/core/src/legi.ts'
import type { Passage } from '../../packages/noyau/norme/format.ts'
import type { Segment, Source } from '../../packages/noyau/norme/lire.ts'

export const ICI = import.meta.dir
export const RACINE = join(ICI, '../..')
export type Volet = 'connu' | 'fiscal'

export interface Renvoi {
  segment: string
  texte: string
  /** `null` : le dépôt n'a jamais résolu ce renvoi. Liste vide : la résolution a été tentée et n'a rien donné de certain. */
  cibles: { legiarti: string; sha256: string }[] | null
}
export interface ArticleLot extends Source {
  volet: Volet
  origine: string
  code: string
  num: string
  segments: Segment[]
  renvois: Renvoi[]
  reserves: string[]
}
export interface Lot {
  version: 1
  origines: { fichier: string; sha256: string; articles: number }[]
  comptes: Record<string, number>
  doublons: string[]
  reserves: string[]
  articles: ArticleLot[]
}

export class Rejet extends Error {
  constructor(readonly defauts: string[]) {
    super(defauts.join('\n'))
  }
}
export const rejeterSi = (defauts: string[]): void => {
  if (defauts.length) throw new Rejet(defauts)
}

/** JSON indenté où une liste de scalaires tient sur sa ligne si elle le peut : la forme que Biome attend, donc une empreinte qui ne bouge pas. */
export function ecrire(x: unknown, marge = 0, occupe = 0): string {
  if (!x || typeof x !== 'object') return JSON.stringify(x)
  const [bord, retrait] = [' '.repeat(marge), ' '.repeat(marge + 2)]
  if (Array.isArray(x)) {
    if (!x.length) return '[]'
    const plat = `[${x.map((e) => JSON.stringify(e)).join(', ')}]`
    if (x.every((e) => !e || typeof e !== 'object') && marge + occupe + plat.length < 109) return plat
    return `[\n${x.map((e) => retrait + ecrire(e, marge + 2)).join(',\n')}\n${bord}]`
  }
  const cles = Object.entries(x).filter(([, v]) => v !== undefined)
  if (!cles.length) return '{}'
  const lignes = cles.map(([k, v]) => {
    const tete = `${JSON.stringify(k)}: `
    return retrait + tete + ecrire(v, marge + 2, tete.length)
  })
  return `{\n${lignes.join(',\n')}\n${bord}}`
}
export const enregistrer = (chemin: string, x: unknown): void => writeFileSync(chemin, `${ecrire(x)}\n`)
export const lireJson = <T>(chemin: string): T => JSON.parse(readFileSync(chemin, 'utf8')) as T
export const empreinte = (chemin: string): string => sha256Hex(readFileSync(chemin, 'utf8'))

/** Fichiers dont le contenu décide du résultat. Leur empreinte entre dans le manifeste, puis dans le gel. */
export const OUTILLAGE = [
  'replications/expressivite/lot.json',
  'replications/expressivite/politique.json',
  'replications/expressivite/inventaire.schema.json',
  'replications/expressivite/encodage.schema.json',
  'replications/expressivite/commun.ts',
  'replications/expressivite/rapprocher.ts',
  'replications/expressivite/eprouver.ts',
  'replications/expressivite/demontrer.ts',
  'replications/expressivite/mesurer.ts',
  'packages/noyau/norme/contexte.json',
  'packages/noyau/norme/format.ts',
  'packages/noyau/norme/lire.ts',
  'packages/noyau/norme/interprete.ts',
  'packages/noyau/norme/question.ts',
  'packages/noyau/norme/nombre.ts',
  'packages/noyau/src/nombres.ts',
  'packages/core/src/fiche.ts',
  'packages/core/src/legi.ts',
  'packages/core/src/renvois.ts',
]
export const empreintesOutillage = (racine = RACINE): Record<string, string> =>
  Object.fromEntries(
    OUTILLAGE.map((f) => {
      const c = join(racine, f)
      return [f, existsSync(c) ? empreinte(c) : 'absent']
    }),
  )

// ─── Citations ──────────────────────────────────────────────────────────────────────────────────

/** Mots exacts d'un segment. `rang` désigne l'occurrence, à partir de 1 ; `null` si les mots n'y sont qu'une fois. */
export interface Citation {
  legiarti: string
  segment: string
  texte: string
  rang: number | null
}
/** Place d'une citation dans son segment, ou la raison pour laquelle elle n'en a pas. */
export function situer(lot: Pick<Lot, 'articles'>, c: Citation): Passage | string {
  const t = lot.articles
    .find((a) => a.legiarti === c.legiarti)
    ?.segments.find((s) => s.id === c.segment)?.texte
  if (t === undefined) return `${c.legiarti}/${c.segment} : segment inconnu`
  const places: number[] = []
  for (let i = t.indexOf(c.texte); i >= 0; i = t.indexOf(c.texte, i + 1)) places.push(i)
  if (!places.length) return `« ${c.texte} » : absent de ${c.legiarti}/${c.segment}`
  if (places.length > 1 && c.rang === null)
    return `« ${c.texte} » : ${places.length} fois dans ${c.legiarti}/${c.segment}, rang attendu`
  const debut = places[(c.rang ?? 1) - 1]
  if (debut === undefined) return `« ${c.texte} » : pas de rang ${c.rang} dans ${c.legiarti}/${c.segment}`
  const fin = debut + c.texte.length
  const coupe = (i: number) => /[\p{L}\p{N}]{2}/u.test(t.slice(Math.max(0, i - 1), i + 1))
  if (coupe(debut) || coupe(fin)) return `« ${c.texte} » coupe un mot de ${c.legiarti}/${c.segment}`
  return { legiarti: c.legiarti, segment: c.segment, debut, fin, texte: c.texte }
}
/** Positions des lettres et des chiffres cités. L'espace et la ponctuation ne comptent pas. */
export function lettres(passages: Passage[]): Set<string> {
  const l = new Set<string>()
  for (const p of passages)
    for (let i = 0; i < p.texte.length; i++)
      if (/[\p{L}\p{N}]/u.test(p.texte[i] ?? '')) l.add(`${p.legiarti}/${p.segment}/${p.debut + i}`)
  return l
}
export const communs = (a: Set<string>, b: Set<string>): number => {
  let n = 0
  for (const x of a) if (b.has(x)) n++
  return n
}

// ─── Schémas fermés ─────────────────────────────────────────────────────────────────────────────

/** Sous-ensemble de JSON Schema employé ici. Un mot-clé inconnu fait échouer la lecture : il ne serait pas contrôlé. */
export interface Schema {
  $defs?: Record<string, Schema>
  $ref?: string
  type?: string | string[]
  enum?: unknown[]
  pattern?: string
  minLength?: number
  minimum?: number
  minItems?: number
  properties?: Record<string, Schema>
  required?: string[]
  additionalProperties?: boolean
  items?: Schema
}
const CONNUS = new Set([
  ...['$schema', '$id', '$defs', '$ref', 'title', 'description', 'type', 'enum', 'pattern', 'minLength'],
  ...['minimum', 'minItems', 'properties', 'required', 'additionalProperties', 'items'],
])
const genre = (x: unknown): string =>
  x === null ? 'null' : Array.isArray(x) ? 'array' : Number.isInteger(x) ? 'integer' : typeof x
export function valider(x: unknown, schema: Schema, ou = '', racine = schema): string[] {
  const inconnu = Object.keys(schema).find((k) => !CONNUS.has(k))
  if (inconnu) throw new Error(`schéma : mot-clé « ${inconnu} » non contrôlé`)
  if (schema.$ref) {
    const cible = racine.$defs?.[schema.$ref.replace('#/$defs/', '')]
    if (!cible) throw new Error(`schéma : « ${schema.$ref} » introuvable`)
    return valider(x, cible, ou, racine)
  }
  const ici = ou || 'racine'
  const types = schema.type ? [schema.type].flat() : null
  if (types && !types.includes(genre(x)) && !(genre(x) === 'integer' && types.includes('number')))
    return [`${ici} : ${types.join(' ou ')} attendu`]
  if (schema.enum && !schema.enum.includes(x)) return [`${ici} : attendu ${schema.enum.join(', ')}`]
  if (typeof x === 'string') {
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(x)) return [`${ici} : « ${x} » mal formé`]
    if (x.trim().length < (schema.minLength ?? 0)) return [`${ici} : texte attendu`]
  }
  if (typeof x === 'number' && schema.minimum !== undefined && x < schema.minimum)
    return [`${ici} : ${schema.minimum} au moins`]
  if (Array.isArray(x)) {
    if (x.length < (schema.minItems ?? 0)) return [`${ici} : ${schema.minItems} élément(s) au moins`]
    return schema.items ? x.flatMap((e, i) => valider(e, schema.items as Schema, `${ou}[${i}]`, racine)) : []
  }
  if (!x || typeof x !== 'object') return []
  const [o, p] = [x as Record<string, unknown>, schema.properties ?? {}]
  return [
    ...(schema.required ?? []).filter((k) => !Object.hasOwn(o, k)).map((k) => `${ici} : « ${k} » absent`),
    ...Object.entries(o).flatMap(([k, v]) => {
      const s = Object.hasOwn(p, k) ? p[k] : undefined
      if (s) return valider(v, s, ou ? `${ou}.${k}` : k, racine)
      return schema.additionalProperties === false ? [`${ici} : champ inconnu « ${k} »`] : []
    }),
  ]
}
export const charger = (nom: string): Schema => lireJson<Schema>(join(ICI, nom))
export const doubles = (l: string[]): string[] => [...new Set(l.filter((x, i) => l.indexOf(x) !== i))]
/** Ordre des segments dans leur article, pour des identifiants et des sorties stables. */
export const comparer = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
