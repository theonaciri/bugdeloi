import { describe, expect, it } from 'bun:test'
import {
  buildExcerpt,
  buildImpactExamples,
  classifyCitingArticle,
  extractArticleCitations,
  extractCitedSubdivisions,
  type ImpactCodeOption,
  impactHref,
  isHistoricalContext,
  matchSubdivisionImpact,
  normalizeArticleNum,
  normalizeSubdivisionAtom,
  parseImpactQuery,
  parseSubdivisionPath,
} from './impact.ts'

const CODES: ImpactCodeOption[] = [
  { id: 'LEGITEXT000006069577', shortTitle: 'CGI', title: 'Code général des impôts', asOf: '2026-12-09' },
  {
    id: 'LEGITEXT000006073189',
    shortTitle: 'CSS',
    title: 'Code de la sécurité sociale',
    asOf: '2026-12-09',
  },
  {
    id: 'LEGITEXT000006074096',
    shortTitle: 'CCH',
    title: "Code de la construction et de l'habitation",
    asOf: '2026-12-09',
  },
]

describe('normalizeArticleNum', () => {
  it('normalise les formes usuelles (1er, 4 B, L. 521-1, préfixe article)', () => {
    expect(normalizeArticleNum('1er')).toBe('1')
    expect(normalizeArticleNum('4 B')).toBe('4 b')
    expect(normalizeArticleNum('L. 521-1')).toBe('l521-1')
    expect(normalizeArticleNum('L521-1')).toBe('l521-1')
    expect(normalizeArticleNum('L 521-1')).toBe('l521-1')
    expect(normalizeArticleNum('R* 111-9')).toBe('r111-9')
    expect(normalizeArticleNum('article 197')).toBe('197')
    expect(normalizeArticleNum('art. L. 521-1')).toBe('l521-1')
    expect(normalizeArticleNum('150-0 A')).toBe('150-0 a')
    expect(normalizeArticleNum('197 bis')).toBe('197 bis')
  })
})

describe('subdivisions', () => {
  it('normalise les atomes de subdivision (romain, arabe, ordinal, lettre, alinéa)', () => {
    expect(normalizeSubdivisionAtom('I')).toEqual({ key: 'roman:I', label: 'I' })
    expect(normalizeSubdivisionAtom('5')).toEqual({ key: 'num:5', label: '5' })
    expect(normalizeSubdivisionAtom('2°')).toEqual({ key: 'deg:2°', label: '2°' })
    expect(normalizeSubdivisionAtom('a')).toEqual({ key: 'let:a', label: 'a' })
    expect(normalizeSubdivisionAtom('alinéa 1')).toEqual({ key: 'al:1', label: 'alinéa 1' })
    expect(normalizeSubdivisionAtom('premier alinéa')).toEqual({ key: 'al:1', label: 'alinéa 1' })
    expect(normalizeSubdivisionAtom('3e alinéa')).toEqual({ key: 'al:3', label: 'alinéa 3' })
    expect(normalizeSubdivisionAtom('troisième alinéa')).toEqual({ key: 'al:3', label: 'alinéa 3' })
    expect(normalizeSubdivisionAtom('dernier alinéa')).toEqual({
      key: 'al:dernier',
      label: 'dernier alinéa',
    })
  })

  it('parse les chemins composés en ordre englobant → précis', () => {
    expect(parseSubdivisionPath('2° du I')).toEqual([
      { key: 'roman:I', label: 'I' },
      { key: 'deg:2°', label: '2°' },
    ])
    expect(parseSubdivisionPath('I, 2°')).toEqual([
      { key: 'roman:I', label: 'I' },
      { key: 'deg:2°', label: '2°' },
    ])
  })

  it('évalue la portée des subdivisions citées', () => {
    const delI = parseSubdivisionPath('I')
    const delI2 = parseSubdivisionPath('I, 2°')
    expect(matchSubdivisionImpact([parseSubdivisionPath('I')], delI)).toBe('hit')
    expect(matchSubdivisionImpact([parseSubdivisionPath('2° du I')], delI)).toBe('hit')
    expect(matchSubdivisionImpact([parseSubdivisionPath('II')], delI)).toBe('miss')
    expect(matchSubdivisionImpact([], delI)).toBe('whole')
    expect(matchSubdivisionImpact([parseSubdivisionPath('1° du I')], delI2)).toBe('miss')
    expect(matchSubdivisionImpact([parseSubdivisionPath('2° du I')], delI2)).toBe('hit')
    // Préfixe exact sans saut de niveau : [I, 2°, a] est touché par [I, 2°], mais pas [I, A, 2°].
    expect(matchSubdivisionImpact([parseSubdivisionPath('I, 2°, a')], delI2)).toBe('hit')
    expect(matchSubdivisionImpact([parseSubdivisionPath('I, A, 2°')], delI2)).toBe('miss')
    expect(matchSubdivisionImpact([parseSubdivisionPath('2° du A du I')], delI2)).toBe('miss')
  })

  it('extrait les subdivisions avant et après une citation', () => {
    const t1 = "Les règles du 1 et du 2 du I de l'article 197 sont applicables."
    const idx1 = t1.indexOf('article 197')
    const sub1 = extractCitedSubdivisions(t1, idx1, idx1 + 'article 197'.length)
    expect(sub1.map((p) => p.map((a) => a.label))).toEqual([
      ['I', '1'],
      ['I', '2'],
    ])

    const t2 = "Le plafond fixé à l'article 197, II s'applique."
    const idx2 = t2.indexOf('article 197')
    const sub2 = extractCitedSubdivisions(t2, idx2, idx2 + 'article 197'.length)
    expect(sub2.map((p) => p.map((a) => a.label))).toEqual([['II']])
  })
})

