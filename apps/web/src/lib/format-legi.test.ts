import { expect, test } from 'bun:test'
import { versionDates } from './finding-texts.ts'
import { formatLegiDate, formatPeriod } from './format.ts'

test('les dates conventionnelles de LEGI ne passent jamais pour de vraies dates', () => {
  expect(formatLegiDate('2222-02-22')).toBe('date non fixée')
  expect(formatLegiDate('2999-01-01', 'debut')).toBe('date non fixée')
  expect(formatLegiDate('2999-01-01')).toBe('sans date de fin')
  expect(formatLegiDate('2020-01-01')).toBe('1er janvier 2020')
  const dates = versionDates({ etat: 'ABROGE_DIFF', dateDebut: '2999-01-01', dateFin: '2222-02-22' })
  expect(dates).toContain('Début de version : date non fixée')
  expect(dates).toContain('Fin : date non fixée')
  expect(formatPeriod('2022-12-25', '2222-02-22')).toBe(
    'depuis le 25 décembre 2022, fin à une date non fixée',
  )
  expect(formatPeriod('2222-02-22', null)).not.toContain('2222')
})
