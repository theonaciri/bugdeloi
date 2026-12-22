import { expect, test } from 'bun:test'
import { errorLabel, MIN_JUDGED, type ModelRow, summarize, wilsonFloor } from './model-stats.ts'

const ligne = (model: string, plus: Partial<ModelRow>): ModelRow => ({
  family: 'google',
  model,
  group: 'redaction',
  deposits: 10,
  clean: 9,
  judged: 10,
  kept: 5,
  medianSeconds: 60,
  timed: 10,
  lastAt: '2026-12-22T00:00:00.000Z',
  ...plus,
})

test('un petit échantillon parfait ne passe pas devant un taux bien établi', () => {
  expect(wilsonFloor(0, 0)).toBe(0)
  expect(wilsonFloor(3, 3)).toBeLessThan(wilsonFloor(40, 50))
  const rows = [
    ligne('petit', { judged: 3, kept: 3 }),
    ligne('solide', { judged: 50, kept: 40 }),
    ligne('moyen', { judged: 50, kept: 20 }),
  ]
  const s = summarize(rows, 'all')
  expect(s.map((m) => m.model)).toEqual(['solide', 'moyen', 'petit'])
  expect(s.map((m) => m.small)).toEqual([false, false, true])
  expect(MIN_JUDGED).toBe(10)
})

test('le total d’un modèle additionne ses textes et laisse ses validations à part', () => {
  const rows = [
    ligne('a', { judged: 20, kept: 5, medianSeconds: 100, timed: 10 }),
    ligne('a', {
      group: 'correction',
      judged: 10,
      kept: 5,
      medianSeconds: 40,
      timed: 30,
      lastAt: '2026-12-23T00:00:00.000Z',
    }),
    ligne('a', { group: 'validation', judged: 40, kept: 40 }),
  ]
  expect(summarize(rows, 'all')).toMatchObject([
    { judged: 30, kept: 10, deposits: 20, medianSeconds: 55, lastAt: '2026-12-23T00:00:00.000Z' },
  ])
  expect(summarize(rows, 'validation')).toMatchObject([{ judged: 40, kept: 40 }])
  expect(summarize([ligne('b', { medianSeconds: null, timed: 0 })], 'all')[0]?.medianSeconds).toBeNull()
})

test('un code inconnu garde un libellé lisible', () => {
  expect(errorLabel('RELECTURE')).toContain('relecture')
  expect(errorLabel('CODE_FUTUR')).toBe('Autre point du formulaire')
})