describe('extractArticleCitations : exclusion des faux positifs', () => {
  it('distingue 197 de 197 bis et 197 A, et 150 de 150-0 A', () => {
    const text =
      "L'imposition établie à l'article 197 A et à l'article 197 bis, ainsi qu'à l'article 150-0 A."
    const cits = extractArticleCitations(text, CODES)
    const nums = cits.map((c) => c.num)
    expect(nums).toContain('197 a')
    expect(nums).toContain('197 bis')
    expect(nums).toContain('150-0 a')
    expect(nums).not.toContain('197')
    expect(nums).not.toContain('150')
  })

  it('écarte les renvois vers un décret ou un autre code non suivi', () => {
    const text =
      'Dans les conditions définies aux articles 46, 47 et 197 du décret n° 2012-1246 du 7 novembre 2012.'
    const cits = extractArticleCitations(text, CODES)
    const c197 = cits.find((c) => c.num === '197')
    expect(c197?.designation.kind).toBe('other')
  })

  it('reconnaît un code suivi cité par son nom complet', () => {
    const text = "Le barème prévu au I de l'article 197 du code général des impôts est appliqué."
    const cits = extractArticleCitations(text, CODES)
    expect(cits).toHaveLength(1)
    expect(cits[0]?.designation).toEqual({ kind: 'code', textId: 'LEGITEXT000006069577' })
  })

  it('reconnaît « Article » en début de phrase sans rendre les suffixes insensibles à la casse', () => {
    const text = 'Article 197 du code général des impôts.'
    const cits = extractArticleCitations(text, CODES)
    expect(cits).toHaveLength(1)
    expect(cits[0]?.num).toBe('197')
    expect(cits[0]?.designation).toEqual({ kind: 'code', textId: 'LEGITEXT000006069577' })

    const lowerSuffix = "L'article 197 a été modifié par la loi."
    const lowerCits = extractArticleCitations(lowerSuffix, CODES)
    expect(lowerCits).toHaveLength(1)
    expect(lowerCits[0]?.num).toBe('197')
  })
})

