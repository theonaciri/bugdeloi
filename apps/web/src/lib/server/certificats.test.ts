import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createSql, schema } from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import { drizzle } from 'drizzle-orm/postgres-js'
import { enCasDe, garantie, lireDefauts, mesure, part, repartition } from '#lib/certificats.ts'
import { certificatDe, certificats, jourFrance } from './certificats.ts'

const joignable = await testDatabaseReachable()

test('les mesures se lisent comme dans le texte', () => {
  expect(mesure({ valeur: 12_000, unite: 'centime' })).toBe('120 €')
  expect(mesure({ valeur: 160, unite: 'millionième' })).toBe('0,016 %')
  expect(mesure({ valeur: 10, unite: 'jour' })).toBe('10 jours')
  expect(mesure({ valeur: 1, unite: 'an' })).toBe('1 an')
  expect(mesure({ valeur: 300, unite: 'mois' })).toBe('300 mois')
})

test('la fiche n’affirme que ce que les preuves couvrent', () => {
  expect(garantie({ nature: 'transcription', preuves: 0 })).toContain('sans règle')
  expect(garantie({ nature: 'propriétés', preuves: 10 })).toContain('contrôlé par des essais')
  expect(garantie({ nature: 'règles', preuves: 1 })).toStartWith('1 preuve sur')
  expect([enCasDe('urgence'), enCasDe('force majeure')]).toEqual([
    'en cas d’urgence',
    'en cas de force majeure',
  ])
})

test('le jour applicable est celui de la France, pas celui de l’horloge universelle', () => {
  expect(jourFrance(new Date('2026-12-22T23:30:00Z'))).toBe('2026-12-23')
})

test('les mesures se comptent sur les certificats, sans arrondir un taux faible vers le haut', () => {
  expect(repartition([{ nature: 'règles' }, { nature: 'transcription' }, { nature: 'règles' }])).toEqual({
    règles: 2,
    propriétés: 0,
    transcription: 1,
  })
  expect(part(30, 37_860)?.replace(/\s/g, ' ')).toBe('0,079 %')
  expect(part(0, 0)).toBeNull()
})

test('le registre des défauts échappés suit son schéma', () => {
  const fichier = resolve(import.meta.dir, '../../../../../docs/noyau-defauts.json')
  expect(() => lireDefauts(JSON.parse(readFileSync(fichier, 'utf8')))).not.toThrow()
  const bon = {
    date: '2026-12-22',
    legiarti: 'LEGIARTI000006748668',
    constat: 'Essai.',
    correctif: 1,
    test: 'noyau.test.ts',
  }
  expect(lireDefauts([bon])).toEqual([bon])
  for (const faux of [
    { date: '2026-02-30' },
    { legiarti: 'x' },
    { constat: ' ' },
    { correctif: '1' },
    { autre: 1 },
  ])
    expect(() => lireDefauts([{ ...bon, ...faux }])).toThrow()
  expect(() => lireDefauts({})).toThrow()
})

describe.skipIf(!joignable)('certificats publiés', () => {
  test('une seconde version applicable périme, même si la projection du code est en retard', async () => {
    const client = createSql(TEST_DATABASE_URL)
    const db = drizzle(client, { schema })
    const ID = 'LEGIARTI000006748668'
    const annuler = new Error('annuler')
    try {
      await db.transaction(async (tx) => {
        const texte = 'LEGITEXT000006073189'
        await tx
          .insert(schema.legalText)
          .values({ id: texte, title: 'Code de la sécurité sociale' })
          .onConflictDoNothing()
        await tx
          .insert(schema.legiState)
          .values({ textId: texte, archive: 'essai', archiveSha256: 'x', asOf: '2026-12-22' })
          .onConflictDoUpdate({ target: schema.legiState.textId, set: { asOf: '2026-12-22' } })
        const pris = JSON.parse(
          readFileSync(resolve(import.meta.dir, `../../../../../certificats/textes/${ID}.json`), 'utf8'),
        )
        const version = {
          textId: texte,
          num: 'R221-3',
          etat: 'VIGUEUR',
          dateFin: '2999-01-01',
          textSha256: pris.text_sha256,
        }
        await tx.insert(schema.legalArticle).values([
          { ...version, id: ID, dateDebut: pris.date_debut },
          { ...version, id: 'LEGIARTI999000000221', dateDebut: '2026-12-23' },
        ])
        const etat = async (jour: string) => (await certificatDe(tx as never, ID, jour))?.fiche.perime
        expect(await etat('2026-12-22')).toBeNull()
        expect(await etat('2026-12-23')).toContain('plusieurs versions')
        throw annuler
      })
    } catch (e) {
      if (e !== annuler) throw e
    } finally {
      await client.end()
    }
  })

  test('un certificat dont LEGI ne connaît plus le texte est annoncé périmé, jamais valable', async () => {
    const client = createSql(TEST_DATABASE_URL)
    const db = drizzle(client, { schema })
    try {
      // La base de test ne contient aucun de ces articles.
      const tout = await certificats(db)
      expect(tout?.fiches.length).toBeGreaterThan(0)
      // Le registre est trouvé et lu : `null` voudrait dire absent ou illisible.
      expect(tout?.defauts).toBeArray()
      expect(tout?.fiches.every((f) => f.perime !== null && f.resumes.length > 0)).toBe(true)
      const un = await certificatDe(db, 'LEGIARTI000006748668')
      expect(un?.fiche.num).toBe('R221-3')
      expect(un?.programme).toContain('MêmeNaissance')
      expect(await certificatDe(db, 'LEGIARTI000000000000')).toBeNull()
    } finally {
      await client.end()
    }
  })
})
