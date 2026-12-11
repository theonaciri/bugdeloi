import { describe, expect, test } from 'bun:test'
import { extractCitations, normalizeNum } from './citations.ts'

const nums = (text: string) => extractCitations(text).map((c) => c.num)

describe('normalizeNum', () => {
  test('numéros CGI : casse, espaces, 1er', () => {
    expect(normalizeNum('199 undecies B')).toBe('199 undecies b')
    expect(normalizeNum('1er')).toBe('1')
    expect(normalizeNum('223  VU   sexies')).toBe('223 vu sexies')
  })
  test('numéros CSS/CCH : préfixe, point, astérisque', () => {
    expect(normalizeNum('L. 521-1')).toBe('l521-1')
    expect(normalizeNum('L521-1')).toBe('l521-1')
    expect(normalizeNum('R*111-9')).toBe('r111-9')
    expect(normalizeNum('R. 111-9')).toBe('r111-9')
    expect(normalizeNum('D. 331-53-1')).toBe('d331-53-1')
  })
})

describe('extractCitations', () => {
  test('article simple du CGI avec suffixes', () => {
    expect(nums("au regard de l'article 199 undecies B, le contribuable")).toEqual(['199 undecies b'])
    expect(nums("l'article 1649 quater B bis est applicable")).toEqual(['1649 quater b bis'])
    expect(nums("l'article 150-0 A, les plus-values")).toEqual(['150-0 a'])
    expect(nums("l'article 223 VU sexies, la reprise")).toEqual(['223 vu sexies'])
  })
  test('adverbes longs non tronqués (quatervicies ≠ quater)', () => {
    expect(nums("de l'article 163 quatervicies du présent code")).toEqual(['163 quatervicies'])
    expect(nums("l'article 199 terdecies-0 A bis")).toEqual(['199 terdecies-0 a bis'])
  })
  test('liste, « et », « ou », plage', () => {
    expect(nums('aux articles L. 521-1 et L. 521-2 du présent code')).toEqual(['l521-1', 'l521-2'])
    const r = extractCitations('aux articles 150 U à 150 UC')
    expect(r.map((c) => [c.num, c.rangeRole])).toEqual([
      ['150 u', 'start'],
      ['150 uc', 'end'],
    ])
  })
  test('liste interrompue par « sauf le 1° »', () => {
    expect(nums('les articles D. 811-10 sauf le 1°, D. 811-11, D. 811-15')).toEqual([
      'd811-10',
      'd811-11',
      'd811-15',
    ])
  })
  test("« art. » (notes d'annexes) n'est pas une citation", () => {
    expect(nums('(1) Annexe III, art. 48.')).toEqual([])
  })
  test('lettre de suffixe accentuée ou point suscrit (« İ ») : numéro complet, diacritique ignoré', () => {
    expect(nums('des articles 31 bis, 199 decies İ, 199 undecies A et 199 septvicies')).toEqual([
      '31 bis',
      '199 decies i',
      '199 undecies a',
      '199 septvicies',
    ])
    expect(normalizeNum('199 decies İ')).toBe('199 decies i')
  })
  test('subdivisions (I, II, 2°) ne sont pas des suffixes', () => {
    expect(nums("au 2° du I de l'article 156 est applicable")).toEqual(['156'])
    expect(nums("de l'article 200 A II est applicable")).toEqual(['200 a'])
  })
})

