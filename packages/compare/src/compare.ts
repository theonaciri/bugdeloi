import { canonicalJson, hashOf } from '@bugdeloi/sweep'
import { type Categorie, classerEcartComparaison } from '../../../replications/c0.8-openfisca/classify.ts'
import type { Scenario } from '../../../replications/c0.8-openfisca/scenarios.ts'
import type { Engines } from './engines.ts'
import type { Mapping } from './mapping.ts'

export const detector = 'comparateur-catala-openfisca@1.0.0'
export const findingType = 'DIVERGENCE_SIMULATEUR'

export interface Measurement {
  catala: number
  openfisca: number
  openfisca_composant_exclu?: number
  openfisca_autre_millesime?: number
}

type Difference = { output: string; category: Categorie; reason: string; cause: string }
interface Household {
  input: Scenario
  outputs: Record<string, Measurement>
  differences: Difference[]
}

export interface Pins {
  catala_image: string
  corpus_commit: string
  oracle_versions: Record<string, string>
  python_lock_sha256: string
  mapping_sha256: string
}

function finite(value: number | undefined, label: string) {
  if (value === undefined || !Number.isFinite(value))
    throw new Error(`Valeur manquante ou invalide : ${label}.`)
  return value
}

export async function compare(engines: Engines, mapping: Mapping, corpusCommit: string, inputs?: Scenario[]) {
  const local = await engines.catala(mapping, corpusCommit, inputs)
  const scenarios = local.map((row) => row.scenario)
  if (
    !scenarios.length ||
    new Set(scenarios.map((s) => s.id)).size !== scenarios.length ||
    (inputs && canonicalJson(scenarios) !== canonicalJson(inputs))
  ) {
    throw new Error('Foyers Catala vides, en double ou différents du rejeu.')
  }
  const { period, referencePeriod } = mapping.openfisca
  const simulator = await engines.openfisca(mapping, scenarios, period)
  const alternate =
    referencePeriod === undefined ? undefined : await engines.openfisca(mapping, scenarios, referencePeriod)
  if (alternate && canonicalJson(alternate.versions) !== canonicalJson(simulator.versions)) {
    throw new Error('Versions OpenFisca différentes entre les périodes.')
  }
  const households: Household[] = local.map(({ scenario, values }) => {
    const details = simulator.results.get(scenario.id)
    const alternateDetails = alternate?.results.get(scenario.id)
    if (!details || (alternate && !alternateDetails))
      throw new Error(`Foyer OpenFisca absent : ${scenario.id}.`)
    const outputs: Household['outputs'] = {}
    const differences: Difference[] = []
    const causes = new Map<string, string>()
    for (const out of mapping.outputs) {
      const catala = finite(values[out.id], out.id)
      const openfisca = out.sign * finite(details[out.openfisca], out.openfisca)
      const excluded = out.excludeComponent
        ? finite(details[out.excludeComponent], out.excludeComponent)
        : undefined
      const otherPeriod = alternateDetails
        ? out.sign * finite(alternateDetails[out.openfisca], out.openfisca)
        : undefined
      outputs[out.id] = {
        catala,
        openfisca,
        openfisca_composant_exclu: excluded,
        openfisca_autre_millesime: otherPeriod,
      }
      if (Math.abs(catala - openfisca) <= out.tolerance) continue
      const explications: Parameters<typeof classerEcartComparaison>[2] = []
      if (excluded !== undefined && excluded !== 0) {
        explications.push({
          valeur: openfisca - excluded,
          categorie: 'difference_de_perimetre',
          motif: `Retirer ${out.excludeComponent} ramène l’écart dans la tolérance.`,
        })
      }
      if (otherPeriod !== undefined) {
        explications.push({
          valeur: otherPeriod,
          categorie: 'difference_de_millesime',
          motif: `L’écart disparaît pour la période de référence ${referencePeriod} indiquée par la correspondance.`,
        })
      }
      const { categorie: category, motif: reason } = classerEcartComparaison(
        catala,
        out.tolerance,
        explications,
      )
      const ancestor = out.upstream.map((o) => causes.get(o)).find((cause) => cause !== undefined)
      const cause = ancestor ?? out.id
      if (category === 'divergence_simulateur') causes.set(out.id, cause)
      differences.push({ output: out.id, category, reason, cause })
    }
    return { input: scenario, outputs, differences }
  })
  return { households, versions: simulator.versions }
}

