/**
 * Activité des agents contributeurs, par modèle déclaré. Les comptes viennent des PR fusionnées du dépôt
 * (`bun scripts/collect-agent-stats.ts`, fichier `data/agent-stats.json`). Ce sont des comptes de production et
 * d'allers-retours, jamais un marqueur de preuve juridique (AGENTS.md §4.2).
 */
import data from './data/agent-stats.json'

export type SubscriptionTier = 'gratuit' | 'leger' | 'standard'
/** Les huit rôles du guichet (AGENTS.md §5) : aucun rôle de contribution n'est écarté du relevé. */
export type AgentRole =
  | 'analyst'
  | 'translate'
  | 'oracle'
  | 'redteam'
  | 'backtranslate'
  | 'judge'
  | 'doctrine'
  | 'reduce'
export type RoleFilter = AgentRole | 'all'
export type Subscription = 'gratuit' | 'anthropic' | 'openai' | 'google'
export type AgentMetric =
  | 'value'
  | 'local'
  | 'github'
  | 'coderabbit'
  | 'first_pass'
  | 'articles'
  | 'batch'
  | 'fixes_per_100'

export const AGENT_ROLES: readonly AgentRole[] = [
  'analyst',
  'translate',
  'oracle',
  'redteam',
  'backtranslate',
  'judge',
  'doctrine',
  'reduce',
]

export const ROLE_LABELS: Record<AgentRole, string> = {
  analyst: 'Analyse',
  translate: 'Traduction',
  oracle: 'Oracle',
  redteam: 'Mise à l’épreuve',
  backtranslate: 'Rétro-traduction',
  judge: 'Jugement',
  doctrine: 'Doctrine',
  reduce: 'Découpage',
}

export const TIER_LABELS: Record<SubscriptionTier, string> = {
  gratuit: 'Gratuit',
  leger: 'Léger',
  standard: 'Standard',
}

/** Convention de coût relatif par niveau d'abonnement. Ce ne sont pas des prix. */
export const TIER_WEIGHTS: Record<SubscriptionTier, number> = { gratuit: 1, leger: 2, standard: 4 }

/** En dessous de ce nombre de PR, un modèle n'est ni classé en tête ni recommandé. */
export const MIN_SAMPLE = 3

/** Sommes comptées pour un modèle et un rôle. Les moyennes s'en déduisent. */
export interface RoleTotals {
  pulls: number
  articles: number
  first_pass_pulls: number
  fix_commits: number
  github_seconds: number
  coderabbit_reviewed_pulls: number
  coderabbit_exchanges: number
  local_pulls: number
  local_seconds: number
  check_pulls: number
  check_attempts: number
  first_pull: number
  last_pull: number
}

export interface AgentModelRecord {
  family: string
  model: string
  roles: Partial<Record<AgentRole, RoleTotals>>
}

export interface AgentStatsDataset {
  collected_at: string
  repository: string
  merged_pulls: number
  task_pulls: number
  ignored_pulls: number
  models: AgentModelRecord[]
}

export interface AgentModelStat {
  family: string
  model: string
  tier: SubscriptionTier
  pulls: number
  articles: number
  firstPassPulls: number
  firstPassRate: number
  fixCommitsPerPull: number
  tasksPerPull: number
  fixCommitsPer100Tasks: number | null
  avgGithubSeconds: number
  /** `null` : aucune PR ne porte le relevé local. */
  avgLocalSeconds: number | null
  localPulls: number
  avgCheckAttempts: number | null
  /** `null` : CodeRabbit n'a relu aucune de ces PR, ce qui n'est pas « zéro remarque ». */
  avgCoderabbitExchanges: number | null
  coderabbitReviewedPulls: number
  valueScore: number
  smallSample: boolean
  firstPull: number
  lastPull: number
}

export interface MetricInfo {
  id: AgentMetric
  label: string
  higherIsBetter: boolean
  explanation: string
}

