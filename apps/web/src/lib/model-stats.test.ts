import { expect, test } from 'bun:test'
import {
  errorLabel,
  jugerConsigne,
  MIN_JUDGED,
  type ModelRow,
  peutCritiquer,
  summarize,
  wilsonFloor,
} from './model-stats.ts'

const ligne = (model: string, plus: Partial<ModelRow>): ModelRow => ({
  family: 'google',
  model,
  group: 'all',
  deposits: 10,
  clean: 9,
  sent: 10,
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

test('chaque travail a ses propres lignes', () => {
  const rows = [
    ligne('a', { judged: 30, kept: 10 }),
    ligne('a', { group: 'correction', judged: 10, kept: 5 }),
    ligne('a', { group: 'validation', judged: 40, kept: 40 }),
  ]
  expect(summarize(rows, 'all')).toMatchObject([{ key: 'google/a', judged: 30, kept: 10 }])
  expect(summarize(rows, 'validation')).toMatchObject([{ judged: 40, kept: 40 }])
  expect(summarize(rows, 'traduction')).toEqual([])
})

test('un code inconnu garde un libellé lisible', () => {
  expect(errorLabel('RELECTURE')).toContain('relecture')
  expect(errorLabel('CODE_FUTUR')).toBe('Autre point du formulaire')
})

test('une consigne est gardée, retirée ou laissée à l’essai selon son effet', () => {
  const essai = (withKept: number, withCount: number, withoutKept: number, withoutCount: number) =>
    jugerConsigne({ withKept, withCount, withoutKept, withoutCount })
  // Une seule décision, à effectif fixé : rien avant, même avec un écart net.
  expect(essai(99, 99, 0, 400)).toBeNull()
  expect(essai(0, 60, 30, 60)).toBeNull()
  expect(essai(30, 100, 15, 100)).toBe('active')
  expect(essai(10, 100, 25, 100)).toBe('retiree')
  // Aucun effet : elle ne fait qu'allonger la tâche.
  expect(essai(30, 100, 30, 100)).toBe('retiree')
  expect(essai(0, 100, 0, 100)).toBe('retiree')
})

test('le droit de critiquer suit les validations passées', () => {
  const valide = (model: string, kept: number, judged: number) =>
    ligne(model, { group: 'validation', kept, judged })
  const rows = [valide('faible', 7, 43), valide('juste', 7, 20), valide('nouveau', 3, 3), ligne('muet', {})]
  expect(['faible', 'juste', 'nouveau', 'muet'].map((m) => peutCritiquer(rows, m))).toEqual([
    false,
    true,
    null,
    null,
  ])
})
