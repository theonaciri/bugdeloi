/**
 * Simulation d'impact structurel d'un amendement sur les articles en vigueur (Lot 2.8).
 *
 * Lecture seule sur Postgres (`articleInForce()`), combinaison des liens LEGI (`CITATION`)
 * et d'une recherche plein texte bornée, puis classification mécanique des articles citants.
 * Tous les résultats sont des **candidats mécaniques** destinés à la relecture, jamais une
 * qualification juridique (AGENTS.md §1.4, §1.11, §4.4).
 */
import { articleInForce } from '@bugdeloi/db/predicates'
import { articleStatus, legalArticle, legalLink, legalText, legiState } from '@bugdeloi/db/schema'
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm'
import { db } from './db.ts'

export class SimulationAbortedError extends Error {
  constructor(message = 'Simulation interrompue après expiration du délai.') {
    super(message)
    this.name = 'SimulationAbortedError'
  }
}

class StepTimeoutError extends Error {
  constructor(message = 'Étape facultative interrompue après expiration de son délai.') {
    super(message)
    this.name = 'StepTimeoutError'
  }
}

export interface SimulationOptions {
  deadlineMs?: number
  signal?: AbortSignal
}

type DbExecutor = Parameters<Parameters<ReturnType<typeof db>['transaction']>[0]>[0]

export const IMPACT_ACTIONS = ['abroger', 'supprimer-subdivision', 'modifier'] as const
export type ImpactAction = (typeof IMPACT_ACTIONS)[number]

export const IMPACT_CLASSIFICATIONS = [
  'casse',
  'a_relire',
  'historique',
  'non_touche',
  'lien_sans_renvoi',
] as const
export type ImpactClassification = (typeof IMPACT_CLASSIFICATIONS)[number]

export interface ImpactCodeOption {
  id: string
  shortTitle: string
  title: string
  asOf: string | null
}

export interface ImpactQuery {
  code: string
  article: string
  action: ImpactAction
  subdivision: string
  depth: 1 | 2
}

export interface ImpactExcerpt {
  before: string
  match: string
  after: string
}

export interface ImpactCitingArticle {
  id: string
  code: string
  codeTitle: string
  num: string
  classification: ImpactClassification
  viaLink: boolean
  occurrenceCount: number
  matchedCitation: string | null
  subdivisionCited: string | null
  historicalPhrase: string | null
  excerpt: ImpactExcerpt | null
}

export interface ImpactIndirectArticle {
  id: string
  code: string
  num: string
  via: Array<{ id: string; code: string; num: string }>
}

export interface ImpactTargetArticle {
  id: string
  textId: string
  code: string
  codeTitle: string
  num: string
  dateDebut: string | null
  dateFin: string | null
  asOf: string | null
  level: string
  excerpt: string
}

export interface ImpactSummary {
  total: number
  casse: number
  a_relire: number
  historique: number
  non_touche: number
  lien_sans_renvoi: number
  indirect: number | null
  byCode: Array<{ code: string; count: number }>
}

export interface ImpactDirectLimits {
  linksTruncated: boolean
  textTruncated: boolean
  textUnavailable: boolean
}

export type ImpactResult =
  | {
      status: 'ok'
      query: ImpactQuery
      target: ImpactTargetArticle
      normalizedSubdivision: string | null
      summary: ImpactSummary
      direct: ImpactCitingArticle[]
      directLimits: ImpactDirectLimits
      directTruncated: boolean
      indirect: ImpactIndirectArticle[]
      indirectTruncated: boolean
      indirectParentsCapped: boolean
      indirectUnavailable: boolean
      textSearchUsed: boolean
      durationMs: number
    }
  | {
      status: 'not_found'
      query: ImpactQuery
      reason: 'unknown_code' | 'article_not_found' | 'missing_subdivision'
      message: string
      durationMs: number
    }
  | {
      status: 'invalid'
      query: ImpactQuery
      reason: 'invalid_action' | 'invalid_depth'
      message: string
      durationMs: number
    }
  | {
      status: 'unavailable'
      query: ImpactQuery
      message: string
      durationMs: number
    }

export type ParsedImpactQuery =
  | { status: 'empty' }
  | { status: 'ok'; query: ImpactQuery }
  | {
      status: 'invalid'
      reason: 'invalid_action' | 'invalid_depth'
      message: string
      query: ImpactQuery
    }

export interface ImpactExample {
  label: string
  description: string
  code: string
  article: string
  action: ImpactAction
  subdivision?: string
  depth?: 1 | 2
}

// Bornes de sécurité pour garantir une latence prévisible sur les pages publiques.
const MAX_LINK_CANDIDATES = 500
const MAX_TEXT_CANDIDATES = 400
const MAX_HOP2_PARENTS = 40
const MAX_HOP2_RAW_LINKS = 2000
const MAX_HOP2_RESULTS = 200
const DEFAULT_DEADLINE_MS = 5000
const SUB_STEP_CAP_MS = 2500

// ---------------------------------------------------------------------------
// Normalisation des numéros d'articles et des subdivisions (fonctions pures)
// ---------------------------------------------------------------------------

/** Normalise un numéro d'article pour comparaison exacte sans faux positifs de préfixe. */
export function normalizeArticleNum(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:articles?|art\.?)\s+/iu, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/(^|[ ])1er\b/g, '$11')
    .replace(/^([ldra])\*?\.?\s*(?=\d)/, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

const IMPACT_DEPTHS = ['1', '2'] as const

const impactQuerySchema = {
  code: (raw: string | null) => (raw ?? '').trim().slice(0, 64),
  article: (raw: string | null) => (raw ?? '').trim().slice(0, 64),
  subdivision: (raw: string | null) => (raw ?? '').trim().slice(0, 80),
  action: (raw: string | null): ImpactAction | null => {
    if (raw === null) return 'abroger'
    const trimmed = raw.trim()
    return IMPACT_ACTIONS.find((a) => a === trimmed) ?? null
  },
  depth: (raw: string | null): (1 | 2) | null => {
    if (raw === null) return 1
    const trimmed = raw.trim()
    const matched = IMPACT_DEPTHS.find((d) => d === trimmed)
    return matched ? (matched === '2' ? 2 : 1) : null
  },
} as const

export function isImpactAction(value: string | null | undefined): value is ImpactAction {
  return value === 'abroger' || value === 'supprimer-subdivision' || value === 'modifier'
}

export function parseImpactQuery(params: URLSearchParams): ParsedImpactQuery {
  const code = impactQuerySchema.code(params.get('code'))
  const article = impactQuerySchema.article(params.get('article'))
  const rawAction = params.get('action')
  const subdivision = impactQuerySchema.subdivision(params.get('subdivision'))
  const rawDepth = params.get('depth')

  if (!code && !article && rawAction === null && !subdivision && rawDepth === null) {
    return { status: 'empty' }
  }

  const parsedAction = impactQuerySchema.action(rawAction)
  if (parsedAction === null) {
    const label = (rawAction ?? '').trim().slice(0, 40)
    const fallbackDepth = impactQuerySchema.depth(rawDepth) ?? 1
    return {
      status: 'invalid',
      reason: 'invalid_action',
      message: label
        ? `L’opération « ${label} » n’est pas reconnue. Utilisez « abroger », « supprimer-subdivision » ou « modifier ».`
        : 'L’opération ne peut pas être vide. Utilisez « abroger », « supprimer-subdivision » ou « modifier ».',
      query: {
        code,
        article,
        action: 'abroger',
        subdivision,
        depth: fallbackDepth,
      },
    }
  }

  const parsedDepth = impactQuerySchema.depth(rawDepth)
  if (parsedDepth === null) {
    const label = (rawDepth ?? '').trim().slice(0, 20)
    return {
      status: 'invalid',
      reason: 'invalid_depth',
      message: label
        ? `La profondeur « ${label} » n’est pas reconnue. Utilisez 1 ou 2.`
        : 'La profondeur ne peut pas être vide. Utilisez 1 ou 2.',
      query: { code, article, action: parsedAction, subdivision, depth: 1 },
    }
  }

  if (!code && !article) {
    return { status: 'empty' }
  }

  return { status: 'ok', query: { code, article, action: parsedAction, subdivision, depth: parsedDepth } }
}

const ORDINAL_WORDS: Record<string, number> = {
  premier: 1,
  premiere: 1,
  '1er': 1,
  deuxieme: 2,
  second: 2,
  seconde: 2,
  '2e': 2,
  '2eme': 2,
  troisieme: 3,
  '3e': 3,
  '3eme': 3,
  quatrieme: 4,
  '4e': 4,
  '4eme': 4,
  cinquieme: 5,
  '5e': 5,
  '5eme': 5,
  sixieme: 6,
  '6e': 6,
  '6eme': 6,
  septieme: 7,
  '7e': 7,
  '7eme': 7,
  huitieme: 8,
  '8e': 8,
  '8eme': 8,
  neuvieme: 9,
  '9e': 9,
  '9eme': 9,
  dixieme: 10,
  '10e': 10,
  '10eme': 10,
  onzieme: 11,
  douzieme: 12,
  treizieme: 13,
  quatorzieme: 14,
  quinzieme: 15,
}

const SUBDIV_SUFFIX = '(?:bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies)'
const ROMAN_RE = /^(?:X{0,3}(?:IX|IV|V?I{1,3}|V)|X{1,3})$/

function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '')
}

