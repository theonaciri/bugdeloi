/**
 * Contrôle d'un texte collé. Les articles des essais sont fictifs ; seuls leurs numéros comptent.
 * Le dernier bloc passe par `bugdeloi_test`, dans une transaction annulée (sauté si la base manque).
 */
import { describe, expect, test } from 'bun:test'
import { CODES, normalizeLegalText } from '@bugdeloi/core/legi'
import { createSql, type Db, legalArticle, legalText, legiState, schema } from '@bugdeloi/db'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { type ArtSpec, AS_OF, art, CODES_FIXTURE, TEXT_B } from './fixtures.ts'
import {
  checkDraft,
  createDraftChecker,
  type DraftCode,
  type DraftData,
  type DraftKind,
  MAX_CHAIN_LEVELS,
  MAX_CITATIONS,
  MAX_DELEGATION_WORDS,
  MAX_PARAGRAPH_LENGTH,
  MAX_TEXT_LENGTH,
  readDraft,
} from './text-check.ts'

const ABROGATED: ArtSpec = {
  id: 'LEGIARTI000000000001',
  num: 'L161-30',
  etat: 'ABROGE',
  debut: '2000-01-01',
  fin: '2016-01-28',
}
const LIVING: ArtSpec = {
  id: 'LEGIARTI000000000002',
  num: 'R832-20',
  etat: 'VIGUEUR',
  debut: '2019-01-01',
  html: '<p>Fictif.</p><p>1° Premier cas ;</p><p>3° Troisième cas.</p>',
}
const CGI_LIVING: ArtSpec = {
  id: 'LEGIARTI000000000003',
  num: '197',
  etat: 'VIGUEUR',
  debut: '2019-01-01',
  textId: TEXT_B,
  html: '<p>I. - Fictif.</p>',
}

function data(specs: ArtSpec[] = [ABROGATED, LIVING, CGI_LIVING]): DraftData {
  const built = specs.map(art)
  return {
    codes: CODES_FIXTURE,
    articles: built.map((b) => b.row),
    contents: built.map((b) => b.content),
  }
}

const check = (text: string, code: DraftCode | null = 'CSS') => checkDraft(text, code, data())
const kinds = (text: string, code: DraftCode | null = 'CSS') => check(text, code).findings.map((f) => f.kind)
function only(text: string, kind: DraftKind, code: DraftCode | null = 'CSS') {
  const found = check(text, code).findings.filter((f) => f.kind === kind)
  expect(found).toHaveLength(1)
  return found[0] as NonNullable<(typeof found)[0]>
}