describe('isHistoricalContext', () => {
  it('détecte les renvois historiques (rédaction antérieure, dispositions transitoires)', () => {
    const t1 = "Les montants prévus à l'article 197 dans sa rédaction antérieure à la loi de finances."
    const i1 = t1.indexOf('article 197')
    expect(isHistoricalContext(t1, i1, i1 + 11).historical).toBe(true)

    const t2 = "À titre transitoire, les dispositions de l'article L. 521-1 demeurent applicables."
    const i2 = t2.indexOf('article L. 521-1')
    expect(isHistoricalContext(t2, i2, i2 + 16).historical).toBe(true)

    const t3 = "L'article 197 dans sa rédaction en vigueur au 31 décembre 2018 reste applicable."
    const i3 = t3.indexOf('article 197')
    expect(isHistoricalContext(t3, i3, i3 + 11).historical).toBe(true)
  })

  it('ne confond PAS « dans sa version en vigueur » avec un renvoi historique', () => {
    const t1 = "Le barème prévu à l'article 197 dans sa version en vigueur s'applique au foyer."
    const i1 = t1.indexOf('article 197')
    expect(isHistoricalContext(t1, i1, i1 + 11).historical).toBe(false)

    const t2 = "L'article L. 521-1 dans sa rédaction en vigueur détermine le montant."
    const i2 = t2.indexOf('article L. 521-1')
    expect(isHistoricalContext(t2, i2, i2 + 16).historical).toBe(false)
  })

  it('rattache la rédaction antérieure au seul renvoi concerné sans déborder sur un renvoi voisin', () => {
    const t1 =
      "L'article 197 dans sa version en vigueur s'applique, et l'article 200 dans sa rédaction antérieure reste applicable."
    const i197 = t1.indexOf('article 197')
    const i200 = t1.indexOf('article 200')
    expect(isHistoricalContext(t1, i197, i197 + 11).historical).toBe(false)
    expect(isHistoricalContext(t1, i200, i200 + 11).historical).toBe(true)

    const t2 = "L'article 197 dans sa rédaction antérieure s'applique, et l'article 200 reste applicable."
    const j197 = t2.indexOf('article 197')
    const j200 = t2.indexOf('article 200')
    expect(isHistoricalContext(t2, j197, j197 + 11).historical).toBe(true)
    expect(isHistoricalContext(t2, j200, j200 + 11).historical).toBe(false)

    const t3 = 'Les dispositions des articles 197 et 200 dans leur rédaction antérieure demeurent.'
    const kStart = t3.indexOf('articles 197')
    expect(isHistoricalContext(t3, kStart, kStart + 'articles 197'.length).historical).toBe(true)

    // Renvois coordonnés partageant la même introduction transitoire : tous deux historiques.
    const t4 =
      'À titre transitoire, les dispositions de l’article 197 et de l’article 200 restent applicables.'
    const m197 = t4.indexOf('article 197')
    const m200 = t4.indexOf('article 200')
    expect(isHistoricalContext(t4, m197, m197 + 11).historical).toBe(true)
    expect(isHistoricalContext(t4, m200, m200 + 11).historical).toBe(true)

    // Propositions distinctes séparées par un verbe quelconque (« concernent ») : 200 n'est pas historique.
    const t5 =
      "Les dispositions transitoires de l'article 197 concernent les revenus de 2020, et l'article 200 fixe le taux courant."
    const n197 = t5.indexOf('article 197')
    const n200 = t5.indexOf('article 200')
    expect(isHistoricalContext(t5, n197, n197 + 11).historical).toBe(true)
    expect(isHistoricalContext(t5, n200, n200 + 11).historical).toBe(false)

    // Désignation explicite du code suivie d'une proposition verbale (« restent applicables ») : 200 n'est pas historique.
    const t6 =
      "Les dispositions transitoires de l'article 197 du code général des impôts restent applicables et l'article 200 fixe le taux courant."
    const p197 = t6.indexOf('article 197')
    const p200 = t6.indexOf('article 200')
    expect(isHistoricalContext(t6, p197, p197 + 11).historical).toBe(true)
    expect(isHistoricalContext(t6, p200, p200 + 11).historical).toBe(false)

    // Coordination avec un autre code dynamique passé via knownCodes (ex. code des transports ou code de procédure civile).
    const dynamicCodes = [
      ...CODES,
      { id: 'LEGITEXT_TEST', shortTitle: 'CTRANSP', title: 'Code des transports', asOf: '2026-11-25' },
    ]
    const t7 =
      "À titre transitoire, les dispositions de l'article 1 du code des transports et de l'article 2 du présent code restent applicables."
    const q2 = t7.indexOf('article 2')
    expect(isHistoricalContext(t7, q2, q2 + 9, dynamicCodes).historical).toBe(true)

    // Renvois coordonnés avec préfixe à point (« L. 521-1 ») : le point de L. ne doit pas couper la phrase.
    const t8 =
      'À titre transitoire, les dispositions de l’article L. 521-1 et de l’article L. 521-2 restent applicables.'
    const q5212 = t8.indexOf('article L. 521-2')
    expect(isHistoricalContext(t8, q5212, q5212 + 16, CODES).historical).toBe(true)

    // Fin de phrase après une lettre de subdivision (« annexe A. L'article 197 ») : coupe bien la phrase.
    const t9 = "Les dispositions transitoires figurent à l'annexe A. L'article 197 s'applique."
    const q197 = t9.indexOf('article 197')
    expect(isHistoricalContext(t9, q197, q197 + 11, CODES).historical).toBe(false)

    // Abréviation non numérique (« cf. annexe ») : ne coupe pas la phrase avant le renvoi.
    const t10 = "À titre transitoire (cf. annexe), l'article 197 reste applicable."
    const q197b = t10.indexOf('article 197')
    expect(isHistoricalContext(t10, q197b, q197b + 11, CODES).historical).toBe(true)

    // Fin de phrase après « etc. » : coupe bien la phrase avant la suivante.
    const t11 = "Les dispositions transitoires sont fixées par décret, etc. L'article 197 s'applique."
    const q197c = t11.indexOf('article 197')
    expect(isHistoricalContext(t11, q197c, q197c + 11, CODES).historical).toBe(false)

    // « etc. » en milieu de phrase (suivi d'une minuscule) : ne coupe pas la phrase.
    const t12 =
      "À titre transitoire, les revenus, gains, etc. mentionnés à l'article 197 restent applicables."
    const q197d = t12.indexOf('article 197')
    expect(isHistoricalContext(t12, q197d, q197d + 11, CODES).historical).toBe(true)
  })
})

