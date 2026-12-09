/**
 * Tests de `parlement-impact.ts`. Les fonctions pures (lecture des renvois, verdicts, arguments) sont testées
 * sur des textes synthétiques. Le test d'intégration interroge la base locale en lecture seule et est sauté
 * si elle est injoignable ou vide.
 */
import { describe, expect, test } from 'bun:test'
import { sql } from '../packages/db/node_modules/drizzle-orm'
import { articleInForce, createDb, createSql } from '../packages/db/src/index.ts'
import {
  analyserCible,
  cleNumero,
  evaluerCitant,
  lireArguments,
  normaliserSubdivision,
  type Operation,
  renvoisVers,
  resumer,
  UsageError,
} from './parlement-impact.ts'

const URL_BASE =
  process.env.DATABASE_URL ?? 'postgres://ubuntu@localhost:5432/bugdeloi?host=/var/run/postgresql'
const CGI_197 = { code: 'CGI', num: '197' }

async function baseDisponible(): Promise<boolean> {
  const sonde = createSql(URL_BASE, { max: 1, connect_timeout: 2 })
  try {
    const [ligne] =
      await sonde`select count(*)::int as n from legal_article where text_id = 'LEGITEXT000006069577'`
    return Number(ligne?.n ?? 0) > 0
  } catch {
    return false
  } finally {
    await sonde.end({ timeout: 1 })
  }
}

describe('normaliserSubdivision', () => {
  test('forme canonique des alinéas et des suffixes', () => {
    expect(normaliserSubdivision('3e alinéa')).toBe('alinéa 3')
    expect(normaliserSubdivision('troisième alinéa')).toBe('alinéa 3')
    expect(normaliserSubdivision('premier alinéa')).toBe('alinéa 1')
    expect(normaliserSubdivision('alinéa 3')).toBe('alinéa 3')
    expect(normaliserSubdivision('I bis')).toBe('I bis')
    expect(normaliserSubdivision('2 °')).toBe('2°')
    expect(normaliserSubdivision('I.')).toBe('I')
  })
})

describe('renvoisVers', () => {
  test('une subdivision citée est lue dans l’ordre externe → interne', () => {
    const texte = 'Pour le calcul, le a du 4 du I de l’article 197 s’applique aux couples.'
    const renvois = renvoisVers(texte, CGI_197, 'CGI')
    expect(renvois).toHaveLength(1)
    expect(renvois[0]?.chemin).toEqual(['I', '4', 'a'])
    expect(renvois[0]?.historique).toBe(false)
  })

  test('un alinéa ordinal donne « alinéa N »', () => {
    const renvois = renvoisVers('Au premier alinéa de l’article 197, le montant est fixé.', CGI_197, 'CGI')
    expect(renvois[0]?.chemin).toEqual(['alinéa 1'])
  })

  test('un renvoi à l’article entier n’a pas de chemin', () => {
    const renvois = renvoisVers("Conformément à l'article 197 du présent code.", CGI_197, 'CGI')
    expect(renvois).toHaveLength(1)
    expect(renvois[0]?.chemin).toEqual([])
  })

  test('les articles de même racine (197 bis, 197 A, 150-0 A) ne sont pas confondus', () => {
    expect(renvoisVers("l'article 197 bis prévoit", CGI_197, 'CGI')).toHaveLength(0)
    expect(renvoisVers("l'article 197 A prévoit", CGI_197, 'CGI')).toHaveLength(0)
    expect(renvoisVers("l'article 197 A prévoit", { num: '197 A', code: 'CGI' }, 'CGI')).toHaveLength(1)
    expect(renvoisVers("l'article 150-0 A prévoit", { num: '150', code: 'CGI' }, 'CGI')).toHaveLength(0)
    expect(renvoisVers("l'article 150-0 A prévoit", { num: '150-0 A', code: 'CGI' }, 'CGI')).toHaveLength(1)
  })

  test('une autre norme que le code de la cible n’est pas retenue', () => {
    const texte = "les conditions de l'article 197 du code de la sécurité sociale s'appliquent"
    expect(renvoisVers(texte, CGI_197, 'CGI')).toHaveLength(0)
    expect(renvoisVers("l'article 197 de la loi du 1er janvier 2020", CGI_197, 'CGI')).toHaveLength(0)
  })

  test('sans désignation, l’article renvoie au code du citant', () => {
    expect(renvoisVers("l'article 197 prévoit", CGI_197, 'CSS')).toHaveLength(0)
    expect(renvoisVers("l'article 197 prévoit", CGI_197, 'CGI')).toHaveLength(1)
  })

  test('une rédaction ou version antérieure est marquée historique, pas « dans sa version en vigueur »', () => {
    const ant = "Pour l'article 197 dans sa rédaction antérieure à la loi, le I s'applique."
    expect(renvoisVers(ant, CGI_197, 'CGI')[0]?.historique).toBe(true)
    const verAnt = "Pour l'article 197 dans sa version antérieure, le I s'applique."
    expect(renvoisVers(verAnt, CGI_197, 'CGI')[0]?.historique).toBe(true)
    const enVigueur = "L'article 197 dans sa version en vigueur s'applique."
    expect(renvoisVers(enVigueur, CGI_197, 'CGI')[0]?.historique).toBe(false)
  })
})

