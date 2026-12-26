import { expect, test } from 'bun:test'
import { normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import rows from '../../fixtures/substitution-casf.json'
import { buildContext } from '../context.ts'
import { CODES_FIXTURE } from '../fixtures.ts'
import { lireSubstitutions, presence, relever } from './substitution-mots.ts'

const source = rows.find((v) => v.num === 'L560-2')!
const cible = rows.find((v) => v.id === 'LEGIARTI000049391874')!
function contexte(asOf: string, articles = rows) {
  return buildContext({
    articles,
    codes: [{ ...CODES_FIXTURE[0]!, code: 'CASF', textId: source.textId, asOf }],
    citations: [],
    endOfLife: [],
    contents: articles.map((v) => ({ ...v, contentText: normalizeLegalText(v.contentHtml) })),
  })
}
function lire(asOf: string, articles = rows) {
  return relever(
    lireSubstitutions(contexte(asOf, articles)),
    new Map(articles.map((v) => [v.id, v.contentHtml])),
  )
}
function modifier(v: typeof cible, contentHtml: string) {
  return { ...v, contentHtml, textSha256: sha256Hex(normalizeLegalText(contentHtml)) }
}

test('LEGI CASF : la commission figure au rang 2 en 2000, au rang 4 en 2004 puis disparaît', () => {
  const ancien = contexte('2000-12-23')
  expect(ancien.inForce).toHaveLength(1)
  expect(presence(ancien.inForce[0]!.paragraphs[1]!, 'la commission')).toBe('présent')
  expect(lire('2000-12-23').candidats).toEqual([])
  const inter = contexte('2004-03-02').versions.get('LEGIARTI000006796589')!
  expect(presence(inter.paragraphs[3]!, 'la commission')).toBe('présent')
  expect(lire('2004-03-02').candidats).toMatchObject([
    { rang: 2, absence: 'alinéa cité seulement', segment: { rank: 2 } },
  ])
  expect(lire('2026-12-26').candidats).toMatchObject([
    {
      absence: 'article entier',
      rang: 2,
      avant: 'la commission',
      apres: "l'organisme",
      target: { id: cible.id },
    },
  ])
})

test('citations multiples, datées, adaptées, imbriquées ou non fermées', () => {
  for (const html of [
    source.contentHtml.replace('132-6,', '132-6 et de l’article L. 132-7,'),
    source.contentHtml.replace('132-6,', '132-6 dans sa rédaction au 2 mars 2004,'),
    '<p>Dans sa rédaction résultant de la loi.</p>' + source.contentHtml,
    source.contentHtml.replace('commission "', 'commission'),
    source.contentHtml.replace('organisme "', 'organisme'),
    '<p>« Texte :</p>' + source.contentHtml + '<p>»</p>',
  ])
    expect(lire('2026-12-26', [modifier(source, html), cible]).candidats).toEqual([])
})
test('ambiguïté, texte altéré, variantes et rang incertain', () => {
  const absent = (...articles: typeof rows) => expect(lire('2026-12-26', articles).candidats).toEqual([])
  absent(source)
  absent(source, cible, { ...cible, id: 'LEGIARTI000000000001', versionIds: ['LEGIARTI000000000001'] })
  absent(source, { ...cible, textSha256: '0'.repeat(64) })
  absent({ ...source, textSha256: '0'.repeat(64) }, cible)
  for (const texte of ['La COMMISSION', 'Les commissions', 'la commission', 'Une commission'])
    absent(source, modifier(cible, `<p>${texte}.</p>`))
  absent(source, modifier(cible, '<p>La commission.<br/>Autre phrase.</p>'))
  absent(source, modifier(cible, '<p>La commission.</p><p>1° Une liste.</p>'))
  expect(presence('Les organismes locaux', 'l’organisme local')).toBe('variante')
})

test('rang après le numéro et guillemets français', () => {
  const s = modifier(
    source,
    '<p>À l’article L. 132-6, alinéa 2, les mots : « la commission » sont remplacés par les mots : « le conseil ».</p>',
  )
  const t = modifier(cible, '<p>La commission.</p><p>Une autre phrase.</p>')
  expect(lire('2026-12-26', [s, t]).candidats).toMatchObject([{ rang: 2, absence: 'alinéa cité seulement' }])
})
