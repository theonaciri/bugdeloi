import { describe, expect, test } from 'bun:test'
import { CODES, legalTextHash, normalizeLegalText } from '@bugdeloi/core'
import { createSql, schema } from '@bugdeloi/db'
import { eq, inArray } from 'drizzle-orm'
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

  test('intégration Postgres (bugdeloi_test) : loadContext + prepare lisent les liens APPLICATION TNC', async () => {
    const url =
      process.env.TEST_DATABASE_URL ??
      'postgres://ubuntu@localhost:5432/bugdeloi_test?host=/var/run/postgresql'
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

    try {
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

      const ctx = await loadContext(db)
      const res = await runDetector(decretAttendu, ctx, { only: new Set([lawId]), codes: new Set(['CSS']) })
      expect(res.candidates).toHaveLength(0)
      expect(res.stats.articles_cites_par_reglement).toBe(1)
    } finally {
      await db.delete(schema.legalArticle).where(inArray(schema.legalArticle.id, [lawId, tncArtId]))
      await db.delete(schema.legiState).where(eq(schema.legiState.textId, TNC_TEXT_ID))
      await db.delete(schema.legiState).where(eq(schema.legiState.textId, cssId))
      await db.delete(schema.legalText).where(inArray(schema.legalText.id, [cssId, TNC_TEXT_ID, tncCid]))
      await client.end()
      if (prevUrl === undefined) delete process.env.DATABASE_URL
      else process.env.DATABASE_URL = prevUrl
    }
  })
})