describe('evaluerCitant', () => {
  const renvoi = (chemin: string[], historique = false) => ({ chemin, extrait: '', historique })

  test('modifier : aucun calcul, tout est à relire', () => {
    expect(evaluerCitant({ type: 'modifier' }, [renvoi(['I'])]).verdict).toBe('a_relire')
  })

  test('abroger : un renvoi vivant est cassé, un renvoi historique ne l’est pas', () => {
    expect(evaluerCitant({ type: 'abroger' }, [renvoi([])]).verdict).toBe('casse')
    expect(evaluerCitant({ type: 'abroger' }, [renvoi([], true)]).verdict).toBe('historique')
  })

  test('sans renvoi lisible, le lien seul ne vaut pas renvoi cassé', () => {
    expect(evaluerCitant({ type: 'abroger' }, []).verdict).toBe('lien_sans_renvoi_lisible')
  })

  test('supprimer une subdivision : seul le renvoi qui la cite est cassé', () => {
    const op: Operation = { type: 'supprimer_subdivision', subdivision: 'I' }
    expect(evaluerCitant(op, [renvoi(['I', '4'])]).verdict).toBe('casse')
    expect(evaluerCitant(op, [renvoi(['II'])]).verdict).toBe('non_touche')
    expect(evaluerCitant(op, [renvoi([])]).verdict).toBe('non_touche')
  })

  test('supprimer « alinéa 3 » reconnaît « troisième alinéa » dans le texte citant', () => {
    const op: Operation = { type: 'supprimer_subdivision', subdivision: 'alinéa 3' }
    expect(evaluerCitant(op, [renvoi(['alinéa 3'])]).verdict).toBe('casse')
  })

  test('un renvoi historique n’est jamais compté comme cassé par une suppression', () => {
    const op: Operation = { type: 'supprimer_subdivision', subdivision: 'I' }
    expect(evaluerCitant(op, [renvoi(['I'], true)]).verdict).toBe('historique')
  })
})

describe('cleNumero', () => {
  test('« 4 B » et « 4b », « 1er » et « 1 » concordent', () => {
    expect(cleNumero('4 B')).toBe(cleNumero('4b'))
    expect(cleNumero('1er')).toBe('1')
    expect(cleNumero('197')).toBe('197')
  })
})

describe('lireArguments', () => {
  test('cible par code et article, opération abroger', () => {
    const options = lireArguments(['--code', 'CGI', '--article', '197', '--action', 'abroger'])
    expect(options.demande).toEqual({ type: 'article', code: 'CGI', num: '197' })
    expect(options.operation).toEqual({ type: 'abroger' })
    expect(options.profondeur).toBe(1)
  })

  test('suppression d’une subdivision', () => {
    const options = lireArguments(['--code', 'CGI', '--article', '197', '--supprimer-subdivision', 'I'])
    expect(options.operation).toEqual({ type: 'supprimer_subdivision', subdivision: 'I' })
  })

  test('cible par LEGIARTI', () => {
    const options = lireArguments([
      '--legiarti',
      'LEGIARTI000053542636',
      '--action',
      'modifier',
      '--profondeur',
      '2',
    ])
    expect(options.demande).toEqual({ type: 'legiarti', id: 'LEGIARTI000053542636' })
    expect(options.profondeur).toBe(2)
  })

  test('refuse les arguments incohérents', () => {
    expect(() => lireArguments(['--code', 'CGI', '--article', '197'])).toThrow(UsageError)
    expect(() =>
      lireArguments([
        '--code',
        'CGI',
        '--article',
        '197',
        '--action',
        'abroger',
        '--supprimer-subdivision',
        'I',
      ]),
    ).toThrow(UsageError)
    expect(() => lireArguments(['--code', 'CGI', '--action', 'abroger'])).toThrow(UsageError)
    expect(() =>
      lireArguments(['--code', 'CGI', '--article', '197', '--action', 'abroger', '--profondeur', '3']),
    ).toThrow(UsageError)
    expect(() => lireArguments(['--code', 'CGI', '--article', '197', '--action', 'inconnue'])).toThrow(
      UsageError,
    )
    expect(() => lireArguments(['--code', 'CGI', '--article', '197', '--action'])).toThrow(UsageError)
    expect(() => lireArguments(['--option-inconnue'])).toThrow(UsageError)
  })
})

