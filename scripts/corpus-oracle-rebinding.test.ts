import { expect, test } from 'bun:test'
import type { OracleCase } from '../packages/core/src/oracles.ts'
import { checkOracleRebinding, type OracleMigration } from './corpus-oracle-rebinding.ts'

const migration: OracleMigration = {
  from: { interface: 'Exemple@v1', module: 'ModuleA' },
  to: { interface: 'Exemple@v2', module: 'ModuleA' },
}
const prior: OracleCase = {
  id: 'cas-independant',
  interface: 'Exemple@v1',
  module: 'ModuleA',
  author: { handle: 'alice', family: 'openai', role: 'oracle' },
  source: {
    kind: 'brochure_officielle',
    ref: 'Référence primaire',
    retrieved: '2026-12-15',
    legal_units: ['LEGIARTI000000000001@2026-01-01'],
  },
  blind_to: ['corpus/article_a.catala_fr'],
  inputs: { a: true },
  expected: { resultat: 4 },
}
const current = { ...prior, interface: 'Exemple@v2' }

test('seul un cas préexistant issu du scope effectivement migré peut être rebranché', () => {
  expect(checkOracleRebinding([prior], [current], [migration])).toEqual([])
  const other = { ...prior, id: 'autre-cas', module: 'ModuleB' }
  expect(checkOracleRebinding([prior, other], [current, other], [migration])).toEqual([])
  expect(
    checkOracleRebinding([prior, other], [current, { ...other, interface: 'Exemple@v2' }], [migration]),
  ).toContain('cas autre-cas retouché hors d’un rebranchement de scope effectivement migré et non ambigu')
  expect(checkOracleRebinding([prior], [current], [])).toHaveLength(1)
  expect(checkOracleRebinding([prior], [current], [migration, migration])).toHaveLength(1)
})

test('un autre attendu, une provenance modifiée ou un nouveau cas exigent une revue N3 distincte', () => {
  for (const after of [
    { ...current, expected: { resultat: 3 } },
    { ...current, author: { ...prior.author, role: 'synthétique' } },
    { ...current, source: { ...prior.source, ref: 'Autre source' } },
    { ...current, blind_to: [] },
  ]) {
    expect(checkOracleRebinding([prior], [after], [migration])[0]).toContain('provenance, source et attendus')
  }
  expect(checkOracleRebinding([prior], [], [migration])).toContain('cas cas-independant supprimé')
  expect(checkOracleRebinding([prior], [current, { ...current, id: 'nouveau' }], [migration])[0]).toContain(
    'PR N3 indépendante',
  )
})

test('une entrée ancienne reste identique ; un nouveau fait concret n’est pas déduit sans preuve formelle', () => {
  expect(
    checkOracleRebinding([prior], [{ ...current, inputs: { a: true, inconnu: null } }], [migration]),
  ).toEqual([])
  const alteredInputs: OracleCase['inputs'][] = [{ a: false }, { a: 'Présent' }, { a: true, b: false }, {}]
  for (const inputs of alteredInputs) {
    expect(checkOracleRebinding([prior], [{ ...current, inputs }], [migration])[0]).toContain(
      'faits non préservés',
    )
  }
})
