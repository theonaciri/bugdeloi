/**
 * Détecteur pur des constats liés au placement d'un arrondi (≤ 1 €).
 * Permet de les labelliser et de les mettre en retrait sur /anomalies
 * sans altérer les compteurs globaux du registre.
 */

export interface RoundingFindingInput {
  type: string
  certificate?: unknown
  claim?: string | null
}

const ONE_EURO_CENTS = 100
const FLOAT_EPSILON = 1e-6
/** Seuil de mise en recouvrement de l'IR (CGI, art. 1657, 1 bis). */
const COLLECTION_THRESHOLD_EUR = 61

/** Étapes finales sensibles à un seuil (ex. recouvrement à 61 €) pouvant basculer sur ≤ 1 € d'arrondi. */
const THRESHOLD_SENSITIVE_STEPS = new Set(['recouvrement'])

/** Étapes strictement non-monétaires devant coïncider exactement. */
const EXACT_NON_ROUNDING_STEPS = new Set(['parts'])

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value) return null
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null
    } catch {
      return null
    }
  }
  if (typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  return null
}

function withinOneEuro(a: number, b: number): boolean {
  return Math.round(Math.abs(a - b) * 100) <= ONE_EURO_CENTS
}

function extractPair(stepValue: unknown, preferredEngine: string | null): [number, number] | null {
  const rec = asRecord(stepValue)
  if (!rec) return null
  const catala = rec.catala
  if (typeof catala !== 'number' || !Number.isFinite(catala)) return null

  if (preferredEngine && typeof rec[preferredEngine] === 'number' && Number.isFinite(rec[preferredEngine])) {
    return [catala, rec[preferredEngine] as number]
  }

  for (const [key, val] of Object.entries(rec)) {
    if (key === 'catala' || key === 'openfisca_composant_exclu') continue
    if (typeof val === 'number' && Number.isFinite(val)) {
      return [catala, val]
    }
  }
  return null
}

function extractSourceSteps(cert: Record<string, unknown>, evidence: Record<string, unknown>): string[] {
  const steps = new Set<string>()
  if (typeof cert.cause === 'string' && cert.cause.trim().length > 0) {
    steps.add(cert.cause.trim())
  }
  const diffs = evidence.differences_a
  if (Array.isArray(diffs)) {
    for (const item of diffs) {
      const rec = asRecord(item)
      if (!rec) continue
      if (typeof rec.cause === 'string' && rec.cause.trim().length > 0) {
        steps.add(rec.cause.trim())
      } else if (typeof rec.output === 'string' && rec.output.trim().length > 0) {
        steps.add(rec.output.trim())
      }
    }
  }
  return [...steps]
}

function isHistoricalSimulatorRounding(cert: Record<string, unknown>): boolean {
  const evidence = asRecord(cert.evidence)
  if (!evidence) return false
  const outputsA = asRecord(evidence.outputs_a)
  if (!outputsA) return false

  const preferredEngine = typeof cert.engine === 'string' ? cert.engine : null
  const sourceSteps = extractSourceSteps(cert, evidence)
  if (sourceSteps.length === 0) return false

  let checkedSourceStep = false
  for (const step of sourceSteps) {
    if (THRESHOLD_SENSITIVE_STEPS.has(step) || EXACT_NON_ROUNDING_STEPS.has(step)) continue
    const pair = extractPair(outputsA[step], preferredEngine)
    if (!pair) continue
    if (!withinOneEuro(pair[0], pair[1])) return false
    checkedSourceStep = true
  }
  if (!checkedSourceStep) return false

  const cotisationPair = extractPair(outputsA.cotisation_arrondie, preferredEngine)

  for (const [step, raw] of Object.entries(outputsA)) {
    const pair = extractPair(raw, preferredEngine)
    if (!pair) continue
    const [catala, other] = pair

    if (EXACT_NON_ROUNDING_STEPS.has(step)) {
      if (Math.abs(catala - other) > FLOAT_EPSILON) return false
      continue
    }

    if (THRESHOLD_SENSITIVE_STEPS.has(step)) {
      if (withinOneEuro(catala, other)) continue
      // Bascule du seuil de recouvrement (61 €) provoquée par ≤ 1 € d'écart sur la cotisation arrondie :
      // les cotisations doivent réellement encadrer le seuil et les montants recouvrés correspondre à son application.
      const bracketsThreshold =
        cotisationPair !== null &&
        withinOneEuro(cotisationPair[0], cotisationPair[1]) &&
        Math.min(cotisationPair[0], cotisationPair[1]) < COLLECTION_THRESHOLD_EUR &&
        Math.max(cotisationPair[0], cotisationPair[1]) >= COLLECTION_THRESHOLD_EUR
      const matchesThresholdRule =
        bracketsThreshold &&
        cotisationPair !== null &&
        ((cotisationPair[0] < COLLECTION_THRESHOLD_EUR &&
          catala === 0 &&
          Math.abs(other - cotisationPair[1]) <= FLOAT_EPSILON) ||
          (cotisationPair[1] < COLLECTION_THRESHOLD_EUR &&
            other === 0 &&
            Math.abs(catala - cotisationPair[0]) <= FLOAT_EPSILON))
      if (!matchesThresholdRule) return false
      continue
    }

    if (!withinOneEuro(catala, other)) return false
  }

  return true
}

/**
 * Détermine de façon pure et déterministe si un constat porte sur un écart d'arrondi.
 */
export function isRoundingFinding(finding: RoundingFindingInput): boolean {
  if (finding.type === 'ARRONDI') return true

  const cert = asRecord(finding.certificate)
  if (cert && typeof cert.divergence_kind === 'string') {
    return cert.divergence_kind === 'arrondi'
  }

  if (finding.type !== 'DIVERGENCE_SIMULATEUR' || !cert) return false
  return isHistoricalSimulatorRounding(cert)
}