describe('classifyCitingArticle', () => {
  const baseCiter = {
    id: 'LEGIARTI000037985917',
    textId: 'LEGITEXT000006069577',
    code: 'CGI',
    codeTitle: 'Code général des impôts',
    num: '197 A',
    viaLink: true,
  }
  const target = { textId: 'LEGITEXT000006069577', normalizedNum: '197' }

  it('classe un renvoi cassé lors de la suppression de la subdivision I', () => {
    const res = classifyCitingArticle({
      citer: {
        ...baseCiter,
        contentText: "Les règles du 1 et du 2 du I de l'article 197 sont applicables.",
      },
      target,
      action: 'supprimer-subdivision',
      deletedSubdivision: parseSubdivisionPath('I'),
      knownCodes: CODES,
    })
    expect(res?.classification).toBe('casse')
    expect(res?.subdivisionCited).toBe('I, 1 ; I, 2')
  })

  it('classe comme non touché un renvoi visant une autre subdivision (II au lieu de I)', () => {
    const res = classifyCitingArticle({
      citer: {
        ...baseCiter,
        contentText: "Le plafond mentionné au II de l'article 197 est revalorisé.",
      },
      target,
      action: 'supprimer-subdivision',
      deletedSubdivision: parseSubdivisionPath('I'),
      knownCodes: CODES,
    })
    expect(res?.classification).toBe('non_touche')
  })

  it("classe comme à relire un renvoi à l'article entier lors de la suppression d'une subdivision", () => {
    const res = classifyCitingArticle({
      citer: {
        ...baseCiter,
        contentText: "Le calcul est effectué selon les modalités prévues à l'article 197.",
      },
      target,
      action: 'supprimer-subdivision',
      deletedSubdivision: parseSubdivisionPath('I'),
      knownCodes: CODES,
    })
    expect(res?.classification).toBe('a_relire')
  })

  it('classe comme historique un renvoi en rédaction antérieure', () => {
    const res = classifyCitingArticle({
      citer: {
        ...baseCiter,
        contentText:
          "Les conditions prévues à l'article 197 dans sa rédaction antérieure au 1er janvier 2020 restent valables.",
      },
      target,
      action: 'abroger',
      deletedSubdivision: [],
      knownCodes: CODES,
    })
    expect(res?.classification).toBe('historique')
    expect(res?.historicalPhrase).toBeTruthy()
  })

  it('classe comme lien_sans_renvoi un lien LEGI sans mention reconnue dans le texte', () => {
    const res = classifyCitingArticle({
      citer: {
        ...baseCiter,
        contentText: "Cet article renvoie uniquement à l'article 197 A et à l'article 200.",
        viaLink: true,
      },
      target,
      action: 'abroger',
      deletedSubdivision: [],
      knownCodes: CODES,
    })
    expect(res?.classification).toBe('lien_sans_renvoi')
  })

  it('ignore un faux positif textuel (sans lien LEGI) qui cite seulement 197 A', () => {
    const res = classifyCitingArticle({
      citer: {
        ...baseCiter,
        contentText: "Cet article renvoie uniquement à l'article 197 A.",
        viaLink: false,
      },
      target,
      action: 'abroger',
      deletedSubdivision: [],
      knownCodes: CODES,
    })
    expect(res).toBeNull()
  })

  it('classe comme à relire une modification sur un renvoi actif', () => {
    const res = classifyCitingArticle({
      citer: {
        ...baseCiter,
        contentText: "Le barème prévu à l'article 197 dans sa version en vigueur s'applique.",
      },
      target,
      action: 'modifier',
      deletedSubdivision: [],
      knownCodes: CODES,
    })
    expect(res?.classification).toBe('a_relire')
  })
})

