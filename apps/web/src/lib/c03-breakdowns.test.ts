import { expect, test } from 'bun:test'
import summary from '../../../../replications/c0.3/summary.json'
import { C03_BREAKDOWNS } from './c03-breakdowns.ts'
import { C03_EURO_CASES, C03_MONTANTS } from './c03-overview.ts'

test('C0.3 distingue les montants des autres contrôles, y compris les montants nuls', () => {
  expect(summary.scores.completed).toEqual({ passed: 12, total: 17 })
  expect(C03_MONTANTS).toEqual({ total: 14, identiques: 9, unCentime: 3, autresEcarts: 2 })
  expect(C03_EURO_CASES.filter((c) => c.expected === 0)).toHaveLength(2)
  expect(C03_EURO_CASES.filter((c) => Math.abs(c.actual - c.expected) > 1).map((c) => c.name)).toEqual(
    C03_BREAKDOWNS.map((b) => b.name),
  )
})

test('chaque décomposition retombe sur les montants du test C0.3', () => {
  for (const item of C03_BREAKDOWNS) {
    const inria = item.lines.reduce((sum, line) => sum + (line.inriaCents ?? 0), 0)
    const law = item.lines.reduce((sum, line) => sum + (line.lawCents ?? 0), 0)
    expect(inria).toBe(item.inriaCents)
    expect(law).toBe(item.lawCents)
    const result = summary.cases.find((c) => c.name === item.name)
    expect(result).toBeDefined()
    expect(Number(result?.expected)).toBe(item.inriaCents)
    expect(Number(result?.actual)).toBe(item.lawCents)
  }
})
