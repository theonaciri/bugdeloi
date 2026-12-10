import { canonicalJson, hashOf } from '@bugdeloi/sweep'
import { type Categorie, classerEcartComparaison } from '../../../replications/c0.8-openfisca/classify.ts'
import type { Scenario } from '../../../replications/c0.8-openfisca/scenarios.ts'
import type { Engines } from './engines.ts'
import type { Mapping } from './mapping.ts'

export const detector = 'comparateur-catala-openfisca@1.0.0'
export const dgfipDetector = 'comparateur-catala-dgfip-m@1.0.0'
export type Simulator = 'openfisca' | 'dgfip_m'
export type DivergenceKind = 'arrondi' | 'fond'
export const findingType = 'DIVERGENCE_SIMULATEUR'

export interface Measurement {
  catala: number
  openfisca: number
  dgfip_m?: number
  dgfip_m_composant_exclu?: number
  openfisca_composant_exclu?: number
  openfisca_autre_millesime?: number
}

export type Difference = { output: string; category: Categorie; reason: string; cause: string }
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
  dgfip_mapping_sha256?: string
}

function finite(value: number | undefined, label: string) {
  if (value === undefined || !Number.isFinite(value))
    throw new Error(`Valeur manquante ou invalide : ${label}.`)
  return value
}

export async function compare(
  engines: Engines,
  mapping: Mapping,
  corpusCommit: string,
  inputs?: Scenario[],
  engine: Simulator = 'openfisca',
) {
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
  const dgfip = engine === 'dgfip_m' ? engines.dgfip_m : undefined
  if (engine === 'dgfip_m' && !dgfip) throw new Error('Moteur DGFiP absent.')
  const m = dgfip && (await dgfip.run(mapping, scenarios))
  const openfiscaVsM: Record<string, number> = {}
  const households: Household[] = local.map(({ scenario, values }) => {
    const details = simulator.results.get(scenario.id)
    const alternateDetails = alternate?.results.get(scenario.id)
    if (!details || (alternate && !alternateDetails))
      throw new Error(`Foyer OpenFisca absent : ${scenario.id}.`)
    const mDetails = m?.results.get(scenario.id)
    if (m && !mDetails) throw new Error(`Foyer DGFiP absent : ${scenario.id}.`)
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
      const measurement: Measurement = {
        catala,
        openfisca,
        openfisca_composant_exclu: excluded,
        openfisca_autre_millesime: otherPeriod,
      }
      outputs[out.id] = measurement
      const mOutput = dgfip?.mapping.outputs[out.id]
      if (mDetails && !mOutput) continue
      const compared = mDetails && mOutput ? finite(mDetails[mOutput.variable], mOutput.variable) : openfisca
      const mExcluded =
        mDetails && mOutput?.excludeComponent
          ? finite(mDetails[mOutput.excludeComponent], mOutput.excludeComponent)
          : undefined
      const tolerance = mOutput?.tolerance ?? out.tolerance
      if (mDetails) {
        measurement.dgfip_m = compared
        measurement.dgfip_m_composant_exclu = mExcluded
        if (Math.abs(openfisca - compared) > tolerance) {
          openfiscaVsM[out.id] = (openfiscaVsM[out.id] ?? 0) + 1
        }
      }
      if (Math.abs(catala - compared) <= tolerance) continue
      if (dgfip && dgfip.mapping.period !== period) {
        differences.push({
          output: out.id,
          category: 'difference_de_millesime',
          reason: `Revenus ${dgfip.mapping.period} dans le code M et ${period} dans la correspondance Catala.`,
          cause: out.id,
        })
        continue
      }
      const explications: Parameters<typeof classerEcartComparaison>[2] = []
      const component = mDetails ? mExcluded : excluded
      if (component !== undefined && component !== 0) {
        explications.push({
          valeur: compared - component,
          categorie: 'difference_de_perimetre',
          motif: `Retirer ${mDetails ? mOutput?.excludeComponent : out.excludeComponent} ramène l’écart dans la tolérance.`,
        })
      }
      if (!mDetails && otherPeriod !== undefined) {
        explications.push({
          valeur: otherPeriod,
          categorie: 'difference_de_millesime',
          motif: `L’écart disparaît pour la période de référence ${referencePeriod} indiquée par la correspondance.`,
        })
      }
      const { categorie: category, motif: reason } = classerEcartComparaison(catala, tolerance, explications)
      const ancestor = out.upstream.map((o) => causes.get(o)).find((cause) => cause !== undefined)
      const cause = ancestor ?? out.id
      if (category === 'divergence_simulateur') causes.set(out.id, cause)
      differences.push({ output: out.id, category, reason, cause })
    }
    return { input: scenario, outputs, differences }
  })
  return {
    households,
    versions: { ...simulator.versions, ...m?.versions },
    engine,
    openfiscaVsM,
    tolerances: mapping.outputs.flatMap(({ id, unit, tolerance }) => {
      const mOutput = dgfip?.mapping.outputs[id]
      if (dgfip && !mOutput) return []
      return [{ id, unit, tolerance: mOutput?.tolerance ?? tolerance }]
    }),
  }
}

