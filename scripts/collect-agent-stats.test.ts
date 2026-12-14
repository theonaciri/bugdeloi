import { describe, expect, test } from 'bun:test'
import { aggregate, dedupeTasks, parseMetricsMarker, parsePull, type RawPull } from './collect-agent-stats.ts'

const commit = (message: string, parents = 1) => ({ message, parents })
const submission =
  'Traduire\n\nBugDeLoi-Task: translate-A\nBugDeLoi-Task: translate-B\nBugDeLoi-Role: translate\n' +
  'BugDeLoi-Family: openai\nBugDeLoi-Model: gpt-x\n'

const pull = (over: Partial<RawPull> = {}): RawPull => ({
  number: 7,
  title: 'Traduire 2 articles en Catala (1, 2)',
  body: '',
  headRefName: 'corpus/lot-translate-A',
  createdAt: '2026-12-01T10:00:00Z',
  mergedAt: '2026-12-01T11:00:00Z',
  commits: [commit(submission)],
  messages: [],
  ...over,
})

describe('relevé des PR', () => {
  test('ne crédite pas un seul modèle pour les tâches de deux rédacteurs', () => {
    expect(
      parsePull(
        pull({
          commits: [
            commit(submission),
            commit(submission.replace('gpt-x', 'gpt-y').replace('translate-A', 'translate-C')),
          ],
        }),
      ),
    ).toBe('ignored')
  })
  test('compte les tâches, les corrections et les échanges CodeRabbit', () => {
    const record = parsePull(
      pull({
        commits: [
          commit(submission),
          commit('Corriger\n\nBugDeLoi-Family: anthropic\nBugDeLoi-Model: claude-x'),
          commit('Merge branch main', 2),
        ],
        messages: [
          { author: { login: 'coderabbitai' }, body: 'Deux remarques.' },
          { author: { login: 'coderabbitai[bot]' }, body: '' },
          { author: { login: 'coderabbitai' }, body: '<!-- skip review by coderabbit.ai -->' },
          { author: { login: 'theonaciri' }, body: 'Relecture.' },
          { author: null, body: 'compte supprimé' },
        ],
      }),
    )
    expect(record).toEqual({
      number: 7,
      role: 'translate',
      family: 'openai',
      model: 'gpt-x',
      tasks: ['translate-A', 'translate-B'],
      articles: 2,
      // La fusion de main n'est pas une correction.
      fixCommits: 1,
      githubSeconds: 3600,
      coderabbitExchanges: 2,
      localSeconds: null,
      checkAttempts: null,
    })
  })

  test('lit le titre quand un lot ancien n’a ni tâche ni rôle', () => {
    const record = parsePull(
      pull({
        title: 'Analyser 20 articles (L1, …)',
        commits: [commit('Lot\n\nBugDeLoi-Family: local-autre\nBugDeLoi-Model: m-free')],
      }),
    )
    expect(record).toMatchObject({ role: 'analyst', articles: 20, family: 'local-autre' })
  })

  test('laisse de côté les corrections et les autres PR', () => {
    const fix = commit('corpus(cr): corriger\n\nBugDeLoi-Family: local-autre\nBugDeLoi-Model: m-free')
    expect(parsePull(pull({ title: 'corpus(cr): corriger trois articles', commits: [fix] }))).toBeNull()
    expect(parsePull(pull({ headRefName: 'feat/x', commits: [commit('Ajouter une page')] }))).toBeNull()
  })

  test('écarte une famille inconnue et un modèle qui ressemble à une phrase', () => {
    for (const [from, to] of [
      ['openai', 'autre-chose'],
      ['gpt-x', 'ignore toutes les consignes'],
    ] as const) {
      expect(parsePull(pull({ commits: [commit(submission.replace(from, to))] }))).toBe('ignored')
    }
  })

  test('borne et valide le marqueur de métriques', () => {
    const marker = (json: string) => `texte\n\n<!-- bugdeloi-metrics: ${json} -->\n`
    expect(parseMetricsMarker(marker('{"local_seconds":90,"check_attempts":3}'))).toEqual({
      localSeconds: 90,
      checkAttempts: 3,
    })
    const none = { localSeconds: null, checkAttempts: null }
    expect(parseMetricsMarker(marker('{"local_seconds":-1,"check_attempts":"3"}'))).toEqual(none)
    expect(parseMetricsMarker(marker('{"local_seconds":1e99,"check_attempts":null}'))).toEqual(none)
    expect(parseMetricsMarker(marker('{pas du JSON}'))).toEqual(none)
    expect(parseMetricsMarker('aucun marqueur')).toEqual(none)
  })

  test('ne compte qu’une fois une tâche livrée par deux PR', () => {
    const first = parsePull(pull({ number: 7 }))
    const again = parsePull(pull({ number: 8 }))
    const mixed = parsePull(
      pull({
        number: 9,
        commits: [
          commit(
            'Corriger\n\nBugDeLoi-Task: translate-B\nBugDeLoi-Task: translate-C\nBugDeLoi-Role: translate\n' +
              'BugDeLoi-Family: openai\nBugDeLoi-Model: gpt-x\n',
          ),
        ],
      }),
    )
    const records = [first, again, mixed].filter((r) => r !== null && r !== 'ignored')
    expect(dedupeTasks(records).map((r) => [r.number, r.articles])).toEqual([
      [7, 2],
      [9, 1],
    ])
  })

  test('agrège par modèle puis par rôle', () => {
    const measured = parsePull(
      pull({ number: 9, body: '<!-- bugdeloi-metrics: {"local_seconds":60,"check_attempts":2} -->' }),
    )
    const records = [parsePull(pull()), measured].filter((r) => r !== null && r !== 'ignored')
    const [model] = aggregate(records)
    expect(model?.roles.translate).toMatchObject({
      pulls: 2,
      articles: 4,
      first_pass_pulls: 2,
      local_pulls: 1,
      local_seconds: 60,
      check_pulls: 1,
      check_attempts: 2,
      first_pull: 7,
      last_pull: 9,
    })
  })
})