describe('checkDraft', () => {
  test('renvoi vers un article abrogé : indice fort, extrait et dernière version', () => {
    const finding = only('La caisse applique l’article L. 161-30 du présent code.', 'renvoi_abroge')
    expect(finding.signal).toBe('fort')
    expect(finding.target).toEqual({ legiarti: ABROGATED.id, label: 'article L161-30 du CSS' })
    expect(finding.excerpts[0]?.cited).toBe('L. 161-30')
    expect(finding.excerpts[0]?.before.endsWith("applique l'article ")).toBe(true)
    expect(finding.explanation).toContain('est abrogée depuis le 28 janvier 2016')
  })

  test('une rédaction antérieure donne un indice faible', () => {
    const text = 'La caisse applique l’article L. 161-30 dans sa rédaction antérieure à la loi.'
    expect(only(text, 'renvoi_abroge').signal).toBe('faible')
  })

  test('numéro absent de la base : moyen, faible si le texte crée l’article', () => {
    expect(only('Voir l’article L. 999-9 du code de la sécurité sociale.', 'renvoi_inconnu').signal).toBe(
      'moyen',
    )
    const created = [
      'Il est inséré un article L. 999-9 ainsi rédigé :',
      '« Art. L. 999-9. – La caisse applique le présent article. »',
      'Les cas de l’article L. 999-9 sont fixés par la caisse.',
    ].join('\n')
    expect(only(created, 'renvoi_inconnu').signal).toBe('faible')
  })

  test('sans code choisi, seuls les renvois qui nomment leur code sont jugés', () => {
    expect(kinds('Voir l’article L. 999-9.', null)).toEqual([])
    expect(kinds('Voir l’article L. 999-9 du code de la sécurité sociale.', null)).toEqual(['renvoi_inconnu'])
    expect(check('Voir l’article L. 999-9.', null).stats.unread).toBe(0)
  })

  test('un renvoi à un autre code n’est pas jugé et se compte', () => {
    const report = check('Voir l’article L. 999-9 du code du travail.')
    expect(report.findings).toEqual([])
    expect(report.stats).toEqual({ paragraphs: 1, citations: 1, unread: 1 })
  })

  test('un renvoi sans désignation suit le code choisi', () => {
    expect(kinds('Voir l’article 197.', 'CGI')).toEqual([])
    expect(kinds('Voir l’article 998.', 'CGI')).toEqual(['renvoi_inconnu'])
  })

  test('subdivision absente de l’article cité', () => {
    const finding = only(
      'Les cas prévus au 2° de l’article R. 832-20 du présent code.',
      'subdivision_inexistante',
    )
    expect(finding.target?.legiarti).toBe(LIVING.id)
    expect(finding.excerpts[0]?.cited).toBe("au 2° de l'article R. 832-20")
    expect(kinds('Les cas prévus au 1° de l’article R. 832-20 du présent code.')).toEqual([])
  })

  test('marqueur répété', () => {
    const finding = only('1° Un cas ;\n2° Un autre ;\n2° Un troisième.', 'subdivision_dupliquee')
    expect(finding.signal).toBe('moyen')
    expect(finding.excerpts[0]).toMatchObject({ paragraph: 3, cited: '2°' })
  })

  test('période échue et montant en francs', () => {
    const period = only('Le taux est réduit jusqu’au 31 décembre 2020.', 'periode_echue')
    expect(period.signal).toBe('fort')
    expect(period.excerpts[0]?.cited).toBe("jusqu'au 31 décembre 2020")
    expect(only('Le seuil est de 1 000 francs.', 'montant_en_francs').signal).toBe('moyen')
    expect(kinds('Le taux est réduit jusqu’au 31 décembre 2030.')).toEqual([])
  })

  test('occurrences monétaires identiques : chaque alinéa et chaque position sont conservés', () => {
    const across = only('Le seuil est de 100 francs.\nLe seuil est de 100 francs.', 'montant_en_francs')
    expect(across.excerpts.map((e) => e.paragraph)).toEqual([1, 2])
    const sameLine = only('Le seuil est de 100 francs puis de 200 francs.', 'montant_en_francs')
    expect(sameLine.excerpts).toHaveLength(2)
    expect(sameLine.excerpts[0]?.before).toBe('Le seuil est de 100 ')
    expect(sameLine.excerpts[1]?.before).toBe('Le seuil est de 100 francs puis de 200 ')
  })

  test('un code choisi absent des états chargés est refusé', () => {
    expect(() => check('Voir l’article L. 999-9.', 'CCH')).toThrow()
  })

  test('un extrait reste dans son alinéa, avec ses guillemets', () => {
    const text = [
      'Premier alinéa « cité » sans renvoi.',
      'Voir l’article L. 161-30 jusqu’au 31 décembre 2020.',
      'Dernier alinéa.',
    ].join('\n')
    for (const kind of ['renvoi_abroge', 'periode_echue'] as const) {
      const [excerpt] = only(text, kind).excerpts
      expect(excerpt?.paragraph).toBe(2)
      expect(`${excerpt?.before}${excerpt?.cited}${excerpt?.after}`).toBe(
        "Voir l'article L. 161-30 jusqu'au 31 décembre 2020.",
      )
    }
  })

  test('montant en francs : ignore une occurrence adjectivale exclue par le détecteur', () => {
    const found = only('Jours francs et 100 francs.', 'montant_en_francs')
    expect(found.excerpts).toHaveLength(1)
    expect(found.excerpts[0]?.before).toBe('Jours francs et 100 ')
    expect(found.excerpts[0]?.cited).toBe('francs')
    expect(found.excerpts[0]?.after).toBe('.')
  })

  test('parenthèse et guillemets : la force suit le signe', () => {
    expect(only('Le montant (hors taxes est fixé.', 'syntaxe').signal).toBe('fort')
    const french = only('Les mots : « hors taxes sont supprimés.', 'syntaxe')
    expect(french.signal).toBe('moyen')
    expect(french.excerpts[0]?.cited).toBe('«')
    expect(only('Les mots : "hors taxes sont supprimés.', 'syntaxe').signal).toBe('faible')
  })

  test('délégation à un décret : moyen, faible si facultative', () => {
    const explicit = only('Un décret en Conseil d’État fixe les conditions.', 'decret')
    expect(explicit.signal).toBe('moyen')
    expect(explicit.excerpts[0]?.cited).toBe("Un décret en Conseil d'État fixe")
    expect(only('Un décret peut préciser les conditions.', 'decret').signal).toBe('faible')
    expect(only('Un décret fixe les conditions.', 'decret', null).signal).toBe('moyen')
    expect(kinds('Les conditions sont celles du décret n° 55-568 du 20 mai 1955.')).toEqual([])
  })

  test('les constats forts viennent en premier', () => {
    const report = check('Un décret fixe le seuil de 100 francs (hors taxes.')
    expect(report.findings.map((f) => f.signal)).toEqual(['fort', 'moyen', 'moyen'])
    expect(report.asOf).toBe(AS_OF)
    expect(report.omitted).toBe(0)
  })

  test('le texte reste du texte : balises, retours Windows, zone privée', () => {
    const report = check('Si x <b> y & z &lt; 1\r\n (non fermé')
    expect(report.stats.paragraphs).toBe(2)
    expect(report.findings.map((f) => f.kind)).toEqual(['syntaxe'])
    expect(report.findings[0]?.excerpts[0]?.paragraph).toBe(2)
  })
})