/**
 * Sorties comparées dont aucune autre sortie comparée ne dépend, même indirectement :
 * le résultat effectivement dû pour ce moteur.
 */
export function finalOutputs(mapping: Mapping, compared = new Set(mapping.outputs.map((o) => o.id))) {
  const parents = new Map(mapping.outputs.map((o) => [o.id, o.upstream]))
  const ancestors = (id: string, seen = new Set<string>()): Set<string> => {
    for (const parent of parents.get(id) ?? []) {
      if (!seen.has(parent)) {
        seen.add(parent)
        ancestors(parent, seen)
      }
    }
    return seen
  }
  const upstream = new Set([...compared].flatMap((id) => [...ancestors(id)]))
  return new Set([...compared].filter((id) => !upstream.has(id)))
}

const engineNames: Record<Simulator, string> = {
  openfisca: 'OpenFisca',
  dgfip_m: 'le code M de la DGFiP',
}
const situations: Record<Scenario['situationFamiliale'], string> = {
  Célibataire: 'un déclarant célibataire',
  Divorcé: 'un déclarant divorcé',
  Veuf: 'un déclarant veuf',
  ImpositionCommune: 'un couple soumis à imposition commune',
}
const domiciles: Record<Scenario['domicileFiscal'], string> = {
  Métropole: '',
  GuadeloupeMartiniqueRéunion: ', domicilié en Guadeloupe, en Martinique ou à La Réunion',
  GuyaneMayotte: ', domicilié en Guyane ou à Mayotte',
}
const outputLabels: Record<string, string> = {
  parts: 'le nombre de parts',
  bareme: 'l’impôt issu du barème',
  plafonnement_et_refaction: 'l’impôt après plafonnement du quotient familial et réfaction outre-mer',
  decote: 'la décote',
  cotisation_arrondie: 'l’impôt arrondi à l’euro',
  recouvrement: 'l’impôt mis en recouvrement',
}
const numberFr = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

function quantity(value: number, unit: Mapping['outputs'][number]['unit']) {
  if (unit === 'bool') return value !== 0 ? 'vrai' : 'faux'
  // -0 (signe inversé d’un solde nul) s’afficherait « -0 ».
  const n = numberFr.format(value + 0).replace(/\s/g, '\u00a0')
  if (unit === 'EUR') return `${n}\u00a0€`
  if (unit === 'part') return `${n}\u00a0part${Math.abs(value) >= 2 ? 's' : ''}`
  if (unit === 'jour') return `${n}\u00a0jour${Math.abs(value) >= 2 ? 's' : ''}`
  return n
}

const ROUNDING_EPSILON = 1e-9

/**
 * Classe de manière déterministe une divergence `DIVERGENCE_SIMULATEUR` en `'arrondi'` ou `'fond'`.
 * Une divergence est `'arrondi'` si toutes les sorties divergentes sont en euros et que chacune :
 * - présente un écart ≤ 1 € ; ou
 * - est une bascule de seuil en aval (ex. seuil de recouvrement à 61 €) où un moteur vaut 0 et l’autre
 *   reproduit son montant amont, tandis que ce montant amont ne diffère entre les moteurs que de ≤ 1 €.
 */
