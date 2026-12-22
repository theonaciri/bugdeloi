import { expect, test } from 'bun:test'
import { CODES } from '@bugdeloi/core/legi'
import { buildContext } from '../context.ts'
import { art, CODES_FIXTURE, ctxOf } from '../fixtures.ts'
import { DEFAULT_DETECTORS } from './index.ts'
import { detector, scan } from './subdivision-abrogee.ts'

const code = {
  ...(CODES_FIXTURE[0] as (typeof CODES_FIXTURE)[number]),
  code: 'CT',
  title: CODES.CT.title,
  textId: CODES.CT.id,
}
const source = {
  id: 'LEGIARTI000030190792',
  num: 'D2135-34',
  etat: 'VIGUEUR',
  debut: '2015-02-01',
  textId: code.textId,
}
const target = {
  id: 'LEGIARTI000051219948',
  num: 'L2135-10',
  etat: 'VIGUEUR',
  debut: '2025-02-16',
  textId: code.textId,
}
const text = "Le taux de la contribution prévue au II de l'article L. 2135-10 est fixé à 0,016 %."
const marker = 'II. ― (Abrogé) ;'
function detect(html: string, lines: string[], etat = 'VIGUEUR') {
  return scan(
    ctxOf(
      [
        { ...source, html },
        {
          ...target,
          etat,
          fin: etat === 'ABROGE' ? '2026-01-01' : null,
          html: lines.map((t) => `<p>${t}</p>`).join(''),
        },
      ],
      [],
      [],
      [code],
    ),
  ).candidates
}

test('D2135-34 cite le II abrogé de L2135-10', () => {
  expect(DEFAULT_DETECTORS).toContain(detector)
  expect(detect(text, [marker])).toMatchObject([
    {
      type: 'REF_MORTE',
      legalUnits: [`${source.id}@2015-02-01`, `${target.id}@2025-02-16`],
      proof: { citation: { cited: "au II de l'article L. 2135-10" }, passage: { text: 'II. - (Abrogé) ;' } },
    },
  ])
})
test('un seul constat par couple, dans la bonne subdivision', () => {
  const nested = text.replace('au II', 'au 2° du I')
  const lines = ['I. Liste :', '2° (abrogé)', 'II. Suite :', '2° Texte.']
  expect(detect(`${nested} ${nested}`, lines)).toHaveLength(1)
  expect(detect(nested.replace('du I ', 'du II '), lines)).toHaveLength(0)
})
test('absence, ambiguïté et mention dans une phrase ne suffisent pas', () => {
  for (const lines of [
    ['I. (Abrogé)'],
    ['II. Texte.', marker],
    ['II. Texte.', 'III. (Abrogé)'],
    ['II. (Sans objet)'],
    ['II. Le décret est abrogé.'],
    ['II. (Supprimé)'],
    [marker, 'Une condition demeure.'],
    ['« Extrait :', marker, 'III. Fin. »'],
  ])
    expect(detect(text, lines)).toHaveLength(0)
  expect(detect(text, [marker], 'ABROGE')).toHaveLength(0)
})
test('rédactions datées, transitions et autre code', () => {
  for (const suffix of [
    'dans sa rédaction antérieure',
    'en vigueur au 1er janvier 2014',
    'à titre transitoire',
    'du code de la sécurité sociale',
    'pour les opérations conclues entre le 1er janvier 1996 et le 31 décembre 2015',
  ])
    expect(detect(text.replace(' est fixé', ` ${suffix} est fixé`), [marker])).toHaveLength(0)
})

test('un titre cité ne peut pas servir de parent à un numéro hors citation', () => {
  expect(
    detect(text.replace('au II', 'au 2° du I'), [
      'II. Liste :',
      'Extrait : «',
      'I. Citation.',
      'Fin. »',
      '2° (Abrogé)',
    ]),
  ).toHaveLength(0)
})

test('lecture incomplète si la source ou la cible en vigueur manque de contenu', () => {
  const from = art({ ...source, html: text })
  const to = art({ ...target, html: marker })
  for (const content of [from.content, to.content]) {
    const ctx = buildContext({
      codes: [code],
      articles: [from.row, to.row],
      contents: [content],
      upcomingContents: [],
      citations: [],
      endOfLife: [],
    })
    const result = scan(ctx, { only: new Set([source.id]) })
    expect(result.incomplete).toEqual([source.id])
    expect(result.candidates).toHaveLength(0)
  }
})
