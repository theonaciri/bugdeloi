import { expect, test } from 'bun:test'
import { ecarts, type Pr, prDuCommit, type Statut, type Tentative, viseLaPr } from './verifier-fusions.ts'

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

test('troisième relecture de #1594 : une date illisible est un écart, jamais un succès', () => {
  const date = ['verify : date illisible']
  expect(avec(c('verify', { completed_at: 'invalid' }))).toEqual(date)
  expect(avec(c('verify'), c('verify', {}, { debut: 'invalid', jobs: [] }))).toEqual(date)
  expect(ecarts('invalid', [c('verify'), c('corpus-check')], [garde])).toEqual(['date de fusion illisible'])
  expect(
    ecarts(fusion, [c('verify'), c('corpus-check')], [garde, { ...garde, state: 'failure', created_at: '' }]),
  ).toEqual(['coderabbit-gate : date illisible'])
})

test('troisième relecture de #1594 : une relance partie après la fusion a pu être demandée avant', () => {
  expect(avec(c('verify', {}, { ambigue: true }))).toEqual(['verify : relance de date inconnue'])
})

test('une exécution est rattachée à la PR qui vivait à sa création, ou déclarée douteuse', () => {
  const repo = { full_name: 'theonaciri/bugdeloi' }
  const pr = (number: number, created_at: string, closed_at: string | null): Pr => ({
    number,
    created_at,
    closed_at,
    merged_at: closed_at,
    merge_commit_sha: `m${number}`,
    head: { sha: 'A', ref: 'x', repo },
  })
  const p7 = pr(7, '2026-12-26T17:00:00Z', '2026-12-26T17:36:46Z')
  const run = {
    pull_requests: [] as { number: number }[],
    head_repository: repo as { full_name: string } | null,
    head_branch: 'x',
    created_at: '2026-12-26T17:25:00Z',
  }
  expect(viseLaPr({ ...run, pull_requests: [{ number: 7 }] }, p7, [])).toBe(true)
  expect(viseLaPr({ ...run, pull_requests: [{ number: 8 }] }, p7, [p7])).toBe(false)
  expect(viseLaPr(run, p7, [p7])).toBe(true)
  // Relevé par OpenAI : une autre PR a porté la même branche. Sa tête actuelle ne dit rien.
  const p8 = { ...pr(8, '2026-12-26T17:10:00Z', null), head: { sha: 'B', ref: 'x', repo } }
  expect(viseLaPr(run, p7, [p7, p8])).toBeNull()
  // Fermée avant l'exécution, ou ouverte après : elle n'a pas pu la lancer.
  expect(viseLaPr(run, p7, [p7, pr(6, '2026-12-25T00:00:00Z', '2026-12-25T10:00:00Z')])).toBe(true)
  expect(viseLaPr(run, p7, [p7, pr(9, '2026-12-26T18:00:00Z', null)])).toBe(true)
  expect(viseLaPr({ ...run, head_branch: 'y' }, p7, [p7])).toBeNull()
  expect(viseLaPr(run, p7, [])).toBeNull()
  expect(viseLaPr({ ...run, created_at: 'invalid' }, p7, [p7])).toBeNull()
  // Relevés par OpenAI : même commit et même nom de branche dans un fork, dates de PR illisibles ou inversées.
  expect(viseLaPr({ ...run, head_repository: { full_name: 'other/fork' } }, p7, [p7])).toBeNull()
  expect(viseLaPr({ ...run, head_repository: null }, p7, [p7])).toBeNull()
  const orpheline = { ...p7, head: { ...p7.head, repo: null } }
  expect(viseLaPr(run, orpheline, [orpheline])).toBeNull()
  for (const faux of [
    { created_at: 'invalid' },
    { closed_at: 'invalid' },
    { closed_at: '2026-12-25T00:00:00Z' },
  ])
    expect(viseLaPr(run, p7, [{ ...p7, ...faux }])).toBeNull()
})

test('un commit de main se rattache à la PR dont il est la fusion', () => {
  const pr = { number: 7, merged_at: fusion, merge_commit_sha: 'abc' } as Pr
  expect(prDuCommit('abc', [{ ...pr, number: 6, merge_commit_sha: 'x' }, pr])?.number).toBe(7)
  expect(prDuCommit('abc', [{ ...pr, merged_at: null }])).toBeUndefined()
  expect(prDuCommit('abc', [])).toBeUndefined()
})
