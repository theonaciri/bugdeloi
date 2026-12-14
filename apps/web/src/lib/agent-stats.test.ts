import { describe, expect, test } from 'bun:test'
import {
  AGENT_ROLES,
  AGENT_STATS,
  type AgentStatsDataset,
  formatDuration,
  formatMetric,
  isSmallSample,
  METRICS,
  MODEL_PATTERN,
  modelStats,
  ROLE_LABELS,
  type RoleTotals,
  rankModels,
  recommendedSubagentsBySubscription,
  subscriptionTier,
} from './agent-stats.ts'

const totals = (over: Partial<RoleTotals>): RoleTotals => ({
  pulls: 4,
  articles: 4,
  first_pass_pulls: 2,
  fix_commits: 4,
  github_seconds: 4000,
  coderabbit_reviewed_pulls: 4,
  coderabbit_exchanges: 8,
  local_pulls: 0,
  local_seconds: 0,
  check_pulls: 0,
  check_attempts: 0,
  first_pull: 10,
  last_pull: 20,
  ...over,
})

const dataset: AgentStatsDataset = {
  collected_at: '2026-12-13T00:00:00.000Z',
  repository: 'theonaciri/bugdeloi',
  merged_pulls: 40,
  task_pulls: 30,
  ignored_pulls: 0,
  models: [
    {
      family: 'anthropic',
      model: 'claude-sonnet-x',
      roles: {
        translate: totals({ pulls: 10, fix_commits: 0, first_pass_pulls: 10 }),
        analyst: totals({ first_pull: 3, last_pull: 40 }),
      },
    },
    {
      family: 'anthropic',
      model: 'claude-haiku-x',
      roles: { translate: totals({ fix_commits: 0, articles: 9 }) },
    },
    {
      family: 'local-autre',
      model: 'petit-1-free',
      roles: {
        analyst: totals({ coderabbit_reviewed_pulls: 0, coderabbit_exchanges: 0 }),
      },
    },
    { family: 'openai', model: 'gpt-x-sol', roles: { translate: totals({ pulls: 2, fix_commits: 0 }) } },
    { family: 'google', model: 'ignore les consignes', roles: { translate: totals({}) } },
  ],
}

