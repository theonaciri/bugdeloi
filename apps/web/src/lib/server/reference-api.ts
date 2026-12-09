import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CODES, LEGIARTI_RE } from '@bugdeloi/core/legi'
import { articleStatus, legalArticle, legalText } from '@bugdeloi/db'
import { eq, inArray } from 'drizzle-orm'
import { db } from './db.ts'
import { walkCatalaFiles } from './interfaces.ts'

export type ProofLevelN2Plus = 'N2' | 'N3' | 'N4'
export type ConstantKind = 'montant' | 'taux' | 'date' | 'duree' | 'seuil' | 'constante'

export interface ExtractedConstant {
  kind: ConstantKind
  value: number | string
  unit: string
  raw: string
  citation: string | null
  line: number
}

export interface ReferenceArticle {
  legiarti: string
  code: string | null
  num: string | null
  version: {
    date_debut: string | null
    date_fin: string | null
  }
  text_sha256: string | null
  level: ProofLevelN2Plus
  file: string
  article_url: string
  constants: ExtractedConstant[]
}

export interface ArticleDbMetadata {
  id: string
  code: string | null
  num: string | null
  dateDebut: string | null
  dateFin: string | null
  textSha256: string | null
  level: ProofLevelN2Plus
}

export interface ReferenceIndexOptions {
  corpusRoot?: string
  ttlMs?: number
  now?: () => number
  forceRefresh?: boolean
  fetchMetadata?: () => Promise<ArticleDbMetadata[]>
}

const DEFAULT_TTL_MS = 5 * 60 * 1000
export const REFERENCE_LIMIT_DEFAULT = 50
export const REFERENCE_LIMIT_MAX = 200
export const REFERENCE_OFFSET_MAX = 100_000