describe('désignation de la norme visée', () => {
  const kind = (text: string) => extractCitations(text)[0]?.designation.kind
  test('présent code et codes nommés', () => {
    expect(kind('à l’article L. 241-3 du présent code'.replace('’', "'"))).toBe('self')
    expect(kind("l'article 1837 du code général des impôts que")).toBe('code')
    expect(kind("l'article L. 411-2 du code de la construction et de l'habitation")).toBe('code')
  })
  test('autres normes : écartées', () => {
    expect(kind("l'article L. 211-16 du code de l'organisation judiciaire")).toBe('other')
    expect(kind("l'article 49 de la même loi")).toBe('other')
    expect(kind("l'article 15 de la loi du 6 juillet 1989")).toBe('other')
    expect(kind('les articles 107 et 108 du traité sur le fonctionnement')).toBe('other')
    expect(kind("l'article 1er de l'annexe III")).toBe('other')
    expect(kind("l'article 150 du même code")).toBe('other')
    expect(kind("l'article L. 16 B du livre des procédures fiscales")).toBe('other')
    expect(kind("l'article L. 3141-1 du CGCT")).toBe('other')
    expect(kind('les articles L. 301-3 et L. 301-5-1 précités')).toBe('other')
  })
  test('incise « premier alinéa, » et désignation plus loin dans la proposition', () => {
    expect(kind("visés à l'article 1er, premier alinéa, de ladite loi mais se rattachant")).toBe('other')
    expect(kind("mentionnés à l'article 1er modifié de la même loi, figurent au bilan")).toBe('other')
    expect(kind("prévue à l'article L. 200-1 et conformément au code civil")).toBe('other')
    expect(kind("prévue à l'article L. 200-1 et à l'article L. 5 du code civil")).toBe('none') // désignation de la citation suivante
  })
  test('aucune désignation : même code (implicite)', () => {
    expect(kind("prévue à l'article 199 A, le taux")).toBe('none')
    expect(kind("mentionnées au I de l'article L. 862-4 et au 2° de")).toBe('none')
    expect(kind("de l'article 4 B, il est fait application")).toBe('none')
  })
  test('reconnaît le Code du travail (CT) et le CASF sans confondre les autres codes du travail', () => {
    expect(extractCitations("prévue à l'article L. 1234-9 du code du travail")[0]).toMatchObject({
      raw: 'L. 1234-9',
      num: 'l1234-9',
      designation: { kind: 'code', code: 'CT' },
    })
    expect(extractCitations("prévue à l'article R. 3252-2 du code du travail")[0]).toMatchObject({
      num: 'r3252-2',
      designation: { kind: 'code', code: 'CT' },
    })
    expect(extractCitations("mentionné à l'article L. 1er du code du travail")[0]).toMatchObject({
      raw: 'L. 1er',
      num: 'l1',
      designation: { kind: 'code', code: 'CT' },
    })
    expect(
      extractCitations("mentionné à l'article L. 262-2 du code de l'action sociale et des familles")[0],
    ).toMatchObject({
      raw: 'L. 262-2',
      num: 'l262-2',
      designation: { kind: 'code', code: 'CASF' },
    })
    expect(
      extractCitations("prévue à l'article D. 262-1 du code de l’action sociale et des familles")[0],
    ).toMatchObject({
      raw: 'D. 262-1',
      num: 'd262-1',
      designation: { kind: 'code', code: 'CASF' },
    })
    // Codes du travail distincts non suivis : doivent rester « other ».
    expect(kind("prévue à l'article L. 5541-1 du code du travail maritime")).toBe('other')
    expect(kind("prévue à l'article L. 121-1 du code du travail d'outre-mer")).toBe('other')
    expect(kind("prévue à l'article L. 121-1 du code du travail de Mayotte")).toBe('other')
    // Désignations intercodes différées (incise > 30 caractères) : doivent rester « other » et non « none ».
    expect(
      kind(
        "l'article L. 262-2 (dans sa rédaction en vigueur au 1er janvier 2020) du code de l'action sociale et des familles",
      ),
    ).toBe('other')
    expect(
      kind("l'article L. 1234-9 (dans sa rédaction en vigueur au 1er janvier 2020) du code du travail"),
    ).toBe('other')
    // Désignation différée du présent code : reste « none » (même code).
    expect(
      kind("l'article L. 521-1 (dans sa rédaction en vigueur au 1er janvier 2020) du présent code"),
    ).toBe('none')
  })
  test('reconnaît le Code de la route (CR), le Code de la consommation (CCONS) et le Code monétaire et financier (CMF)', () => {
    expect(extractCitations("prévue à l'article L. 223-2 du code de la route")[0]).toMatchObject({
      raw: 'L. 223-2',
      num: 'l223-2',
      designation: { kind: 'code', code: 'CR' },
    })
    expect(extractCitations("mentionnés à l'article R. 413-14 du code de la route")[0]).toMatchObject({
      num: 'r413-14',
      designation: { kind: 'code', code: 'CR' },
    })
    expect(extractCitations("prévue à l'article L. 312-1 du code de la consommation")[0]).toMatchObject({
      num: 'l312-1',
      designation: { kind: 'code', code: 'CCONS' },
    })
    expect(
      extractCitations("mentionné à l'article L. 221-5 du code monétaire et financier")[0],
    ).toMatchObject({
      num: 'l221-5',
      designation: { kind: 'code', code: 'CMF' },
    })
  })
})

