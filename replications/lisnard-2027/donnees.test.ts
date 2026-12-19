import { expect, test } from 'bun:test'
import contexte from './contexte.json'
import facts from './fact-check.json'
import programme from './programme.json'
import quotient from './scenarios/quotient.json'
import results from './scenarios/results.json'

const isHttp = (url: string) => new URL(url).protocol === 'https:'
const validIds = (items: { id: string }[]) =>
  new Set(items.map((item) => item.id)).size === items.length &&
  items.every((item) => /^[a-z0-9-]+$/.test(item.id))

test('l’inventaire et les cas ont des identifiants stables et des sources', () => {
  expect(validIds(programme.items)).toBe(true)
  expect(validIds(facts.items)).toBe(true)
  expect(programme.snapshot).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  for (const item of [...programme.items, ...facts.items]) {
    expect(item.sources.length, item.id).toBeGreaterThan(0)
    expect(
      item.sources.every((source) => isHttp(source.url)),
      item.id,
    ).toBe(true)
  }
})

test('chaque montant présenté appartient à un cas et l’écart a le signe annoncé', () => {
  expect(validIds([...results.scenarios, quotient])).toBe(true)
  for (const scenario of [...results.scenarios, quotient]) {
    expect(validIds(scenario.cases), scenario.id).toBe(true)
    expect(scenario.cases.length, scenario.id).toBeGreaterThan(1)
    expect(
      scenario.sources.every((source) => isHttp(source.url)),
      scenario.id,
    ).toBe(true)
    for (const row of scenario.cases) {
      expect(Number.isFinite(row.reference) && row.reference >= 0, row.id).toBe(true)
      expect(Number.isFinite(row.proposal) && row.proposal >= 0, row.id).toBe(true)
      expect(Math.round((row.reference - row.proposal) * 100), row.id).toBe(Math.round(row.difference * 100))
    }
  }
})

test('les statistiques observées ne sont pas agrégées aux cas fictifs', () => {
  for (const item of contexte) {
    expect(results.scenarios.some((scenario) => item.scenarioId === scenario.id)).toBe(true)
    expect(item.year).toBeLessThan(results.referenceYear)
    expect(isHttp(item.url)).toBe(true)
  }
})
