import { expect, test } from 'bun:test'
import { type ArticleRow, markedRanges, preview, reusedNumber, textRefs, textViews } from './finding-texts.ts'

const [CITE, ORIGINE, ACTUEL] = [
  'LEGIARTI999999999811',
  'LEGIARTI999999999812',
  'LEGIARTI999999999813',
] as const
const version = (id: string, num: string, date_debut: string, date_fin: string, etat: string) => ({
  id,
  num,
  code: 'CSS',
  etat,
  date_debut,
  date_fin,
  text_sha256: `empreinte-${id}`,
})
// Le numéro est réemployé en 2020, la version qui le porte à la date du contrôle est plus récente.
const certificate = JSON.stringify({
  subtype: 'numero_reutilise',
  proof: {
    source: version(CITE, 'D1-1', '1994-03-22', '2999-01-01', 'VIGUEUR'),
    target: version(ORIGINE, 'L1-24', '1985-12-21', '2007-12-22', 'ABROGE'),
    projected_target: version(ACTUEL, 'L1-24', '2026-07-23', '2028-01-01', 'ABROGE_DIFF'),
    reemploi: '2020-12-16',
  },
})
const item = {
  certificate,
  source: { id: CITE, dateDebut: '1994-03-22' },
  projectedTarget: { id: ORIGINE },
  target: null,
  articles: [CITE, ORIGINE, ACTUEL].map((id) => ({ id, dateDebut: null })),
}
const row = (id: string, contentText: string, textSha256 = `empreinte-${id}`): ArticleRow => ({
  id,
  num: null,
  codeTitle: 'Code de test',
  dateDebut: null,
  dateFin: null,
  etat: null,
  contentText,
  textSha256,
})
const excerpts = [{ before: "à l'article ", marked: 'L. 1-24', after: ' est fixé' }]

test('numéro réutilisé : article qui cite, article d’origine, article actuel, avec leurs dates', () => {
  const views = textViews(
    textRefs(item),
    [
      row(CITE, "Le délai prévu à l'article L. 1-24 est fixé à douze mois."),
      row(ORIGINE, 'Ancien texte.'),
      row(ACTUEL, 'Texte actuel.'),
    ],
    excerpts,
  )
  expect(views.map((v) => v.role)).toEqual([
    'Article qui cite',
    'Article d’origine',
    'Article qui porte ce numéro aujourd’hui',
  ])
  expect(views[0]?.full.filter((s) => s.marked).map((s) => s.text)).toEqual(['L. 1-24'])
  expect(views[1]?.dates).toContain('22 décembre 2007')
  // Le réemploi (2020) est antérieur à la version actuelle : les deux dates restent distinctes.
  expect(reusedNumber(certificate)?.reemploi).toBe('2020-12-16')
  expect(views[2]?.dates).toContain('23 juillet 2026')
  expect(views.some((v) => v.changed || v.missing)).toBe(false)
})

test('version absente ou modifiée : signalée, sans texte reconstitué', () => {
  const [cite, origine, actuel] = textViews(
    textRefs(item),
    [row(CITE, 'Texte corrigé.', 'autre-empreinte'), row(ACTUEL, '')],
    excerpts,
  )
  expect(cite?.changed).toBe(true)
  expect(origine).toMatchObject({ missing: true, full: [], preview: null, title: 'Article L1-24' })
  expect(actuel?.missing).toBe(true)
})

test('un passage répété ou introuvable n’est pas surligné au jugé', () => {
  expect(markedRanges('L. 1 puis encore L. 1', [{ before: '', marked: 'L. 1', after: '' }])).toEqual([])
  expect(markedRanges('rien', excerpts)).toEqual([])
})

test('texte long : début lisible, et le passage surligné reste visible', () => {
  const text = `Début. ${'mot '.repeat(600)}ICI la borne ${'fin '.repeat(300)}`
  const parts = preview(text, markedRanges(text, [{ before: '', marked: 'ICI la borne', after: '' }])) ?? []
  const shown = parts.map((p) => p.text).join('')
  expect(shown).toStartWith('Début.')
  expect(shown).toContain('[…]')
  expect(parts.find((p) => p.marked)?.text).toBe('ICI la borne')
  expect(shown.length).toBeLessThan(900)
  expect(preview('court', [])).toBeNull()
})

test('un seul texte quand le constat n’en cite qu’un', () => {
  const alone = {
    source: { id: CITE },
    projectedTarget: null,
    target: null,
    articles: item.articles.slice(0, 1),
  }
  expect(textRefs(alone)).toHaveLength(1)
})

test('un calcul nomme les articles qu’il utilise', () => {
  const computed = JSON.stringify({ proof: { versions: [{ id: ORIGINE, num: '12' }] } })
  const refs = textRefs({
    certificate: computed,
    source: { id: CITE },
    projectedTarget: null,
    target: null,
    articles: item.articles.slice(0, 2),
  })
  expect(refs.map((r) => r.role)).toEqual(['Article signalé', 'Article utilisé dans le calcul'])
})

test('l’état montré est celui de la version affichée, la fin plus tardive est dite à part', () => {
  const moved = JSON.stringify({
    subtype: 'numero_reutilise',
    proof: {
      target: version(ORIGINE, 'L1-24', '2014-12-25', '2015-12-23', 'MODIFIE'),
      target_last: version('LEGIARTI999999999814', 'L1-24', '2019-07-27', '2020-04-01', 'ABROGE'),
      projected_target: version(ACTUEL, 'L1-24', '2026-07-23', '2999-01-01', 'VIGUEUR'),
    },
  })
  const origin = textRefs({ ...item, certificate: moved })[1]
  expect(origin?.role).toBe('Article d’origine')
  expect(origin?.etat).toBe('MODIFIE')
  expect(origin?.dateFin).toBe('2015-12-23')
  expect(origin?.note).toContain('version plus tardive')
  expect(origin?.note).toContain('1er avril 2020')
  expect(textRefs(item)[1]?.note).toBeNull()
})