describe('désignation partagée entre citations coordonnées', () => {
  const kinds = (text: string) => extractCitations(text).map((c) => [c.num, c.designation.kind])

  test('règlement européen après « des 3 et 4 de l’article » (CGI 293 A)', () => {
    const text =
      "déterminé en application du 3 de l'article 77 ou des 3 et 4 de l'article 79 du règlement (UE) n° 952/2013 du Parlement européen"
    expect(kinds(text)).toEqual([
      ['77', 'other'],
      ['79', 'other'],
    ])
  })
  test('directive, loi, autre code, chaîne de trois citations', () => {
    expect(
      kinds("au sens du 1 de l'article 2 et du premier alinéa de l'article 3 de la directive 2006/112/CE"),
    ).toEqual([
      ['2', 'other'],
      ['3', 'other'],
    ])
    expect(
      kinds("à l'article 8 et au 2° de l'article 9 ainsi qu'au I de l'article 10 de la loi n° 78-17"),
    ).toEqual([
      ['8', 'other'],
      ['9', 'other'],
      ['10', 'other'],
    ])
    expect(kinds("au I de l'article 515 et du II de l'article 516 du code civil")).toEqual([
      ['515', 'other'],
      ['516', 'other'],
    ])
  })
  test('un code nommé ne remonte que sans marqueur anaphorique', () => {
    const text = "à l'article L. 200-1 et au 2 de l'article L. 200-3 du code du travail"
    expect(extractCitations(text)[0]?.designation).toMatchObject({ kind: 'code', code: 'CT' })
    const long = text.replace('code du travail', "code de la construction et de l'habitation")
    expect(kinds(`${long} susmentionné`)[0]).toEqual(['l200-1', 'none'])
    for (const suffix of ['précité', 'susvisé', 'ci-dessus']) {
      expect(kinds(`${text} ${suffix}`)).toEqual([
        ['l200-1', 'none'],
        ['l200-3', 'code'],
      ])
    }
  })
  test('pas de propagation hors coordination, sans subdivision, ni pour « précité » ou « même code »', () => {
    expect(kinds("à l'article 77 ou aux articles 78 à 79 du code civil")[0]).toEqual(['77', 'none'])
    expect(kinds("à l'article 77 et au 2° de l'article 79 du même code")).toEqual([
      ['77', 'none'],
      ['79', 'other'],
    ])
    expect(kinds("à l'article 77 et à l'article 79 du code civil")).toEqual([
      ['77', 'none'],
      ['79', 'other'],
    ])
    expect(kinds("à l'article 77 est applicable à la taxe de l'article 79 du règlement (UE) n° 1")).toEqual([
      ['77', 'none'],
      ['79', 'other'],
    ])
    expect(kinds("à l'article 77. Au 2 de l'article 79 du code civil")).toEqual([
      ['77', 'none'],
      ['79', 'other'],
    ])
    expect(kinds("à l'article 77 et au 2 de l'article 79 précité")).toEqual([
      ['77', 'none'],
      ['79', 'other'],
    ])
    expect(kinds("à l'article L. 200-1 et au 2 de l'article L. 200-3 du code précité")).toEqual([
      ['l200-1', 'none'],
      ['l200-3', 'other'],
    ])
    expect(kinds("à l'article 77 du présent code et au 2 de l'article 79 du code civil")).toEqual([
      ['77', 'self'],
      ['79', 'other'],
    ])
  })
})
