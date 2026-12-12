import { expect, test } from 'bun:test'
import report from './differential-10k.json'
import { generate } from './differential-10k.ts'

test('les cas aux seuils excluent les revenus nuls et couvrent la décote liquidée', () => {
  const { scenarios, thresholdCases, zeroIncomeCases, thresholdCounts } = generate()
  expect(scenarios.length).toBe(report.totalCases)
  expect(zeroIncomeCases).toBe(scenarios.filter((s) => s.revenuEuros === 0).length)
  expect(zeroIncomeCases).toBe(report.zeroIncomeCases)
  expect(thresholdCounts).toEqual(report.thresholdCaseCounts)
  expect(thresholdCases).toBe(report.thresholdCasesIncluded)
  expect(thresholdCases + zeroIncomeCases + report.randomCases).toBe(report.totalCases)
  const ids = new Set(scenarios.slice(0, thresholdCases + zeroIncomeCases).map((s) => s.id))
  for (const euros of [29591, 29592, 29593]) expect(ids.has(`ir-metro-celib-0-${euros}`)).toBe(true)
})
