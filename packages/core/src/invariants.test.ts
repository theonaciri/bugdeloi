import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { assertionsPrincipales, extraireInvariants, invariantsManquants } from './invariants.ts'
import { lireDeclaration } from './traduction.ts'

function lire(id: string) {
  const fiche = readFileSync(
    new URL(`../../../corpus/analyses/LEGIARTI000006${id}.md`, import.meta.url),
    'utf8',
  )
  const d = lireDeclaration(fiche.split('```catala')[1]?.split('```')[0] ?? '')
  if (!d) throw Error(id)
  return extraireInvariants(fiche, d)
}
test('L7123-31 et L7123-9 demandent chacune deux montants', () => {
  for (const id of ['904631', '904605']) {
    const contraintes = lire(id)
    expect(contraintes).toHaveLength(2)
    const conditions = contraintes.map(
      (i) => `selon ${i.entree} sous forme -- Absent : vrai -- Présent contenu m : m >= 0 €`,
    )
    for (const n of [0, 1, 2])
      expect(
        invariantsManquants(contraintes, ['date_d_application >= |2008-05-01|', ...conditions.slice(0, n)]),
      ).toHaveLength(2 - n)
  }
})
test('L2344-3, sièges et champs de listes distincts', () => {
  expect(
    lire('902195')
      .map((i) => i.sens)
      .sort(),
  ).toEqual(['>= 0', '>= 0', '>= 0', '>= 0', 'référence', 'unique', 'unique'])
})
test('L2342-10, L2222-6 et A931-3-33', () => {
  for (const id of ['902168', '901668', '734993', '683405']) expect(lire(id)).toEqual([])
})
test('seules les assertions du champ principal comptent', () => {
  expect(
    assertionsPrincipales(
      [
        "champ d'application A:\n  # assertion x >= 0\n  assertion y >= 0\nchamp d'application Test:\n  assertion x >= 0",
      ],
      'A',
    ),
  ).toEqual(['y >= 0\n'])
})

test('diviseur strict, date et borne inversée, sans accepter le mauvais sens', () => {
  const d = lireDeclaration(
    "déclaration champ d'application A:\n  entrée x contenu entier\n  entrée y contenu entier\n  entrée d contenu date\n  entrée E contenu date",
  )
  if (!d) throw Error()
  const i = extraireInvariants('0 <= x. `y` (strictement positif, diviseur). d n’est pas postérieure à E.', d)
  expect(i).toHaveLength(3)
  expect(invariantsManquants(i, ['x >= 0', 'y >= 0', 'E >= d']).map((c) => c.entree)).toEqual(['y'])
  expect(extraireInvariants('Si x >= 0, la règle vaut. Le montant peut être positif ou nul.', d)).toEqual([])
})

test('une valeur négative qui donne MesuresÀQualifier reste recevable', () => {
  const fiche = readFileSync(
    new URL('../../../corpus/analyses/LEGIARTI000018531445.md', import.meta.url),
    'utf8',
  )
  const d = lireDeclaration(fiche.split('```catala')[1]?.split('```')[0] ?? '')
  if (!d) throw Error()
  expect(extraireInvariants(fiche, d)).toEqual([])
})
