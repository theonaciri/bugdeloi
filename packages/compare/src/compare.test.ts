import { expect, test } from 'bun:test'
import { hashOf } from '@bugdeloi/sweep'
import { foyerIR, PROFILS_IR } from '../../../replications/c0.8-openfisca/scenarios.ts'
import {
  candidates,
  classifyDivergenceKind,
  compare,
  describeCandidate,
  finalOutputs,
  type Pins,
  replay,
} from './compare.ts'
import { dgfipInputs, dgfipMapping } from './dgfip.ts'
import type { Engines } from './engines.ts'
import { listMappings, loadMapping, parseMapping } from './mapping.ts'
import { report, summarize } from './report.ts'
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
  for (const tampered of [
    { ...certificate, interface: 'AutreInterface@v1' },
    { ...certificate, legal_units: certificate.legal_units.slice(1) },
  ]) {
    await expect(replay(engines, mapping, pins, tampered)).rejects.toThrow(
      'Certificat ou versions incompatibles',
    )
  }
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

test('compare le moteur M aux deux moteurs, applique sa tolérance et distingue son certificat', async () => {
  const withM: Engines = {
    ...engines,
    dgfip_m: {
      mapping: { ...dgfipMapping, outputs: { decote: { variable: 'IDEC', tolerance: 0.125 } } },
      run: async (_mapping, scenarios) => ({
        versions: { dgfip_m_commit: 'm' },
        results: new Map(scenarios.map((s) => [s.id, { IDEC: s.revenuEuros >= 2 ? 0.5 : 0 }])),
      }),
    },
  }
  const outcome = await compare(withM, mapping, pins.corpus_commit, inputs, 'dgfip_m')
  const pinnedM = { ...pins, oracle_versions: outcome.versions }
  const found = candidates(mapping, pinnedM, outcome.households, outcome.engine)
  expect(found).toHaveLength(1)
  const [certificate] = found
  if (!certificate) throw new Error('Certificat DGFiP attendu.')
  expect(certificate.id).toStartWith('C10-')
  expect(certificate.engine).toBe('dgfip_m')
  expect(certificate.evidence.outputs_a.decote).toMatchObject({ catala: 0, openfisca: 1, dgfip_m: 0.5 })
  expect(outcome.openfiscaVsM).toEqual({ decote: 2 })
  expect(await replay(withM, mapping, pinnedM, certificate)).toHaveLength(2)
  expect(candidateRow('F-2026-9000', certificate).detector).toBe(certificate.detector)
  const summary = summarize(mapping, pinnedM, {}, outcome, found)
  expect(report([summary], 'dgfip_m')).toContain('`decote` · 0,125 EUR')
  const mismatched: Engines = {
    ...withM,
    dgfip_m: withM.dgfip_m && { ...withM.dgfip_m, mapping: { ...withM.dgfip_m.mapping, period: 2024 } },
  }
  const otherYear = await compare(mismatched, mapping, pins.corpus_commit, inputs, 'dgfip_m')
  expect(otherYear.households[2]?.differences[0]?.category).toBe('difference_de_millesime')
  expect(candidates(mapping, pinnedM, otherYear.households, otherYear.engine)).toHaveLength(0)
})

test('encode les cases M d’un parent isolé sans fournir un nombre de parts', () => {
  const parent = PROFILS_IR.find(({ id }) => id === 'parent-isole-1')
  if (!parent) throw new Error('Profil parent isolé absent.')
  const input = dgfipInputs(foyerIR(parent, 30_000), dgfipMapping)
  expect(input).toMatchObject({
    ANREV: 2025,
    REGCO: 1,
    '0AC': 1,
    '0CF': 1,
    '0F0': 2015,
    '0BT': 1,
    '4BA': 30_000,
  })
  expect(input).not.toHaveProperty('NBPT')
})

test('n’ouvre pas de candidat quand seules des étapes intermédiaires diffèrent', async () => {
  expect([...finalOutputs(mapping)]).toEqual(['recouvrement'])
  const { households } = await compare(engines, mapping, pins.corpus_commit)
  const intermediateOnly = households.map((household) => ({
    ...household,
    differences: household.differences.filter((d) => !finalOutputs(mapping).has(d.output)),
  }))
  expect(intermediateOnly.some((h) => h.differences.length > 0)).toBe(true)
  expect(candidates(mapping, pins, intermediateOnly)).toHaveLength(0)
})

