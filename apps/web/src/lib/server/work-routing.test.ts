import { expect, test } from 'bun:test'
import { reasoningLevel, reportedCostMicros } from '@bugdeloi/core/work-profile'
import type { RoutingRow } from '#lib/model-stats.ts'
import { critiqueProfil, explorer, recommander } from './work-routing.ts'

test('L’effort reste déclaré et le prix inconnu ne devient jamais zéro', () => {
  expect(reasoningLevel(' Medium ')).toBe('medium')
  expect(reasoningLevel('claude-haiku-low')).toBe('unknown')
  expect(reasoningLevel(null)).toBe('unknown')
  expect(reportedCostMicros(0)).toBe(0)
  expect(reportedCostMicros(0.075)).toBe(75000)
  expect(reportedCostMicros(0.00000001)).toBe(1)
  for (const v of [null, undefined, -0.05, 1000.1, NaN, Infinity, '0'])
    expect(reportedCostMicros(v)).toBeUndefined()
})

const profil = { famille: 'openai', modele: 'exemple', raisonnement: 'medium' }
const r = (
  group: RoutingRow['group'],
  kept: number,
  judged: number,
  plus: Partial<RoutingRow> = {},
): RoutingRow => ({
  family: profil.famille,
  model: profil.modele,
  reasoning: 'medium',
  group,
  kept,
  judged,
  ...plus,
})

test('Préférence sur les verdicts, calibrée dans la catégorie et jamais par nom/coût ou volume', () => {
  const lignes = [
    r('redaction', 35, 40),
    r('redaction', 39, 40, { model: 'autre' }),
    r('correction', 18, 40),
    r('correction', 4, 40, { model: 'autre' }),
    r('traduction', 20, 20, { reasoning: 'high' }),
    r('traduction', 3, 40, { model: 'autre' }),
    r('relecture', 3, 3),
    r('relecture', 2, 40, { model: 'autre' }),
    r('arbitrage', 20, 20), // aucun pair
    r('tests', 40, 40),
    r('tests', 1, 40, { model: 'autre' }),
    r('classement', 40, 40),
    r('classement', 1, 40, { model: 'autre' }),
  ]
  expect(recommander(lignes, profil).map((x) => x.group)).toEqual(['correction'])
  expect(recommander(lignes, { ...profil, raisonnement: 'high' }).map((x) => x.group)).toEqual(['traduction'])
  expect(recommander(lignes, { ...profil, raisonnement: 'unknown' })).toEqual([])
  expect(recommander(lignes, { ...profil, famille: 'google' })).toEqual([])
})

test('Exploration stable et minoritaire, indépendante du nom du modèle', () => {
  const sessions = Array.from({ length: 500 }, (_, i) => `session-${i}`)
  const essai = sessions.filter(explorer)
  expect(essai.length).toBeGreaterThan(65)
  expect(essai.length).toBeLessThan(145)
  expect(sessions.filter(explorer)).toEqual(essai)
})

test('Les mauvaises validations ne bloquent pas un autre niveau de raisonnement et restent explorées', () => {
  const base = {
    family: 'openai',
    model: 'exemple',
    reasoning: 'medium',
    group: 'validation',
    kept: 1,
    judged: 20,
  } as const
  // Le contrôle de fréquence n'utilise que ces champs et jamais le taux de compilation.
  const lignes = [
    {
      ...base,
      deposits: 20,
      clean: 20,
      sent: 20,
      medianSeconds: 3,
      timed: 20,
      lastAt: '2026-12-26',
      costUsd: null,
      costSample: 0,
      costSource: 'unknown' as const,
      costJudged: 0,
      costKept: 0,
      costJudgedUsd: null,
      judgedTimed: 20,
      judgedTimedKept: 1,
      judgedMedianSeconds: 3,
    },
  ]
  expect(critiqueProfil(lignes, profil)).toBe(false)
  expect(critiqueProfil(lignes, { ...profil, raisonnement: 'high' })).toBeNull()
})
