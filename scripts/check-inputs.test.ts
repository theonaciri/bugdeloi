import { expect, test } from 'bun:test'
import { inputProblems } from './check-inputs.ts'

const programme = (suite = '') => [
  [
    "déclaration champ d'application Exemple:",
    '  entrée date_d_application contenu date',
    '  entrée salaire contenu optionnel de argent',
    '  entrée notification contenu date',
    '  résultat r contenu booléen',
    "champ d'application Exemple:",
    '  définition r égal à vrai',
    suite,
  ].join('\n'),
]

test('une quantité sans borne et une date jamais comparée sont refusées', () => {
  const problemes = inputProblems(programme())
  expect(problemes).toHaveLength(2)
  expect(problemes[0]).toContain('« salaire » accepte une valeur négative')
  expect(problemes[1]).toContain('« notification » peut être postérieure')
})

test('une assertion sur plusieurs lignes et une comparaison suffisent', () => {
  const suite = [
    '  assertion (selon salaire sous forme',
    '    -- Absent : vrai',
    '    -- Présent contenu s : s >= 0 €)',
    '  assertion notification <= date_d_application',
  ].join('\n')
  expect(inputProblems(programme(suite))).toEqual([])
})

test('une exception se dit avec sa raison, et un essai ou un commentaire ne valent pas borne', () => {
  const admises = [
    '  # Valeur négative admise : salaire — régularisation de paie.',
    '  # Date à venir admise : `notification` : échéance prévue.',
  ].join('\n')
  expect(inputProblems(programme(admises))).toEqual([])
  expect(inputProblems(programme('  # Valeur négative admise : salaire'))).toHaveLength(2)
  expect(
    inputProblems(programme('  # assertion salaire >= 0 € et notification <= date_d_application')),
  ).toHaveLength(2)
  expect(
    inputProblems(programme('#[test]\n  assertion salaire >= 0 € et notification <= date_d_application')),
  ).toHaveLength(2)
})