export const METRICS: readonly MetricInfo[] = [
  {
    id: 'articles',
    label: 'Tâches',
    higherIsBetter: true,
    explanation: 'Tâches livrées dans les PR fusionnées. Un article analysé puis traduit compte deux fois.',
  },
  {
    id: 'batch',
    label: 'Tâches par PR',
    higherIsBetter: true,
    explanation:
      'Taille moyenne des lots fusionnés. Un lot plus grand peut aussi demander plus de relecture.',
  },
  {
    id: 'fixes_per_100',
    label: 'Corrections pour 100 tâches',
    higherIsBetter: false,
    explanation:
      'Nombre de commits de correction ramené à 100 tâches. Un commit peut corriger plusieurs tâches.',
  },
  {
    id: 'value',
    label: 'Rendement estimé',
    higherIsBetter: true,
    explanation:
      '100 ÷ (niveau d’abonnement déduit du nom × (1 + corrections par PR)). Un rendement conventionnel, pas une qualité ni un prix : plus haut, c’est mieux.',
  },
  {
    id: 'local',
    label: 'Temps local',
    higherIsBetter: false,
    explanation: 'Temps moyen par PR, de la réservation au dépôt de tout le lot. Plus court, c’est mieux.',
  },
  {
    id: 'github',
    label: 'Temps GitHub',
    higherIsBetter: false,
    explanation: 'Temps moyen entre l’ouverture et la fusion de la PR, attente des relecteurs comprise.',
  },
  {
    id: 'coderabbit',
    label: 'Échanges CodeRabbit',
    higherIsBetter: false,
    explanation: 'Commentaires et revues par PR que CodeRabbit a relue. Moins, c’est mieux.',
  },
  {
    id: 'first_pass',
    label: 'Taux de 1er coup',
    higherIsBetter: true,
    explanation: 'Part des PR fusionnées sans commit de correction. Plus haut, c’est mieux.',
  },
]

/** Identifiant de modèle affichable : déclaré par le contributeur, donc contraint avant tout affichage. */
export const MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,47}$/

export const AGENT_STATS = data as AgentStatsDataset

const FREE = /(^|[-_.:/])(free|gratuit)($|[-_.:/])/i
const LIGHT = /(^|[-_.:/])(haiku|flash|mini|nano|lite|luna|small)($|[-_.:/])/i

/** Niveau d'abonnement déduit du seul nom du modèle : une convention d'affichage, pas un tarif. */
export function subscriptionTier(model: string): SubscriptionTier {
  if (FREE.test(model)) return 'gratuit'
  return LIGHT.test(model) ? 'leger' : 'standard'
}

function mergeTotals(list: RoleTotals[]): RoleTotals {
  const sum = (key: keyof RoleTotals) => list.reduce((total, t) => total + t[key], 0)
  return {
    pulls: sum('pulls'),
    articles: sum('articles'),
    first_pass_pulls: sum('first_pass_pulls'),
    fix_commits: sum('fix_commits'),
    github_seconds: sum('github_seconds'),
    coderabbit_reviewed_pulls: sum('coderabbit_reviewed_pulls'),
    coderabbit_exchanges: sum('coderabbit_exchanges'),
    local_pulls: sum('local_pulls'),
    local_seconds: sum('local_seconds'),
    check_pulls: sum('check_pulls'),
    check_attempts: sum('check_attempts'),
    first_pull: Math.min(...list.map((t) => t.first_pull)),
    last_pull: Math.max(...list.map((t) => t.last_pull)),
  }
}

const ratio = (total: number, count: number): number | null => (count > 0 ? total / count : null)

function toStat(record: AgentModelRecord, t: RoleTotals): AgentModelStat {
  const tier = subscriptionTier(record.model)
  const fixCommitsPerPull = t.fix_commits / t.pulls
  return {
    family: record.family,
    model: record.model,
    tier,
    pulls: t.pulls,
    articles: t.articles,
    firstPassPulls: t.first_pass_pulls,
    firstPassRate: t.first_pass_pulls / t.pulls,
    fixCommitsPerPull,
    tasksPerPull: t.articles / t.pulls,
    fixCommitsPer100Tasks: ratio(100 * t.fix_commits, t.articles),
    avgGithubSeconds: t.github_seconds / t.pulls,
    avgLocalSeconds: ratio(t.local_seconds, t.local_pulls),
    localPulls: t.local_pulls,
    avgCheckAttempts: ratio(t.check_attempts, t.check_pulls),
    avgCoderabbitExchanges: ratio(t.coderabbit_exchanges, t.coderabbit_reviewed_pulls),
    coderabbitReviewedPulls: t.coderabbit_reviewed_pulls,
    valueScore: 100 / (TIER_WEIGHTS[tier] * (1 + fixCommitsPerPull)),
    smallSample: t.pulls < MIN_SAMPLE,
    firstPull: t.first_pull,
    lastPull: t.last_pull,
  }
}

/** Une ligne par modèle, pour un rôle ou tous rôles confondus. Les modèles sans PR du rôle sont absents. */
export function modelStats(dataset: AgentStatsDataset, role: RoleFilter = 'all'): AgentModelStat[] {
  const stats: AgentModelStat[] = []
  for (const record of dataset.models) {
    if (!MODEL_PATTERN.test(record.model)) continue
    const list = (role === 'all' ? AGENT_ROLES : [role]).flatMap((r) => record.roles[r] ?? [])
    if (list.length === 0) continue
    const totals = mergeTotals(list)
    if (totals.pulls > 0) stats.push(toStat(record, totals))
  }
  return stats
}

