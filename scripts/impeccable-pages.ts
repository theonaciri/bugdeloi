#!/usr/bin/env bun
/**
 * Vérification Impeccable des pages rendues du site public (obligatoire pour toute modification du
 * front-end, AGENTS.md §9.6). Complète `bun run impeccable`, qui n'analyse que les sources : ici le
 * détecteur charge chaque page dans un navigateur et mesure ce que voit le visiteur (longueur des
 * lignes, contrastes, cartes imbriquées, palette, débordements…).
 *
 * Usage, avec le serveur de développement lancé (`bun run --filter @bugdeloi/web dev`) :
 *   bun run impeccable:pages
 *   IMPECCABLE_BASE_URL=http://127.0.0.1:19069 bun run impeccable:pages   # autre instance
 *   bun run impeccable:pages --build                                       # reconstruit puis contrôle le site
 *
 * Après un succès avec `--build`, l'empreinte est écrite dans `apps/web/.impeccable/pages.stamp`
 * (non versionnée) : le hook Stop de Claude Code s'en sert pour exiger cette vérification.
 *
 * Code de sortie 1 si une page présente un constat non consultatif.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { frontendFingerprint } from './impeccable-stamp.ts'

const DATA_EXAMPLES = new Map([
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
const bin = join(root, 'node_modules', '.bin', 'impeccable')
const routesDir = join(root, 'apps', 'web', 'src', 'routes')
const patterns = [...new Bun.Glob('**/+page.svelte').scanSync(routesDir)]
  .sort()
  .map((file) => `/${file}`.replace(/\/\+page\.svelte$/, '').replace(/\/\([^/]+\)/g, '') || '/')
for (const pattern of patterns) {
  if (pattern.includes('[') && !DATA_EXAMPLES.has(pattern)) {
    console.error(`Ajoutez un exemple Impeccable pour la route ${pattern} dans ${import.meta.file}.`)
    process.exit(2)
  }
}
const fingerprint = await frontendFingerprint(root)
const buildRequested = process.argv.includes('--build')

// Le build analysé est produit dans cette invocation à partir des sources qui seront attestées.
let server: ReturnType<typeof Bun.spawn> | null = null
let base = (process.env.IMPECCABLE_BASE_URL ?? 'http://127.0.0.1:19070').replace(/\/$/, '')
if (buildRequested) {
  const build = Bun.spawn(['bun', 'run', '--filter', '@bugdeloi/web', 'build'], {
    cwd: root,
    stdout: 'inherit',
    stderr: 'inherit',
  })
  const entry = join(root, 'apps', 'web', 'build', 'index.js')
  if ((await build.exited) !== 0 || !existsSync(entry)) {
    console.error('Impossible de construire le site pour Impeccable.')
    process.exit(2)
  }
  const port = String(20000 + Math.floor(Math.random() * 20000))
  base = `http://127.0.0.1:${port}`
  server = Bun.spawn(['bun', entry], {
    cwd: join(root, 'apps', 'web'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: port, ORIGIN: base },
    stdout: 'ignore',
    stderr: 'ignore',
  })
  const deadline = Date.now() + 20_000
  while (!(await fetch(`${base}/api/status.json`).catch(() => null))?.ok) {
    if (Date.now() > deadline) {
      server.kill()
      console.error(`Le site construit ne répond pas sur ${base}.`)
      process.exit(2)
    }
    await Bun.sleep(200)
  }
}

function finish(code: number): never {
  server?.kill()
  process.exit(code)
}

// Préchauffage (le serveur de développement compile chaque route à la première visite). Une page
// dynamique absente d'une base de test vide est ignorée.
const routes: string[] = []
for (const pattern of patterns) {
  const example = DATA_EXAMPLES.get(pattern)
  const route = example ?? pattern
  const res = await fetch(base + route).catch(() => null)
  if (res?.status === 404 && example) {
    console.log(`· ${route}  ignorée : absente de cette base`)
    continue
  }
  if (!res?.ok) {
    console.error(
      `Page injoignable : ${base}${route} (HTTP ${res?.status ?? 'aucune réponse'}). Le serveur est-il lancé ?`,
    )
    finish(2)
  }
  routes.push(route)
}

const proc = Bun.spawn([bin, 'detect', '--json', ...routes.map((r) => base + r)], {
  cwd: join(root, 'apps', 'web'),
  stdout: 'pipe',
  stderr: 'pipe',
})
const [out, err, code] = await Promise.all([
  new Response(proc.stdout).text(),
  new Response(proc.stderr).text(),
  proc.exited,
])

// Impeccable utilise 2 pour les constats et 1 pour un échec même partiel de l'analyse.
if (code !== 0 && code !== 2) {
  console.error(`Échec du détecteur (code ${code}).\n${err.slice(0, 2000)}`)
  finish(2)
}

let findings: Finding[]
try {
  findings = JSON.parse(out) as Finding[]
} catch {
  console.error(`Sortie du détecteur illisible (code ${code}).\n${err.slice(0, 2000)}`)
  finish(2)
}

const blocking = findings.filter((f) => !f.advisory && f.severity !== 'advisory')
for (const f of findings) {
  const route = f.file.replace(base, '') || '/'
  const tag = blocking.includes(f) ? '✗' : '·'
  console.log(`${tag} ${route}  ${f.antipattern}  ${f.selector ?? ''}  ${f.snippet ?? ''}`.trimEnd())
}
console.log(
  `\n${routes.length} pages analysées : ${blocking.length} constat(s) à corriger, ${findings.length - blocking.length} consultatif(s).`,
)
if (blocking.length === 0) {
  if (code !== 0 || fingerprint !== (await frontendFingerprint(root))) {
    console.error('Le résultat ne permet pas de confirmer la vérification du front-end courant.')
    finish(2)
  }
  if (buildRequested) {
    const stampDir = join(root, 'apps', 'web', '.impeccable')
    mkdirSync(stampDir, { recursive: true })
    writeFileSync(join(stampDir, 'pages.stamp'), fingerprint)
  }
}
finish(blocking.length > 0 ? 1 : 0)
