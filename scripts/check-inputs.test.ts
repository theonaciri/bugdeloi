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

const scope = (nom: string, entrees: string[], regles: string[]) =>
  [
    `déclaration champ d'application ${nom}:`,
    ...entrees.map((e) => `  entrée ${e}`),
    '  résultat r contenu booléen',
    `champ d'application ${nom}:`,
    '  définition r égal à vrai',
    ...regles,
  ].join('\n')

test('chaque champ d’application répond pour ses propres entrées, même après un essai', () => {
  const entrees = ['date_d_application contenu date', 'salaire contenu argent', 'notification contenu date']
  const gardes = ['  assertion salaire >= 0 €', '  assertion notification <= date_d_application']
  const memesNoms = inputProblems([scope('A', entrees, gardes), scope('B', entrees, [])])
  expect(memesNoms).toHaveLength(2)
  expect(memesNoms.every((p) => p.startsWith('B :'))).toBe(true)
  const apresEssai = inputProblems([
    scope('A', entrees, gardes),
    `#[test]\n${scope('TestA', ['x contenu argent'], ['  assertion vrai'])}`,
    scope('B', ['prime contenu argent'], []),
  ])
  expect(apresEssai).toHaveLength(1)
  expect(apresEssai[0]).toContain('B : « prime »')
})

test('la borne doit porter sur l’entrée, dans un sens ou dans l’autre', () => {
  const un = (assertion: string) => inputProblems([scope('A', ['salaire contenu argent'], [assertion])])
  expect(un('  assertion 0 € <= salaire')).toEqual([])
  expect(un('  assertion salaire >= 0 €')).toEqual([])
  expect(un('  assertion salaire = salaire et 1 > 0')).toHaveLength(1)
  expect(un('  assertion salaire <= 1 000 €')).toHaveLength(1)
  expect(un('  assertion salaire >= -5 €')).toHaveLength(1)
  expect(un('  assertion -5 € <= salaire')).toHaveLength(1)
  expect(un('  assertion - 1 000 € < salaire')).toHaveLength(1)
})

test('seul le selon de l’entrée donne un nom à son contenu', () => {
  const entrees = ['salaire contenu optionnel de argent', 'prime contenu optionnel de argent']
  const croisee = [
    '  assertion (selon salaire sous forme',
    '    -- Absent : vrai',
    '    -- Présent contenu s : (selon prime sous forme',
    '      -- Absent : vrai',
    '      -- Présent contenu p : p >= 0 €))',
  ]
  const problemes = inputProblems([scope('A', entrees, croisee)])
  expect(problemes).toHaveLength(1)
  expect(problemes[0]).toContain('« salaire »')
})

test('un commentaire de fin de ligne ne pose pas la question', () => {
  const entrees = ['salaire contenu argent', 'notification contenu date']
  const corps = ['  assertion vrai # salaire >= 0 € et notification <= date_d_application']
  expect(inputProblems([scope('A', entrees, corps)])).toHaveLength(2)
})

test('un même nom local dans un selon voisin ne vaut pas pour l’autre entrée', () => {
  const entrees = ['salaire contenu optionnel de argent', 'prime contenu optionnel de argent']
  const voisins = [
    '  assertion (selon salaire sous forme',
    '    -- Absent : vrai',
    '    -- Présent contenu x : vrai)',
    '  et (selon prime sous forme',
    '    -- Absent : vrai',
    '    -- Présent contenu x : x >= 0 €)',
  ]
  const problemes = inputProblems([scope('A', entrees, voisins)])
  expect(problemes).toHaveLength(1)
  expect(problemes[0]).toContain('« salaire »')
})

test('une chaîne de dates jusqu’à la date d’application suffit', () => {
  const entrees = ['date_d_application contenu date', 'communication contenu date', 'opposition contenu date']
  const chaine = ['  assertion communication <= opposition et opposition <= date_d_application']
  expect(inputProblems([scope('A', entrees, chaine)])).toEqual([])
  expect(inputProblems([scope('A', entrees, ['  assertion communication <= opposition'])])).toHaveLength(2)
})