describe('parseImpactQuery, impactHref, buildImpactExamples, buildExcerpt', () => {
  it('parse et reconstruit une URL de simulation', () => {
    const parsed = parseImpactQuery(
      new URLSearchParams('code=CGI&article=197&action=supprimer-subdivision&subdivision=I&depth=2'),
    )
    expect(parsed).toEqual({
      status: 'ok',
      query: {
        code: 'CGI',
        article: '197',
        action: 'supprimer-subdivision',
        subdivision: 'I',
        depth: 2,
      },
    })
    if (parsed.status !== 'ok') throw new Error('Expected valid parsed query')
    expect(impactHref(parsed.query)).toBe(
      '/impact?code=CGI&article=197&action=supprimer-subdivision&subdivision=I&depth=2',
    )
    expect(parseImpactQuery(new URLSearchParams())).toEqual({ status: 'empty' })
  })

  it('rejette une opération ou une profondeur invalide au lieu de simuler une abrogation', () => {
    const badAction = parseImpactQuery(new URLSearchParams('code=CGI&article=197&action=modifer'))
    expect(badAction.status).toBe('invalid')
    if (badAction.status === 'invalid') {
      expect(badAction.reason).toBe('invalid_action')
    }

    const badDepth = parseImpactQuery(new URLSearchParams('code=CGI&article=197&action=abroger&depth=3'))
    expect(badDepth.status).toBe('invalid')
    if (badDepth.status === 'invalid') {
      expect(badDepth.reason).toBe('invalid_depth')
    }

    // Paramètre présent mais vide ou blanc : rejeté (la valeur par défaut est réservée à l'absence de paramètre).
    const emptyAction = parseImpactQuery(new URLSearchParams('code=CGI&article=197&action='))
    expect(emptyAction.status).toBe('invalid')
    if (emptyAction.status === 'invalid') expect(emptyAction.reason).toBe('invalid_action')

    const blankAction = parseImpactQuery(new URLSearchParams('code=CGI&article=197&action=%20%20'))
    expect(blankAction.status).toBe('invalid')
    if (blankAction.status === 'invalid') expect(blankAction.reason).toBe('invalid_action')

    const emptyDepth = parseImpactQuery(new URLSearchParams('code=CGI&article=197&action=abroger&depth='))
    expect(emptyDepth.status).toBe('invalid')
    if (emptyDepth.status === 'invalid') expect(emptyDepth.reason).toBe('invalid_depth')

    // Sans paramètre action, la valeur par défaut reste 'abroger'.
    const defaultAction = parseImpactQuery(new URLSearchParams('code=CGI&article=197'))
    expect(defaultAction).toEqual({
      status: 'ok',
      query: { code: 'CGI', article: '197', action: 'abroger', subdivision: '', depth: 1 },
    })
  })

  it('filtre les exemples selon les codes disponibles en base', () => {
    expect(buildImpactExamples(CODES).length).toBe(4)
    const cssOnly = CODES.filter((c) => c.shortTitle === 'CSS')
    expect(buildImpactExamples(cssOnly).map((e) => e.code)).toEqual(['CSS'])
  })

  it('construit un extrait structuré sans HTML', () => {
    const text =
      "Pour le calcul de l'impôt selon les modalités prévues à l'article 197, le revenu est retenu."
    const idx = text.indexOf('article 197')
    const ex = buildExcerpt(text, idx, idx + 'article 197'.length, 15)
    expect(ex.match).toBe('article 197')
    expect(ex.before.startsWith('…')).toBe(true)
    expect(ex.after.endsWith('…')).toBe(true)
  })
})
