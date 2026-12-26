import { expect, test } from 'bun:test'
import { lireDeclaration } from '@bugdeloi/core/traduction'
import {
  DECLARATION_RECETTES,
  fixtureRecettesCatala,
} from '../../../../../scripts/fixtures/recettes-catala.ts'
import { RECETTES_CAT, recettesCatala } from './travail-recettes-catala.ts'

function declaration(source: string) {
  const d = lireDeclaration(source)
  if (!d) throw new Error('Déclaration illisible')
  return d
}

test('les recettes transmises proviennent des mêmes expressions que la fixture assemblée par le guichet', () => {
  const d = declaration(DECLARATION_RECETTES)
  const texte = recettesCatala(d)
  const fixture = fixtureRecettesCatala()
  for (const expression of Object.values(RECETTES_CAT)) {
    expect(texte).toContain(expression)
    expect(fixture).toContain(expression)
  }
  expect((fixture.match(/#\[test\]/g) ?? []).length).toBe(3)
  expect(texte).toContain('fin EXCLUE')
  expect(texte).toContain('jamais un départage juridique implicite')
})

test('pas de catalogue dans une interface scalaire, mais les listes des types imbriqués sont reconnues', () => {
  const scope =
    "déclaration champ d'application Exemple:\n  entrée dossier contenu Dossier\n  résultat issue contenu booléen"
  expect(recettesCatala(declaration(scope))).toBe('')
  expect(
    recettesCatala(
      declaration(`déclaration structure Dossier:\n  donnée lignes contenu liste de entier\n\n${scope}`),
    ),
  ).toContain('Pliage')
})