test('décrit le foyer, l’étape divergente et le montant dû en euros', async () => {
  const certificate = await Bun.file(
    new URL('../../../replications/c0.10-dgfip/certificates/C10-a69680bd0afd.json', import.meta.url),
  ).json()
  expect(describeCandidate(mapping, certificate)).toBe(
    'Pour un déclarant célibataire avec 1 enfant à charge et 23\u00a0393\u00a0€ de revenu net imposable en 2025, ' +
      'la décote est de 598,69\u00a0€ selon le corpus Catala et de 599\u00a0€ selon le code M de la DGFiP. ' +
      'L’impôt mis en recouvrement est de 61\u00a0€ selon le corpus Catala et de 0\u00a0€ selon le code M de la DGFiP.',
  )
  expect(certificate.claim).toBe(describeCandidate(mapping, certificate))
  const final = { ...certificate, engine: 'openfisca', cause: 'recouvrement' }
  expect(describeCandidate(mapping, final)).toEndWith(
    'l’impôt mis en recouvrement est de 61\u00a0€ selon le corpus Catala et de 0\u00a0€ selon OpenFisca.',
  )
  const evidence = certificate.evidence
  const outreMer = {
    ...certificate,
    evidence: {
      ...evidence,
      inputs_a: { ...evidence.inputs_a, appreciationVitSeul: true, domicileFiscal: 'GuyaneMayotte' },
    },
  }
  expect(describeCandidate(mapping, outreMer)).toStartWith(
    'Pour un déclarant célibataire vivant seul (case T), avec 1 enfant à charge et 23\u00a0393\u00a0€ de revenu net imposable en 2025, domicilié en Guyane ou à Mayotte, la décote',
  )
  // Un écart final expliqué (ici par le périmètre) n’est pas présenté comme la suite de l’étape.
  const explained = {
    ...certificate,
    evidence: {
      ...evidence,
      differences_a: evidence.differences_a.map((d: { output: string }) =>
        d.output === 'recouvrement' ? { ...d, category: 'difference_de_perimetre' } : d,
      ),
    },
  }
  expect(describeCandidate(mapping, explained)).toEndWith('599\u00a0€ selon le code M de la DGFiP.')
  const negativeZero = {
    ...final,
    evidence: {
      ...evidence,
      outputs_a: {
        ...evidence.outputs_a,
        recouvrement: { ...evidence.outputs_a.recouvrement, openfisca: -0 },
      },
    },
  }
  expect(describeCandidate(mapping, negativeZero)).toEndWith('et de 0\u00a0€ selon OpenFisca.')
})

test('labellise de façon déterministe les écarts d’arrondi et de fond sur les certificats réels et synthétiques', async () => {
  const c09 = await Bun.file(
    new URL('../../../replications/c0.9-compare/certificates/C09-3e22e5b0f8ef.json', import.meta.url),
  ).json()
  expect(
    classifyDivergenceKind(mapping, c09.evidence.outputs_a, c09.evidence.differences_a, 'openfisca'),
  ).toBe('arrondi')

  const c10 = await Bun.file(
    new URL('../../../replications/c0.10-dgfip/certificates/C10-a69680bd0afd.json', import.meta.url),
  ).json()
  expect(classifyDivergenceKind(mapping, c10.evidence.outputs_a, c10.evidence.differences_a, 'dgfip_m')).toBe(
    'arrondi',
  )

  // Écart de fond : divergence sur le nombre de parts (hors unité EUR).
  expect(
    classifyDivergenceKind(
      mapping,
      { ...c09.evidence.outputs_a, parts: { catala: 1.5, openfisca: 2 } },
      [{ output: 'parts', category: 'divergence_simulateur', reason: 'test', cause: 'parts' }],
      'openfisca',
    ),
  ).toBe('fond')

  // Écart de fond : écart > 1 € sur la décote.
  expect(
    classifyDivergenceKind(
      mapping,
      { ...c09.evidence.outputs_a, decote: { catala: 595, openfisca: 599 } },
      [{ output: 'decote', category: 'divergence_simulateur', reason: 'test', cause: 'decote' }],
      'openfisca',
    ),
  ).toBe('fond')

  // Écart de fond : bascule de recouvrement sans écart d'arrondi en amont (cause directe).
  expect(
    classifyDivergenceKind(
      mapping,
      {
        ...c09.evidence.outputs_a,
        cotisation_arrondie: { catala: 61, openfisca: 61 },
        recouvrement: { catala: 61, openfisca: 0 },
      },
      [{ output: 'recouvrement', category: 'divergence_simulateur', reason: 'test', cause: 'recouvrement' }],
      'openfisca',
    ),
  ).toBe('fond')
})

test('liste les correspondances versionnées et accepte des sorties génériques pour les nouveaux articles N3+', () => {
  expect(listMappings()).toContain('LEGIARTI000053542636.v1')
  expect(listMappings().every((id) => !id.includes('dgfip-m'))).toBe(true)

  const extended = parseMapping({
    ...rawMapping,
    domain: 'prestations',
    outputs: [
      {
        id: 'eligible',
        label: 'l’éligibilité au complément',
        catala: 'eligible',
        openfisca: 'eligible_of',
        conversion: 'bool',
        unit: 'bool',
        tolerance: 0,
      },
    ],
  })
  expect(extended.domain).toBe('prestations')
  expect(extended.outputs[0]?.label).toBe('l’éligibilité au complément')
})
