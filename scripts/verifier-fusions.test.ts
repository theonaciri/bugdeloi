import { expect, test } from 'bun:test'
import { type Controle, ecarts, type Statut } from './verifier-fusions.ts'

const fusion = '2026-12-26T17:36:46Z'
const c = (name: string, o: Partial<Controle> = {}): Controle => ({
  name,
  app: 'github-actions',
  status: 'completed',
  conclusion: 'success',
  completed_at: '2026-12-26T17:30:00Z',
  ...o,
})
const garde: Statut = {
  context: 'coderabbit-gate',
  state: 'success',
  created_at: '2026-12-26T17:31:00Z',
  auteur: 'github-actions[bot]',
}

test('une fusion régulière ne signale rien', () => {
  expect(ecarts(fusion, [c('verify'), c('corpus-check')], [garde])).toEqual([])
})

test('#1584 : contrôles finis après la fusion, absents, annulés, sautés, homonymes', () => {
  const verify = (o: Partial<Controle>) => ecarts(fusion, [c('verify', o), c('corpus-check')], [garde])
  expect(verify({ completed_at: '2026-12-26T17:39:16Z' })).toEqual(['verify : non terminé'])
  expect(verify({ status: 'in_progress', conclusion: null, completed_at: null })).toEqual([
    'verify : non terminé',
  ])
  for (const conclusion of ['cancelled', 'skipped', 'failure', 'neutral', 'timed_out'])
    expect(verify({ conclusion })).toEqual([`verify : ${conclusion}`])
  expect(verify({ app: 'autre-programme' })).toEqual(['verify : non terminé'])
  expect(ecarts(fusion, [], [])).toHaveLength(3)
})

test('le dernier résultat avant la fusion compte : ni un succès plus ancien, ni une garde posée par un autre', () => {
  expect(
    ecarts(
      fusion,
      [
        c('verify'),
        c('verify', { conclusion: 'failure', completed_at: '2026-12-26T17:35:00Z' }),
        c('corpus-check'),
      ],
      [garde],
    ),
  ).toEqual(['verify : failure'])
  expect(ecarts(fusion, [c('verify'), c('corpus-check')], [{ ...garde, auteur: 'theonaciri' }])).toEqual([
    'coderabbit-gate : absente',
  ])
  expect(
    ecarts(
      fusion,
      [c('verify'), c('corpus-check')],
      [garde, { ...garde, state: 'pending', created_at: '2026-12-26T17:35:00Z' }],
    ),
  ).toEqual(['coderabbit-gate : pending'])
})
