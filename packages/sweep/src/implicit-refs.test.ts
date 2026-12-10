import { describe, expect, test } from 'bun:test'
import { buildContext, type SectionRow, sectionIndexOf } from './context.ts'
import { detector as renvoiSubdivision } from './detectors/renvoi-subdivision.ts'
import { AS_OF, art, CODES_FIXTURE, TEXT_A } from './fixtures.ts'
import {
  extractRelativeArticleRefs,
  extractSectionScopeRefs,
  resolveImplicitRefs,
  resolveRelativeArticle,
  resolveSectionScope,
} from './implicit-refs.ts'

const p = (...paragraphs: string[]) => paragraphs.map((t) => `<p>${t}</p>`).join('\n')

function buildTreeContext() {
  const sections: SectionRow[] = [
    {
      id: 'LEGISCTA_LIVRE1',
      textId: TEXT_A,
      parentId: null,
      path: `${TEXT_A}.LEGISCTA_LIVRE1`,
      depth: 1,
      position: 1,
      title: 'Livre I : Dispositions générales',
    },
    {
      id: 'LEGISCTA_TITRE1',
      textId: TEXT_A,
      parentId: 'LEGISCTA_LIVRE1',
      path: `${TEXT_A}.LEGISCTA_LIVRE1.LEGISCTA_TITRE1`,
      depth: 2,
      position: 1,
      title: 'Titre Ier : Principes',
    },
    {
      id: 'LEGISCTA_CHAP1',
      textId: TEXT_A,
      parentId: 'LEGISCTA_TITRE1',
      path: `${TEXT_A}.LEGISCTA_LIVRE1.LEGISCTA_TITRE1.LEGISCTA_CHAP1`,
      depth: 3,
      position: 1,
      title: 'Chapitre 1er : Champ',
    },
    {
      id: 'LEGISCTA_SEC1',
      textId: TEXT_A,
      parentId: 'LEGISCTA_CHAP1',
      path: `${TEXT_A}.LEGISCTA_LIVRE1.LEGISCTA_TITRE1.LEGISCTA_CHAP1.LEGISCTA_SEC1`,
      depth: 4,
      position: 1,
      title: 'Section 1 : Règles de base',
    },
    {
      id: 'LEGISCTA_SSEC1',
      textId: TEXT_A,
      parentId: 'LEGISCTA_SEC1',
      path: `${TEXT_A}.LEGISCTA_LIVRE1.LEGISCTA_TITRE1.LEGISCTA_CHAP1.LEGISCTA_SEC1.LEGISCTA_SSEC1`,
      depth: 5,
      position: 1,
      title: 'Sous-section 1 : Cas particuliers',
    },
  ]

  const a1 = art({
    id: 'LEGIARTI_1',
    num: 'L100-1',
    etat: 'VIGUEUR',
    debut: '2020-01-01',
    html: p("I.-Champ d'application.", 'II.-Modalités.'),
  })
  const a1Old = art({
    id: 'LEGIARTI_1_OLD',
    num: 'L100-1',
    etat: 'MODIFIE',
    debut: '2015-01-01',
    fin: '2020-01-01',
    html: p('Ancienne version.'),
  })
  const a2 = art({
    id: 'LEGIARTI_2',
    num: 'L100-2',
    etat: 'VIGUEUR',
    debut: '2020-01-01',
    html: p(
      "Dans les conditions prévues au II de l'article précédent et à l'article suivant.",
      'Voir aussi le présent chapitre et la présente sous-section.',
    ),
  })
  const a3 = art({
    id: 'LEGIARTI_3',
    num: 'L100-3',
    etat: 'VIGUEUR',
    debut: '2020-01-01',
    html: p(
      'Application des deux articles précédents.',
      'Voir aussi la présente section, le présent titre et le présent livre.',
    ),
  })
  const aHead = art({
    id: 'LEGIARTI_HEAD',
    num: 'L100-0',
    etat: 'VIGUEUR',
    debut: '2020-01-01',
    html: p("Mentionné à l'article précédent."),
  })
  const aOutside = art({
    id: 'LEGIARTI_OUT',
    num: 'L999-1',
    etat: 'VIGUEUR',
    debut: '2020-01-01',
    html: p("Voir l'article précédent."),
  })

  const ctx = buildContext({
    codes: CODES_FIXTURE,
    sections,
    articles: [
      { ...a1.row, sectionId: 'LEGISCTA_SSEC1', position: 1 },
      { ...a1Old.row, sectionId: 'LEGISCTA_SSEC1', position: 1 },
      { ...a2.row, sectionId: 'LEGISCTA_SSEC1', position: 2 },
      { ...a3.row, sectionId: 'LEGISCTA_SSEC1', position: 3 },
      { ...aHead.row, sectionId: 'LEGISCTA_SEC1', position: 1 },
      aOutside.row,
    ],
    contents: [a1.content, a2.content, a3.content, aHead.content, aOutside.content],
    citations: [],
    endOfLife: [],
  })
  return { ctx, asOf: AS_OF }
}

