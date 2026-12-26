import { expect, test } from 'bun:test'
import { detect } from './organisme-dissous.ts'
import { organismes } from './organismes.ts'

const nom = organismes[0].nom
const article = {
  id: 'LEGIARTI000021431100',
  num: 'D5134-157',
  dateDebut: '2009-04-01',
  dateFin: null,
  etat: 'VIGUEUR',
  textSha256: 'test',
  contentText:
    "L'aide financière de l'Etat mentionnée à l'article L. 5134-108, forfaitaire, est versée par l'Agence nationale pour la cohésion sociale et l'égalité des chances.",
}
test('D. 5134-157 à la date de projection', () => {
  expect(detect(article, '2015-12-31')).toEqual([])
  for (const date of ['2016-01-01', '2026-01-01']) {
    expect(detect(article, date)).toMatchObject([
      { status: 'candidate', org: { source: 'LEGIARTI000030024249' } },
    ])
  }
  expect(detect({ ...article, dateFin: '2016-01-01' }, '2016-01-01')).toEqual([])
})
test('contexte historique, transfert, sigle et nom inconnu', () => {
  for (const contentText of [
    organismes[0].citation,
    `Avant sa dissolution, le paiement est assuré par l'${nom}.`,
    `Le paiement est assuré par l'${nom} jusqu'au transfert.`,
    `En 2014, le paiement est assuré par l'${nom}.`,
    "L'Acsé verse une aide.",
    "L'Agence fictive verse une aide.",
  ]) {
    expect(detect({ ...article, contentText }, '2026-01-01')).toEqual([])
  }
})
test('nom complet de chaque organisme, apostrophe typographique', () => {
  for (const org of organismes) {
    expect(detect({ ...article, contentText: `L’${org.nom} assure le paiement.` }, org.date)).toHaveLength(1)
  }
})