export interface SubdivisionAtom {
  /** Clé canonique pour la comparaison (ex. `roman:I`, `deg:2°`, `num:5`, `let:a`, `al:3`). */
  key: string
  /** Libellé lisible pour l'affichage (ex. `I`, `2°`, `5`, `a`, `alinéa 3`). */
  label: string
}

/** Normalise un atome de subdivision (ex. « I », « 2° », « 5 », « alinéa 3 », « premier alinéa »). */
export function normalizeSubdivisionAtom(raw: string): SubdivisionAtom | null {
  const cleaned = raw
    .trim()
    .replace(/^(?:au|aux|du|des|de la|de l'|le|la|l'|à la|à l')\s+/iu, '')
    .replace(/[.,;:()]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return null

  const ascii = stripAccents(cleaned).toLowerCase()

  // « alinéa 3 » / « al. 3 »
  const alAfter = /^(?:alinea|al\.?)\s+(\d+)(?:er|e|eme)?$/i.exec(ascii)
  if (alAfter?.[1]) {
    const n = Number.parseInt(alAfter[1], 10)
    if (n > 0) return { key: `al:${n}`, label: `alinéa ${n}` }
  }

  // « 3e alinéa » / « premier alinéa » / « dernier alinéa » / « avant-dernier alinéa »
  const alBefore = /^([a-z0-9-]+)\s+(?:alinea|al\.?)$/i.exec(ascii)
  if (alBefore?.[1]) {
    const token = alBefore[1]
    if (token === 'dernier') return { key: 'al:dernier', label: 'dernier alinéa' }
    if (token === 'avant-dernier') return { key: 'al:avant-dernier', label: 'avant-dernier alinéa' }
    const fromWord = ORDINAL_WORDS[token]
    if (fromWord) return { key: `al:${fromWord}`, label: `alinéa ${fromWord}` }
    const numMatch = /^(\d+)(?:er|e|eme)?$/.exec(token)
    if (numMatch?.[1]) {
      const n = Number.parseInt(numMatch[1], 10)
      if (n > 0) return { key: `al:${n}`, label: `alinéa ${n}` }
    }
  }

  // « 2° » ou « 2° bis »
  const deg = new RegExp(`^(\\d+)\\s*°(?:\\s+(${SUBDIV_SUFFIX}))?$`, 'i').exec(ascii)
  if (deg?.[1]) {
    const label = deg[2] ? `${deg[1]}° ${deg[2].toLowerCase()}` : `${deg[1]}°`
    return { key: `deg:${label}`, label }
  }

  // Chiffre romain (ex. « I », « II », « IV bis ») : testé sur la casse d'origine ou tout-majuscules
  const parts = cleaned.split(' ')
  const head = parts[0] ?? ''
  const tail = parts[1]?.toLowerCase()
  const validSuffix = !tail || new RegExp(`^${SUBDIV_SUFFIX}$`, 'i').test(tail)
  if (parts.length <= 2 && validSuffix) {
    const upperHead = head.toUpperCase()
    if (ROMAN_RE.test(upperHead) && (head === upperHead || upperHead.length >= 2)) {
      const label = tail ? `${upperHead} ${tail}` : upperHead
      return { key: `roman:${label}`, label }
    }
  }

  // Chiffre arabe (« 1 », « 5 », « 1 bis »)
  const arabic = new RegExp(`^(\\d+)(?:\\s+(${SUBDIV_SUFFIX}))?$`, 'i').exec(ascii)
  if (arabic?.[1]) {
    const label = arabic[2] ? `${arabic[1]} ${arabic[2].toLowerCase()}` : arabic[1]
    return { key: `num:${label}`, label }
  }

  // Lettre majuscule seule (« A », « B », « A bis »)
  const upperLet = new RegExp(`^([A-Z])(?:\\s+(${SUBDIV_SUFFIX}))?$`).exec(cleaned)
  if (upperLet?.[1]) {
    const label = upperLet[2] ? `${upperLet[1]} ${upperLet[2].toLowerCase()}` : upperLet[1]
    return { key: `up:${label}`, label }
  }

  // Lettre minuscule (« a », « b », « a bis »)
  const lowerLet = new RegExp(`^([a-z])(?:\\s+(${SUBDIV_SUFFIX}))?$`).exec(cleaned)
  if (lowerLet?.[1]) {
    const label = lowerLet[2] ? `${lowerLet[1]} ${lowerLet[2].toLowerCase()}` : lowerLet[1]
    return { key: `let:${label}`, label }
  }

  return null
}

/**
 * Parse un chemin de subdivision saisi par l'utilisateur ou extrait d'une citation.
 * Exemples : « I » → [I], « 2° du I » → [I, 2°], « I, 2° » → [I, 2°], « alinéa 3 » → [alinéa 3].
 * Retourne les atomes de la subdivision la plus englobante vers la plus précise.
 */
export function parseSubdivisionPath(raw: string): SubdivisionAtom[] {
  const trimmed = raw.trim()
  if (!trimmed) return []
  // Forme française « 2° du I » / « premier alinéa du II » → inverser pour [englobant, précis]
  if (/\s+(?:du|de la|de l')\s+/iu.test(trimmed)) {
    const segs = trimmed.split(/\s+(?:du|de la|de l')\s+/iu).reverse()
    const atoms = segs.map(normalizeSubdivisionAtom).filter((a): a is SubdivisionAtom => a !== null)
    return atoms.length === segs.length ? atoms : []
  }
  // Forme structurée « I, 2° » ou « I > 2° » ou « I / 2° »
  const segs = trimmed.split(/\s*[,>/]\s*/u).filter(Boolean)
  const atoms = segs.map(normalizeSubdivisionAtom).filter((a): a is SubdivisionAtom => a !== null)
  return atoms.length === segs.length ? atoms : []
}

export function formatSubdivisionPath(path: SubdivisionAtom[]): string {
  return path.map((a) => a.label).join(', ')
}

/**
 * Indique si une citation visant `citedPath` est touchée par la suppression de `deletedPath`.
 * Exemple : supprimer `I` touche `I`, `[I, 1]`, `[I, 2°]`, `[I, alinéa 2]`, mais pas `II`.
 * Supprimer `[I, 2°]` touche `[I, 2°]` et `[I, 2°, a]`, mais pas `[I, 1°]` ni `[II, 2°]`.
 * Si `citedPath` est vide (renvoi à l'article entier), la fonction retourne `'whole'`.
 */
export function matchSubdivisionImpact(
  citedPaths: SubdivisionAtom[][],
  deletedPath: SubdivisionAtom[],
): 'hit' | 'miss' | 'whole' {
  if (citedPaths.length === 0) return 'whole'
  if (deletedPath.length === 0) return 'whole'

  for (const cited of citedPaths) {
    if (cited.length < deletedPath.length) continue
    // Préfixe exact sans saut de niveau : [I, 2°, a] est touché par la suppression de [I, 2°],
    // mais [I, A, 2°] ne l'est pas.
    if (deletedPath.every((atom, i) => cited[i]?.key === atom.key)) {
      return 'hit'
    }
  }
  return 'miss'
}

// ---------------------------------------------------------------------------
// Extraction des citations d'articles dans un texte (sans faux positifs de préfixe)
// ---------------------------------------------------------------------------

const ADVERBS = [
  'bis',
  'ter',
  'quater',
  'quinquies',
  'sexies',
  'septies',
  'octies',
  'nonies',
  'novies',
  'decies',
  'undecies',
  'duodecies',
  'terdecies',
  'quaterdecies',
  'quindecies',
  'quinquedecies',
  'sexdecies',
  'septdecies',
  'octodecies',
  'novodecies',
  'vicies',
  'unvicies',
  'duovicies',
  'tervicies',
  'quatervicies',
  'quinvicies',
  'sexvicies',
  'septvicies',
  'octovicies',
  'novovicies',
  'tricies',
  'untricies',
  'duotricies',
  'tertricies',
  'quatertricies',
  'quintricies',
  'sextricies',
  'septtricies',
  'octotricies',
  'novotricies',
  'quadragies',
]
const ADVERB = `(?:${[...ADVERBS].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\d])(?:-\\d+)?`
const LETTERS = '(?!(?:II|III|IV|VI|VII|VIII|IX|XI|XII)(?![\\p{L}\\d]))\\p{Lu}{1,3}(?![\\p{L}\\d])'
const CGI_NUM = `\\d+(?:er)?(?:-\\d+)*(?:[ ](?:${ADVERB}|${LETTERS}))*`
const CODE_NUM = `[LRDA]\\*?\\.?[ ]?\\d+(?:-\\d+)*(?:[ ](?:${LETTERS}|${ADVERB}))?`
const ITEM = `(?:${CODE_NUM}|${CGI_NUM})`
const SEP = `(?:[ ]sauf[ ][^,;.:]{1,25})?(?:[ ]?,[ ]?|[ ]et[ ]|[ ]ou[ ]|[ ]à[ ]|[ ]ainsi[ ]que[ ])`
const ITEM_Y = new RegExp(ITEM, 'uy')
const SEP_Y = new RegExp(SEP, 'uy')
const LIST = `${ITEM}(?:${SEP}${ITEM})*`
const CITATION_RE = new RegExp(`(?<![\\p{L}\\d])([Aa]rticles?)[ ](${LIST})(?![\\p{L}\\d-])`, 'gu')

export type CodeDesignation =
  | { kind: 'self' }
  | { kind: 'code'; textId: string }
  | { kind: 'other'; via: string }
  | { kind: 'none' }

const OTHER_NORM =
  /\b(?:du|de la|de l'|des|au|aux)[ ]+(?:code|loi|ordonnance|décret|règlement|directive|traité|livre|convention)(?![\p{L}])/iu

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function matchKnownCode(rest: string, knownCodes: ReadonlyArray<ImpactCodeOption>): ImpactCodeOption | null {
  const normRest = stripAccents(rest).toLowerCase()
  for (const code of knownCodes) {
    const normTitle = stripAccents(code.title).toLowerCase()
    if (normRest.startsWith(normTitle)) return code
    if (code.shortTitle) {
      const re = new RegExp(`^${escapeRegex(code.shortTitle)}\\b`, 'u')
      if (re.test(rest)) return code
    }
  }
  return null
}

function designationAfter(
  text: string,
  end: number,
  knownCodes: ReadonlyArray<ImpactCodeOption>,
): CodeDesignation {
  const window = text.slice(end, end + 110)
  if (/^(?:[ ]?\([^)]{0,30}\))?[ ,]*(?:précité|susvisé|susmentionné|ci-dessus|ci-après)/iu.test(window)) {
    return { kind: 'other', via: 'renvoi à une désignation antérieure' }
  }
  // Incise « dans sa rédaction ... » pouvant précéder le nom du code
  const histIncise = /^(?:[ ,]*dans (?:sa|leur|la) (?:rédaction|version)[^,;.]{0,80},?)/iu.exec(window)
  const effectiveWindow = histIncise ? window.slice(histIncise[0].length) : window

  const m =
    /^(?:[ ]?\([^)]{0,30}\))?(?:,?[ ](?:[\p{L}]+[ ])?alinéas?,?|[ ]modifiée?s?)?([ ,]*)(du|de la|de l'|des|dudit|de ce|de cette)[ ]?([^;]{0,80})/u.exec(
      effectiveWindow,
    )
  if (!m) return laterDesignation(text, end, knownCodes)
  const comma = (m[1] ?? '').includes(',')
  const prep = (m[2] ?? '').toLowerCase()
  const rest = (m[3] ?? '').trim()
  const other = { kind: 'other' as const, via: `${prep} ${rest}`.slice(0, 50) }

  if (prep === 'du' && /^présent code\b/i.test(rest)) return { kind: 'self' }
  if (prep === 'du') {
    const found = matchKnownCode(rest, knownCodes)
    if (found) return { kind: 'code', textId: found.id }
    if (
      /^(même|dit|code|livre|titre|chapitre|section|règlement|traité|décret|statut|tarif)(?![\p{L}])/iu.test(
        rest,
      )
    ) {
      return other
    }
    if (/^[A-Z]{2,}\b/.test(rest)) return other
    return { kind: 'none' }
  }
  if (prep === 'dudit' || prep === 'de ce' || prep === 'de cette') return other
  return comma ? laterDesignation(text, end, knownCodes) : other
}

function laterDesignation(
  text: string,
  end: number,
  knownCodes: ReadonlyArray<ImpactCodeOption>,
): CodeDesignation {
  let window = text.slice(end, end + 160)
  const cut = window.search(/;|\.[ ][A-Z0-9]|\b[Aa]rticles?\b/u)
  if (cut >= 0) window = window.slice(0, cut)
  const m = OTHER_NORM.exec(window)
  if (!m) return { kind: 'none' }
  const slice = window.slice(m.index)
  if (/^du présent code\b/iu.test(slice)) return { kind: 'self' }
  const afterDu = /^du\s+(.+)/iu.exec(slice)
  if (afterDu?.[1]) {
    const found = matchKnownCode(afterDu[1], knownCodes)
    if (found) return { kind: 'code', textId: found.id }
  }
  return { kind: 'other', via: slice.slice(0, 50) }
}

const PARAGRAPH_LABEL =
  '(?:premier|deuxième|troisième|quatrième|cinquième|sixième|septième|huitième|neuvième|dixième|onzième|douzième|treizième|quatorzième|quinzième|second|dernier|avant-dernier|\\d+(?:er|e|ème)) alinéa'
const SUBDIV_LABEL = `(?:${PARAGRAPH_LABEL}|(?:[IVXLCDM]+|[A-Z]|\\d+°?|[a-z])(?: ${SUBDIV_SUFFIX})?)`
const SUBDIV_CONN = " (?:du |de la |de l')"
const SUBDIV_INTRO = "(?:à la |à l'|au |aux |du |des |de la |de l'|le |la |l'|son )"
const SUBDIV_BEFORE_RE = new RegExp(
  `${SUBDIV_INTRO}(?<path>${SUBDIV_LABEL}(?:(?:,| et| ou) (?:du |de la |de l'|au |aux )?${SUBDIV_LABEL})*(?:${SUBDIV_CONN}${SUBDIV_LABEL})*)${SUBDIV_CONN}$`,
  'u',
)
const SUBDIV_AFTER_RE = new RegExp(
  `^(?:,\\s*|\\s*\\()(?<path>${SUBDIV_LABEL}(?:,\\s*${SUBDIV_LABEL})*)\\)?(?=[\\s,;.)]|$)`,
  'u',
)

/**
 * Extrait les chemins de subdivisions explicitement visés juste avant ou juste après
 * une citation d'article (ex. « au 1 et au 2 du I de l'article 197 » → `[[I, 1], [I, 2]]`).
 */
export function extractCitedSubdivisions(text: string, matchStart: number, end: number): SubdivisionAtom[][] {
  const results: SubdivisionAtom[][] = []
  const prefixWindow = text.slice(Math.max(0, matchStart - 120), matchStart)
  const before = SUBDIV_BEFORE_RE.exec(prefixWindow)
  if (before?.groups?.path) {
    const rawPath = before.groups.path.trim()
    // Gère les coordinations en tête : « 1 et du 2 du I » → ['1 et du 2', 'I']
    const parts = rawPath.split(/(?<!(?:,| et| ou)) (?:du |de la |de l')/u)
    if (parts.length >= 2) {
      const parentAtoms = parts
        .slice(1)
        .reverse()
        .map(normalizeSubdivisionAtom)
        .filter((a): a is SubdivisionAtom => a !== null)
      const heads = (parts[0] ?? '').split(/\s*(?:,|et|ou)\s+(?:du |de la |de l'|au |aux )?/iu)
      for (const h of heads) {
        const atom = normalizeSubdivisionAtom(h)
        if (atom) results.push([...parentAtoms, atom])
      }
      if (results.length === 0 && parentAtoms.length > 0) results.push(parentAtoms)
    } else {
      const heads = rawPath.split(/\s*(?:,|et|ou)\s+(?:du |de la |de l'|au |aux )?/iu)
      for (const h of heads) {
        const atom = normalizeSubdivisionAtom(h)
        if (atom) results.push([atom])
      }
    }
  }

  if (results.length === 0) {
    const afterWindow = text.slice(end, end + 40)
    const after = SUBDIV_AFTER_RE.exec(afterWindow)
    if (after?.groups?.path) {
      const parsed = parseSubdivisionPath(after.groups.path)
      if (parsed.length > 0) results.push(parsed)
    }
  }

  return results
}

export interface ExtractedCitation {
  raw: string
  num: string
  start: number
  end: number
  matchStart: number
  designation: CodeDesignation
  subdivisions: SubdivisionAtom[][]
}

export function extractArticleCitations(
  text: string,
  knownCodes: ReadonlyArray<ImpactCodeOption>,
): ExtractedCitation[] {
  const out: ExtractedCitation[] = []
  for (const m of text.matchAll(CITATION_RE)) {
    const list = m[2]
    if (!list || m.index === undefined) continue
    const listStart = m.index + m[0].length - list.length
    const items: Array<{ raw: string; start: number; end: number }> = []
    let pos = 0
    while (pos < list.length) {
      ITEM_Y.lastIndex = pos
      const im = ITEM_Y.exec(list)
      if (!im) break
      items.push({ raw: im[0], start: listStart + pos, end: listStart + pos + im[0].length })
      pos += im[0].length
      SEP_Y.lastIndex = pos
      const sm = SEP_Y.exec(list)
      if (!sm) break
      pos += sm[0].length
    }
    const designation = designationAfter(text, m.index + m[0].length, knownCodes)
    for (const it of items) {
      const subdivisions = items.length === 1 ? extractCitedSubdivisions(text, m.index, it.end) : []
      out.push({
        raw: it.raw,
        num: normalizeArticleNum(it.raw),
        start: it.start,
        end: it.end,
        matchStart: m.index,
        designation,
        subdivisions,
      })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Détection de contexte historique (sans confondre avec « version en vigueur »)
// ---------------------------------------------------------------------------

const HISTORICAL_PATTERNS: RegExp[] = [
  /\b(?:dans|selon|sous)\s+(?:sa|leur|la|cette)\s+(?:rédaction|version)\s+(?:antérieure|initiale|issue|résultant|applicable\s+(?:avant|jusqu'au|au\s+\d|antérieurement)|en\s+vigueur\s+(?:avant|jusqu'au|antérieurement|au\s+\d|à\s+la\s+date\s+du\s+\d))[^.;]{0,55}/iu,
  /\brédaction\s+(?:antérieure|initiale|issue|résultant)\b[^.;]{0,55}/iu,
  /\bversion\s+antérieure\b[^.;]{0,55}/iu,
  /\ben\s+vigueur\s+(?:avant|jusqu'au|antérieurement|au\s+\d{1,2}(?:er)?\s+[a-zéû]+\s+\d{4}|à\s+la\s+date\s+du\s+\d)[^.;]{0,45}/iu,
  /\b(?:avant|jusqu'à)\s+(?:son|leur|l')\s?abrogation\b[^.;]{0,40}/iu,
  /\bdispositions?\s+transitoires?\b/iu,
  /(?<![\p{L}])à\s+titre\s+transitoire\b/iu,
  /\b(?:ancien|anciens|ancienne|anciennes|anciennement)\s+(?:article|articles|rédaction)\b[^.;]{0,40}/iu,
  /\btelles?\s+(?:qu'elles?\s+)?(?:résultait|résultaient|ressortaient|étaient\s+rédigées?)\b[^.;]{0,45}/iu,
]

const OTHER_ARTICLE_RE = /(?<![\p{L}\d])[Aa]rticles?\s+/gu

const BASE_COORD_CODE_NAMES = [
  'présent code',
  'CGI',
  'CSS',
  'CCH',
  'CT',
  'CASF',
  'CR',
  'CCONS',
  'CMF',
  'code général des impôts',
  'code de la sécurité sociale',
  "code de la construction et de l'habitation",
  'code du travail',
  "code de l'action sociale et des familles",
  'code de la route',
  'code civil',
  'code de procédure civile',
  'code de commerce',
  'code pénal',
  'code de procédure pénale',
  'code monétaire et financier',
  'code général des collectivités territoriales',
  'code rural et de la pêche maritime',
  "code de l'environnement",
  'code de la santé publique',
  "code de l'éducation",
  'code de la consommation',
  'code des assurances',
]

function escapeCodeNamePattern(name: string): string {
  return name
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/['’]/g, "['’]")
    .replace(/\s+/g, '\\s+')
}

function buildCoordSegmentRegex(knownCodes?: ReadonlyArray<ImpactCodeOption>): RegExp {
  const names = new Set<string>(BASE_COORD_CODE_NAMES)
  if (knownCodes) {
    for (const c of knownCodes) {
      if (c.title.trim()) names.add(c.title.trim())
      if (c.shortTitle.trim()) names.add(c.shortTitle.trim())
    }
  }
  const codeAlternatives = [...names]
    .sort((a, b) => b.length - a.length)
    .map(escapeCodeNamePattern)
    .join('|')
  return new RegExp(
    `^(?:[LRDA]\\*?\\.?\\s*)?\\d+(?:er)?(?:-\\d+)*(?:\\s+(?:bis|ter|quater|quinquies|sexies|septies|octies|nonies|novies|decies|undecies|duodecies|terdecies|quaterdecies|quindecies|sexdecies|septdecies|octodecies|novodecies|vicies|[A-Z]{1,3}))*(?:\\s+du\\s+(?:${codeAlternatives}))?\\s*(?:,|\\s+(?:et|ou|ainsi\\s+que)\\s+)(?:(?:de|à|au|aux|des|du|par|selon|pour|dans|conformément\\s+à|en\\s+application\\s+de|en\\s+vertu\\s+de|visés?\\s+à|mentionnés?\\s+à)\\s+)*(?:l['’]|les?\\s+|la\\s+)?$`,
    'iu',
  )
}

const DEFAULT_COORD_SEGMENT_RE = buildCoordSegmentRegex()
const coordRegexCache = new WeakMap<ReadonlyArray<ImpactCodeOption>, RegExp>()

function coordSegmentRegexFor(knownCodes?: ReadonlyArray<ImpactCodeOption>): RegExp {
  if (!knownCodes || knownCodes.length === 0) return DEFAULT_COORD_SEGMENT_RE
  let cached = coordRegexCache.get(knownCodes)
  if (!cached) {
    cached = buildCoordSegmentRegex(knownCodes)
    coordRegexCache.set(knownCodes, cached)
  }
  return cached
}

const ARTICLE_PREFIX_DOT_RE = /(?:^|[\s'’(-])(?:[LRDA]\*?|LO)$/iu
const ABBREV_NUM_DOT_RE = /(?:^|[\s'’(-])(?:art|al|n°)$/iu
const ABBREV_FREE_DOT_RE = /(?:^|[\s'’(-])cf$/iu
const ETC_DOT_RE = /(?:^|[\s'’(-])etc$/iu
const AFTER_PREFIX_DIGIT_RE = /^\s*\d/
const AFTER_ART_REF_RE = /^\s*(?:[LRDA]\*?\.?\s*)?\d/iu
const AFTER_LOWER_RE = /^\s*\p{Ll}/u

function lastSentenceStop(text: string): number {
  let stop = text.lastIndexOf(';')
  let idx = text.lastIndexOf('. ')
  while (idx >= 0) {
    const before = text.slice(Math.max(0, idx - 12), idx)
    const after = text.slice(idx + 2, idx + 16)
    const isArticlePrefix = ARTICLE_PREFIX_DOT_RE.test(before) && AFTER_PREFIX_DIGIT_RE.test(after)
    const isAbbrevRef = ABBREV_NUM_DOT_RE.test(before) && AFTER_ART_REF_RE.test(after)
    const isFreeAbbrev = ABBREV_FREE_DOT_RE.test(before)
    const isMidSentenceEtc = ETC_DOT_RE.test(before) && AFTER_LOWER_RE.test(after)
    if (!isArticlePrefix && !isAbbrevRef && !isFreeAbbrev && !isMidSentenceEtc) {
      if (idx > stop) stop = idx
      break
    }
    idx = text.lastIndexOf('. ', idx - 1)
  }
  return stop
}

/**
 * Vérifie si la citation située en `[start, end]` relève d'un renvoi historique
 * (rédaction antérieure, dispositions transitoires, version en vigueur avant une date).
 * Ne classe JAMAIS « dans sa version en vigueur » ou « dans sa rédaction en vigueur » (sans date passée)
 * comme historique, et délimite le contexte au renvoi courant pour éviter qu'un renvoi voisin ne déborde.
 */
export function isHistoricalContext(
  text: string,
  start: number,
  end: number,
  knownCodes?: ReadonlyArray<ImpactCodeOption>,
): { historical: boolean; phrase: string | null } {
  // Restreint la fenêtre à la phrase / proposition courante autour de la citation.
  const leftBound = Math.max(0, start - 150)
  const rightBound = Math.min(text.length, end + 150)
  const leftText = text.slice(leftBound, start)
  const rightText = text.slice(end, rightBound)

  const lastStop = lastSentenceStop(leftText)
  let clauseLeft = lastStop >= 0 ? leftText.slice(lastStop + 1) : leftText

  // Si un autre renvoi d'article précède dans la même phrase, distinguer :
  // - des renvois purement coordonnés sans proposition intermédiaire (ex. « À titre transitoire,
  //   les dispositions de l'article 197 et de l'article 200 restent applicables ») → conserver l'introduction ;
  // - toute autre formulation (proposition verbale ou qualification propre) → couper avant le renvoi courant.
  const prevArticles = [...clauseLeft.matchAll(OTHER_ARTICLE_RE)]
  const lastPrev = prevArticles.at(-1)
  if (lastPrev?.index !== undefined) {
    const coordRe = coordSegmentRegexFor(knownCodes)
    let allCoordinated = true
    for (let i = 0; i < prevArticles.length; i++) {
      const cur = prevArticles[i]
      if (cur?.index === undefined) {
        allCoordinated = false
        break
      }
      const segStart = cur.index + cur[0].length
      const segEnd =
        i + 1 < prevArticles.length ? (prevArticles[i + 1]?.index ?? clauseLeft.length) : clauseLeft.length
      if (!coordRe.test(clauseLeft.slice(segStart, segEnd))) {
        allCoordinated = false
        break
      }
    }

    if (allCoordinated) {
      clauseLeft = clauseLeft.slice(0, prevArticles[0]?.index ?? 0)
    } else {
      const afterPrev = clauseLeft.slice(lastPrev.index + lastPrev[0].length)
      let lastSepEnd = -1
      for (const sm of afterPrev.matchAll(/(?:,|\s+(?:et|ou)\s+)/giu)) {
        if (sm.index !== undefined) lastSepEnd = sm.index + sm[0].length
      }
      clauseLeft = lastSepEnd >= 0 ? afterPrev.slice(lastSepEnd) : ''
    }
  }

  // Arrête le contexte droit avant un autre renvoi d'article voisin dans la même phrase.
  const nextStop = rightText.search(/;|\.\s+[A-ZÉÈÊÀÂÎÔÙ]|(?<![\p{L}\d])[Aa]rticles?\s+/u)
  const clauseRight = nextStop >= 0 ? rightText.slice(0, nextStop) : rightText
  const clause = `${clauseLeft}${text.slice(start, end)}${clauseRight}`

  for (const re of HISTORICAL_PATTERNS) {
    const m = re.exec(clause)
    if (m?.[0]) {
      return { historical: true, phrase: m[0].trim() }
    }
  }
  return { historical: false, phrase: null }
}

export function buildExcerpt(text: string, start: number, end: number, radius = 120): ImpactExcerpt {
  const from = Math.max(0, start - radius)
  const to = Math.min(text.length, end + radius)
  let before = text.slice(from, start)
  let after = text.slice(end, to)
  if (from > 0) {
    const sp = before.indexOf(' ')
    before = `…${sp >= 0 && sp < 25 ? before.slice(sp + 1) : before}`
  }
  if (to < text.length) {
    const sp = after.lastIndexOf(' ')
    after = `${sp > after.length - 25 && sp > 0 ? after.slice(0, sp) : after}…`
  }
  return {
    before,
    match: text.slice(start, end),
    after,
  }
}

// ---------------------------------------------------------------------------
// Classification mécanique d'un article citant (fonction pure testable)
// ---------------------------------------------------------------------------

export interface ClassifyParams {
  citer: {
    id: string
    textId: string
    code: string
    codeTitle: string
    num: string
    contentText: string
    viaLink: boolean
  }
  target: {
    textId: string
    normalizedNum: string
  }
  action: ImpactAction
  deletedSubdivision: SubdivisionAtom[]
  knownCodes: ReadonlyArray<ImpactCodeOption>
}

export function classifyCitingArticle(params: ClassifyParams): ImpactCitingArticle | null {
  const { citer, target, action, deletedSubdivision, knownCodes } = params
  const sameCode = citer.textId === target.textId
  const citations = extractArticleCitations(citer.contentText, knownCodes).filter((c) => {
    if (c.num !== target.normalizedNum) return false
    if (c.designation.kind === 'other') return false
    if (c.designation.kind === 'code') return c.designation.textId === target.textId
    if (c.designation.kind === 'self') return sameCode
    // designation.kind === 'none' : implicite dans le même code, ou confirmé par un lien LEGI inter-codes
    return sameCode || citer.viaLink
  })

  if (citations.length === 0) {
    if (!citer.viaLink) return null
    return {
      id: citer.id,
      code: citer.code,
      codeTitle: citer.codeTitle,
      num: citer.num,
      classification: 'lien_sans_renvoi',
      viaLink: true,
      occurrenceCount: 0,
      matchedCitation: null,
      subdivisionCited: null,
      historicalPhrase: null,
      excerpt: citer.contentText
        ? {
            before: '',
            match: '',
            after: citer.contentText.slice(0, 220) + (citer.contentText.length > 220 ? '…' : ''),
          }
        : null,
    }
  }

  type AnalyzedOcc = {
    cit: ExtractedCitation
    historical: boolean
    historicalPhrase: string | null
    subdivMatch: 'hit' | 'miss' | 'whole'
  }

  const analyzed: AnalyzedOcc[] = citations.map((cit) => {
    const hist = isHistoricalContext(citer.contentText, cit.matchStart, cit.end, knownCodes)
    const subdivMatch =
      action === 'supprimer-subdivision'
        ? matchSubdivisionImpact(cit.subdivisions, deletedSubdivision)
        : 'hit'
    return {
      cit,
      historical: hist.historical,
      historicalPhrase: hist.phrase,
      subdivMatch,
    }
  })

  const first = analyzed[0]
  if (!first) return null
  let classification: ImpactClassification
  let primary: AnalyzedOcc

  if (action === 'abroger') {
    const active = analyzed.find((o) => !o.historical)
    if (active) {
      classification = 'casse'
      primary = active
    } else {
      classification = 'historique'
      primary = first
    }
  } else if (action === 'modifier') {
    const active = analyzed.find((o) => !o.historical)
    if (active) {
      classification = 'a_relire'
      primary = active
    } else {
      classification = 'historique'
      primary = first
    }
  } else {
    // action === 'supprimer-subdivision'
    const activeHit = analyzed.find((o) => !o.historical && o.subdivMatch === 'hit')
    const activeWhole = analyzed.find((o) => !o.historical && o.subdivMatch === 'whole')
    const activeMiss = analyzed.find((o) => !o.historical && o.subdivMatch === 'miss')
    const histRelevant = analyzed.find((o) => o.historical && o.subdivMatch !== 'miss')

    if (activeHit) {
      classification = 'casse'
      primary = activeHit
    } else if (activeWhole) {
      classification = 'a_relire'
      primary = activeWhole
    } else if (histRelevant) {
      classification = 'historique'
      primary = histRelevant
    } else if (activeMiss) {
      classification = 'non_touche'
      primary = activeMiss
    } else {
      classification = 'non_touche'
      primary = first
    }
  }

  const subdivLabel =
    primary.cit.subdivisions.length > 0
      ? primary.cit.subdivisions.map(formatSubdivisionPath).join(' ; ')
      : null

  return {
    id: citer.id,
    code: citer.code,
    codeTitle: citer.codeTitle,
    num: citer.num,
    classification,
    viaLink: citer.viaLink,
    occurrenceCount: citations.length,
    matchedCitation: citer.contentText.slice(primary.cit.matchStart, primary.cit.end),
    subdivisionCited: subdivLabel,
    historicalPhrase: primary.historicalPhrase,
    excerpt: buildExcerpt(citer.contentText, primary.cit.matchStart, primary.cit.end),
  }
}

// ---------------------------------------------------------------------------
// Requêtes Postgres en lecture seule (Drizzle + articleInForce)
// ---------------------------------------------------------------------------

let cachedCodes: { expiresAt: number; rows: ImpactCodeOption[] } | undefined

/** Liste dynamique des codes présents en base (`legal_text` + `legi_state`). Aucun code en dur. */
export async function listImpactCodes(): Promise<ImpactCodeOption[]> {
  if (cachedCodes && Date.now() < cachedCodes.expiresAt) return cachedCodes.rows
  const rows = await db()
    .select({
      id: legalText.id,
      shortTitle: legalText.shortTitle,
      title: legalText.title,
      asOf: legiState.asOf,
    })
    .from(legalText)
    .leftJoin(legiState, eq(legiState.textId, legalText.id))
    .orderBy(asc(legalText.shortTitle), asc(legalText.title))

  const mapped: ImpactCodeOption[] = rows.map((r) => ({
    id: r.id,
    shortTitle: r.shortTitle ?? r.title,
    title: r.title,
    asOf: r.asOf ?? null,
  }))
  cachedCodes = { expiresAt: Date.now() + 60_000, rows: mapped }
  return mapped
}

/** Génère des variantes de numéro plausibles pour l'index `(text_id, num)` avant normalisation exacte. */
function candidateDbNums(raw: string): string[] {
  const cleaned = raw.trim().replace(/^(?:articles?|art\.?)\s+/iu, '')
  const norm = normalizeArticleNum(cleaned)
  const set = new Set<string>([cleaned, cleaned.toUpperCase(), norm, norm.toUpperCase()])
  // Variantes préfixe L/R/D/A avec ou sans point/espace : L521-1, L. 521-1, L 521-1
  const m = /^([ldra])(\d.*)$/i.exec(norm)
  if (m?.[1] && m[2]) {
    const p = m[1].toUpperCase()
    const rest = m[2].toUpperCase()
    set.add(`${p}${rest}`)
    set.add(`${p}. ${rest}`)
    set.add(`${p} ${rest}`)
    set.add(`${p}*${rest}`)
  }
  if (norm === '1') {
    set.add('1er')
    set.add('1')
  }
  // Variantes avec adverbe minuscule + lettre majuscule (ex. « 199 undecies B », « 4 B »)
  const tokens = norm.split(' ')
  if (tokens.length > 1) {
    const mixed = tokens
      .map((t, i) =>
        i > 0 && t.length <= 3 && /^[a-z]+$/.test(t) && !ADVERBS.includes(t) ? t.toUpperCase() : t,
      )
      .join(' ')
    set.add(mixed)
  }
  return [...set].filter(Boolean)
}

/** Construit un terme de recherche plein texte compatible avec la tokenisation Postgres `french`. */
function buildTsQueryTerm(rawNum: string): string | null {
  const norm = normalizeArticleNum(rawNum)
  // Évite une recherche plein texte trop large sur un simple chiffre (1..9).
  if (/^\d$/.test(norm)) return null
  // Pour L521-1 → Postgres tokenise « L. 521-1 » en « 521 » + « -1 » (car « L » est stopword français).
  const codeNum = /^[ldra](\d.*)$/i.exec(norm)
  if (codeNum?.[1]) return `article ${codeNum[1]}`
  return `article ${norm}`
}

function remainingBudgetMs(deadlineAt: number, signal?: AbortSignal, capMs?: number): number {
  if (signal?.aborted) throw new SimulationAbortedError()
  const rem = Math.floor(deadlineAt - Date.now())
  if (rem <= 0) throw new SimulationAbortedError()
  return capMs !== undefined ? Math.min(rem, capMs) : rem
}

/**
 * Exécute une lecture dans une transaction en lecture seule bornée par `SET LOCAL statement_timeout`
 * et interrompue dès l'expiration de l'échéance d'étape (`capMs`), de l'échéance globale ou de `signal`
 * (y compris pendant l'attente d'une connexion dans le pool).
 */
async function withDeadline<T>(
  deadlineAt: number,
  signal: AbortSignal | undefined,
  fn: (tx: DbExecutor) => Promise<T>,
  capMs?: number,
): Promise<T> {
  const now = Date.now()
  if (signal?.aborted || now >= deadlineAt) throw new SimulationAbortedError()
  const stepDeadlineAt = capMs !== undefined ? Math.min(deadlineAt, now + capMs) : deadlineAt
  const isStepCapped = capMs !== undefined && stepDeadlineAt < deadlineAt
  const initialRem = Math.floor(stepDeadlineAt - now)
  if (initialRem <= 0) {
    throw isStepCapped ? new StepTimeoutError() : new SimulationAbortedError()
  }

  let onAbort: (() => void) | undefined
  const abortPromise = signal
    ? new Promise<never>((_, reject) => {
        if (signal.aborted) {
          reject(new SimulationAbortedError())
          return
        }
        onAbort = () => reject(new SimulationAbortedError())
        signal.addEventListener('abort', onAbort, { once: true })
      })
    : null

  let stepTimer: ReturnType<typeof setTimeout> | undefined
  const stepTimeoutPromise = new Promise<never>((_, reject) => {
    stepTimer = setTimeout(() => {
      reject(isStepCapped ? new StepTimeoutError() : new SimulationAbortedError())
    }, initialRem)
  })

  const work = db().transaction(async (tx) => {
    const remGlobal = Math.floor(deadlineAt - Date.now())
    if (signal?.aborted || remGlobal <= 0) throw new SimulationAbortedError()
    const remStep = Math.floor(stepDeadlineAt - Date.now())
    if (remStep <= 0) throw isStepCapped ? new StepTimeoutError() : new SimulationAbortedError()
    const timeoutMs = Math.max(50, Math.min(initialRem, remStep))
    await tx.execute(sql.raw('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY'))
    await tx.execute(sql.raw(`SET LOCAL statement_timeout = ${timeoutMs}`))
    return fn(tx)
  })

  const racers: Array<Promise<T>> = [work, stepTimeoutPromise]
  if (abortPromise) racers.push(abortPromise)

  try {
    return await Promise.race(racers)
  } finally {
    if (stepTimer) clearTimeout(stepTimer)
    if (signal && onAbort) signal.removeEventListener('abort', onAbort)
    // Absorbe un rejet tardif de `work` si un délai ou `abortPromise` a gagné la course.
    void work.catch(() => {})
  }
}

async function readProjectionFingerprint(tx: DbExecutor): Promise<string> {
  const rows = await tx
    .select({
      textId: legiState.textId,
      asOf: legiState.asOf,
      archiveSha256: legiState.archiveSha256,
    })
    .from(legiState)
    .orderBy(asc(legiState.textId))
  return rows.map((r) => `${r.textId}:${r.asOf}:${r.archiveSha256}`).join('|')
}

async function resolveTargetArticle(tx: DbExecutor, code: ImpactCodeOption, rawArticle: string) {
  const targetNorm = normalizeArticleNum(rawArticle)
  if (!targetNorm) return null
  const candidates = candidateDbNums(rawArticle)

  const fastRows = await tx
    .select({
      id: legalArticle.id,
      textId: legalArticle.textId,
      num: legalArticle.num,
      dateDebut: legalArticle.dateDebut,
      dateFin: legalArticle.dateFin,
      contentText: legalArticle.contentText,
      versionIds: legalArticle.versionIds,
      level: articleStatus.level,
      asOf: legiState.asOf,
    })
    .from(legalArticle)
    .leftJoin(articleStatus, eq(articleStatus.articleId, legalArticle.id))
    .leftJoin(legiState, eq(legiState.textId, legalArticle.textId))
    .where(and(eq(legalArticle.textId, code.id), articleInForce(), inArray(legalArticle.num, candidates)))
    .limit(20)

  const exact = fastRows.find((r) => r.num && normalizeArticleNum(r.num) === targetNorm)
  if (exact) return exact

  // Repli insensible à la casse/ponctuation dans ce code uniquement (en vigueur).
  const fallbackRows = await tx
    .select({
      id: legalArticle.id,
      textId: legalArticle.textId,
      num: legalArticle.num,
      dateDebut: legalArticle.dateDebut,
      dateFin: legalArticle.dateFin,
      contentText: legalArticle.contentText,
      versionIds: legalArticle.versionIds,
      level: articleStatus.level,
      asOf: legiState.asOf,
    })
    .from(legalArticle)
    .leftJoin(articleStatus, eq(articleStatus.articleId, legalArticle.id))
    .leftJoin(legiState, eq(legiState.textId, legalArticle.textId))
    .where(
      and(
        eq(legalArticle.textId, code.id),
        articleInForce(),
        sql`lower(replace(replace(coalesce(${legalArticle.num}, ''), '.', ''), ' ', '')) = ${targetNorm.replace(/\s+/g, '')}`,
      ),
    )
    .limit(10)

  return fallbackRows.find((r) => r.num && normalizeArticleNum(r.num) === targetNorm) ?? null
}

const CLASS_ORDER: Record<ImpactClassification, number> = {
  casse: 0,
  a_relire: 1,
  historique: 2,
  non_touche: 3,
  lien_sans_renvoi: 4,
}

function compareArticleNum(a: string, b: string): number {
  return a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' })
}

/** Exécute la simulation d'impact d'un amendement en lecture seule. */
export async function simulateAmendmentImpact(
  query: ImpactQuery,
  preloadedCodes?: ImpactCodeOption[],
  options?: SimulationOptions,
): Promise<ImpactResult> {
  const t0 = performance.now()
  const deadlineMs = options?.deadlineMs ?? DEFAULT_DEADLINE_MS
  const deadlineAt = Date.now() + deadlineMs
  const signal = options?.signal

  remainingBudgetMs(deadlineAt, signal)
  const codes = preloadedCodes ?? (await listImpactCodes())
  const codeById = new Map(codes.map((c) => [c.id, c]))

  const code = codes.find(
    (c) =>
      c.shortTitle.toLowerCase() === query.code.toLowerCase() ||
      c.id.toLowerCase() === query.code.toLowerCase(),
  )
  if (!code) {
    return {
      status: 'not_found',
      query,
      reason: 'unknown_code',
      message: `Le code « ${query.code} » ne figure pas parmi les codes suivis dans la base publique.`,
      durationMs: Math.round(performance.now() - t0),
    }
  }

  const deletedSubdivision =
    query.action === 'supprimer-subdivision' ? parseSubdivisionPath(query.subdivision) : []
  if (query.action === 'supprimer-subdivision' && deletedSubdivision.length === 0) {
    return {
      status: 'not_found',
      query,
      reason: 'missing_subdivision',
      message:
        'Indiquez une subdivision reconnue à supprimer (par exemple « I », « 5 », « 2° », « a » ou « alinéa 1 »).',
      durationMs: Math.round(performance.now() - t0),
    }
  }

  const { target, projectionBefore } = await withDeadline(deadlineAt, signal, async (tx) => {
    const [projectionBefore, target] = await Promise.all([
      readProjectionFingerprint(tx),
      resolveTargetArticle(tx, code, query.article),
    ])
    return { target, projectionBefore }
  })
  if (!target?.num) {
    return {
      status: 'not_found',
      query,
      reason: 'article_not_found',
      message: `Aucun article en vigueur portant le numéro « ${query.article} » n’a été trouvé dans le ${code.shortTitle}.`,
      durationMs: Math.round(performance.now() - t0),
    }
  }

  remainingBudgetMs(deadlineAt, signal)

  const targetVersions = Array.from(new Set([target.id, ...(target.versionIds ?? [])]))
  const targetNormNum = normalizeArticleNum(target.num)
  const tsTerm = buildTsQueryTerm(target.num)

  // Saut 1 : liens LEGI (source & cible) + complément plein texte borné, en parallèle.
  const linkQuery = async (): Promise<{
    rows: Array<{ id: string; textId: string; num: string | null; contentText: string }>
    truncated: boolean
  }> => {
    const [fromSource, fromTarget] = await Promise.all([
      withDeadline(deadlineAt, signal, (tx) =>
        tx
          .selectDistinct({ id: legalLink.articleId })
          .from(legalLink)
          .where(
            and(
              eq(legalLink.typeLien, 'CITATION'),
              eq(legalLink.sens, 'source'),
              inArray(legalLink.targetId, targetVersions),
            ),
          )
          .limit(MAX_LINK_CANDIDATES + 1),
      ),
      withDeadline(deadlineAt, signal, (tx) =>
        tx
          .selectDistinct({ id: legalLink.targetId })
          .from(legalLink)
          .where(
            and(
              eq(legalLink.typeLien, 'CITATION'),
              eq(legalLink.sens, 'cible'),
              inArray(legalLink.articleId, targetVersions),
            ),
          )
          .limit(MAX_LINK_CANDIDATES + 1),
      ),
    ])

    const sourceTruncated = fromSource.length > MAX_LINK_CANDIDATES
    const targetTruncated = fromTarget.length > MAX_LINK_CANDIDATES

    const ids = Array.from(
      new Set([
        ...fromSource.slice(0, MAX_LINK_CANDIDATES).map((r) => r.id),
        ...fromTarget
          .slice(0, MAX_LINK_CANDIDATES)
          .map((r) => r.id)
          .filter((id): id is string => Boolean(id)),
      ]),
    ).filter((id) => id !== target.id)

    if (ids.length === 0) return { rows: [], truncated: sourceTruncated || targetTruncated }

    const fetched = await withDeadline(deadlineAt, signal, (tx) =>
      tx
        .select({
          id: legalArticle.id,
          textId: legalArticle.textId,
          num: legalArticle.num,
          contentText: legalArticle.contentText,
        })
        .from(legalArticle)
        .where(and(inArray(legalArticle.id, ids), articleInForce()))
        .limit(MAX_LINK_CANDIDATES + 1),
    )

    return {
      rows: fetched.slice(0, MAX_LINK_CANDIDATES),
      truncated: sourceTruncated || targetTruncated || fetched.length > MAX_LINK_CANDIDATES,
    }
  }

  const textQuery = async (): Promise<{
    rows: Array<{ id: string; textId: string; num: string | null; contentText: string }> | null
    truncated: boolean
    unavailable: boolean
  }> => {
    if (!tsTerm) return { rows: null, truncated: false, unavailable: false }
    try {
      const fetched = await withDeadline(
        deadlineAt,
        signal,
        (tx) =>
          tx
            .select({
              id: legalArticle.id,
              textId: legalArticle.textId,
              num: legalArticle.num,
              contentText: legalArticle.contentText,
            })
            .from(legalArticle)
            .where(
              and(
                ne(legalArticle.id, target.id),
                articleInForce(),
                sql`${legalArticle.search} @@ plainto_tsquery('french', ${tsTerm})`,
              ),
            )
            .limit(MAX_TEXT_CANDIDATES + 1),
        SUB_STEP_CAP_MS,
      )
      return {
        rows: fetched.slice(0, MAX_TEXT_CANDIDATES),
        truncated: fetched.length > MAX_TEXT_CANDIDATES,
        unavailable: false,
      }
    } catch (e: unknown) {
      if (e instanceof StepTimeoutError) {
        console.error('[impact] complément plein texte expiré (délai d’étape)')
        return { rows: null, truncated: false, unavailable: true }
      }
      if (signal?.aborted || Date.now() >= deadlineAt) {
        throw e instanceof SimulationAbortedError ? e : new SimulationAbortedError()
      }
      console.error('[impact] complément plein texte indisponible', e)
      return { rows: null, truncated: false, unavailable: true }
    }
  }

  const [linkRes, textRes] = await Promise.all([linkQuery(), textQuery()])
  remainingBudgetMs(deadlineAt, signal)

  const merged = new Map<
    string,
    { id: string; textId: string; num: string; contentText: string; viaLink: boolean }
  >()
  for (const row of linkRes.rows) {
    if (!row.num) continue
    merged.set(row.id, {
      id: row.id,
      textId: row.textId,
      num: row.num,
      contentText: row.contentText,
      viaLink: true,
    })
  }
  for (const row of textRes.rows ?? []) {
    if (!row.num || merged.has(row.id)) continue
    merged.set(row.id, {
      id: row.id,
      textId: row.textId,
      num: row.num,
      contentText: row.contentText,
      viaLink: false,
    })
  }

  const direct: ImpactCitingArticle[] = []
  for (const candidate of merged.values()) {
    const citerCode = codeById.get(candidate.textId)
    if (!citerCode) continue
    const classified = classifyCitingArticle({
      citer: {
        ...candidate,
        code: citerCode.shortTitle,
        codeTitle: citerCode.title,
      },
      target: {
        textId: target.textId,
        normalizedNum: targetNormNum,
      },
      action: query.action,
      deletedSubdivision,
      knownCodes: codes,
    })
    if (classified) direct.push(classified)
  }

  direct.sort(
    (a, b) =>
      CLASS_ORDER[a.classification] - CLASS_ORDER[b.classification] ||
      a.code.localeCompare(b.code, 'fr') ||
      compareArticleNum(a.num, b.num),
  )

  // Saut 2 (liens LEGI seuls) à partir des articles directs touchés (cassé ou à relire).
  let indirect: ImpactIndirectArticle[] = []
  let indirectTruncated = false
  let indirectParentsCapped = false
  let indirectUnavailable = false

  if (query.depth === 2) {
    const impactedDirect = direct.filter(
      (d) => d.classification === 'casse' || d.classification === 'a_relire',
    )
    indirectParentsCapped = impactedDirect.length > MAX_HOP2_PARENTS
    const parents = impactedDirect.slice(0, MAX_HOP2_PARENTS)
    if (parents.length > 0) {
      remainingBudgetMs(deadlineAt, signal)
      try {
        const hop2 = await fetchHop2Indirect(
          target.id,
          new Set(direct.map((d) => d.id)),
          parents,
          codeById,
          deadlineAt,
          signal,
        )
        indirect = hop2.items
        indirectTruncated = hop2.truncated
      } catch (e: unknown) {
        if (e instanceof StepTimeoutError) {
          console.error('[impact] second saut expiré (délai d’étape)')
          indirectUnavailable = true
        } else if (signal?.aborted || Date.now() >= deadlineAt) {
          throw e instanceof SimulationAbortedError ? e : new SimulationAbortedError()
        } else {
          console.error('[impact] second saut indisponible', e)
          indirectUnavailable = true
        }
      }
    }
  }

  // Vérifie que la projection LEGI n'a pas changé entre la lecture de la cible et celle des citants.
  const projectionAfter = await withDeadline(deadlineAt, signal, readProjectionFingerprint)
  if (projectionAfter !== projectionBefore) {
    return {
      status: 'unavailable',
      query,
      message:
        'La base LEGI vient d’être actualisée pendant le calcul ; relancez la simulation pour obtenir une vue cohérente.',
      durationMs: Math.round(performance.now() - t0),
    }
  }

  const byCodeMap = new Map<string, number>()
  const summary: ImpactSummary = {
    total: direct.length,
    casse: 0,
    a_relire: 0,
    historique: 0,
    non_touche: 0,
    lien_sans_renvoi: 0,
    indirect: indirectUnavailable ? null : indirect.length,
    byCode: [],
  }
  for (const item of direct) {
    summary[item.classification]++
    byCodeMap.set(item.code, (byCodeMap.get(item.code) ?? 0) + 1)
  }
  summary.byCode = [...byCodeMap.entries()]
    .map(([c, count]) => ({ code: c, count }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code, 'fr'))

  const targetExcerpt =
    target.contentText.length > 320 ? `${target.contentText.slice(0, 320).trimEnd()}…` : target.contentText

  const directLimits: ImpactDirectLimits = {
    linksTruncated: linkRes.truncated,
    textTruncated: textRes.truncated,
    textUnavailable: textRes.unavailable,
  }

  return {
    status: 'ok',
    query,
    target: {
      id: target.id,
      textId: target.textId,
      code: code.shortTitle,
      codeTitle: code.title,
      num: target.num,
      dateDebut: target.dateDebut,
      dateFin: target.dateFin,
      asOf: target.asOf ?? code.asOf,
      level: target.level ?? 'N0',
      excerpt: targetExcerpt,
    },
    normalizedSubdivision: deletedSubdivision.length > 0 ? formatSubdivisionPath(deletedSubdivision) : null,
    summary,
    direct,
    directLimits,
    directTruncated: directLimits.linksTruncated || directLimits.textTruncated,
    indirect,
    indirectTruncated,
    indirectParentsCapped,
    indirectUnavailable,
    textSearchUsed: textRes.rows !== null,
    durationMs: Math.round(performance.now() - t0),
  }
}

async function fetchHop2Indirect(
  targetId: string,
  directIds: Set<string>,
  parents: ImpactCitingArticle[],
  codeById: Map<string, ImpactCodeOption>,
  deadlineAt: number,
  signal?: AbortSignal,
): Promise<{ items: ImpactIndirectArticle[]; truncated: boolean }> {
  const parentIds = parents.map((p) => p.id)
  const parentMeta = new Map(parents.map((p) => [p.id, { id: p.id, code: p.code, num: p.num }]))
  const hop2DeadlineAt = Math.min(deadlineAt, Date.now() + SUB_STEP_CAP_MS)
  const hop2Remaining = () => {
    const rem = Math.floor(hop2DeadlineAt - Date.now())
    if (rem <= 0) throw new StepTimeoutError()
    return rem
  }

  // Récupère les version_ids de chaque parent pour suivre les liens vers leurs versions antérieures.
  const parentRows = await withDeadline(
    deadlineAt,
    signal,
    (tx) =>
      tx
        .select({ id: legalArticle.id, versionIds: legalArticle.versionIds })
        .from(legalArticle)
        .where(inArray(legalArticle.id, parentIds)),
    hop2Remaining(),
  )

  const versionToParent = new Map<string, string>()
  const allParentVersions: string[] = []
  for (const row of parentRows) {
    const versions = Array.from(new Set([row.id, ...(row.versionIds ?? [])]))
    for (const v of versions) {
      versionToParent.set(v, row.id)
      allParentVersions.push(v)
    }
  }
  if (allParentVersions.length === 0) return { items: [], truncated: false }

  const linksCapMs = hop2Remaining()
  // Filtre `articleInForce()` avant la limite afin que les versions échues ne saturent pas le plafond.
  const [srcLinks, cibleLinks] = await Promise.all([
    withDeadline(
      deadlineAt,
      signal,
      (tx) =>
        tx
          .select({
            citerId: legalArticle.id,
            textId: legalArticle.textId,
            num: legalArticle.num,
            targetId: legalLink.targetId,
          })
          .from(legalLink)
          .innerJoin(legalArticle, eq(legalArticle.id, legalLink.articleId))
          .where(
            and(
              eq(legalLink.typeLien, 'CITATION'),
              eq(legalLink.sens, 'source'),
              inArray(legalLink.targetId, allParentVersions),
              articleInForce(),
            ),
          )
          .limit(MAX_HOP2_RAW_LINKS + 1),
      linksCapMs,
    ),
    withDeadline(
      deadlineAt,
      signal,
      (tx) =>
        tx
          .select({
            citerId: legalArticle.id,
            textId: legalArticle.textId,
            num: legalArticle.num,
            targetId: legalLink.articleId,
          })
          .from(legalLink)
          .innerJoin(legalArticle, eq(legalArticle.id, legalLink.targetId))
          .where(
            and(
              eq(legalLink.typeLien, 'CITATION'),
              eq(legalLink.sens, 'cible'),
              inArray(legalLink.articleId, allParentVersions),
              articleInForce(),
            ),
          )
          .limit(MAX_HOP2_RAW_LINKS + 1),
      linksCapMs,
    ),
  ])

  const srcCapped = srcLinks.length > MAX_HOP2_RAW_LINKS
  const cibleCapped = cibleLinks.length > MAX_HOP2_RAW_LINKS

  const viaByCiter = new Map<string, Set<string>>()
  const citerMeta = new Map<string, { textId: string; num: string }>()
  for (const link of [...srcLinks.slice(0, MAX_HOP2_RAW_LINKS), ...cibleLinks.slice(0, MAX_HOP2_RAW_LINKS)]) {
    if (!link.citerId || !link.targetId || !link.num) continue
    if (link.citerId === targetId || directIds.has(link.citerId)) continue
    const parentId = versionToParent.get(link.targetId)
    if (!parentId) continue
    const set = viaByCiter.get(link.citerId) ?? new Set<string>()
    set.add(parentId)
    viaByCiter.set(link.citerId, set)
    if (!citerMeta.has(link.citerId)) {
      citerMeta.set(link.citerId, { textId: link.textId, num: link.num })
    }
  }

  const items: ImpactIndirectArticle[] = []
  for (const [citerId, meta] of citerMeta.entries()) {
    const c = codeById.get(meta.textId)
    if (!c) continue
    const viaIds = [...(viaByCiter.get(citerId) ?? [])]
    const via = viaIds
      .map((pid) => parentMeta.get(pid))
      .filter((v): v is { id: string; code: string; num: string } => Boolean(v))
      .sort((a, b) => a.code.localeCompare(b.code, 'fr') || compareArticleNum(a.num, b.num))
    items.push({ id: citerId, code: c.shortTitle, num: meta.num, via })
  }

  items.sort((a, b) => a.code.localeCompare(b.code, 'fr') || compareArticleNum(a.num, b.num))
  const resultsCapped = items.length > MAX_HOP2_RESULTS
  return {
    items: items.slice(0, MAX_HOP2_RESULTS),
    truncated: srcCapped || cibleCapped || resultsCapped,
  }
}

/** Exemples proposés en un clic, filtrés dynamiquement selon les codes présents en base. */
export function buildImpactExamples(codes: ReadonlyArray<ImpactCodeOption>): ImpactExample[] {
  const available = new Set(codes.map((c) => c.shortTitle.toUpperCase()))
  const candidates: ImpactExample[] = [
    {
      label: 'Supprimer le I de l’article 197 du CGI',
      description:
        'Barème progressif de l’impôt sur le revenu : distingue les renvois au I des autres subdivisions.',
      code: 'CGI',
      article: '197',
      action: 'supprimer-subdivision',
      subdivision: 'I',
      depth: 1,
    },
    {
      label: 'Abroger l’article 197 du CGI',
      description: 'Impact complet d’une abrogation du barème sur les articles qui le citent (2 sauts).',
      code: 'CGI',
      article: '197',
      action: 'abroger',
      depth: 2,
    },
    {
      label: 'Abroger l’article L. 521-1 du CSS',
      description:
        'Allocations familiales : recense les articles en vigueur qui renvoient au versement de base.',
      code: 'CSS',
      article: 'L. 521-1',
      action: 'abroger',
      depth: 1,
    },
    {
      label: 'Modifier l’article 4 B du CGI',
      description: 'Domicile fiscal en France : liste tous les renvois à relire avant modification.',
      code: 'CGI',
      article: '4 B',
      action: 'modifier',
      depth: 1,
    },
  ]
  return candidates.filter((ex) => available.has(ex.code.toUpperCase()))
}

export function impactHref(params: {
  code: string
  article: string
  action: ImpactAction
  subdivision?: string
  depth?: 1 | 2
}): string {
  const q = new URLSearchParams()
  q.set('code', params.code)
  q.set('article', params.article)
  q.set('action', params.action)
  if (params.action === 'supprimer-subdivision' && params.subdivision?.trim()) {
    q.set('subdivision', params.subdivision.trim())
  }
  if (params.depth === 2) q.set('depth', '2')
  return `/impact?${q.toString()}`
}
