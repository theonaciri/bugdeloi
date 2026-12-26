import { formatDuration } from '#lib/agent-stats.ts'
import { type PerformanceRow, REASONING_LEVELS, wilsonFloor } from '#lib/model-stats.ts'

export const variantKey = (r: Pick<PerformanceRow, 'family' | 'model' | 'reasoning'>): string =>
  JSON.stringify([r.family, r.model, r.reasoning])
export const rowKey = (r: PerformanceRow): string => JSON.stringify([variantKey(r), r.group])
export const conservativeScore = (r: PerformanceRow): number | null =>
  r.judged ? wilsonFloor(r.kept, r.judged) : null

export type SortKey = 'model' | 'reasoning' | 'group' | 'reliability' | 'time' | 'price' | 'first' | 'volume'
const sortingValue = (r: PerformanceRow, column: SortKey): number | string | null => {
  switch (column) {
    case 'model':
      return `${r.model}/${r.family}`
    case 'reasoning':
      return r.reasoning === 'unknown' ? null : REASONING_LEVELS.indexOf(r.reasoning)
    case 'group':
      return r.group
    case 'time':
      return r.medianSeconds
    case 'price':
      return r.costUsd
    case 'reliability':
      return conservativeScore(r)
    case 'first':
      return r.sent ? r.clean / r.sent : null
    case 'volume':
      return r.deposits
  }
}

/** Le manque de données reste en fin de tableau, dans les deux sens de tri. */
export function sortPerformance(
  rows: readonly PerformanceRow[],
  column: SortKey,
  descending: boolean,
  minimum: number,
): PerformanceRow[] {
  return [...rows].sort((a, b) => {
    if (column === 'reliability') {
      const sample = Number(a.judged < minimum) - Number(b.judged < minimum)
      if (sample) return sample
    }
    const l = sortingValue(a, column)
    const r = sortingValue(b, column)
    if (l === null || r === null) {
      if ((l === null) !== (r === null)) return l === null ? 1 : -1
    } else {
      const cmp =
        typeof l === 'number' && typeof r === 'number' ? l - r : String(l).localeCompare(String(r), 'fr')
      if (cmp) return descending ? -cmp : cmp
    }
    return rowKey(a).localeCompare(rowKey(b), 'fr')
  })
}

export interface ParetoPoint {
  key: string
  x: number
  y: number
  eligible: boolean
}

/** Une solution est dominée seulement si une autre n'est pire sur aucun axe, et est strictement meilleure sur un. */
export function paretoFrontier<T extends ParetoPoint>(points: readonly T[]): T[] {
  const eligible = points.filter((p) => p.eligible && Number.isFinite(p.x) && Number.isFinite(p.y))
  return eligible
    .filter((p) => !eligible.some((q) => q.x <= p.x && q.y >= p.y && (q.x < p.x || q.y > p.y)))
    .sort((a, b) => a.x - b.x || a.y - b.y || a.key.localeCompare(b.key))
}

/** L'évolution ne relie jamais deux jours séparés par un jour sans observation. */
export const DAY_MS = 86_400_000
export function dayIndex(period: string): number {
  return Date.parse(`${period}T00:00:00Z`) / DAY_MS
}
export function consecutiveSegments<T extends { day: number }>(points: readonly T[]): T[][] {
  const segments: T[][] = []
  for (const point of [...points].sort((a, b) => a.day - b.day)) {
    const prev = segments.at(-1)
    if (prev?.at(-1)?.day === point.day - 1) prev.push(point)
    else segments.push([point])
  }
  return segments
}

const usd = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
})
export function formatUsd(value: number | null): string {
  if (value === null) return 'Non renseigné'
  if (value > 0 && value < 0.000001) return '< 0,000001 $US'
  return usd.format(value)
}

const secondsFmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
/** Les agents rapides ne deviennent pas artificiellement instantanés par arrondi. */
export function formatSeconds(value: number): string {
  if (value > 0 && value < 0.01) return '< 0,01 s'
  if (value < 60) return `${secondsFmt.format(value)} s`
  return formatDuration(value)
}
