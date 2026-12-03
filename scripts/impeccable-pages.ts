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
 *   bun run impeccable:pages --build                                       # site construit (CI)
 *
 * Après un succès, l'empreinte du front-end est écrite dans `apps/web/.impeccable/pages.stamp`
 * (non versionnée) : le hook Stop de Claude Code s'en sert pour exiger cette vérification.
 *
 * Code de sortie 1 si une page présente un constat non consultatif.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { frontendFingerprint } from './impeccable-stamp.ts'

const ROUTES = [
  '/',
  '/carte',
  '/taches',
  '/live',
  '/methode',
  '/anomalies',
  '/anomalies/arrondis',
  '/anomalies/cimetiere',
  '/journal',
  '/references',
  '/status',
  '/experiences',
  '/experiences/impot-revenu',
  '/experiences/allocations-familiales',
  '/contributeurs',
  '/join',
  '/travail',
  '/sponsors',
  '/registre',
  '/article/LEGIARTI000026950057',
  '/a/theonaciri',
]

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

// En CI (`--build`) : on sert le site construit (`apps/web/build`) sur un port libre, comme smoke-web.
let server: ReturnType<typeof Bun.spawn> | null = null
let base = (process.env.IMPECCABLE_BASE_URL ?? 'http://127.0.0.1:19070').replace(/\/$/, '')
if (process.argv.includes('--build')) {
  const entry = join(root, 'apps', 'web', 'build', 'index.js')
  if (!existsSync(entry)) {
    console.error('Site non construit : lancez `bun run --filter @bugdeloi/web build` avant `--build`.')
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
// dynamique absente de la base (fiche d'article, profil sur une base de test vide) est ignorée.
const routes: string[] = []
for (const route of ROUTES) {
  const res = await fetch(base + route).catch(() => null)
  if (res?.status === 404 && (route.startsWith('/article/') || route.startsWith('/a/'))) {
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
  // Empreinte de l'état vérifié : le hook Stop sait ainsi que la vérification porte sur l'état actuel.
  const stampDir = join(root, 'apps', 'web', '.impeccable')
  mkdirSync(stampDir, { recursive: true })
  writeFileSync(join(stampDir, 'pages.stamp'), await frontendFingerprint(root))
}
finish(blocking.length > 0 ? 1 : 0)
