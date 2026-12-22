import { describe, expect, test } from 'bun:test'
import { createSql, schema } from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import { drizzle } from 'drizzle-orm/postgres-js'
import { mesure } from '#lib/certificats.ts'
import { certificatDe, certificats } from './certificats.ts'

const joignable = await testDatabaseReachable()

test('les mesures se lisent comme dans le texte', () => {
  expect(mesure({ valeur: 12_000, unite: 'centime' })).toBe('120 €')
  expect(mesure({ valeur: 160, unite: 'millionième' })).toBe('0,016 %')
  expect(mesure({ valeur: 10, unite: 'jour' })).toBe('10 jours')
  expect(mesure({ valeur: 1, unite: 'an' })).toBe('1 an')
  expect(mesure({ valeur: 300, unite: 'mois' })).toBe('300 mois')
})

describe.skipIf(!joignable)('certificats publiés', () => {
  test('un certificat dont LEGI ne connaît plus le texte est annoncé périmé, jamais valable', async () => {
    const client = createSql(TEST_DATABASE_URL)
    const db = drizzle(client, { schema })
    try {
      // La base de test ne contient aucun de ces articles.
      const tout = await certificats(db)
      expect(tout?.fiches.length).toBeGreaterThan(0)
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
