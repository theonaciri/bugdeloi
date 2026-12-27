import { expect, test } from 'bun:test'
import { sha256Hex } from '@bugdeloi/core/legi'
import { AS_OF, CODES_FIXTURE, ctxOf, link, TEXT_B } from '../fixtures.ts'
import { scan } from './ref-morte-hors-corpus.ts'

const id = 'LEGIARTI000006824828'
const cid = 'LEGITEXT000006070633'
const titre = 'Code général des collectivités territoriales'
const label = `${titre} - art. L3231-7 (Ab)`
const lien = link(id, 'LEGIARTI000006391765', 'L3231-7', { targetCid: cid, label })
const texte =
  "Les dispositions des articles L. 3231-4, L. 3231-7, L. 2252-1 et L. 2252-2 du code général des collectivités territoriales, ne sont pas applicables aux garanties d'emprunt ou aux cautionnements accordés respectivement par un département ou une commune pour les opérations de construction, d'acquisition ou d'amélioration de logements réalisées avec le bénéfice des prêts aidés par l'Etat."
function contexte(html = texte, liens = [lien]) {
  const ctx = ctxOf(
    [{ id, num: 'L312-4-1', etat: 'VIGUEUR', debut: '2005-01-01', textId: 'LEGITEXT000006074096', html }],
    liens,
    [],
    [{ ...CODES_FIXTURE[0]!, code: 'CCH', textId: 'LEGITEXT000006074096' }, CODES_FIXTURE[1]!],
  )
  const s = ctx.inForce[0]!
  s.textSha256 = sha256Hex(s.contentText)
  return ctx
}

test('CCH L312-4-1 depuis le 01/01/2005 : mention explicite au sein de la liste CGCT', () => {
  const ctx = contexte(texte, [lien, lien])
  expect(ctx.inForce[0]?.textSha256).toBe('c2fa53c05a0b29c3665c78c5ec4c60179e7481a24ec6f62a50806f4617465cc4')
  expect(scan(ctx).candidates).toMatchObject([
    {
      sourceId: id,
      type: 'REF_MORTE',
      signal: 'faible',
      proof: {
        projection_date: AS_OF,
        links: [{ label }],
        text_mentions: { first: { cited: 'L. 3231-7' } },
        reading:
          "L'article visé n'est pas dans les codes ingérés ; son état vient de la seule étiquette du lien LEGI.",
      },
    },
  ])
  expect(scan(ctx, { only: new Set(['autre']) }).candidates).toEqual([])
  expect(scan(contexte(texte, [{ ...lien, label: label.replace('(Ab)', '(AbD)') }])).candidates).toHaveLength(
    1,
  )
})
test('état absent, contraire ou cible déjà chargée', () => {
  for (const autre of [null, titre, ...['V', 'M', 'T', 'VT'].map((e) => label.replace('Ab', e))])
    expect(scan(contexte(texte, [{ ...lien, label: autre }])).candidates).toEqual([])
  expect(scan(contexte(texte, [lien, { ...lien, label: label.replace('Ab', 'V') }])).candidates).toEqual([])
  expect(scan(contexte(texte, [{ ...lien, targetCid: TEXT_B }])).candidates).toEqual([])
  expect(scan(contexte(texte, [{ ...lien, targetNum: 'L3231-4' }])).candidates).toEqual([])
})
test('numéro absent, autre code, plage, citation rapportée, transition ou rédaction historique', () => {
  const ref = "l'article L. 3231-7 du code général des collectivités territoriales"
  for (const html of [
    texte.replace('3231-7', '3231-70'),
    texte.replace('territoriales', 'locales'),
    'Les articles L. 3231-7 à L. 3231-9 du code général des collectivités territoriales.',
    `Les mots " ${ref} " sont supprimés.`,
    `Selon ${ref} dans sa rédaction antérieure.`,
    `À titre transitoire, ${ref} reste applicable.`,
    `Jusqu'au prochain renouvellement, ${ref} reste applicable.`,
    `<p>Tableau de concordance</p><p>${texte}</p>`,
  ])
    expect(scan(contexte(html)).candidates).toEqual([])
})

test('une source altérée ne couvre pas les constats antérieurs', () => {
  const ctx = contexte(texte, [lien, lien])
  for (const source of ctx.inForce) source.contentText = 'Texte altéré'
  expect(scan(ctx)).toMatchObject({ candidates: [], incomplete: [id] })
})