describe('readDraft : bornes', () => {
  const error = (text: string) => {
    const read = readDraft(text)
    return 'error' in read ? read.error : null
  }

  test('relève les numéros cités', () => {
    expect(readDraft('Les articles L. 521-1 et L. 521-2 du code.')).toEqual({
      numbers: ['l521-1', 'l521-2'],
    })
  })

  test('refuse un texte vide, trop long ou fabriqué pour ralentir', () => {
    expect(error('  \n ')).toBe('empty')
    expect(error('a\n'.repeat(MAX_TEXT_LENGTH))).toBe('too_long')
    expect(error('a '.repeat(MAX_PARAGRAPH_LENGTH))).toBe('long_paragraph')
    expect(error('l’article L. 1 et '.repeat(MAX_CITATIONS + 1).replace(/(.{4000}[^ ]* )/g, '$1\n'))).toBe(
      'too_many_citations',
    )
    expect(error('fixé par décret ; '.repeat(MAX_DELEGATION_WORDS + 1))).toBe('too_many_delegations')
  })

  test('refuse une longue chaîne de subdivisions, sans la lire', () => {
    const chain = (levels: number) => `au ${Array(levels).fill('I').join(' du ')} x`
    expect(error(chain(MAX_CHAIN_LEVELS))).toBeNull()
    expect(error(chain(MAX_CHAIN_LEVELS + 1))).toBe('deep_chain')
    expect(error(chain(60))).toBe('deep_chain')
    expect(error(`au ${Array(40).fill('1° bis').join(' de la ')} x`)).toBe('deep_chain')
    // La plus longue chaîne relevée dans LEGI compte 5 niveaux.
    expect(error("au deuxième alinéa du a du 1° du I de l'article L. 521-1")).toBeNull()
  })

  test('lit en un temps borné une chaîne au niveau maximal répétée', () => {
    const line = `au ${Array(MAX_CHAIN_LEVELS - 1)
      .fill('I')
      .join(' du ')} x `
      .repeat(100)
      .concat('article L. 1 x '.repeat(10))
    const text = Array(9).fill(line.slice(-MAX_PARAGRAPH_LENGTH)).join('\n').slice(0, MAX_TEXT_LENGTH)
    expect(error(text)).toBeNull()
    const start = performance.now()
    check(text)
    expect(performance.now() - start).toBeLessThan(4000)
  })
})