export function classifyDivergenceKind(
  mapping: Mapping,
  outputs: Record<string, Measurement>,
  differences: Difference[],
  engine: Simulator = 'openfisca',
): DivergenceKind {
  const simDiffs = differences.filter((d) => d.category === 'divergence_simulateur')
  if (!simDiffs.length) return 'fond'
  const byId = new Map(mapping.outputs.map((o) => [o.id, o]))
  const simValue = (id: string) => {
    const m = outputs[id]
    return m ? (engine === 'dgfip_m' ? m.dgfip_m : m.openfisca) : undefined
  }
  const deltaOf = (id: string): number | undefined => {
    const m = outputs[id]
    const other = simValue(id)
    return m && other !== undefined ? Math.abs(m.catala - other) : undefined
  }

  for (const d of simDiffs) {
    const out = byId.get(d.output)
    if (out?.unit !== 'EUR') return 'fond'
    const delta = deltaOf(d.output)
    if (delta === undefined) return 'fond'
    if (delta <= 1 + ROUNDING_EPSILON) continue

    // Écart > 1 € : admissible comme arrondi uniquement s’il s’agit d’une bascule de seuil en aval
    // (un côté à 0, l’autre égal à sa sortie amont, et l’amont ne diffère que de ≤ 1 €).
    if (d.cause === d.output || !out.upstream.length) return 'fond'
    const m = outputs[d.output]
    const other = simValue(d.output)
    if (!m || other === undefined) return 'fond'
    const catalaZero = Math.abs(m.catala) <= ROUNDING_EPSILON
    const otherZero = Math.abs(other) <= ROUNDING_EPSILON
    if (catalaZero === otherZero) return 'fond'

    const upstreamFlip = out.upstream.some((parentId) => {
      const parentOut = byId.get(parentId)
      const parentMeas = outputs[parentId]
      const parentOther = simValue(parentId)
      const parentDelta = deltaOf(parentId)
      if (parentOut?.unit !== 'EUR' || !parentMeas || parentOther === undefined) return false
      if (parentDelta === undefined || parentDelta > 1 + ROUNDING_EPSILON) return false
      const nonZeroMatchesParent = catalaZero
        ? Math.abs(other - parentOther) <= 1 + ROUNDING_EPSILON
        : Math.abs(m.catala - parentMeas.catala) <= 1 + ROUNDING_EPSILON
      return nonZeroMatchesParent
    })
    if (!upstreamFlip) return 'fond'
  }
  return 'arrondi'
}

/**
 * Phrase factuelle d’un candidat : le foyer témoin, l’étape où les moteurs divergent et, si elle
 * diverge aussi sans explication, la sortie finale (le montant dû). Un écart final expliqué
 * (périmètre, millésime) n’est pas cité. Calculée depuis les seules preuves du certificat.
 */
export function describeCandidate(
  mapping: Mapping,
  certificate: {
    engine?: Simulator
    cause: string
    evidence: { inputs_a: Scenario; outputs_a: Record<string, Measurement>; differences_a: Difference[] }
  },
) {
  const engine = certificate.engine ?? 'openfisca'
  const { inputs_a: input, outputs_a: outputs, differences_a: differences } = certificate.evidence
  const measured = (id: string) => outputs[id]?.[engine === 'dgfip_m' ? 'dgfip_m' : 'openfisca']
  const finals = finalOutputs(
    mapping,
    new Set(mapping.outputs.filter((o) => measured(o.id) !== undefined).map((o) => o.id)),
  )
  const differing = new Set(
    differences.filter((d) => d.category === 'divergence_simulateur').map((d) => d.output),
  )
  const final = mapping.outputs.findLast((o) => finals.has(o.id) && differing.has(o.id))
  const step = (id: string, start: boolean) => {
    const output = mapping.outputs.find((o) => o.id === id)
    const value = measured(id)
    const catala = outputs[id]?.catala
    if (!output || value === undefined || catala === undefined)
      throw new Error(`Mesure absente du certificat : ${id}.`)
    const label = output.label ?? outputLabels[id] ?? `la sortie ${id}`
    const subject = start ? label : label.charAt(0).toUpperCase() + label.slice(1)
    return `${subject} est de ${quantity(catala, output.unit)} selon le corpus Catala et de ${quantity(value, output.unit)} selon ${engineNames[engine]}.`
  }
  const children = input.agesEnfants.length
  const household = [
    `Pour ${situations[input.situationFamiliale]}`,
    input.appreciationVitSeul ? ' vivant seul (case T)' : '',
    input.appreciationVitSeul ? ',' : '',
    children ? ` avec ${children} enfant${children > 1 ? 's' : ''} à charge` : ' sans enfant à charge',
    ` et ${quantity(input.revenuEuros, 'EUR')} de revenu net imposable en ${mapping.openfisca.period}`,
    domiciles[input.domicileFiscal],
    ', ',
  ].join('')
  const first = `${household}${step(certificate.cause, true)}`
  return final && final.id !== certificate.cause ? `${first} ${step(final.id, false)}` : first
}

