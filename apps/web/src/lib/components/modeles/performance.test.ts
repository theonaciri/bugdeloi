import { describe, expect, test } from 'bun:test'
import type { PerformanceRow } from '#lib/model-stats.ts'
import {
  consecutiveSegments,
  dayIndex,
  formatSeconds,
  formatUsd,
  paretoFrontier,
  sortPerformance,
} from './performance.ts'

const row = (
  model: string,
  judged: number,
  kept: number,
  costUsd: number | null,
  medianSeconds: number | null,
): PerformanceRow => ({
  model,
  family: 'openai',
  reasoning: 'medium',
  group: 'traduction',
  deposits: judged,
  sent: judged,
  clean: judged,
  judged,
  kept,
  timed: medianSeconds === null ? 0 : judged,
  lastAt: '2026-12-25T00:00:00.000Z',
  medianSeconds,
  costUsd,
  costSample: costUsd === null ? 0 : judged,
  costSource: costUsd === null ? 'unknown' : 'reported',
  costJudged: costUsd === null ? 0 : judged,
  costKept: costUsd === null ? 0 : kept,
  costJudgedUsd: costUsd,
  judgedTimed: medianSeconds === null ? 0 : judged,
  judgedTimedKept: medianSeconds === null ? 0 : kept,
  judgedMedianSeconds: medianSeconds,
})

describe('comparaison des performances sur le guichet', () => {
  test('un taux fort mais peu observé ne devance pas un échantillon établi', () => {
    expect(
      sortPerformance(
        [row('petit', 1, 1, null, null), row('établi', 50, 30, null, null)],
        'reliability',
        true,
        20,
      ).map((r) => r.model),
    ).toEqual(['établi', 'petit'])
  })
  test('les coûts et temps absents restent après les vrais zéros dans les deux sens', () => {
    const rows = [row('inconnu', 20, 2, null, null), row('gratuit', 20, 10, 0, 0), row('payant', 20, 1, 1, 5)]
    for (const key of ['price', 'time'] as const) {
      expect(sortPerformance(rows, key, false, 20).map((r) => r.model)).toEqual([
        'gratuit',
        'payant',
        'inconnu',
      ])
      expect(sortPerformance(rows, key, true, 20).map((r) => r.model)).toEqual([
        'payant',
        'gratuit',
        'inconnu',
      ])
    }
  })
  test('Pareto élimine les dominés stricts, conserve les égalités et ignore les échantillons insuffisants', () => {
    const points = [
      { key: 'plus rapide', x: 0, y: 0.2, eligible: true },
      { key: 'coût élevé', x: 3, y: 0.2, eligible: true },
      { key: 'mieux', x: 1, y: 0.6, eligible: true },
      { key: 'même', x: 1, y: 0.6, eligible: true },
      { key: 'dominé', x: 1, y: 0.5, eligible: true },
      { key: 'provisoire', x: 0, y: 1, eligible: false },
      { key: 'meilleur', x: 4, y: 0.9, eligible: true },
    ]
    expect(paretoFrontier(points).map((p) => p.key)).toEqual(['plus rapide', 'même', 'mieux', 'meilleur'])
  })
  test('un jour absent coupe la courbe', () => {
    const days = ['2026-12-21', '2026-12-22', '2026-12-24'].map((period) => ({ day: dayIndex(period) }))
    expect(consecutiveSegments(days)).toEqual([days.slice(0, 2), days.slice(2)])
  })
  test('une durée positive minuscule n’est pas affichée comme instantanée', () => {
    expect(formatSeconds(0.001)).toBe('< 0,01 s')
    expect(formatSeconds(0.12)).toBe('0,12 s')
    expect(formatSeconds(0)).toBe('0 s')
  })
  test('aucun prix n’est présenté comme gratuit par arrondi ou par absence', () => {
    expect(formatUsd(null)).toBe('Non renseigné')
    expect(formatUsd(0)).toContain('0,00')
    expect(formatUsd(0.0000001)).toBe('< 0,000001 $US')
  })
})