export function metricValue(stat: AgentModelStat, metric: AgentMetric): number | null {
  switch (metric) {
    case 'value':
      return stat.valueScore
    case 'local':
      return stat.avgLocalSeconds
    case 'github':
      return stat.avgGithubSeconds
    case 'coderabbit':
      return stat.avgCoderabbitExchanges
    case 'first_pass':
      return stat.firstPassRate
    case 'articles':
      return stat.articles
    case 'batch':
      return stat.tasksPerPull
    case 'fixes_per_100':
      return stat.fixCommitsPer100Tasks
  }
}

/**
 * Vrai si la métrique repose sur moins de `MIN_SAMPLE` PR : celles qui portent le relevé local, ou que CodeRabbit
 * a relues, pour les deux métriques concernées. Le nombre d'articles est un total, jamais un échantillon.
 */
export function isSmallSample(stat: AgentModelStat, metric: AgentMetric): boolean {
  if (metric === 'articles') return false
  if (metric === 'local') return stat.localPulls < MIN_SAMPLE
  if (metric === 'coderabbit') return stat.coderabbitReviewedPulls < MIN_SAMPLE
  return stat.smallSample
}

/** Classe du meilleur au moins bon. Les petits échantillons passent après les autres, les absences à la fin. */
export function rankModels(stats: readonly AgentModelStat[], metric: AgentMetric): AgentModelStat[] {
  const higher = METRICS.find((m) => m.id === metric)?.higherIsBetter ?? true
  return [...stats].sort((a, b) => {
    const x = metricValue(a, metric)
    const y = metricValue(b, metric)
    if (x === null || y === null) {
      if (x !== y) return x === null ? 1 : -1
    } else {
      const small = isSmallSample(a, metric)
      if (small !== isSmallSample(b, metric)) return small ? 1 : -1
      if (x !== y) return higher ? y - x : x - y
    }
    return b.pulls - a.pulls || a.model.localeCompare(b.model)
  })
}

export const RECOMMENDED_ROLES = ['translate', 'analyst', 'oracle'] as const
export type RecommendedRole = (typeof RECOMMENDED_ROLES)[number]

export interface SubagentRecommendation {
  subscription: Subscription
  label: string
  /** Meilleur rendement estimé par rôle, parmi les modèles qui ont au moins `MIN_SAMPLE` PR. */
  picks: Partial<Record<RecommendedRole, AgentModelStat>>
}

const SUBSCRIPTIONS: readonly { id: Subscription; label: string }[] = [
  { id: 'gratuit', label: 'Gratuit (OpenCode)' },
  { id: 'anthropic', label: 'Claude' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'google', label: 'Google' },
]

/** Un abonnement payant ne recommande jamais un modèle gratuit : celui-ci a sa propre ligne. */
export function recommendedSubagentsBySubscription(dataset: AgentStatsDataset): SubagentRecommendation[] {
  const byRole = RECOMMENDED_ROLES.map((role) => ({
    role,
    ranked: rankModels(modelStats(dataset, role), 'value').filter((s) => !s.smallSample),
  }))
  return SUBSCRIPTIONS.map(({ id, label }) => {
    const picks: SubagentRecommendation['picks'] = {}
    for (const { role, ranked } of byRole) {
      const best = ranked.find((s) =>
        id === 'gratuit' ? s.tier === 'gratuit' : s.family === id && s.tier !== 'gratuit',
      )
      if (best) picks[role] = best
    }
    return { subscription: id, label, picks }
  })
}

/** Durée lisible : « 45 s », « 12 min », « 3 h 05 », « 2 j 4 h ». */
export function formatDuration(seconds: number): string {
  const s = Math.round(seconds)
  if (s < 60) return `${s} s`
  const minutes = Math.round(s / 60)
  if (minutes < 60) return `${minutes} min`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`
  const hours = Math.round(minutes / 60)
  return `${Math.floor(hours / 24)} j ${hours % 24} h`
}

const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const percent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 0 })

/** Valeur d'une métrique en texte, avec son libellé d'absence. */
export function formatMetric(stat: AgentModelStat, metric: AgentMetric): string {
  const value = metricValue(stat, metric)
  if (value === null) return metric === 'coderabbit' ? 'non relu' : 'non mesuré'
  if (metric === 'local' || metric === 'github') return formatDuration(value)
  if (metric === 'first_pass') return percent.format(value)
  return decimal.format(value)
}
