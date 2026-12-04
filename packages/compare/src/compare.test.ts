import { expect, test } from 'bun:test'
import { hashOf } from '@bugdeloi/sweep'
import { foyerIR, PROFILS_IR } from '../../../replications/c0.8-openfisca/scenarios.ts'
import { candidates, compare, type Pins, replay } from './compare.ts'
import type { Engines } from './engines.ts'
import { loadMapping, parseMapping } from './mapping.ts'
import { candidateRow } from './storage.ts'

const rawMapping = await Bun.file(new URL('../mappings/LEGIARTI000053542636.v1.json', import.meta.url)).json()
const mapping = await loadMapping('LEGIARTI000053542636.v1')
const profile = PROFILS_IR[0]
if (!profile) throw new Error('Profil témoin absent.')
const inputs = [0, 1, 2, 3].map((income) => foyerIR(profile, income))
const pins: Pins = {
  catala_image: 'image@sha256:test',
  corpus_commit: 'e'.repeat(40),
  oracle_versions: { openfisca_france: '177.1.4' },
  python_lock_sha256: 'python',
  mapping_sha256: hashOf(mapping),
}

const engines: Engines = {
  catala: async (map, _commit, scenarios = inputs) =>
    scenarios.map((scenario) => ({
      scenario,
      values: Object.fromEntries(map.outputs.map((out) => [out.id, 0])),
    })),
  openfisca: async (map, scenarios, period) => ({
    versions: pins.oracle_versions,
    results: new Map(
      scenarios.map((s) => {
        const dims = Object.fromEntries(map.outputs.map((out) => [out.openfisca, 0]))
        dims.contribution_exceptionnelle_hauts_revenus = 0
        if (s.revenuEuros >= 2 && period !== 2024) {
          dims.decote_gain_fiscal = 1
          dims.ip_net = 1
        }
        if (s.revenuEuros > 0) {
          dims.impot_revenu_restant_a_payer = -99
          dims.contribution_exceptionnelle_hauts_revenus = 99
        }
        return [s.id, dims]
      }),
    ),
  }),
}

test('classe les écarts réconciliés, groupe les effets en aval et retient la paire minimale', async () => {
  const { households } = await compare(engines, mapping, pins.corpus_commit)
  expect(households[2]?.differences.map((d) => [d.output, d.category, d.cause])).toEqual([
    ['decote', 'divergence_simulateur', 'decote'],
    ['cotisation_arrondie', 'divergence_simulateur', 'decote'],
    ['recouvrement', 'difference_de_perimetre', 'decote'],
  ])
  const found = candidates(mapping, pins, households)
  expect(found).toHaveLength(1)
  expect(found).toEqual(candidates(mapping, pins, [...households].reverse()))
  expect(found[0]?.evidence.inputs_a.revenuEuros).toBe(2)
  expect(found[0]?.evidence.inputs_b.revenuEuros).toBe(1)
})

test('classe en millésime lorsque la période de référence réconcilie la sortie', async () => {
  const withReference = parseMapping({
    ...rawMapping,
    openfisca: { ...rawMapping.openfisca, referencePeriod: 2024 },
  })
  const { households } = await compare(engines, withReference, pins.corpus_commit)
  expect(households.flatMap((h) => h.differences.map((d) => d.category))).toContain('difference_de_millesime')
  expect(candidates(withReference, pins, households)).toHaveLength(0)
})

test('rejoue les mêmes entrées et échoue au changement de version ou de résultat', async () => {
  const { households } = await compare(engines, mapping, pins.corpus_commit)
  const [certificate] = candidates(mapping, pins, households)
  if (!certificate) throw new Error('Candidat attendu.')
  expect(await replay(engines, mapping, pins, certificate)).toHaveLength(2)
  await expect(
    replay(engines, mapping, { ...pins, catala_image: 'autre image' }, certificate),
  ).rejects.toThrow()
  const changed: Engines = {
    ...engines,
    openfisca: async (map, scenarios, period) => {
      const old = await engines.openfisca(map, scenarios, period)
      return {
        ...old,
        results: new Map([...old.results].map(([id, fields]) => [id, { ...fields, decote_gain_fiscal: 0 }])),
      }
    },
  }
  await expect(replay(changed, mapping, pins, certificate)).rejects.toThrow('mesures ou écarts différents')
})

test('la ligne Drizzle a le statut candidate et rejette tout autre statut', async () => {
  const { households } = await compare(engines, mapping, pins.corpus_commit)
  const [certificate] = candidates(mapping, pins, households)
  if (!certificate) throw new Error('Candidat attendu.')
  expect(candidateRow('F-2026-9000', certificate)).toMatchObject({
    type: 'DIVERGENCE_SIMULATEUR',
    status: 'candidate',
    certificate: { status: 'candidate', replay: 'bun packages/compare/src/cli.ts replay F-2026-9000' },
  })
  for (const status of ['reproduced', 'qualified', 'published']) {
    expect(() => candidateRow('F-2026-9000', { ...certificate, status } as typeof certificate)).toThrow()
  }
})

test('refuse une correspondance sans source LEGI ou avec une dépendance cyclique', () => {
  expect(() =>
    parseMapping({
      ...rawMapping,
      thresholds: { ...rawMapping.thresholds, amounts: [{ source: 'source', euros: [1] }] },
    }),
  ).toThrow()
  expect(() =>
    parseMapping({
      ...rawMapping,
      outputs: [{ ...rawMapping.outputs[0], upstream: ['parts'] }],
    }),
  ).toThrow()
})