describe('implicit-refs', () => {
  test('extrait les renvois relatifs et écarte les introductions de citation et autres normes', () => {
    const refs = extractRelativeArticleRefs(
      "Au II de l'article précédent, à l'article suivant et aux deux articles précédents. " +
        "L'article R. 1 est remplacé par l'article suivant : « Art. R. 1 » " +
        "et à l'article précédent de la loi précitée.",
    )
    expect(refs.map((r) => ({ raw: r.raw, direction: r.direction, count: r.count }))).toEqual([
      { raw: 'article précédent', direction: 'prev', count: 1 },
      { raw: 'article suivant', direction: 'next', count: 1 },
      { raw: 'deux articles précédents', direction: 'prev', count: 2 },
    ])
  })

  test('extrait les renvois au contenant sans confondre sous-section et section', () => {
    const scopes = extractSectionScopeRefs(
      'Pour la présente sous-section, la présente section, le présent chapitre, le présent titre et le présent livre.',
    )
    expect(scopes.map((s) => s.targetKind)).toEqual(['sous-section', 'section', 'chapitre', 'titre', 'livre'])
  })

  test("résout l'article précédent, l'article suivant et les deux articles précédents en ignorant les versions hors vigueur", () => {
    const { ctx } = buildTreeContext()
    const a2 = ctx.versions.get('LEGIARTI_2')!
    const res2 = resolveImplicitRefs(ctx, a2)
    expect(res2.relativeArticles).toHaveLength(2)
    expect(res2.relativeArticles[0]).toMatchObject({
      status: 'resolu',
      sectionId: 'LEGISCTA_SSEC1',
    })
    if (res2.relativeArticles[0]?.status === 'resolu') {
      expect(res2.relativeArticles[0].targets.map((t) => t.id)).toEqual(['LEGIARTI_1'])
    }
    if (res2.relativeArticles[1]?.status === 'resolu') {
      expect(res2.relativeArticles[1].targets.map((t) => t.id)).toEqual(['LEGIARTI_3'])
    }

    const a3 = ctx.versions.get('LEGIARTI_3')!
    const res3 = resolveImplicitRefs(ctx, a3)
    expect(res3.relativeArticles).toHaveLength(1)
    if (res3.relativeArticles[0]?.status === 'resolu') {
      expect(res3.relativeArticles[0].targets.map((t) => t.id)).toEqual(['LEGIARTI_1', 'LEGIARTI_2'])
    }
  })

  test('résout les ancêtres de section et collecte tous les articles en vigueur du sous-arbre', () => {
    const { ctx } = buildTreeContext()
    const a3 = ctx.versions.get('LEGIARTI_3')!
    const res3 = resolveImplicitRefs(ctx, a3)
    expect(res3.sectionScopes.map((s) => (s.status === 'resolu' ? s.section.id : s.reason))).toEqual([
      'LEGISCTA_SEC1',
      'LEGISCTA_TITRE1',
      'LEGISCTA_LIVRE1',
    ])
    const secScope = res3.sectionScopes[0]
    if (secScope?.status === 'resolu') {
      expect(secScope.articles.map((a) => a.id)).toEqual([
        'LEGIARTI_HEAD',
        'LEGIARTI_1',
        'LEGIARTI_2',
        'LEGIARTI_3',
      ])
    }
  })

  test('marque non_resolu sans deviner si article de tête, hors section, ou ordre ambigu', () => {
    const { ctx } = buildTreeContext()
    const aHead = ctx.versions.get('LEGIARTI_HEAD')!
    const resHead = resolveImplicitRefs(ctx, aHead)
    expect(resHead.relativeArticles[0]).toMatchObject({
      status: 'non_resolu',
      reason: 'premier_article_section',
      sectionId: 'LEGISCTA_SEC1',
    })

    const aOutside = ctx.versions.get('LEGIARTI_OUT')!
    const resOut = resolveImplicitRefs(ctx, aOutside)
    expect(resOut.relativeArticles[0]).toMatchObject({
      status: 'non_resolu',
      reason: 'hors_section',
      sectionId: null,
    })

    // Cas d'ordre ambigu : deux articles en vigueur à la même position.
    const a1 = art({ id: 'LEGIARTI_A', num: 'L1', etat: 'VIGUEUR', debut: '2020-01-01', html: p('Un.') })
    const a2 = art({
      id: 'LEGIARTI_B',
      num: 'L2',
      etat: 'VIGUEUR',
      debut: '2020-01-01',
      html: p("Voir l'article précédent."),
    })
    const ambCtx = buildContext({
      codes: CODES_FIXTURE,
      sections: [
        {
          id: 'SEC_AMB',
          textId: TEXT_A,
          parentId: null,
          path: `${TEXT_A}.SEC_AMB`,
          depth: 1,
          position: 1,
          title: 'Section 1 : Ambiguë',
        },
      ],
      articles: [
        { ...a1.row, sectionId: 'SEC_AMB', position: 1 },
        { ...a2.row, sectionId: 'SEC_AMB', position: 1 },
      ],
      contents: [a1.content, a2.content],
      citations: [],
      endOfLife: [],
    })
    expect(sectionIndexOf(ambCtx)?.sections.get('SEC_AMB')?.ambiguousOrder).toBe(true)
    const refB = extractRelativeArticleRefs("Voir l'article précédent.")[0]!
    expect(resolveRelativeArticle(ambCtx, ambCtx.versions.get('LEGIARTI_B')!, refB)).toMatchObject({
      status: 'non_resolu',
      reason: 'ordre_ambigu',
    })

    // Ancêtre introuvable : article dans une section sans parent « livre ».
    const secScopeRef = extractSectionScopeRefs('Dans le présent livre.')[0]!
    expect(resolveSectionScope(ambCtx, ambCtx.versions.get('LEGIARTI_B')!, secScopeRef)).toMatchObject({
      status: 'non_resolu',
      reason: 'ancetre_introuvable',
    })
  })

  test('ignore les renvois implicites situés dans une citation entre guillemets', () => {
    const a1 = art({ id: 'LEGIARTI_1', num: 'L1', etat: 'VIGUEUR', debut: '2020-01-01', html: p('Base.') })
    const a2 = art({
      id: 'LEGIARTI_2',
      num: 'L2',
      etat: 'VIGUEUR',
      debut: '2020-01-01',
      html: p('« Au II de l’article précédent et dans le présent chapitre. »'),
    })
    const ctx = buildContext({
      codes: CODES_FIXTURE,
      sections: [
        {
          id: 'SEC_Q',
          textId: TEXT_A,
          parentId: null,
          path: `${TEXT_A}.SEC_Q`,
          depth: 1,
          position: 1,
          title: 'Chapitre 1 : Test',
        },
      ],
      articles: [
        { ...a1.row, sectionId: 'SEC_Q', position: 1 },
        { ...a2.row, sectionId: 'SEC_Q', position: 2 },
      ],
      contents: [a1.content, a2.content],
      citations: [],
      endOfLife: [],
    })
    const res = resolveImplicitRefs(ctx, ctx.versions.get('LEGIARTI_2')!)
    expect(res.relativeArticles).toEqual([])
    expect(res.sectionScopes).toEqual([])
  })

  test('renvoi-subdivision résout « au II de l’article précédent » et signale une subdivision absente', () => {
    const a1 = art({
      id: 'LEGIARTI_PREV',
      num: 'L100-1',
      etat: 'VIGUEUR',
      debut: '2020-01-01',
      html: p('I.-Premier.', 'III.-Troisième.'),
    })
    const a2 = art({
      id: 'LEGIARTI_CURR',
      num: 'L100-2',
      etat: 'VIGUEUR',
      debut: '2020-01-01',
      html: p("Dans les conditions prévues au I et au II de l'article précédent."),
    })
    const ctx = buildContext({
      codes: CODES_FIXTURE,
      sections: [
        {
          id: 'SEC_SUB',
          textId: TEXT_A,
          parentId: null,
          path: `${TEXT_A}.SEC_SUB`,
          depth: 1,
          position: 1,
          title: 'Section 1 : Test',
        },
      ],
      articles: [
        { ...a1.row, sectionId: 'SEC_SUB', position: 1 },
        { ...a2.row, sectionId: 'SEC_SUB', position: 2 },
      ],
      contents: [a1.content, a2.content],
      citations: [],
      endOfLife: [],
    })
    const res = renvoiSubdivision.scan(ctx)
    expect(res.candidates).toHaveLength(1)
    expect(res.candidates[0]).toMatchObject({
      type: 'NUMEROTATION',
      subtype: 'subdivision_inexistante',
      sourceId: 'LEGIARTI_CURR',
    })
    expect(
      (res.candidates[0]?.proof as { subdivision_cited: string[] } | undefined)?.subdivision_cited,
    ).toEqual(['II'])
  })

  test('ne capture pas le suffixe d’un numéral composé (« vingt-deux » vs « deux ») sans exclure un pluriel nu précédé d’un nombre plus loin', () => {
    const simple = extractRelativeArticleRefs('Voir les deux articles précédents.')
    expect(simple).toHaveLength(1)
    expect(simple[0]).toMatchObject({ raw: 'deux articles précédents', direction: 'prev', count: 2 })

    const compound = extractRelativeArticleRefs('Voir les vingt-deux articles précédents.')
    expect(compound).toEqual([])

    const plainPluralAfterNumber = extractRelativeArticleRefs(
      'Pendant les vingt jours mentionnés dans les articles précédents.',
    )
    expect(plainPluralAfterNumber).toHaveLength(1)
    expect(plainPluralAfterNumber[0]).toMatchObject({
      raw: 'articles précédents',
      direction: 'prev',
      count: null,
    })
  })

  test('laisse non résolu un renvoi relatif visant un autre code, tout en résolvant le même code', () => {
    const a1 = art({
      id: 'LEGIARTI_CCH_1',
      num: 'R100-1',
      etat: 'VIGUEUR',
      debut: '2020-01-01',
      html: p('I.-Premier.'),
    })
    const a2 = art({
      id: 'LEGIARTI_CCH_2',
      num: 'R100-2',
      etat: 'VIGUEUR',
      debut: '2020-01-01',
      html: p(
        "Dans les conditions prévues au II de l'article précédent du code de la sécurité sociale.",
        "Voir aussi l'article précédent du code de la construction et de l'habitation.",
      ),
    })
    const ctx = buildContext({
      codes: [
        {
          ...CODES_FIXTURE[0]!,
          textId: 'LEGITEXT_CCH',
          code: 'CCH',
          title: 'Code de la construction et de l’habitation',
          asOf: AS_OF,
        },
      ],
      sections: [
        {
          id: 'SEC_CCH',
          textId: 'LEGITEXT_CCH',
          parentId: null,
          path: 'LEGITEXT_CCH.SEC_CCH',
          depth: 1,
          position: 1,
          title: 'Section 1 : CCH',
        },
      ],
      articles: [
        { ...a1.row, textId: 'LEGITEXT_CCH', sectionId: 'SEC_CCH', position: 1 },
        { ...a2.row, textId: 'LEGITEXT_CCH', sectionId: 'SEC_CCH', position: 2 },
      ],
      contents: [a1.content, a2.content],
      citations: [],
      endOfLife: [],
    })
    const res = resolveImplicitRefs(ctx, ctx.versions.get('LEGIARTI_CCH_2')!)
    expect(res.relativeArticles).toHaveLength(2)
    expect(res.relativeArticles[0]).toMatchObject({
      status: 'non_resolu',
      reason: 'autre_code',
      sectionId: null,
    })
    expect(res.relativeArticles[1]).toMatchObject({
      status: 'resolu',
      sectionId: 'SEC_CCH',
    })
    // renvoi-subdivision ne doit pas rattacher « au II de l'article précédent du code de la sécurité sociale » au voisin CCH.
    expect(renvoiSubdivision.scan(ctx).candidates).toEqual([])
  })
})