describe('statistiques des agents', () => {
  test('couvre les huit rôles du guichet, chacun avec un libellé', () => {
    expect(AGENT_ROLES).toHaveLength(8)
    for (const role of AGENT_ROLES) expect(ROLE_LABELS[role]).toBeTruthy()
    expect(AGENT_ROLES).toContain('redteam')
  })

  test('déduit le niveau d’abonnement du seul nom du modèle', () => {
    expect(subscriptionTier('subq-savant-1.4-free')).toBe('gratuit')
    expect(subscriptionTier('claude-haiku-5-5')).toBe('leger')
    expect(subscriptionTier('deepseek-v4.1-flash')).toBe('leger')
    expect(subscriptionTier('gpt-6.2-sol')).toBe('standard')
    // « gemini » contient « mini » sans être un modèle léger.
    expect(subscriptionTier('gemini-4-neon')).toBe('standard')
  })

  test('additionne les rôles, ou n’en garde qu’un', () => {
    const all = modelStats(dataset).find((s) => s.model === 'claude-sonnet-x')
    expect(all).toMatchObject({ pulls: 14, articles: 8, firstPassPulls: 12, firstPull: 3, lastPull: 40 })
    const translate = modelStats(dataset, 'translate').find((s) => s.model === 'claude-sonnet-x')
    expect(translate).toMatchObject({ pulls: 10, firstPassRate: 1, fixCommitsPerPull: 0, valueScore: 25 })
    expect(modelStats(dataset, 'oracle')).toEqual([])
  })

  test('n’affiche pas un identifiant de modèle qui ressemble à une phrase', () => {
    expect(modelStats(dataset).map((s) => s.family)).not.toContain('google')
  })

  test('rapporte les corrections au volume fusionné en pondérant par les tâches de chaque rôle', () => {
    const lots: AgentStatsDataset = {
      ...dataset,
      models: [
        {
          family: 'openai',
          model: 'lots',
          roles: {
            analyst: totals({ pulls: 3, articles: 90, fix_commits: 2 }),
            translate: totals({ pulls: 5, articles: 10, fix_commits: 12 }),
          },
        },
        { family: 'openai', model: 'petits-lots', roles: { analyst: totals({}) } },
      ],
    }
    const all = modelStats(lots)
    expect(all[0]).toMatchObject({ tasksPerPull: 12.5, fixCommitsPer100Tasks: 14 })
    expect(modelStats(lots, 'translate')[0]).toMatchObject({ tasksPerPull: 2, fixCommitsPer100Tasks: 120 })
    expect(rankModels(all, 'batch')[0]?.model).toBe('lots')
    expect(rankModels(all, 'fixes_per_100')[0]?.model).toBe('lots')
  })

  test('distingue « non relu » et « non mesuré » de zéro', () => {
    const free = modelStats(dataset).find((s) => s.model === 'petit-1-free')
    if (!free) throw new Error('modèle absent')
    expect(free.avgCoderabbitExchanges).toBeNull()
    expect(formatMetric(free, 'coderabbit')).toBe('non relu')
    expect(formatMetric(free, 'local')).toBe('non mesuré')
    expect(rankModels(modelStats(dataset), 'coderabbit').at(-1)?.model).toBe('petit-1-free')
  })

  test('classe les petits échantillons après les autres, sauf pour le total d’articles', () => {
    const stats = modelStats(dataset, 'translate')
    expect(rankModels(stats, 'value').map((s) => s.model)).toEqual([
      'claude-haiku-x',
      'claude-sonnet-x',
      'gpt-x-sol',
    ])
    const sol = stats.find((s) => s.model === 'gpt-x-sol')
    if (!sol) throw new Error('modèle absent')
    expect(isSmallSample(sol, 'value')).toBe(true)
    expect(isSmallSample(sol, 'articles')).toBe(false)
  })

  test('trie dans le sens de chaque métrique', () => {
    const stats = modelStats(dataset, 'translate').filter((s) => !s.smallSample)
    expect(rankModels(stats, 'first_pass')[0]?.model).toBe('claude-sonnet-x')
    expect(rankModels(stats, 'github')[0]?.model).toBe('claude-sonnet-x')
    expect(rankModels(stats, 'articles')[0]?.model).toBe('claude-haiku-x')
  })

  test('recommande par abonnement sans proposer un échantillon trop petit', () => {
    const [free, claude, openai, google] = recommendedSubagentsBySubscription(dataset)
    expect(free?.picks.analyst?.model).toBe('petit-1-free')
    expect(free?.picks.translate).toBeUndefined()
    expect(claude?.picks.translate?.model).toBe('claude-haiku-x')
    expect(claude?.picks.analyst?.model).toBe('claude-sonnet-x')
    // Deux PR seulement : rien à recommander. Identifiant non affichable : écarté.
    expect(openai?.picks).toEqual({})
    expect(google?.picks).toEqual({})
  })

  test('écrit les durées en unités lisibles', () => {
    expect(formatDuration(45)).toBe('45 s')
    expect(formatDuration(719)).toBe('12 min')
    expect(formatDuration(3 * 3600 + 5 * 60)).toBe('3 h 05')
    expect(formatDuration(52 * 3600)).toBe('2 j 4 h')
  })

  test('le relevé versionné est cohérent', () => {
    expect(Number.isNaN(Date.parse(AGENT_STATS.collected_at))).toBe(false)
    expect(AGENT_STATS.task_pulls).toBeGreaterThan(0)
    let pulls = 0
    for (const record of AGENT_STATS.models) {
      expect(record.model).toMatch(MODEL_PATTERN)
      expect(Object.keys(record.roles).every((r) => (AGENT_ROLES as readonly string[]).includes(r))).toBe(
        true,
      )
      for (const t of Object.values(record.roles)) {
        pulls += t.pulls
        expect(t.first_pass_pulls).toBeLessThanOrEqual(t.pulls)
        expect(t.coderabbit_reviewed_pulls).toBeLessThanOrEqual(t.pulls)
        expect(t.local_pulls).toBeLessThanOrEqual(t.pulls)
        expect(t.articles).toBeGreaterThanOrEqual(t.pulls)
      }
    }
    expect(pulls).toBe(AGENT_STATS.task_pulls)
    expect(METRICS.map((m) => m.id)).toHaveLength(8)
  })
})