test('CR R442-3 (LEGIARTI000006842379, 2001-06-01) — application territoriale', () => {
  const html =
    "Les règles relatives aux modalités d'application de l'article L. 131-3 du code des communes applicable à Mayotte concernant les routes à grande circulation sont fixées par l'article R. 131-3 du même code."
  const local = link(id, 'LEGIARTI000006345471', 'L131-3', {
    targetCid: 'LEGITEXT000006070162',
    label: 'CODE DES COMMUNES. - art. L131-3 (Ab)',
  })
  expect(scan(contexte(html, [local])).candidates).toEqual([])
  expect(
    scan(
      contexte(
        html.replace(
          / applicable (à Mayotte concernant les routes à grande circulation|dans cette collectivité)/u,
          '',
        ),
        [local],
      ),
    ).candidates,
  ).toHaveLength(1)
})

test('CR R442-5 (LEGIARTI000006842382, 2001-06-01) — application territoriale', () => {
  const html =
    "Pour l'application de l'article R. 411-5 à Mayotte, la référence à l'article L. 2215-1 du code général des collectivités territoriales est remplacée par la référence à l'article L. 131-13 du code des communes applicable dans cette collectivité."
  const local = link(id, 'LEGIARTI000006345480', 'L131-13', {
    targetCid: 'LEGITEXT000006070162',
    label: 'CODE DES COMMUNES. - art. L131-13 (Ab)',
  })
  expect(scan(contexte(html, [local])).candidates).toEqual([])
  expect(
    scan(
      contexte(
        html.replace(
          / applicable (à Mayotte concernant les routes à grande circulation|dans cette collectivité)/u,
          '',
        ),
        [local],
      ),
    ).candidates,
  ).toHaveLength(1)
})

test('intégrité du texte et des alinéas même sans étiquette ou sans lien', () => {
  for (const liens of [[], [{ ...lien, label: null }]]) {
    const ctx = contexte(texte, liens)
    for (const source of ctx.inForce) source.contentText = 'Altéré.'
    expect(scan(ctx)).toMatchObject({ candidates: [], incomplete: [id] })
  }
  const ctx = contexte()
  for (const source of ctx.inForce) source.paragraphs = ['Autre texte.']
  expect(scan(ctx)).toMatchObject({ candidates: [], incomplete: [id] })
})

test('portée territoriale en relative ou en coordination', () => {
  const local = link(id, 'LEGIARTI000006345480', 'L131-3', {
    targetCid: 'LEGITEXT000006070162',
    label: 'CODE DES COMMUNES. - art. L131-3 (Ab)',
  })
  for (const html of [
    "Les règles de l'article L. 131-3 du code des communes, qui est applicable à Mayotte, s'appliquent.",
    "Les règles de l'article L. 131-3 du code des communes, modifié et applicable dans cette collectivité, s'appliquent.",
  ])
    expect(scan(contexte(html, [local])).candidates).toEqual([])
})

test('preuve stable pour deux identifiants cibles et un doublon', () => {
  const autre = { ...lien, targetId: 'LEGIARTI000006391766' }
  const a = scan(contexte(texte, [autre, lien, lien]))
  expect(a).toEqual(scan(contexte(texte, [lien, autre])))
  expect(a.candidates).toMatchObject([
    { proof: { links: [{ target_id: lien.targetId }, { target_id: autre.targetId }] } },
  ])
})

test('la portée territoriale s’étend à toute la liste et cesse à la phrase suivante', () => {
  const local = (num: string, cible: string) =>
    link(id, cible, num, {
      targetCid: 'LEGITEXT000006070162',
      label: `CODE DES COMMUNES. - art. ${num} (Ab)`,
    })
  const liens = [local('L131-3', 'LEGIARTI000006345471'), local('L131-13', 'LEGIARTI000006345480')]
  const compter = (html: string) => scan(contexte(html, liens)).candidates.length
  const liste = 'Les règles des articles L. 131-3 et L. 131-13 du code des communes'
  const relative = ", qui est applicable à Mayotte, s'appliquent."
  expect(compter(liste + relative)).toBe(0)
  expect(compter(liste + " s'appliquent.")).toBe(2)
  for (const milieu of ['L. 131-4', 'R*. 131-4']) {
    const trois = liste.replace(' et', ', ' + milieu + ' et')
    expect(compter(trois + relative)).toBe(0)
    expect(compter(trois + " s'appliquent.")).toBe(2)
  }
  expect(compter(liste + ', qui est applicable dans les conditions de l’article R.* 123-1 à Mayotte.')).toBe(
    0,
  )
  expect(compter(liste + " s'appliquent. Une autre règle est applicable à Mayotte.")).toBe(2)
})