const profileKey = ({ input }: Household) =>
  canonicalJson({
    famille: input.situationFamiliale,
    enfants: input.agesEnfants,
    isolé: input.appreciationVitSeul,
    domicile: input.domicileFiscal,
  })

export function candidates(
  mapping: Mapping,
  pins: Pins,
  households: Household[],
  engine: Simulator = 'openfisca',
) {
  const groups = new Map<string, Household[]>()
  const byProfile = new Map<string, Household[]>()
  const compared = new Set(
    mapping.outputs
      .filter((o) =>
        households.some(
          (h) => (engine === 'dgfip_m' ? h.outputs[o.id]?.dgfip_m : h.outputs[o.id]) !== undefined,
        ),
      )
      .map((o) => o.id),
  )
  const finals = finalOutputs(mapping, compared)
  for (const household of households) {
    const profile = profileKey(household)
    const existing = byProfile.get(profile) ?? []
    existing.push(household)
    byProfile.set(profile, existing)
    // Un écart limité aux étapes intermédiaires (arrondis propres à un moteur) ne change pas
    // l’impôt : sans écart sur une sortie finale, le foyer n’ouvre aucun candidat.
    const finalDiffers = household.differences.some((d) => finals.has(d.output))
    const causes = new Set(
      finalDiffers
        ? household.differences.filter((d) => d.category === 'divergence_simulateur').map((d) => d.cause)
        : [],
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
        ...(engine === 'dgfip_m' ? { engine } : {}),
      })
      const id = `${engine === 'dgfip_m' ? 'C10' : 'C09'}-${fingerprint.slice(0, 12)}`
      const claim = describeCandidate(mapping, { engine, cause, evidence })
      const divergenceKind = classifyDivergenceKind(mapping, pair.a.outputs, pair.a.differences, engine)
      return {
        schema: 'bugdeloi/comparateur-certificate@1',
        id,
        fingerprint,
        type: findingType,
        detector: engine === 'dgfip_m' ? dgfipDetector : detector,
        engine,
        status: 'candidate' as const,
        claim,
        legal_units: mapping.legalUnits,
        mapping: mapping.id,
        interface: mapping.interface,
        cause,
        divergence_kind: divergenceKind,
        pinned: pins,
        evidence,
        proof_sha256: hashOf(evidence),
        replay: `bun packages/compare/src/cli.ts replay ${id}`,
        qualification: { verdict: null, reviewer: null, note: null },
        credits: [
          { role: 'implementation', family: 'openai', model_declared: 'gpt-6.2-sol' },
          ...(engine === 'dgfip_m'
            ? [{ role: 'implementation', family: 'anthropic', model_declared: 'claude-opus-5-5' }]
            : []),
        ],
      }
    })
}

export type Certificate = ReturnType<typeof candidates>[number]

export async function replay(engines: Engines, mapping: Mapping, pins: Pins, certificate: Certificate) {
  const engine = certificate.engine ?? 'openfisca'
  if (
    certificate.status !== 'candidate' ||
    certificate.mapping !== mapping.id ||
    (engine !== 'openfisca' && engine !== 'dgfip_m') ||
    certificate.detector !== (engine === 'dgfip_m' ? dgfipDetector : detector) ||
    certificate.interface !== mapping.interface ||
    canonicalJson(certificate.legal_units ?? null) !== canonicalJson(mapping.legalUnits) ||
    certificate.proof_sha256 !== hashOf(certificate.evidence) ||
    canonicalJson(certificate.pinned) !== canonicalJson(pins)
  ) {
    throw new Error('Certificat ou versions incompatibles avec le rejeu.')
  }
  const { inputs_a, inputs_b } = certificate.evidence
  const outcome = await compare(engines, mapping, pins.corpus_commit, [inputs_a, inputs_b], engine)
  if (canonicalJson(outcome.versions) !== canonicalJson(pins.oracle_versions)) {
    throw new Error('Versions des simulateurs différentes du certificat.')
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
