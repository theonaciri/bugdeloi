import { describe, expect, test } from 'bun:test'
import { CODES, legalTextHash, normalizeLegalText } from '@bugdeloi/core'
import { createSql, schema } from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import { eq, inArray, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { loadContext } from '../context.ts'
import { CODES_FIXTURE, ctxOf, link, TEXT_A, TEXT_B } from '../fixtures.ts'
import { type CodeState, runDetector } from '../types.ts'
import {
  type DecretAttenduPrepared,
  detector as decretAttendu,
  extractVisaCitations,
} from './decret-attendu.ts'

const p = (...lines: string[]) => lines.map((l) => `<p>${l}</p>`).join('')

const TNC_TEXT_ID = 'TNC_REGLEMENTAIRE'
const AS_OF = CODES_FIXTURE[0]?.asOf ?? '2026-11-25'

const CODES_WITH_TNC: CodeState[] = [
  ...CODES_FIXTURE,
  {
    textId: TNC_TEXT_ID,
    code: TNC_TEXT_ID,
    title: 'Décrets et arrêtés non codifiés (LEGI TNC)',
    asOf: AS_OF,
    archive: 'Freemium_legi_global_20261108-140000.tar.gz',
    archiveSha256: 'tnc-sha',
  },
]

const reachable = await testDatabaseReachable()

describe('decret-attendu avec TNC réglementaires', () => {
  const oldLaw = {
    id: 'LEGIARTI000000000101',
    textId: TEXT_A,
    num: 'L100-1',
    etat: 'VIGUEUR',
    debut: '2020-01-01',
    html: p("Un décret en Conseil d'État fixe les conditions d'application du présent article."),
  }
  const recentLaw = {
    id: 'LEGIARTI000000000102',
    textId: TEXT_A,
    num: 'L100-2',
    etat: 'VIGUEUR',
    debut: '2025-06-01',
    html: p("Un décret en Conseil d'État fixe les modalités de mise en œuvre."),
  }
  const optionalLaw = {
    id: 'LEGIARTI000000000103',
    textId: TEXT_A,
    num: 'L100-3',
    etat: 'VIGUEUR',
    debut: '2018-01-01',
    html: p('Un décret peut préciser les modalités d’application.'),
  }
  const conditionalLaw = {
    id: 'LEGIARTI000000000104',
    textId: TEXT_A,
    num: 'L100-4',
    etat: 'VIGUEUR',
    debut: '2018-01-01',
    html: p("Un décret en Conseil d'État fixe, si nécessaire, les conditions d'application."),
  }
  const tncUnrelated = {
    id: 'LEGIARTI000000000200',
    textId: TNC_TEXT_ID,
    num: '1',
    etat: 'VIGUEUR',
    debut: '2021-01-01',
    html: p('Un arrêté fixe les modalités de gestion interne du présent décret.'),
  }

  test('les visas nomment chacun des codes de la projection', () => {
    const codes = Object.values(CODES).map(({ id, short, title }) => ({
      textId: id,
      code: short,
      title,
      asOf: AS_OF,
      archive: 'test',
      archiveSha256: 'a'.repeat(64),
    }))
    const ctx = ctxOf([], [], [], codes)
    for (const { textId, code, title } of codes) {
      const num = code === 'CGI' ? '197' : 'L. 100-1'
      expect(extractVisaCitations(ctx, `Vu le ${title}, notamment son article ${num} ;`)).toEqual([
        { textId, num: code === 'CGI' ? '197' : 'l100-1' },
      ])
    }
  })

  test('sans TNC, la première délégation explicite reste la citation du certificat', () => {
    const law = {
      ...oldLaw,
      html: p('Si nécessaire, un décret fixe les conditions.', 'Un décret fixe les modalités.'),
    }
    const result = decretAttendu.scan(ctxOf([law]))
    const candidate = result.candidates[0]
    expect(candidate?.signal).toBe('moyen')
    expect(candidate?.proof.delegation).toMatchObject({ paragraph: 1 })
    expect(candidate?.proof.delegation).not.toHaveProperty('imperative')
    expect(candidate?.proof).not.toHaveProperty('tnc_scanned')
  })

  test('un décret TNC avec lien CITATION entrant écarte le candidat', () => {
    const tncDecret = {
      ...tncUnrelated,
      id: 'LEGIARTI000000000201',
      html: p('Article 1er du décret.'),
    }
    const cit = link(tncDecret.id, oldLaw.id, oldLaw.num, { targetCid: TEXT_A })
    const ctx = ctxOf([oldLaw, tncDecret], [cit], [], CODES_WITH_TNC)
    const { candidates, stats } = decretAttendu.scan(ctx)
    expect(candidates).toHaveLength(0)
    expect(stats.articles_cites_par_reglement).toBe(1)
    expect(stats.articles_reglementaires_tnc).toBe(1)
  })

  test('un décret TNC avec lien APPLICATION ou TXT_SOURCE (via prepared) écarte le candidat', () => {
    const tncDecret = {
      ...tncUnrelated,
      id: 'LEGIARTI000000000202',
      html: p('Dispositions d’application.'),
    }
    const ctx = ctxOf([oldLaw, tncDecret], [], [], CODES_WITH_TNC)
    const prepared: DecretAttenduPrepared = {
      extraLinks: new Map([
        [
          tncDecret.id,
          [
            {
              articleId: tncDecret.id,
              typeLien: 'APPLICATION',
              sens: 'source',
              targetId: oldLaw.id,
              targetCid: TEXT_A,
              targetNum: oldLaw.num,
              targetNature: 'CODE',
              label: 'CSS L100-1',
            },
          ],
        ],
      ]),
    }
    expect(decretAttendu.scan(ctx, {}, prepared).candidates).toHaveLength(0)
  })

  test('un décret TNC citant explicitement l’article dans son texte ou ses visas écarte le candidat', () => {
    const tncTextRef = {
      ...tncUnrelated,
      id: 'LEGIARTI000000000203',
      html: p(
        "Pour l'application de l'article L. 100-1 du code de la sécurité sociale, le délai est de trente jours.",
      ),
    }
    expect(decretAttendu.scan(ctxOf([oldLaw, tncTextRef], [], [], CODES_WITH_TNC)).candidates).toHaveLength(0)

    const tncVisa = {
      ...tncUnrelated,
      id: 'JORFTEXT000000000001:VISAS',
      num: 'VISAS',
      html: p(
        'Vu le code de la sécurité sociale, notamment son article L. 100-1 ; Vu le code général des impôts, notamment son article 197 ;',
      ),
    }
    const ctxVisa = ctxOf([oldLaw, tncVisa], [], [], CODES_WITH_TNC)
    expect(extractVisaCitations(ctxVisa, tncVisa.html)).toEqual([
      { textId: TEXT_A, num: 'l100-1' },
      { textId: TEXT_B, num: '197' },
    ])
    expect(decretAttendu.scan(ctxVisa).candidates).toHaveLength(0)
  })

  test('extractVisaCitations borne chaque citation au code qui la précède dans une même clause', () => {
    const cchId = 'LEGITEXT000006074096'
    const codesWithCch: CodeState[] = [
      ...CODES_WITH_TNC,
      {
        textId: cchId,
        code: 'CCH',
        title: "Code de la construction et de l'habitation",
        asOf: AS_OF,
        archive: 'Freemium_legi_global_20261108-140000.tar.gz',
        archiveSha256: 'cch-sha',
      },
    ]
    const cssL1002 = {
      id: 'LEGIARTI000000000199',
      textId: TEXT_A,
      num: 'L100-2',
      etat: 'VIGUEUR',
      debut: '2020-01-01',
      html: p("Un décret en Conseil d'État fixe les conditions d'application du présent article."),
    }
    const multiCodeVisa = {
      ...tncUnrelated,
      id: 'JORFTEXT000000000002:VISAS',
      num: 'VISAS',
      html: p(
        "Vu le code de la sécurité sociale, notamment son article L. 100-1, et le code de la construction et de l'habitation, notamment son article L. 100-2 ;",
      ),
    }
    const ctxMulti = ctxOf([oldLaw, cssL1002, multiCodeVisa], [], [], codesWithCch)
    expect(extractVisaCitations(ctxMulti, multiCodeVisa.html)).toEqual([
      { textId: TEXT_A, num: 'l100-1' },
      { textId: cchId, num: 'l100-2' },
    ])
    // L. 100-2 du CSS ne doit PAS être écarté par le renvoi visant le CCH.
    const res = decretAttendu.scan(ctxMulti)
    expect(res.candidates.map((c) => c.sourceId)).toEqual([cssL1002.id])

    // Un autre code non ingéré (code du travail) arrête aussi la portée du CSS.
    const otherCodeVisa =
      'Vu le code de la sécurité sociale, notamment son article L. 100-1, et le code du travail, notamment son article L. 100-2 ;'
    expect(extractVisaCitations(ctxMulti, otherCodeVisa)).toEqual([{ textId: TEXT_A, num: 'l100-1' }])

    // Une désignation explicite placée après l'article (« l'article L. 100-2 du code de la construction et de l'habitation »)
    // est préservée sur la clause complète et n'est pas réattribuée au code précédent (CSS).
    const cchL1002 = {
      id: 'LEGIARTI000000000299',
      textId: cchId,
      num: 'L100-2',
      etat: 'VIGUEUR',
      debut: '2020-01-01',
      html: p("Un décret en Conseil d'État fixe les conditions d'application du présent article."),
    }
    const explicitAfterCodeVisa = {
      ...tncUnrelated,
      id: 'JORFTEXT000000000003:VISAS',
      num: 'VISAS',
      html: p(
        "Vu le code de la sécurité sociale et l'article L. 100-2 du code de la construction et de l'habitation ;",
      ),
    }
    const ctxExplicit = ctxOf([cssL1002, cchL1002, explicitAfterCodeVisa], [], [], codesWithCch)
    expect(extractVisaCitations(ctxExplicit, explicitAfterCodeVisa.html)).toEqual([])
    const resExplicit = decretAttendu.scan(ctxExplicit)
    // CCH L. 100-2 est couvert par sa désignation explicite, mais CSS L. 100-2 reste candidat.
    expect(resExplicit.candidates.map((c) => c.sourceId)).toEqual([cssL1002.id])

    // Une mention d'autre code plus loin dans la clause (« ..., ainsi que les dispositions du code du travail ; »)
    // ne doit pas masquer la citation CSS qui la précède via laterDesignation.
    const trailingOtherCodeVisa = {
      ...tncUnrelated,
      id: 'JORFTEXT000000000004:VISAS',
      num: 'VISAS',
      html: p(
        'Vu le code de la sécurité sociale, notamment son article L. 100-1, ainsi que les dispositions du code du travail ;',
      ),
    }
    const ctxTrailing = ctxOf([oldLaw, trailingOtherCodeVisa], [], [], codesWithCch)
    expect(extractVisaCitations(ctxTrailing, trailingOtherCodeVisa.html)).toEqual([
      { textId: TEXT_A, num: 'l100-1' },
    ])
    expect(decretAttendu.scan(ctxTrailing).candidates).toHaveLength(0)

    // Une désignation différée après « et suivants » (« les articles L. 100-1 et suivants du code du travail »)
    // qualifie l'article comme appartenant à l'autre code et ne doit pas l'attribuer au CSS.
    const etSuivantsOtherCodeVisa = {
      ...tncUnrelated,
      id: 'JORFTEXT000000000005:VISAS',
      num: 'VISAS',
      html: p('Vu le code de la sécurité sociale et les articles L. 100-1 et suivants du code du travail ;'),
    }
    const ctxEtSuivants = ctxOf([oldLaw, etSuivantsOtherCodeVisa], [], [], codesWithCch)
    expect(extractVisaCitations(ctxEtSuivants, etSuivantsOtherCodeVisa.html)).toEqual([])
    expect(decretAttendu.scan(ctxEtSuivants).candidates.map((c) => c.sourceId)).toEqual([oldLaw.id])

    // En revanche, si la désignation après « et suivants » répète le même code, le renvoi est conservé.
    const etSuivantsSameCodeVisa = {
      ...tncUnrelated,
      id: 'JORFTEXT000000000006:VISAS',
      num: 'VISAS',
      html: p(
        'Vu le code de la sécurité sociale, notamment ses articles L. 100-1 et suivants du code de la sécurité sociale ;',
      ),
    }
    const ctxSameCode = ctxOf([oldLaw, etSuivantsSameCodeVisa], [], [], codesWithCch)
    expect(extractVisaCitations(ctxSameCode, etSuivantsSameCodeVisa.html)).toEqual([
      { textId: TEXT_A, num: 'l100-1' },
    ])
    expect(decretAttendu.scan(ctxSameCode).candidates).toHaveLength(0)

    // Les autres codes du travail (Mayotte, maritime) ne doivent pas être attribués au CT national.
    const codesWithCt = [
      ...CODES_WITH_TNC,
      {
        code: 'CT',
        textId: 'LEGITEXT000006072050',
        title: 'Code du travail',
        asOf: AS_OF,
        archive: 'global.tar.gz',
        archiveSha256: '0'.repeat(64),
      },
    ]
    const ctxCt = ctxOf([oldLaw], [], [], codesWithCt)
    expect(
      extractVisaCitations(
        ctxCt,
        p(
          'Vu le code du travail de Mayotte, notamment son article L. 121-1 ; Vu le code du travail maritime, notamment son article L. 122-1 ;',
        ),
      ),
    ).toEqual([])
    expect(
      extractVisaCitations(ctxCt, p('Vu le code du travail, notamment son article L. 1234-9 ;')),
    ).toEqual([{ textId: 'LEGITEXT000006072050', num: 'l1234-9' }])
    // « de ce code » dans la clause d'un visa renvoie au code nommé en tête de clause.
    expect(
      extractVisaCitations(
        ctxSameCode,
        p('Vu le code de la sécurité sociale, notamment son article L. 100-1 de ce code ;'),
      ),
    ).toEqual([{ textId: TEXT_A, num: 'l100-1' }])
  })

  test('la lettre finale d’une annexe sépare les phrases dans les deux sens', () => {
    for (const sentence of [
      'Si nécessaire, la commission consulte l’annexe A. Un décret fixe les conditions.',
      'Un décret fixe le contenu de l’annexe D. Si nécessaire, la commission intervient.',
    ]) {
      const ctx = ctxOf([{ ...oldLaw, html: p(sentence) }, tncUnrelated], [], [], CODES_WITH_TNC)
      expect(decretAttendu.scan(ctx).candidates[0]?.signal).toBe('fort')
    }
    const law = {
      ...oldLaw,
      html: p('Si nécessaire, selon l’article L. 123, un décret fixe les conditions.'),
    }
    expect(decretAttendu.scan(ctxOf([law, tncUnrelated], [], [], CODES_WITH_TNC)).candidates[0]?.signal).toBe(
      'moyen',
    )
  })

  test('une condition dans la même phrase (même séparée par un complément) plafonne l’indice à moyen sans déborder de la phrase précédente', () => {
    const leadingConditional = {
      id: 'LEGIARTI000000000105',
      textId: TEXT_A,
      num: 'L100-5',
      etat: 'VIGUEUR',
      debut: '2018-01-01',
      html: p(
        'Si nécessaire, pour assurer la continuité de l’accompagnement des bénéficiaires, un décret fixe les conditions.',
      ),
    }
    const previousSentenceConditional = {
      id: 'LEGIARTI000000000106',
      textId: TEXT_A,
      num: 'L100-6',
      etat: 'VIGUEUR',
      debut: '2018-01-01',
      html: p('Si nécessaire, le comité est consulté. Un décret fixe les conditions.'),
    }
    const abbrevConditional = {
      id: 'LEGIARTI000000000107',
      textId: TEXT_A,
      num: 'L100-7',
      etat: 'VIGUEUR',
      debut: '2018-01-01',
      html: p('Si nécessaire, après avis de M. Dupont, un décret fixe les modalités.'),
    }
    const ctx = ctxOf(
      [oldLaw, leadingConditional, previousSentenceConditional, abbrevConditional, tncUnrelated],
      [],
      [],
      CODES_WITH_TNC,
    )
    const { candidates } = decretAttendu.scan(ctx)
    const byId = new Map(candidates.map((c) => [c.sourceId, c]))
    expect(byId.get(oldLaw.id)?.signal).toBe('fort')
    expect(byId.get(leadingConditional.id)?.signal).toBe('moyen')
    expect(byId.get(previousSentenceConditional.id)?.signal).toBe('fort')
    expect(byId.get(abbrevConditional.id)?.signal).toBe('moyen')
  })

  test('runDetector fonctionne sur un contexte synthétique indépendamment de DATABASE_URL', async () => {
    const prevUrl = process.env.DATABASE_URL
    process.env.DATABASE_URL = 'postgres://invalid@127.0.0.1:1/nonexistent'
    try {
      const ctx = ctxOf([oldLaw, tncUnrelated], [], [], CODES_WITH_TNC)
      const res = await runDetector(decretAttendu, ctx)
      expect(res.candidates).toHaveLength(1)
    } finally {
      if (prevUrl === undefined) delete process.env.DATABASE_URL
      else process.env.DATABASE_URL = prevUrl
    }
  })

  test('un décret TNC abrogé ou expiré n’écarte pas le candidat', () => {
    const expiredTnc = {
      ...tncUnrelated,
      id: 'LEGIARTI000000000204',
      etat: 'ABROGE',
      debut: '2020-01-01',
      fin: '2024-01-01',
      html: p("Application de l'article L. 100-1 du code de la sécurité sociale."),
    }
    const ctx = ctxOf([oldLaw, expiredTnc], [], [], CODES_WITH_TNC)
    expect(decretAttendu.scan(ctx).candidates).toHaveLength(1)
  })

  test('indice fort pour une loi ancienne (>= 3 ans) à habilitation impérative quand les TNC sont couverts', () => {
    const ctx = ctxOf([oldLaw, recentLaw, optionalLaw, conditionalLaw, tncUnrelated], [], [], CODES_WITH_TNC)
    const { candidates } = decretAttendu.scan(ctx)
    const byId = new Map(candidates.map((c) => [c.sourceId, c]))

    // Les articles TNC ne sont jamais eux-mêmes signalés comme sources législatives.
    expect(byId.has(tncUnrelated.id)).toBe(false)
    // Loi de 2020 (>= 3 ans au 2026-11-25) + impératif sans condition -> fort
    expect(byId.get(oldLaw.id)?.signal).toBe('fort')
    expect(byId.get(oldLaw.id)?.proof.tnc_scanned).toEqual({
      present: true,
      dates: [AS_OF],
      articles_tnc: 1,
      versions_non_examinees: 0,
    })
    // Loi récente (< 3 ans) + impératif -> moyen
    expect(byId.get(recentLaw.id)?.signal).toBe('moyen')
    // Habilitation explicite avec condition (« si nécessaire ») -> moyen
    expect(byId.get(conditionalLaw.id)?.signal).toBe('moyen')
    // Habilitation facultative (« peut ») -> faible
    expect(byId.get(optionalLaw.id)?.signal).toBe('faible')
  })

  test('couverture CGI partielle mais TNC couverts : indice moyen (et non faible) pour une habilitation impérative', () => {
    const unknownCgi = {
      id: 'LEGIARTI000000000300',
      textId: TEXT_B,
      num: '42',
      cgiAnnex: null,
      etat: 'VIGUEUR',
      debut: '2020-01-01',
      html: p('Article CGI sans section.'),
    }
    const ctx = ctxOf([oldLaw, unknownCgi, tncUnrelated], [], [], CODES_WITH_TNC)
    const { candidates, incomplete } = decretAttendu.scan(ctx)
    expect(candidates).toHaveLength(1)
    expect(candidates[0]?.signal).toBe('moyen')
    expect(incomplete).toContain(oldLaw.id)
  })

  test('un état TNC sans article ni visa en vigueur ne suffit pas pour un indice fort', () => {
    const { candidates, incomplete } = decretAttendu.scan(ctxOf([oldLaw], [], [], CODES_WITH_TNC))
    expect(candidates[0]?.signal).toBe('faible')
    expect(incomplete).toContain(oldLaw.id)
  })

  test('date de projection TNC décalée : indice faible et source incomplète', () => {
    const mismatched = CODES_WITH_TNC.map((c) =>
      c.textId === TNC_TEXT_ID ? { ...c, asOf: '2026-11-20' } : c,
    )
    const ctx = ctxOf([oldLaw, tncUnrelated], [], [], mismatched)
    const { candidates, incomplete } = decretAttendu.scan(ctx)
    expect(candidates).toHaveLength(1)
    expect(candidates[0]?.signal).toBe('faible')
    expect(incomplete).toContain(oldLaw.id)
  })

  const databaseTitle = 'intégration Postgres (bugdeloi_test) : loadContext ne lit que les liens TNC sortants'
  test.skipIf(!reachable)(databaseTitle, async () => {
    const url = TEST_DATABASE_URL
    const prevUrl = process.env.DATABASE_URL
    process.env.DATABASE_URL = url
    const client = createSql(url, { max: 1 })
    const db = drizzle(client, { schema })
    const cssId = CODES.CSS.id
    const lawId = 'LEGIARTI999990009001'
    const tncArtId = 'LEGIARTI999990009002'
    const tncCid = 'JORFTEXT999990009001'
    const lawHtml = "<p>Un décret en Conseil d'État fixe les conditions d'application.</p>"
    const tncHtml = '<p>Dispositions générales.</p>'

    let dbValidated = false
    try {
      const dbCheck = await db.execute<{ name: string }>(sql`select current_database() as name`)
      if (dbCheck[0]?.name !== 'bugdeloi_test') {
        throw new Error(`Base de test bugdeloi_test attendue, reçu : ${dbCheck[0]?.name ?? 'inconnue'}`)
      }
      dbValidated = true
      await db.delete(schema.legalArticle).where(inArray(schema.legalArticle.id, [lawId, tncArtId]))
      await db.delete(schema.legiState).where(inArray(schema.legiState.textId, [cssId, TNC_TEXT_ID]))
      await db.delete(schema.legalText).where(inArray(schema.legalText.id, [cssId, TNC_TEXT_ID, tncCid]))

      await db.insert(schema.legalText).values([
        { id: cssId, title: CODES.CSS.title, shortTitle: 'CSS', nature: 'CODE', etat: 'VIGUEUR' },
        {
          id: TNC_TEXT_ID,
          title: 'Décrets et arrêtés non codifiés (LEGI TNC)',
          shortTitle: 'TNC',
          nature: 'TNC',
          etat: 'VIGUEUR',
        },
        { id: tncCid, title: 'Décret n° 2022-1 du 1er janvier 2022', nature: 'DECRET', etat: 'VIGUEUR' },
      ])
      await db.insert(schema.legiState).values([
        { textId: cssId, archive: 'test.tar.gz', archiveSha256: 'a'.repeat(64), asOf: '2026-11-25' },
        { textId: TNC_TEXT_ID, archive: 'test.tar.gz', archiveSha256: 'a'.repeat(64), asOf: '2026-11-25' },
      ])
      await db.insert(schema.legalArticle).values([
        {
          id: lawId,
          textId: cssId,
          num: 'L999-1',
          articleKey: `${cssId}:L999-1`,
          etat: 'VIGUEUR',
          dateDebut: '2020-01-01',
          dateFin: '2999-01-01',
          contentHtml: lawHtml,
          contentText: normalizeLegalText(lawHtml),
          textSha256: legalTextHash(lawHtml),
          versionIds: [lawId],
        },
        {
          id: tncArtId,
          textId: TNC_TEXT_ID,
          sectionId: tncCid,
          num: '1',
          articleKey: `${tncCid}:1`,
          etat: 'VIGUEUR',
          type: 'DECRET',
          dateDebut: '2022-01-01',
          dateFin: '2999-01-01',
          contentHtml: tncHtml,
          contentText: normalizeLegalText(tncHtml),
          textSha256: legalTextHash(tncHtml),
          versionIds: [tncArtId],
        },
      ])
      await db.insert(schema.legalLink).values({
        articleId: tncArtId,
        typeLien: 'APPLICATION',
        sens: 'source',
        targetId: lawId,
        targetCid: cssId,
        targetNum: 'L999-1',
        targetNature: 'CODE',
        label: 'CSS L999-1',
      })

      const prevUrl = process.env.DATABASE_URL
      process.env.DATABASE_URL = 'postgres://invalid@127.0.0.1:1/nonexistent'
      try {
        const ctx = await loadContext(db)
        const res = await runDetector(decretAttendu, ctx, { only: new Set([lawId]), codes: new Set(['CSS']) })
        expect(res.candidates).toHaveLength(0)
        expect(res.stats.articles_cites_par_reglement).toBe(1)
      } finally {
        if (prevUrl === undefined) delete process.env.DATABASE_URL
        else process.env.DATABASE_URL = prevUrl
      }

      await db.delete(schema.legalLink).where(eq(schema.legalLink.articleId, tncArtId))
      await db.insert(schema.legalLink).values(
        ['APPLICATION', 'VIST', 'SPEC_APPLI', 'TXT_SOURCE'].map((typeLien) => ({
          articleId: tncArtId,
          typeLien,
          sens: 'cible',
          targetId: lawId,
          targetCid: cssId,
          targetNum: 'L999-1',
          targetNature: 'CODE',
          label: 'CSS L999-1',
        })),
      )
      const ctxCible = await loadContext(db)
      expect(ctxCible.tncRegulatoryLinks?.has(tncArtId)).toBe(false)
      const resCible = await runDetector(decretAttendu, ctxCible, {
        only: new Set([lawId]),
        codes: new Set(['CSS']),
      })
      expect(resCible.candidates).toHaveLength(1)
      expect(resCible.stats.articles_cites_par_reglement).toBe(0)
    } finally {
      try {
        if (dbValidated) {
          await db.delete(schema.legalArticle).where(inArray(schema.legalArticle.id, [lawId, tncArtId]))
          await db.delete(schema.legiState).where(eq(schema.legiState.textId, TNC_TEXT_ID))
          await db.delete(schema.legiState).where(eq(schema.legiState.textId, cssId))
          await db.delete(schema.legalText).where(inArray(schema.legalText.id, [cssId, TNC_TEXT_ID, tncCid]))
        }
      } finally {
        await client.end()
        if (prevUrl === undefined) delete process.env.DATABASE_URL
        else process.env.DATABASE_URL = prevUrl
      }
    }
  })
})
