import type { FindingCategory, FindingStatus } from '@bugdeloi/core/findings'
/**
 * Types partagés serveur/navigateur pour les compteurs publics (/, /api/snapshot.json, /api/stream).
 * Aucun nombre ici : tout est calculé par `lib/server/queries.ts`.
 */
import type { LevelCounts } from './levels.ts'
import type { WorkBoard } from './work.ts'

export interface CodeProgress {
  /** LEGITEXT du code. */
  id: string
  short: string
  title: string
  /** Vrai si au moins une version d'article de ce code est en base. */
  ingested: boolean
  /** Versions d'articles ingérées (toutes dates, tous états). */
  versions: number
  /** Articles en vigueur à la date de projection du code (`articleInForce()`). */
  inForce: number
  /** Répartition des articles en vigueur par niveau de preuve (sans statut = N0). */
  byLevel: LevelCounts
  /** Articles en vigueur au niveau N2 ou plus (★ compris). */
  atLeastN2: number
}

export interface PublicEvent {
  id: number
  ts: string
  type: string
  actor: string
  subject: string | null
  summary: string | null
  /** Titre éditorial concret et chiffré pour le journal en direct. */
  headline: string
  /** Explication factuelle en français courant, dérivée du payload réel. */
  detail: string
}

export interface JournalEntry {
  id: number
  type: string
  /** Nombre total d'événements dans ce groupe (peut dépasser `events.length`, plafonné). */
  total?: number
  /** Horodatage du plus ancien événement du groupe (ISO). */
  earliestTs?: string
  events: { id: number; ts: string; headline: string; detail: string }[]
}

export interface ReferenceExample {
  id: string
  num: string | null
  codeTitle: string
  versionDate: string | null
  textHtml: string
  legifranceUrl: string
  sourceUrl: string
  title: string
  description: string
  tests: number
  replayDate: string
}

export interface RunInfo {
  id: number
  kind: string
  subject: string
  status: string
  startedAt: string
  finishedAt: string | null
}

export interface PipelineStats {
  articlesChecked: number
  linksTotal: number
  lastSweepAt: string | null
  lastSweepId: number | null
  detectors: Record<string, string>
}

export interface SuiteInfo {
  folder: string
  subject: string
  status: string
  tests: number
  passed: number
  failed: number
  durationMs: number | null
  catalaVersion: string | null
  imageDigest: string | null
  finishedAt: string | null
}

export interface FindingPreview {
  id: string
  type: string
  category: FindingCategory
  typeLabel: string
  status: string
  claim: string
  detector: string
  articleId: string | null
  articleCode: string | null
  articleNum: string | null
  excerpt: { before: string; marked: string; after: string } | null
  reproductionSource: string | null
  reproductionVerdict: string | null
  statusLabel: string
  /** Force de l'indice (« Indice fort », …), si le certificat la consigne. */
  signalLabel: string | null
  removalReason: string | null
}

export interface FindingCounts {
  anomalies: number
  renvois: number
  byStage: Record<FindingCategory, Record<FindingStatus, number>>
  removed: Record<FindingCategory, number>
  /** Constats actifs (ni retirés ni écartés) par type, comptés par la même requête. */
  byType: Record<string, number>
}

export interface Snapshot {
  generatedAt: string
  /** Vrai si la base contient les données fictives de `scripts/seed-dev.ts`. */
  fictional: boolean
  codes: CodeProgress[]
  findings: FindingCounts
  replications: { passed: number; total: number; last: RunInfo | null }
  coverage: { sources: number; cited: number; matched: number }
  events: PublicEvent[]
  journal: JournalEntry[]
  referenceExample: ReferenceExample | null
  pipeline: PipelineStats
  suites: SuiteInfo[]
  /** Le tableau du travail : une ligne par étape, quatre colonnes (voir `lib/work.ts`). */
  work: WorkBoard
  activitySeries: { day: string; count: number }[]
  reproducedPreview: FindingPreview[]
}
