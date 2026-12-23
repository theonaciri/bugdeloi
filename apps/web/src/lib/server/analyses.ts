import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { CODES } from '@bugdeloi/core'
import { ETIQUETTE_EFFET } from '@bugdeloi/core/fiche'

export type AnalysisCategory =
  'calculable' | 'mixte' | 'non_chiffre' | 'hors_perimetre' | 'a_relire' | 'autre'

export const ANALYSIS_CATEGORIES: readonly AnalysisCategory[] = [
  'calculable',
  'mixte',
  'non_chiffre',
  'hors_perimetre',
  'a_relire',
  'autre',
] as const

export const ANALYSIS_CATEGORY_LABEL: Record<AnalysisCategory, string> = {
  calculable: 'Calculable',
  mixte: 'Mixte',
  non_chiffre: 'Règle non chiffrée',
  hors_perimetre: 'Hors périmètre, relu',
  a_relire: 'Exclusion à relire',
  autre: 'À préciser',
}

export type CodeKey = keyof typeof CODES

export interface AnalysisEntry {
  id: string
  title: string
  codeKey: CodeKey | null
  interfaceName: string | null
  category: AnalysisCategory
  file: string
}

export interface AnalysesSummary {
  total: number
  byCategory: Record<AnalysisCategory, number>
  items: AnalysisEntry[]
}

/** `LEGIARTI….md` est la v1 d'une fiche ; `LEGIARTI….vN.md` est une nouvelle version (AGENTS.md §6). */
const FILE_RE = /^(LEGIARTI\d{12})(?:\.v(\d+))?\.md$/

/** Une fiche par article : la version la plus récente, triée par identifiant. */
export function latestAnalysisFilenames(
  filenames: string[],
): { id: string; filename: string; version: number }[] {
  const latest = new Map<string, { id: string; filename: string; version: number }>()
  for (const filename of filenames) {
    const match = FILE_RE.exec(filename)
    const id = match?.[1]
    if (!id) continue
    const version = match[2] ? Number(match[2]) : 1
    const current = latest.get(id)
    if (!current || version > current.version) latest.set(id, { id, filename, version })
  }
  return [...latest.values()].sort((a, b) => a.id.localeCompare(b.id))
}

function resolveAnalysesDir(): string | null {
  const candidates = [
    resolve(process.cwd(), 'corpus/analyses'),
    resolve(process.cwd(), '../../corpus/analyses'),
  ]
  for (const dir of candidates) {
    if (existsSync(dir)) return dir
  }
  return null
}

function detectCodeKey(title: string): CodeKey | null {
  const lower = title.toLowerCase()
  if (lower.includes('code général des impôts') || lower.includes('code general des impots')) return 'CGI'
  if (lower.includes('sécurité sociale') || lower.includes('securite sociale')) return 'CSS'
  if (
    lower.includes('construction et de l’habitation') ||
    lower.includes("construction et de l'habitation")
  ) {
    return 'CCH'
  }
  if (lower.includes('code du travail')) return 'CT'
  if (lower.includes('action sociale et des familles')) return 'CASF'
  if (lower.includes('code de la route')) return 'CR'
  if (lower.includes('code de la consommation')) return 'CCONS'
  if (lower.includes('code monétaire et financier') || lower.includes('code monetaire et financier'))
    return 'CMF'
  return null
}

export function classifyAnalysis(content: string): AnalysisCategory {
  const after = content.split(/^##\s+Classement[^\n]*\n/im)[1]
  const section = (after !== undefined ? (after.split(/^##\s+/m)[0] ?? '') : content).toLowerCase()
  const plain = section.replace(/[*`]+/g, '')
  const hasCalc = section
    .split(/\r?\n\s*\r?\n|\r?\n(?=\s*(?:[-*+]|\d+[.)])\s+)/)
    .some((segment) => /(?<!\bnon[\s-]+)\bcalculable\b/.test(segment.replace(/[*`]+/g, '')))
  const hasApp = /\bentr[ée]es?\s+d['’]appr[ée]ciation\b|\bappr[ée]ciation_[\p{L}\p{N}_]+/u.test(plain)
  const hasHors = /hors[_\s-]p[ée]rim[èe]tre/.test(section)
  if (!hasCalc && !hasApp && ETIQUETTE_EFFET.test(section)) return 'non_chiffre'
  const matches = [hasCalc, hasApp, hasHors].filter(Boolean).length
  if (matches > 1) return 'mixte'
  if (hasCalc) return 'calculable'
  // Une seule lecture ne suffit pas à exclure un article : sans la ligne du serveur, l'exclusion reste à relire.
  if (hasHors) return /^Exclusion relue par \S/m.test(content) ? 'hors_perimetre' : 'a_relire'
  if (hasApp) return 'mixte'
  return 'autre'
}

let cachedSummary: AnalysesSummary | null = null

/** Les fiches d'analyse fusionnées (`corpus/analyses/LEGIARTI*.md`), triées par identifiant. */
export function readAnalysisFiles(): { id: string; file: string; content: string }[] {
  const dir = resolveAnalysesDir()
  if (!dir) return []
  return latestAnalysisFilenames(readdirSync(dir)).map(({ id, filename }) => ({
    id,
    file: `corpus/analyses/${filename}`,
    content: readFileSync(join(dir, filename), 'utf8'),
  }))
}

/**
 * Charge et catégorise les fiches d'analyse (`corpus/analyses/LEGIARTI*.md`).
 * Mis en cache en mémoire pour la durée du processus (les fichiers sont figés par release).
 */
export function getAnalysesSummary(): AnalysesSummary {
  if (cachedSummary) return cachedSummary

  const byCategory: Record<AnalysisCategory, number> = {
    calculable: 0,
    mixte: 0,
    non_chiffre: 0,
    hors_perimetre: 0,
    a_relire: 0,
    autre: 0,
  }
  const items: AnalysisEntry[] = []

  const dir = resolveAnalysesDir()
  if (dir) {
    for (const { id, filename } of latestAnalysisFilenames(readdirSync(dir))) {
      const content = readFileSync(join(dir, filename), 'utf8')
      const headingMatch = /^#\s+(.+)$/m.exec(content)
      const title = headingMatch?.[1]?.trim() ?? id
      const ifaceSection = content.split(/##\s+Interface/i)[1]?.split(/^##\s+/m)[0] ?? ''
      const ifaceMatch = /`(\p{Lu}[\p{L}\p{N}_]*@v\d+)`/u.exec(ifaceSection)
      const category = classifyAnalysis(content)
      byCategory[category] += 1
      items.push({
        id,
        title,
        codeKey: detectCodeKey(title),
        interfaceName: ifaceMatch?.[1] ?? null,
        category,
        file: `corpus/analyses/${filename}`,
      })
    }
  }

  cachedSummary = { total: items.length, byCategory, items }
  return cachedSummary
}

/** Articles classés hors périmètre par une seule lecture, dans leur fiche la plus récente. */
export function exclusionsNonRelues(): AnalysisEntry[] {
  return getAnalysesSummary().items.filter((a) => a.category === 'a_relire')
}