describe('resumer', () => {
  test('affiche la cible, le décompte par verdict et la mention candidat', () => {
    const texte = resumer(
      {
        projection: '2026-12-09',
        cible: {
          legiarti: 'LEGIARTI000053542636',
          code: 'CGI',
          num: '197',
          article_key: 'k',
          en_vigueur: true,
        },
        operation: { type: 'abroger' },
        profondeur: 1,
        directs: {
          total: 1,
          par_verdict: { casse: 1, historique: 0, lien_sans_renvoi_lisible: 0, non_touche: 0, a_relire: 0 },
          citants: [
            {
              id: 'LEGIARTI000000000001',
              code: 'CGI',
              num: '4 B',
              article_key: 'k2',
              date_debut: null,
              liens: 1,
              verdict: 'casse',
              renvois: [{ chemin: [], extrait: 'article 197', historique: false }],
            },
          ],
        },
        indirects: null,
        limites: ['limite'],
      },
      20,
    )
    expect(texte).toContain('CGI art. 197')
    expect(texte).toContain('renvoi cassé (candidat) : 1')
    expect(texte).toContain('Renvois qui casseraient (candidats)')
  })
})

const dbOk = await baseDisponible()

describe('analyserCible (base locale, lecture seule)', () => {
  test.skipIf(!dbOk)(
    'CGI 197 : invariants du résultat',
    async () => {
      const connexion = createDb(URL_BASE)
      const { db } = connexion
      try {
        const resultat = await analyserCible(db, { type: 'article', ...CGI_197 }, { type: 'abroger' }, 2)
        expect(resultat.cible.num).toBe('197')
        expect(resultat.cible.en_vigueur).toBe(true)

        const total = Object.values(resultat.directs.par_verdict).reduce((somme, n) => somme + n, 0)
        expect(total).toBe(resultat.directs.total)
        expect(resultat.directs.citants.length).toBe(resultat.directs.total)

        // Un « casse » a toujours au moins un renvoi lisible, vivant et lié à l'article cible.
        for (const citant of resultat.directs.citants) {
          if (citant.verdict === 'casse') {
            expect(citant.renvois.length).toBeGreaterThan(0)
            expect(citant.renvois.every((renvoi) => !renvoi.historique)).toBe(true)
          }
        }

        // Chaque citant direct est en vigueur à la date de projection.
        const ids = resultat.directs.citants.map((citant) => citant.id)
        if (ids.length > 0) {
          const [ligne] = await db.execute(
            sql`select count(*)::int as n from legal_article where id in (${sql.join(
              ids.map((id) => sql`${id}`),
              sql`, `,
            )}) and not (${articleInForce()})`,
          )
          expect(Number((ligne as { n: number } | undefined)?.n ?? 0)).toBe(0)
        }

        expect(resultat.indirects).not.toBeNull()
        expect(resultat.indirects?.total ?? -1).toBeGreaterThanOrEqual(0)
      } finally {
        await connexion.sql.end({ timeout: 1 })
      }
    },
    120_000,
  )

  test.skipIf(!dbOk)(
    'modifier : aucun verdict de casse',
    async () => {
      const connexion = createDb(URL_BASE)
      try {
        const resultat = await analyserCible(
          connexion.db,
          { type: 'article', ...CGI_197 },
          { type: 'modifier' },
        )
        expect(resultat.directs.par_verdict.casse).toBe(0)
        expect(resultat.directs.par_verdict.a_relire).toBe(resultat.directs.total)
      } finally {
        await connexion.sql.end({ timeout: 1 })
      }
    },
    120_000,
  )
})
