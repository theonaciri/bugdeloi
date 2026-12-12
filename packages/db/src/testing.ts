import { createSql } from './client.ts'

const configured = process.env.TEST_DATABASE_URL

/** Base des tests d'intégration : `TEST_DATABASE_URL`, sinon `bugdeloi_test` par socket Unix. */
export const TEST_DATABASE_URL =
  configured ?? 'postgres://ubuntu@localhost:5432/bugdeloi_test?host=/var/run/postgresql'

/**
 * Indique si la base de test répond. Sans `TEST_DATABASE_URL`, une base absente fait ignorer les tests
 * d'intégration. Avec `TEST_DATABASE_URL` (CI, `bun run verify:db`), elle les fait échouer : un contrôle
 * demandé ne s'ignore pas en silence. Une autre base que `bugdeloi_test` est toujours refusée.
 */
export async function testDatabaseReachable(): Promise<boolean> {
  const probe = createSql(TEST_DATABASE_URL, { max: 1, connect_timeout: 2 })
  let name: unknown
  try {
    const [row] = await probe`select current_database() as name`
    name = row?.name
  } catch (cause) {
    if (configured) throw new Error('TEST_DATABASE_URL est définie mais la base ne répond pas.', { cause })
    return false
  } finally {
    await probe.end()
  }
  if (name !== 'bugdeloi_test') throw new Error(`Base bugdeloi_test attendue, reçu : ${String(name)}.`)
  return true
}
