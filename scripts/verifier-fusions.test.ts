import { expect, test } from 'bun:test'
import { ecarts, type Statut, type Tentative, viseLaPr } from './verifier-fusions.ts'

const fusion = '2026-12-26T17:36:46Z'
type Job = Tentative['jobs'][number]
const c = (name: string, job: Partial<Job> = {}, o: Partial<Tentative> = {}): Tentative => ({
  workflow: `.github/workflows/${name}.yml`,
  event: 'pull_request',
  pourLaPr: true,
  debut: '2026-12-26T17:25:00Z',
  jobs: [
    { name: 'autre', conclusion: 'success', completed_at: '2026-12-26T17:29:00Z' },
    { name, conclusion: 'success', completed_at: '2026-12-26T17:30:00Z', ...job },
  ],
  ...o,
})
const garde: Statut = {
  context: 'coderabbit-gate',
  state: 'success',
  created_at: '2026-12-26T17:31:00Z',
  auteur: 'github-actions[bot]',
}
const avec = (...t: Tentative[]) => ecarts(fusion, [...t, c('corpus-check')], [garde])

test('une fusion régulière ne signale rien', () => {
  expect(avec(c('verify'))).toEqual([])
})

test('#1584 : contrôles finis après la fusion, absents, annulés, sautés, homonymes', () => {
  expect(avec(c('verify', { completed_at: '2026-12-26T17:39:16Z' }))).toEqual(['verify : non terminé'])
  expect(avec(c('verify', { conclusion: null, completed_at: null }))).toEqual(['verify : non terminé'])
  for (const conclusion of ['cancelled', 'skipped', 'failure', 'neutral', 'timed_out'])
    expect(avec(c('verify', { conclusion }))).toEqual([`verify : ${conclusion}`])
  expect(avec()).toEqual(['verify : absent'])
  expect(ecarts(fusion, [], [])).toHaveLength(3)
  for (const o of [{ workflow: '.github/workflows/autre.yml' }, { event: 'push' }, { pourLaPr: false }]) {
    expect(avec(c('verify', {}, o))).toEqual(['verify : absent'])
    // Un homonyme en échec ne masque pas non plus le vrai succès.
    expect(
      avec(c('verify'), c('verify', { conclusion: 'failure' }, { ...o, debut: '2026-12-26T17:35:00Z' })),
    ).toEqual([])
  }
})

test('la garde : dernier état avant la fusion, posé par GitHub Actions', () => {
  const g = (...s: Statut[]) => ecarts(fusion, [c('verify'), c('corpus-check')], s)
  expect(g({ ...garde, auteur: 'theonaciri' })).toEqual(['coderabbit-gate : absente'])
  expect(g(garde, { ...garde, state: 'pending', created_at: '2026-12-26T17:35:00Z' })).toEqual([
    'coderabbit-gate : pending',
  ])
})

test('relecture de #1594 : une relance créée avant la fusion annule un ancien succès, même sans contrôle final', () => {
  const debut = '2026-12-26T17:35:00Z'
  // En file : aucun contrôle n'existe encore.
  expect(avec(c('verify'), c('verify', {}, { debut, jobs: [] }))).toEqual(['verify : non terminé'])
  // Les premiers jobs tournent, l'agrégateur « verify » n'est pas créé.
  const partielle = [{ name: 'autre', conclusion: 'success', completed_at: '2026-12-26T17:36:00Z' }]
  expect(avec(c('verify'), c('verify', {}, { debut, jobs: partielle }))).toEqual(['verify : non terminé'])
  expect(avec(c('verify'), c('verify', { conclusion: 'failure' }, { debut }))).toEqual(['verify : failure'])
  // Finie depuis, mais après la fusion : elle ne pouvait pas être connue.
  expect(avec(c('verify'), c('verify', { completed_at: '2026-12-26T17:40:00Z' }, { debut }))).toEqual([
    'verify : non terminé',
  ])
  // Créée après la fusion, elle ne dit rien sur elle.
  expect(avec(c('verify'), c('verify', {}, { debut: '2026-12-26T17:50:00Z', jobs: [] }))).toEqual([])
  // Même départ : les deux doivent avoir réussi.
  expect(avec(c('verify'), c('verify', { conclusion: 'failure' }))).toEqual(['verify : failure'])
})

test('relecture de #1594 : une provenance inconnue est un écart, pas un homonyme', () => {
  const inconnu = ['verify : provenance inconnue']
  expect(ecarts(fusion, [c('verify'), c('corpus-check')], [garde], ['verify'])).toEqual(inconnu)
  expect(avec(c('verify'), c('verify', {}, { pourLaPr: null }))).toEqual(inconnu)
})

test('une exécution est rattachée à sa PR, ou déclarée douteuse', () => {
  const pr = { number: 7, branche: 'x' }
  expect(viseLaPr({ pull_requests: [{ number: 7 }], head_branch: 'x' }, pr, 1)).toBe(true)
  expect(viseLaPr({ pull_requests: [{ number: 8 }], head_branch: 'x' }, pr, 1)).toBe(false)
  expect(viseLaPr({ pull_requests: [], head_branch: 'x' }, pr, 0)).toBe(true)
  expect(viseLaPr({ pull_requests: [], head_branch: 'x' }, pr, 1)).toBeNull()
  expect(viseLaPr({ pull_requests: [], head_branch: 'y' }, pr, 0)).toBeNull()
})
