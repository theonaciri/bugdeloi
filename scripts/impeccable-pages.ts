#!/usr/bin/env bun
/**
 * Contrôle Impeccable des pages rendues.
 * `bun run impeccable:pages --build` construit une copie des sources, contrôle le rendu et
 * enregistre dans `apps/web/.impeccable/pages.stamp` l'empreinte du front-end de cette copie.
 * `--fixtures` utilise les exemples synthétiques dans la base dédiée `TEST_DATABASE_URL`.
 * Sans `--build`, contrôle informatif de `IMPECCABLE_BASE_URL` (par défaut le serveur de dev).
 */
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fixtureRoutes, seedImpeccableFixtures } from './impeccable-fixtures.ts'
import { frontendFingerprint, frontendInputs, repositoryFiles } from './impeccable-stamp.ts'

const dataRoutes = new Map([
  ['/a/[handle]', '/a/theonaciri'],
  ['/anomalies/[id]', '/anomalies/F-2026-0001'],
  ['/article/[legiarti]', '/article/LEGIARTI000026950057'],
  ['/evenement/[id]', '/evenement/1355'],
  ['/taches/[id]', '/taches/analyst-LEGIARTI000026950057'],
])

interface Finding {
  antipattern: string
  severity?: string
  file: string
  selector?: string
  snippet?: string
  advisory?: boolean
}

const root = join(import.meta.dir, '..')
const stampDir = join(root, 'apps', 'web', '.impeccable')
const stampFile = join(stampDir, 'pages.stamp')

function pageRoutes(workspace: string, examples: Map<string, string>, useFixtures: boolean): string[] {
  const routesDir = join(workspace, 'apps', 'web', 'src', 'routes')
  const routes = [...new Bun.Glob('**/+page.svelte').scanSync(routesDir)].sort().map((file) => {
    const pattern = `/${file}`.replace(/\/\+page\.svelte$/, '').replace(/\/\([^/]+\)/g, '') || '/'
    const example = examples.get(pattern)
    if (pattern.includes('[') && !example) throw new Error(`Ajoutez un exemple Impeccable pour ${pattern}.`)
    return example ?? pattern
  })
  return [
    ...routes,
    '/anomalies?category=renvois',
    '/anomalies?category=renvois&stage=candidate',
    '/anomalies/cimetiere?category=renvois&stage=withdrawn',
    ...(useFixtures ? ['/anomalies/F-2099-9998', '/anomalies/F-2099-9996'] : []),
  ]
}

async function run(command: string[], cwd: string, env = process.env): Promise<void> {
  const proc = Bun.spawn(command, { cwd, env, stdout: 'inherit', stderr: 'inherit' })
  if ((await proc.exited) !== 0) throw new Error(`Échec de ${command.join(' ')}.`)
}

