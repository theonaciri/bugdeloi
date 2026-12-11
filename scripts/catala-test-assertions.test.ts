import { expect, test } from 'bun:test'
import { testsWithoutAssertion } from './catala-test-assertions.ts'

const valid = `#[test]
  déclaration champ d'application TestValide:
  champ d'application TestValide:
    assertion vrai`

test('l’assertion du test suivant ne couvre pas une déclaration multiligne', () => {
  expect(
    testsWithoutAssertion(`#[test]
  # commentaire

  déclaration champ d'application
    TestVide
    :
  champ d'application TestVide:
${valid}`),
  ).toEqual(['TestVide'])
})

test('une suite d’attributs ne multiplie pas les déclarations', () => {
  expect(
    testsWithoutAssertion(`${'#[test]\n'.repeat(20000)}
#[test] déclaration champ d'application TestVide:
${valid}`),
  ).toEqual(['TestVide'])
})

test('un attribut ne porte pas sur la déclaration suivante', () => {
  expect(
    testsWithoutAssertion(`#[test]
déclaration structure Exemple:
déclaration champ d'application Autre:
${valid}`),
  ).toEqual([])
})
