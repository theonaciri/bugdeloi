import { expect, test } from 'bun:test'
import { findingArticle } from '@bugdeloi/core/finding-certificate'
import { FINDING_STATUSES } from '@bugdeloi/core/findings'
import {
  certificateSections,
  citedVersions,
  exportText,
  reviewText,
  sharingMetadata,
  stageExplanation,
} from './finding-review.ts'

const article = findingArticle('LEGIARTI999999999801@2020-01-01')
if (!article) throw Error('Version de test invalide')
const fixture = {
  id: 'F-2099-7022',
  type: 'REF_MORTE',
  status: 'withdrawn',
  statusLabel: 'Retirée',
  claim: 'Cas de test',
  source: null,
  target: null,
  projectedTarget: null,
  articles: [article],
}

test('la consigne garde le retrait et les versions exactes, sans envoyer au guichet', () => {
  const { prompt } = reviewText(fixture)
  expect(prompt).toContain('contre-exemple')
  expect(prompt).toContain('disposition transitoire')
  expect(prompt).toContain('Retirée')
  expect(prompt).toContain('https://bugdeloi.theonaciri.fr/anomalies/F-2099-7022#donnees-techniques')
  expect(prompt).toContain('https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI999999999801')
  expect(prompt).not.toMatch(/\/desk|\/join|\/api\/travail/)
  expect(reviewText({ ...fixture, type: 'FALAISE' }).prompt).toContain('arrondis')
})

test('les rôles et les dates manquantes restent distincts des dates sans fin', () => {
  const projectedTarget = {
    ...article,
    dateDebut: null,
    dateFin: '2999-01-01',
    code: 'CSS',
    etat: null,
    num: null,
  }
  const [version] = citedVersions({ ...fixture, projectedTarget })
  expect(citedVersions({ ...fixture, projectedTarget })).toHaveLength(1)
  expect(version?.title).toContain('Article cité')
  expect(version?.dates).toContain('janvier 2020')
  expect(version?.dates).toContain('sans date de fin')
  expect(citedVersions(fixture)[0]?.dates).toContain('date inconnue')
  expect(reviewText({ ...fixture, articles: [] }).prompt).toContain('Aucune version renseignée')
})

test('chaque étape a son explication, la mise en avant peut précéder un verdict', () => {
  expect(new Set(FINDING_STATUSES.map(stageExplanation)).size).toBe(FINDING_STATUSES.length)
  expect(stageExplanation('published')).toContain('ne garantit')
  expect(stageExplanation('rejected')).toContain('mainteneur')
  expect(stageExplanation('candidate')).toContain('reste à examiner')
})
test('les pièces absentes ne sont pas inventées', () => {
  expect(
    certificateSections('{"credits":[],"pinned":{},"evidence":null}').every((x) => x.content === null),
  ).toBe(true)
  expect(certificateSections('{"evidence":{"resultat":0}}')[1]?.content).toContain('"resultat": 0')
})

test('les aperçus de partage indiquent le retrait ou le rejet, même sans message joint', () => {
  for (const [status, statusLabel] of [
    ['withdrawn', 'Retirée'],
    ['rejected', 'Écartée'],
  ] as const) {
    const metadata = sharingMetadata({ ...fixture, status, statusLabel }, 'Renvoi')
    expect(metadata.title).toStartWith(statusLabel)
    expect(metadata.title).toContain(fixture.id)
    expect(metadata.description).toContain(statusLabel)
  }
})

test('sans `evidence`, les entrées et résultats du balayage viennent de `proof`', () => {
  const [, section] = certificateSections('{"proof":{"deltaCentimes":-6121}}')
  expect(section?.title).toBe('Entrées et résultats du contrôle')
  expect(section?.content).toContain('-6121')
  expect(certificateSections('{"proof":{},"evidence":{"a":1}}')[1]?.title).toBe(
    'Entrées et résultats déclarés',
  )
})

test('l’export garde les deux contrôles indépendants, même quand ils divergent', () => {
  const certificate = JSON.stringify({
    independent_reproduction: { source: 'première', verdict: 'indéterminé' },
    independent_reproduction_dila_xml: { source: 'seconde', verdict: 'confirmé' },
  })
  const text = exportText({
    ...fixture,
    certificate,
    excerpts: [],
    signalLabel: null,
    qualification: null,
    removalReason: null,
    replay: null,
  } as unknown as Parameters<typeof exportText>[0])
  expect(text).toContain('Contrôle indépendant · première : indéterminé')
  expect(text).toContain('Contrôle indépendant · seconde : confirmé')
})
