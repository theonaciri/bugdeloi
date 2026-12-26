import { expect, test } from 'bun:test'
import {
  articlesNommes,
  type Cible,
  citationsLitterales,
  estCitee,
  resoudre,
  subdivisionTemporelleALire,
} from './renvois.ts'

test('chaque article nommé garde son préfixe, son astérisque et son suffixe', () => {
  const cas: [string, string[]][] = [
    ['aux articles 4, 5 et 6', ['4', '5', '6']],
    ['les articles 4 à 8 du présent code', ['4', '8']],
    ["l'article 4 B et l'article 200 quater A", ['4 B', '200 quater A']],
    ['articles 39 quinquies GA, 4 bis ou 1er', ['39 quinquies GA', '4 bis', '1']],
    ['prévu à l’article L.O. 132-2-1 et aux articles L. 412-3, L. 412-4', ['L412-3', 'L412-4', 'LO132-2-1']],
    ['article R. *123-4 et R.* 123-5', ['R*123-4', 'R*123-5']],
    ["L'enfant qui a 5 ans. A 5 ans, le 1° de l'article 7.", ['7']],
    ["l'article 4, 3 euros", ['4']],
    ["aux dispositions de l'article 4 B.", ['4 B']],
    ["de l'article 4 bis. L. 5", ['4 bis', 'L5']],
  ]
  for (const [texte, attendus] of cas) expect(articlesNommes(texte).sort()).toEqual([...attendus].sort())
})

test('une citation ne raccourcit jamais une référence', () => {
  expect(estCitee('Les articles 4, 5 et 6 sont applicables.', '4, 5 et 6')).toBe(true)
  expect(estCitee("Le 1 de l'article 4 B s'applique.", "1 de l'article 4 B")).toBe(true)
  expect(estCitee("L'article 4 B s'applique.", '4')).toBe(false)
  expect(estCitee("L'article R. 331-50 s'applique.", 'R. 331-5')).toBe(false)
  expect(estCitee("L'article R. 331-5 s'applique.", 'R331-5')).toBe(true)
  expect(estCitee("L'article R. 331-5 s'applique.", '.')).toBe(false)
})

test('aucun identifiant n’est attribué au moindre doute', () => {
  const cible = (num: string, textId = 'CSS', code = 'Code de la sécurité sociale'): Cible => ({
    legiarti: `LEGI-${num}`,
    num,
    textId,
    code,
    dateDebut: null,
  })
  const lire = (cle: string, texte: string, ...cibles: Cible[]) =>
    resoudre(cle, texte, 'CSS', cibles)?.legiarti ?? null
  const civil = (num: string) => cible(num, 'CC', 'Code civil')
  expect(lire('4', "l'article 4", cible('4'))).toBe('LEGI-4')
  expect(lire('4 B', "l'article 4 B", cible('4'))).toBeNull()
  expect(lire('4 bis', "l'article 4 bis", cible('4'))).toBeNull()
  expect(lire('LO123', "l'article L.O. 123", cible('123'))).toBeNull()
  expect(lire('R*123', "l'article R. *123", cible('R123'))).toBeNull()
  expect(lire('L12', "l'article L. 12 du code civil", civil('L12'))).toBe('LEGI-L12')
  expect(lire('L12', 'articles L. 12 du présent code et L. 13 du code civil', civil('L12'))).toBeNull()
  expect(lire('L12', "l'article L. 12 du code civil", cible('L12'))).toBeNull()
  expect(lire('L12', 'articles L. 12 et L. 13 du code civil.', civil('L12'))).toBe('LEGI-L12')
  expect(lire('L12', "l'article L. 12 du code civil local", civil('L12'))).toBeNull()
  expect(lire('L12', "l'article L. 12 du présent code.", cible('L12'))).toBe('LEGI-L12')
  expect(lire('1', "l'article 1er de la Constitution", cible('1'))).toBeNull()
  expect(lire('1', "l'article 1er de cette charte", cible('1'))).toBeNull()
  expect(lire('4', "l'article 4 B.", cible('4'))).toBeNull()
  expect(lire('4', "l'article 4 de la loi n° 78-17", cible('4'))).toBeNull()
  expect(lire('4', "l'article 4, dans sa rédaction antérieure", cible('4'))).toBeNull()
})

test('une subdivision temporelle incertaine ne dégrade pas les références sans alinéa', () => {
  const text = 'Les articles R. 742-6 (2e, 3e, 4e, 5e et 7e alinéa) et R. 742-7 sont applicables.'
  expect(subdivisionTemporelleALire('R742-6', text, '1988-07-01', '2019-01-01')).toBe(true)
  expect(subdivisionTemporelleALire('R742-7', text, '1988-07-01', '2019-01-01')).toBe(false)
  expect(subdivisionTemporelleALire('R742-6', text, '2020-07-01', '2019-01-01')).toBe(false)
  expect(
    subdivisionTemporelleALire('R742-6', "au deuxième alinéa de l'article R. 742-6", '1988-07-01', null),
  ).toBe(true)
  expect(
    subdivisionTemporelleALire(
      'R742-7',
      'aux 2e alinéas des articles R. 742-6 et R. 742-7',
      '1988-07-01',
      '2019-01-01',
    ),
  ).toBe(true)
})

test('Les formulations proposées correspondent au validateur et conservent les groupes', () => {
  const texte = 'Les articles L. 123-1, 123-2 et 123-3, ainsi que les articles 4 à 8 sont applicables.'
  const cites = citationsLitterales(texte)
  expect(cites).toEqual(['L. 123-1, 123-2 et 123-3', '4 à 8'])
  expect(cites.every((c) => estCitee(texte, c))).toBe(true)
  expect([...new Set(cites.flatMap(articlesNommes))].sort()).toEqual(articlesNommes(texte).sort())
  expect(estCitee(texte, 'L. 123-2')).toBe(false)
})

test('une subdivision numérique vise un rang de l’article, pas toutes les références du segment', () => {
  const text =
    "Les articles R. 731-4 à R. 731-7 ne sont pas applicables aux institutions mentionnées au 3° de l'article R. 731-2."
  expect(subdivisionTemporelleALire('R731-2', text, '1987-12-19', '1988-05-08')).toBeTrue()
  expect(subdivisionTemporelleALire('R731-4', text, '1987-12-19', '1988-05-08')).toBeFalse()
  expect(subdivisionTemporelleALire('R731-2', text, '1988-05-08', '1988-05-08')).toBeFalse()
})
