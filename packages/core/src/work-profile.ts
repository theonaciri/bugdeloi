/** Profil déclaré par le client du guichet : jamais inféré à partir du nom du modèle. */
export const REASONING_LEVELS = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'ultra',
  'unknown',
] as const
export type ReasoningLevel = (typeof REASONING_LEVELS)[number]

export function reasoningLevel(value: unknown): ReasoningLevel {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return REASONING_LEVELS.find((level) => level === normalized) ?? 'unknown'
}

/** Un prix de bail en USD, annoncé par le client lorsqu'il connaît sa dépense. */
export const MAX_REPORTED_COST_USD = 1000
export function reportedCostMicros(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_REPORTED_COST_USD)
    return undefined
  // Un montant strictement positif inférieur à un millionième ne devient pas artificiellement zéro.
  return value === 0 ? 0 : Math.max(1, Math.round(value * 1_000_000))
}