async function scanPages(workspace: string, base: string, routes: string[]): Promise<number> {
  // Préchauffe notamment les routes compilées à la demande par le serveur de développement.
  for (const route of routes) {
    const res = await fetch(base + route, { redirect: 'manual', signal: AbortSignal.timeout(15_000) })
    await res.body?.cancel()
    if (res.status !== 200) throw new Error(`Page ${route} : HTTP ${res.status}.`)
  }
  const bin = join(workspace, 'node_modules', '.bin', 'impeccable')
  const proc = Bun.spawn([bin, 'detect', '--json', ...routes.map((route) => base + route)], {
    cwd: join(workspace, 'apps', 'web'),
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  // Le détecteur renvoie 2 pour les constats et 1 pour un échec même partiel de l'analyse.
  if (code !== 0 && code !== 2) throw new Error(`Échec du détecteur (code ${code}).\n${err.slice(0, 2000)}`)
  const findings = JSON.parse(out) as Finding[]
  let blocking = 0
  for (const f of findings) {
    const advisory = f.advisory || f.severity === 'advisory'
    if (!advisory) blocking += 1
    const route = f.file.replace(base, '') || '/'
    console.log(
      `${advisory ? '·' : '✗'} ${route}  ${f.antipattern}  ${f.selector ?? ''}  ${f.snippet ?? ''}`.trimEnd(),
    )
  }
  console.log(
    `\n${routes.length} pages analysées : ${blocking} constat(s) à corriger, ${findings.length - blocking} consultatif(s).`,
  )
  if (code === 2 && blocking === 0) throw new Error('Résultat incohérent du détecteur.')
  return blocking > 0 ? 1 : 0
}

async function scanBuild(useFixtures: boolean): Promise<number> {
  const workspace = mkdtempSync(join(tmpdir(), 'bugdeloi-impeccable-web-'))
  let server: ReturnType<typeof Bun.spawn> | undefined
  let fixtures: Awaited<ReturnType<typeof seedImpeccableFixtures>> | undefined
  let fingerprint: string
  try {
    const files = await repositoryFiles(root, ['.'])
    const frontendFiles = await repositoryFiles(root, frontendInputs)
    for (const file of files) {
      const target = join(workspace, file)
      mkdirSync(dirname(target), { recursive: true })
      try {
        copyFileSync(join(root, file), target)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
    fingerprint = await frontendFingerprint(workspace, frontendFiles)
    if (fingerprint !== (await frontendFingerprint(root))) {
      throw new Error('Les sources ont changé pendant leur copie. Relancez le contrôle Impeccable.')
    }
    await run(['bun', 'install', '--frozen-lockfile'], workspace)
    if (useFixtures) fixtures = await seedImpeccableFixtures(process.env.TEST_DATABASE_URL)
    const databaseUrl = fixtures?.databaseUrl ?? process.env.DATABASE_URL
    const env = databaseUrl ? { ...process.env, DATABASE_URL: databaseUrl } : process.env
    await run(['bun', 'run', '--filter', '@bugdeloi/web', 'build'], workspace, env)
    const routes = pageRoutes(workspace, useFixtures ? fixtureRoutes : dataRoutes, useFixtures)
    const port = String(20000 + Math.floor(Math.random() * 20000))
    const base = `http://127.0.0.1:${port}`
    server = Bun.spawn([process.execPath, 'build/index.js'], {
      cwd: join(workspace, 'apps', 'web'),
      env: {
        ...(databaseUrl ? { DATABASE_URL: databaseUrl } : {}),
        HOST: '127.0.0.1',
        PORT: port,
        ORIGIN: base,
      },
      stdout: 'ignore',
      stderr: 'inherit',
    })
    await run(['bun', 'scripts/smoke-web.ts'], workspace, { ...env, SMOKE_BASE_URL: base })
    if (server.exitCode !== null) throw new Error('Le serveur du build a quitté avant l’analyse.')
    const code = await scanPages(workspace, base, routes)
    if (code !== 0) return code
    if (server.exitCode !== null) throw new Error('Le serveur du build a quitté pendant l’analyse.')
    if (fingerprint !== (await frontendFingerprint(workspace, frontendFiles))) {
      throw new Error('La copie analysée a changé. Relancez le contrôle Impeccable.')
    }
  } finally {
    try {
      await stopServer(server)
    } finally {
      try {
        await fixtures?.cleanup()
      } finally {
        rmSync(workspace, { recursive: true, force: true })
      }
    }
  }
  if (fingerprint !== (await frontendFingerprint(root))) {
    throw new Error('Les sources ne correspondent plus à la copie analysée. Relancez le contrôle Impeccable.')
  }
  mkdirSync(stampDir, { recursive: true })
  writeFileSync(stampFile, fingerprint)
  return 0
}

async function stopServer(server?: ReturnType<typeof Bun.spawn>): Promise<void> {
  if (!server) return
  server.kill()
  const deadline = setTimeout(() => server.kill('SIGKILL'), 5000)
  try {
    await server.exited
  } finally {
    clearTimeout(deadline)
  }
}

try {
  if (process.argv.includes('--build')) {
    rmSync(stampFile, { force: true })
    process.exitCode = await scanBuild(process.argv.includes('--fixtures'))
  } else {
    if (process.argv.includes('--fixtures')) throw new Error('Utilisez --build avec --fixtures.')
    const base = (process.env.IMPECCABLE_BASE_URL ?? 'http://127.0.0.1:19070').replace(/\/$/, '')
    process.exitCode = await scanPages(root, base, pageRoutes(root, dataRoutes, false))
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 2
}
