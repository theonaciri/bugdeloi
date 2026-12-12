#!/usr/bin/env bun
/**
 * Lance une commande avec une base `bugdeloi_test` jetable (Postgres 18 en conteneur, comme en CI).
 *
 * Usage : bun scripts/with-test-db.ts <commande> [arguments…]     (raccourci : bun run verify:db)
 *
 * Pour un poste sans Postgres local, quelle que soit son architecture. La base écoute sur un port libre de
 * 127.0.0.1, vit en mémoire et disparaît avec la commande. `TEST_DATABASE_URL` la désigne : un test
 * d'intégration qui ne l'atteint pas échoue au lieu d'être ignoré.
 */
import { createSql } from '../packages/db/src/client.ts'

const IMAGE = 'docker.io/library/postgres:18'
const READY_TIMEOUT_MS = 60_000
const command = process.argv.slice(2)
if (command.length === 0) {
  console.error('Usage : bun scripts/with-test-db.ts <commande> [arguments…]')
  process.exit(2)
}

const engine = ['podman', 'docker'].find((name) => Bun.which(name))
if (!engine) throw new Error('Installez Podman ou Docker, ou définissez TEST_DATABASE_URL.')
const name = `bugdeloi-test-db-${process.pid}`

function container(...args: string[]): string {
  const run = Bun.spawnSync([engine as string, ...args], { stdout: 'pipe', stderr: 'pipe' })
  if (run.exitCode !== 0) throw new Error(`${engine} ${args[0]} a échoué.\n${run.stderr.toString()}`)
  return run.stdout.toString().trim()
}

async function prepare(url: string) {
  const deadline = Date.now() + READY_TIMEOUT_MS
  for (;;) {
    const sql = createSql(url, { max: 1, connect_timeout: 2 })
    try {
      await sql.unsafe('create extension if not exists ltree')
      await sql.unsafe('create extension if not exists pg_trgm')
      await sql.unsafe('create extension if not exists unaccent')
      return
    } catch (cause) {
      if (Date.now() > deadline) throw new Error('La base de test ne répond pas.', { cause })
      await Bun.sleep(300)
    } finally {
      await sql.end()
    }
  }
}

async function main(): Promise<number> {
  container(
    'run',
    '--detach',
    '--rm',
    `--name=${name}`,
    '--publish=127.0.0.1::5432',
    '--env=POSTGRES_DB=bugdeloi_test',
    '--env=POSTGRES_HOST_AUTH_METHOD=trust',
    '--tmpfs=/var/lib/postgresql',
    IMAGE,
  )
  const port = container('port', name, '5432/tcp').split('\n')[0]?.split(':').pop()
  const url = `postgres://postgres@127.0.0.1:${port}/bugdeloi_test`
  await prepare(url)
  const env = { ...process.env, TEST_DATABASE_URL: url }
  const migrate = Bun.spawnSync(['bun', 'run', 'db:migrate'], {
    env: { ...env, DATABASE_URL: url },
    stdout: 'inherit',
    stderr: 'inherit',
  })
  if (migrate.exitCode !== 0) return migrate.exitCode ?? 1
  return Bun.spawn(command, { env, stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' }).exited
}

const cleanup = () => {
  Bun.spawnSync([engine, 'rm', '--force', '--volumes', name], { stdout: 'ignore', stderr: 'ignore' })
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    cleanup()
    process.exit(1)
  })
}
let code = 1
try {
  code = await main()
} finally {
  cleanup()
}
process.exit(code)