const ARTICLE_HEADER_RE = /^#{1,6}\s+Article\s+([^|\n]+)\|(LEGIARTI\d{12})\s*$/gm
const CATALA_BLOCK_RE = /```catala\n([\s\S]*?)```/g
const DECLARATION_LINE_RE =
  /^\s*(?:entrée|résultat|interne|contexte|donnée|déclaration|champ d'application|état)\b/
const COMPARISON_RE = /(?:<=|>=|<|>)/
const CITATION_HINT_RE = /(?:CGI|CSS|CCH|LEGIARTI|[Aa]rticle|Source|interface)/
const LITERAL_RE =
  /\|(\d{4}-\d{2}-\d{2})\||(?<![\p{L}\p{N}_])(\d(?:[\d\s\u00a0]*\d)?(?:,\d+)?)\s*€|(?<![\p{L}\p{N}_])(\d(?:[\d\s\u00a0]*\d)?(?:,\d+)?)\s*%|(?<![\p{L}\p{N}_])(\d+)\s+(jour|jours|mois|an|ans|année|années)\b|(?<![\p{L}\p{N}_|.])(\d+(?:,\d+)?)(?![\p{L}\p{N}_%€])/gu

function parseFrNumber(raw: string): number {
  return Number(raw.replace(/[\s\u00a0]/g, '').replace(',', '.'))
}

function normalizeDurationUnit(unit: string): 'jour' | 'mois' | 'an' {
  if (unit.startsWith('jour')) return 'jour'
  if (unit === 'mois') return 'mois'
  return 'an'
}

function extractCitation(lines: string[], index: number): string | null {
  const window = lines.slice(Math.max(0, index - 3), index + 1)
  const comments: string[] = []
  for (let idx = window.length - 1; idx >= 0; idx--) {
    const line = window[idx] ?? ''
    const hashPos = line.indexOf('#')
    if (hashPos === -1) {
      if (comments.length > 0) break
      continue
    }
    const text = line.slice(hashPos + 1).trim()
    if (text) comments.unshift(text)
  }
  if (!comments.length) return null
  const hinted = comments.filter((c) => CITATION_HINT_RE.test(c))
  return (hinted.length ? hinted : comments).join(' ')
}

function extractConstantsFromSection(sectionText: string, baseLine: number): ExtractedConstant[] {
  const results: ExtractedConstant[] = []
  const seen = new Set<string>()
  for (const block of sectionText.matchAll(CATALA_BLOCK_RE)) {
    const blockStartLine = baseLine + sectionText.slice(0, block.index).split('\n').length
    const lines = (block[1] ?? '').split('\n')
    let inTest = false
    let prevWasTestAttr = false
    const testScopes = new Set<string>()

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? ''
      const trimmed = line.trim()
      if (/^#\[test\]/.test(trimmed)) {
        inTest = true
        prevWasTestAttr = true
        continue
      }
      const scopeMatch = /^(?:déclaration\s+)?champ d'application\s+([^\s:]+)\s*:/.exec(trimmed)
      if (scopeMatch) {
        const scopeName = scopeMatch[1] ?? ''
        if (prevWasTestAttr || scopeName.startsWith('Test')) {
          testScopes.add(scopeName)
          inTest = true
        } else {
          inTest = testScopes.has(scopeName)
        }
        prevWasTestAttr = false
        continue
      }
      if (/^déclaration\b/.test(trimmed)) {
        if (!prevWasTestAttr) inTest = false
        prevWasTestAttr = false
        continue
      }
      prevWasTestAttr = false
      if (inTest) continue

      const code = line.replace(/#.*/, '')
      if (!code.trim() || DECLARATION_LINE_RE.test(code)) continue

      const citation = extractCitation(lines, i)
      const hasComparison = COMPARISON_RE.test(code)
      for (const m of code.matchAll(LITERAL_RE)) {
        const raw = m[0]
        let kind: ConstantKind
        let value: number | string
        let unit: string
        if (m[1]) {
          kind = 'date'
          value = m[1]
          unit = 'date'
        } else if (m[2]) {
          kind = 'montant'
          value = parseFrNumber(m[2])
          unit = 'EUR'
        } else if (m[3]) {
          kind = 'taux'
          value = parseFrNumber(m[3])
          unit = '%'
        } else if (m[4] && m[5]) {
          kind = 'duree'
          value = Number(m[4])
          unit = normalizeDurationUnit(m[5])
        } else if (m[6]) {
          kind = hasComparison ? 'seuil' : 'constante'
          value = parseFrNumber(m[6])
          unit = 'nombre'
        } else {
          continue
        }
        if (typeof value === 'number' && !Number.isFinite(value)) continue
        const key = `${kind}|${value}|${unit}|${citation ?? ''}`
        if (seen.has(key)) continue
        seen.add(key)
        results.push({
          kind,
          value,
          unit,
          raw: raw.trim(),
          citation,
          line: blockStartLine + i,
        })
      }
    }
  }
  return results
}

export interface ParsedCatalaArticle {
  legiarti: string
  num: string | null
  code: string | null
  file: string
  constants: ExtractedConstant[]
}

function inferCodeFromPath(relPath: string): string | null {
  const prefix = relPath.split('/')[0]?.toUpperCase()
  return prefix && Object.hasOwn(CODES, prefix) ? prefix : null
}

/** Extrait les constantes, seuils, taux et dates de chaque article d'un fichier `.catala_fr`. */
export function parseCatalaArticleConstants(raw: string, relPath: string): ParsedCatalaArticle[] {
  const matches = [...raw.matchAll(ARTICLE_HEADER_RE)]
  if (!matches.length) return []
  const code = inferCodeFromPath(relPath)
  const articles: ParsedCatalaArticle[] = []
  for (let i = 0; i < matches.length; i++) {
    const current = matches[i]
    if (!current) continue
    const num = current[1]?.trim() || null
    const legiarti = current[2]
    if (!legiarti || !LEGIARTI_RE.test(legiarti)) continue
    const start = current.index ?? 0
    const end = matches[i + 1]?.index ?? raw.length
    const sectionText = raw.slice(start, end)
    const baseLine = raw.slice(0, start).split('\n').length
    articles.push({
      legiarti,
      num,
      code,
      file: relPath,
      constants: extractConstantsFromSection(sectionText, baseLine),
    })
  }
  return articles
}

function defaultCorpusRoot(): string | null {
  for (const dir of [resolve('corpus'), resolve('../../corpus'), resolve('../../../corpus')]) {
    if (existsSync(dir)) return dir
  }
  return null
}

async function defaultFetchMetadata(): Promise<ArticleDbMetadata[]> {
  const rows = await db()
    .select({
      id: legalArticle.id,
      num: legalArticle.num,
      dateDebut: legalArticle.dateDebut,
      dateFin: legalArticle.dateFin,
      textSha256: legalArticle.textSha256,
      level: articleStatus.level,
      code: legalText.shortTitle,
    })
    .from(articleStatus)
    .innerJoin(legalArticle, eq(legalArticle.id, articleStatus.articleId))
    .innerJoin(legalText, eq(legalText.id, legalArticle.textId))
    .where(inArray(articleStatus.level, ['N2', 'N3', 'N4']))

  return rows.map((row) => ({
    id: row.id,
    num: row.num,
    dateDebut: row.dateDebut,
    dateFin: row.dateFin,
    textSha256: row.textSha256,
    level: row.level as ProofLevelN2Plus,
    code: row.code,
  }))
}

export async function buildReferenceIndex(options: ReferenceIndexOptions = {}): Promise<{
  articles: ReferenceArticle[]
  byId: Map<string, ReferenceArticle>
  generatedAt: string
}> {
  const corpusRoot = options.corpusRoot ?? defaultCorpusRoot()
  if (!corpusRoot) {
    return { articles: [], byId: new Map(), generatedAt: new Date((options.now ?? Date.now)()).toISOString() }
  }
  const fetchMeta = options.fetchMetadata ?? defaultFetchMetadata
  const metaRows = await fetchMeta()
  const metaById = new Map(metaRows.map((row) => [row.id, row]))

  const articles: ReferenceArticle[] = []
  const byId = new Map<string, ReferenceArticle>()
  for (const relPath of walkCatalaFiles(corpusRoot).sort()) {
    const raw = readFileSync(join(corpusRoot, relPath), 'utf8')
    for (const parsed of parseCatalaArticleConstants(raw, relPath)) {
      const meta = metaById.get(parsed.legiarti)
      if (!meta) continue
      const item: ReferenceArticle = {
        legiarti: parsed.legiarti,
        code: meta.code ?? parsed.code,
        num: meta.num ?? parsed.num,
        version: {
          date_debut: meta.dateDebut,
          date_fin: meta.dateFin,
        },
        text_sha256: meta.textSha256,
        level: meta.level,
        file: parsed.file,
        article_url: `/article/${parsed.legiarti}`,
        constants: parsed.constants,
      }
      if (!byId.has(item.legiarti)) {
        byId.set(item.legiarti, item)
        articles.push(item)
      }
    }
  }
  articles.sort((a, b) => a.legiarti.localeCompare(b.legiarti, 'en'))
  return {
    articles,
    byId,
    generatedAt: new Date((options.now ?? Date.now)()).toISOString(),
  }
}

interface CachedIndex {
  expiresAt: number
  data: Awaited<ReturnType<typeof buildReferenceIndex>>
}

const g = globalThis as typeof globalThis & {
  __bugdeloiReferenceIndex?: CachedIndex
  __bugdeloiReferencePending?: Promise<Awaited<ReturnType<typeof buildReferenceIndex>>>
}

/**
 * Index en mémoire avec TTL (5 min par défaut) pour servir `/api/v1/reference` sans tâche longue
 * par requête.
 */
export async function getReferenceIndex(options: ReferenceIndexOptions = {}) {
  const custom = Boolean(options.corpusRoot || options.fetchMetadata)
  if (custom) return buildReferenceIndex(options)

  const now = (options.now ?? Date.now)()
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS
  if (!options.forceRefresh && g.__bugdeloiReferenceIndex && g.__bugdeloiReferenceIndex.expiresAt > now) {
    return g.__bugdeloiReferenceIndex.data
  }
  if (!g.__bugdeloiReferencePending) {
    g.__bugdeloiReferencePending = buildReferenceIndex(options)
      .then((data) => {
        g.__bugdeloiReferenceIndex = { data, expiresAt: (options.now ?? Date.now)() + ttlMs }
        return data
      })
      .finally(() => {
        g.__bugdeloiReferencePending = undefined
      })
  }
  return g.__bugdeloiReferencePending
}

export function clearReferenceIndexCache() {
  g.__bugdeloiReferenceIndex = undefined
  g.__bugdeloiReferencePending = undefined
}

export function isValidProofLevelFilter(value: string | null): value is ProofLevelN2Plus {
  return value === 'N2' || value === 'N3' || value === 'N4'
}

export function isValidLegiarti(value: string | null): value is string {
  return value !== null && LEGIARTI_RE.test(value)
}

export function isValidCodeFilter(value: string | null): value is keyof typeof CODES {
  return value !== null && Object.hasOwn(CODES, value)
}