const profileKey = ({ input }: Household) =>
  canonicalJson({
    famille: input.situationFamiliale,
    enfants: input.agesEnfants,
    isolé: input.appreciationVitSeul,
    domicile: input.domicileFiscal,
  })

export function candidates(mapping: Mapping, pins: Pins, households: Household[]) {
  const groups = new Map<string, Household[]>()
  const byProfile = new Map<string, Household[]>()
  for (const household of households) {
    const profile = profileKey(household)
    const existing = byProfile.get(profile) ?? []
    existing.push(household)
    byProfile.set(profile, existing)
    const causes = new Set(
      household.differences.filter((d) => d.category === 'divergence_simulateur').map((d) => d.cause),
    )
    for (const cause of causes) {
      const group = groups.get(cause) ?? []
      group.push(household)
      groups.set(cause, group)
    }
  }

  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'en'))
    .map(([cause, group]) => {
      const witnesses = new Set(group)
      let pair: { a: Household; b: Household; rank: number; delta: number } | undefined
      for (const a of group) {
        for (const b of byProfile.get(profileKey(a)) ?? []) {
          const delta = Math.abs(a.input.revenuEuros - b.input.revenuEuros)
          if (!delta) continue
          const rank = Number(witnesses.has(b))
          if (
            !pair ||
            rank < pair.rank ||
            (rank === pair.rank && delta < pair.delta) ||
            (rank === pair.rank &&
              delta === pair.delta &&
              `${a.input.id}/${b.input.id}` < `${pair.a.input.id}/${pair.b.input.id}`)
          ) {
            pair = { a, b, rank, delta }
          }
        }
      }
      if (!pair) throw new Error(`Aucune paire de foyers comparable pour ${cause}.`)
      const evidence = {
        inputs_a: pair.a.input,
        inputs_b: pair.b.input,
        outputs_a: pair.a.outputs,
        outputs_b: pair.b.outputs,
        differences_a: pair.a.differences,
        differences_b: pair.b.differences,
      }
      const fingerprint = hashOf({
        type: findingType,
        legalUnits: mapping.legalUnits,
        mapping: mapping.id,
        cause,
      })
      const id = `C09-${fingerprint.slice(0, 12)}`
      const claim = `Les résultats Catala et OpenFisca diffèrent à l’étape ${cause} pour les entrées du certificat.`
      return {
        schema: 'bugdeloi/comparateur-certificate@1',
        id,
        fingerprint,
        type: findingType,
        detector,
        status: 'candidate' as const,
        claim,
        legal_units: mapping.legalUnits,
        mapping: mapping.id,
        interface: mapping.interface,
        cause,
        pinned: pins,
        evidence,
        proof_sha256: hashOf(evidence),
        replay: `bun packages/compare/src/cli.ts replay ${id}`,
        qualification: { verdict: null, reviewer: null, note: null },
        credits: [{ role: 'implementation', family: 'openai', model_declared: 'gpt-6.2-sol' }],
      }
    })
}

export type Certificate = ReturnType<typeof candidates>[number]

export async function replay(engines: Engines, mapping: Mapping, pins: Pins, certificate: Certificate) {
  if (
    certificate.status !== 'candidate' ||
    certificate.mapping !== mapping.id ||
    certificate.detector !== detector ||
    certificate.proof_sha256 !== hashOf(certificate.evidence) ||
    canonicalJson(certificate.pinned) !== canonicalJson(pins)
  ) {
    throw new Error('Certificat ou versions incompatibles avec le rejeu.')
  }
  const { inputs_a, inputs_b } = certificate.evidence
  const outcome = await compare(engines, mapping, pins.corpus_commit, [inputs_a, inputs_b])
  if (canonicalJson(outcome.versions) !== canonicalJson(pins.oracle_versions)) {
    throw new Error('Versions OpenFisca différentes du certificat.')
  }
  const [a, b] = outcome.households
  if (
    !a ||
    !b ||
    hashOf({
      inputs_a: a.input,
      inputs_b: b.input,
      outputs_a: a.outputs,
      outputs_b: b.outputs,
      differences_a: a.differences,
      differences_b: b.differences,
    }) !== certificate.proof_sha256 ||
    !a.differences.some((d) => d.category === 'divergence_simulateur' && d.cause === certificate.cause)
  ) {
    throw new Error('Le rejeu produit des mesures ou écarts différents.')
  }
  return outcome.households
}
