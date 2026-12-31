#!/usr/bin/env bun
/**
 * Contrôle Impeccable des pages rendues.
 * `bun run impeccable:pages --build` construit une copie des sources et contrôle le rendu.
 * L'empreinte du front-end garantit que la copie analysée correspond aux sources.
 * `--fixtures` utilise les exemples synthétiques dans la base dédiée `TEST_DATABASE_URL`.
 * `--shard=1/2` n'en contrôle qu'une partie, pour répartir les pages sur plusieurs machines.
 * Sans `--build`, contrôle informatif de `IMPECCABLE_BASE_URL` (par défaut le serveur de dev).
 */
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fixtureRoutes, seedImpeccableFixtures } from './impeccable-fixtures.ts'
import { frontendFingerprint, frontendInputs, repositoryFiles, routePattern } from './impeccable-stamp.ts'

const dataRoutes = new Map([
  ['/a/[handle]', '/a/theonaciri'],
  ['/anomalies/[id]', '/anomalies/F-2026-0001'],
  ['/article/[legiarti]', '/article/LEGIARTI000026950057'],
  ['/enquetes/[slug]', '/enquetes/falaise-rsa-apl'],
  ['/evenement/[id]', '/evenement/1355'],
  ['/taches/[id]', '/taches/analyst-LEGIARTI000026950057'],
  // Aucune observation publique garantie en base : contrôlée avec `--fixtures` seulement.
  ['/observations/[id]', ''],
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

export function pageRoutes(workspace: string, examples: Map<string, string>, useFixtures: boolean): string[] {
  const routesDir = join(workspace, 'apps', 'web', 'src', 'routes')
  const routes = [...new Bun.Glob('**/+page.svelte').scanSync(routesDir)].sort().map((file) => {
    const pattern = routePattern(file)
    const example = examples.get(pattern)
    if (pattern.includes('[') && example === undefined)
      throw new Error(`Ajoutez un exemple Impeccable pour ${pattern}.`)
    return example ?? pattern
  })
  return [
    ...routes.filter(Boolean),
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

const isAdvisory = (f: Finding) => f.advisory === true || f.severity === 'advisory'
const PROCESSUS = Number(process.env.IMPECCABLE_PROCESSUS ?? Math.min(4, availableParallelism()))

/** Une partie des pages, `--shard=1/2` : la réunion des parties redonne toujours toutes les pages. */
export function partie(routes: string[], arg: string | undefined): string[] {
  if (arg === undefined) return routes
  const m = /^(\d+)\/(\d+)$/.exec(arg)
  const [i, n] = [Number(m?.[1]), Number(m?.[2])]
  if (!m || i < 1 || i > n) throw new Error(`Partie « ${arg} » illisible : attendu 1/2.`)
  return routes.filter((_, j) => j % n === i - 1)
}

async function detect(workspace: string, base: string, routes: string[]): Promise<Finding[]> {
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
  if (code === 2 && !findings.some((f) => !isAdvisory(f)))
    throw new Error('Résultat incohérent du détecteur.')
  return findings
}

async function scanPages(workspace: string, base: string, routes: string[]): Promise<number> {
  // Préchauffe notamment les routes compilées à la demande par le serveur de développement.
  for (const route of routes) {
    const res = await fetch(base + route, { redirect: 'manual', signal: AbortSignal.timeout(15_000) })
    await res.body?.cancel()
    if (res.status !== 200) throw new Error(`Page ${route} : HTTP ${res.status}.`)
  }
  // Un navigateur par lot : une page se charge et s'analyse surtout sur un cœur.
  const lots = Math.max(1, Math.min(PROCESSUS, routes.length))
  const findings = (
    await Promise.all(
      Array.from({ length: lots }, (_, i) =>
        detect(
          workspace,
          base,
          routes.filter((_, j) => j % lots === i),
        ),
      ),
    )
  ).flat()
  let blocking = 0
  for (const f of findings) {
    const advisory = isAdvisory(f)
    if (!advisory) blocking += 1
    const route = f.file.replace(base, '') || '/'
    console.log(
      `${advisory ? '·' : '✗'} ${route}  ${f.antipattern}  ${f.selector ?? ''}  ${f.snippet ?? ''}`.trimEnd(),
    )
  }
  console.log(
    `\n${routes.length} pages analysées : ${blocking} constat(s) à corriger, ${findings.length - blocking} consultatif(s).`,
  )
  return blocking > 0 ? 1 : 0
}

async function scanBuild(useFixtures: boolean, shard?: string): Promise<number> {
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
    const routes = partie(pageRoutes(workspace, useFixtures ? fixtureRoutes : dataRoutes, useFixtures), shard)
    const port = String(20000 + Math.floor(Math.random() * 20000))
    const base = `http://127.0.0.1:${port}`
    server = Bun.spawn([process.execPath, 'build/index.js'], {
      cwd: join(workspace, 'apps', 'web'),
      env: {
        ...(databaseUrl ? { DATABASE_URL: databaseUrl } : {}),
        HOST: '127.0.0.1',
        PORT: port,
        ORIGIN: base,
        ...(useFixtures ? { OBSERVATIONS_ENABLED: '1', OBSERVATIONS_EXAMEN: '1' } : {}),
      },
      stdout: 'ignore',
      stderr: 'inherit',
    })
    // Attend aussi que le serveur réponde : chaque partie en a besoin.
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

if (import.meta.main) {
  try {
    if (process.argv.includes('--build')) {
      process.exitCode = await scanBuild(
        process.argv.includes('--fixtures'),
        process.argv.find((a) => a.startsWith('--shard='))?.slice(8),
      )
    } else {
      if (process.argv.includes('--fixtures')) throw new Error('Utilisez --build avec --fixtures.')
      const base = (process.env.IMPECCABLE_BASE_URL ?? 'http://127.0.0.1:19070').replace(/\/$/, '')
      process.exitCode = await scanPages(root, base, pageRoutes(root, dataRoutes, false))
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 2
  }
}