const TEST_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://ubuntu@localhost:5432/bugdeloi_test?host=/var/run/postgresql'

async function reachable(): Promise<boolean> {
  const probe = createSql(TEST_URL, { max: 1, connect_timeout: 2 })
  try {
    await probe`select 1`
    return true
  } catch {
    return false
  } finally {
    await probe.end()
  }
}

describe('createDraftChecker sur bugdeloi_test', async () => {
  const ok = await reachable()
  test.skipIf(!ok)('charge les seuls articles cités et suit leur renumérotation', async () => {
    const client = createSql(TEST_URL, { max: 1 })
    const db = drizzle(client, { schema })
    const textId = CODES.CSS.id
    try {
      await db.transaction(async (tx) => {
        // La base de test peut déjà porter ce code : la transaction est annulée dans tous les cas.
        await tx
          .insert(legalText)
          .values({ id: textId, title: 'Texte de test (fictif)' })
          .onConflictDoNothing()
        await tx
          .insert(legiState)
          .values({ textId, archive: 'test.tar.gz', archiveSha256: 'c'.repeat(64), asOf: AS_OF })
          .onConflictDoNothing()
        await tx.delete(legiState).where(eq(legiState.textId, CODES.CCH.id))
        const row = (id: string, num: string, etat: string, fin: string, versionIds: string[]) => ({
          id,
          textId,
          num,
          articleKey: `${textId}:${num}`,
          etat,
          dateDebut: etat === 'VIGUEUR' ? '2018-01-01' : '2000-01-01',
          dateFin: fin,
          contentHtml: '<p>Fictif.</p>',
          contentText: normalizeLegalText('Fictif.'),
          textSha256: `sha-${id}`,
          versionIds,
        })
        await tx.insert(legalArticle).values([
          row('LEGIARTI999999999701', 'L7001-1', 'ABROGE', '2018-01-01', ['LEGIARTI999999999701']),
          // L7002-1 est devenu L7002-2 : la seule version récente le relie.
          row('LEGIARTI999999999702', 'L7002-1', 'MODIFIE', '2018-01-01', ['LEGIARTI999999999702']),
          row('LEGIARTI999999999703', 'L7002-2', 'VIGUEUR', '2999-01-01', [
            'LEGIARTI999999999702',
            'LEGIARTI999999999703',
          ]),
        ])
        const checker = createDraftChecker(() => tx as unknown as Db)
        const text = "L'article L. 7001-1 et l'article L. 7002-1 du code de la sécurité sociale."
        const result = await checker(text, 'CSS')
        expect(result.ok && result.report.findings.map((f) => f.target?.legiarti)).toEqual([
          'LEGIARTI999999999701',
        ])
        // Second appel : l'index des numéros est réutilisé.
        expect(await checker(text, 'CSS')).toEqual(result)
        // Sans code choisi, seul le dernier renvoi nomme le sien : celui-là vit toujours.
        const named = await checker(text, null)
        expect(named.ok && named.report.findings).toEqual([])
        expect(await checker('', null)).toEqual({ ok: false, error: 'empty' })
        // Un code non chargé dans legi_state est refusé comme indisponible.
        expect(await checker("Voir l'article L. 999-9.", 'CCH')).toEqual({ ok: false, error: 'unavailable' })
        tx.rollback()
      })
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('Rollback'))) throw error
    } finally {
      await client.end()
    }
  })
})
