#!/usr/bin/env bun
/**
 * Smoke test HTTP 200 sur toutes les routes publiques clés du site BugDeLoi.
 *
 * Usage :
 * - Contre une instance déjà en ligne : `SMOKE_BASE_URL=http://127.0.0.1:19069 bun scripts/smoke-web.ts`
 * - En CI / local après `bun run --filter @bugdeloi/web build` : démarre `apps/web/build/index.js`
 *   sur un port éphémère, vérifie chaque route, puis arrête le serveur proprement.
 */
import { existsSync } from 'node:fs'
import { CODES } from '../packages/core/src/legi.ts'
import { DATE_DE_CALCUL } from '../packages/sociofiscal/src/parametres.ts'

const ROUTES = [
  '/',
  '/simuler',
  '/simuler?revenu=17595&situation=C%C3%A9libataire&vitSeul=1',
  '/enquetes',
  '/enquetes/falaise-rsa-apl',
  '/reformes',
  '/atelier',
  '/carte',
  '/taches',
  '/taches?role=translate',
  '/taches?role=oracle',
  '/live',
  '/methode',
  '/methode/archive-v0',
  '/perspectives',
  '/controle',
  '/editeur',
  '/impact',
  '/api/v1/reference',
  '/anomalies',
  '/anomalies/arrondis',
  '/anomalies/selection',
  '/journal',
  '/references',
  '/status',
  '/experiences',
  '/experiences/impot-revenu',
  '/experiences/revenu-disponible',
  '/experiences/allocations-familiales',
  '/experiences/parlement',
  '/experiences/openfisca',
  '/api/v2/enquetes',
  '/api/mcp',
  '/experiences/lisnard-2027',
  '/contributeurs',
  '/certificats',
  '/modeles',
  '/join',
  '/join.txt',
  '/api/status.json',
  // Un code suivi mais pas encore chargé doit donner une page propre, jamais une erreur.
  ...Object.keys(CODES).flatMap((key) => [`/taches?code=${key}`, `/carte?code=${key}`]),
]

async function waitForServer(baseUrl: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/status.json`)
      if (res.ok) return
    } catch {
      // pas encore prêt
    }
    await Bun.sleep(200)
  }
  throw new Error(`Le serveur ${baseUrl} n'a pas répondu dans les ${timeoutMs} ms.`)
}

/** L’index de référence se construit au premier appel : il répond 503 le temps de ce préchauffage. */
async function fetchRoute(url: string, timeoutMs = 60_000): Promise<Response> {
  const deadline = Date.now() + timeoutMs
  let res = await fetch(url)
  while (res.status === 503 && url.endsWith('/api/v1/reference') && Date.now() < deadline) {
    await Bun.sleep(1_000)
    res = await fetch(url)
  }
  return res
}

async function main() {
  let baseUrl = process.env.SMOKE_BASE_URL?.replace(/\/$/, '') ?? ''
  let proc: ReturnType<typeof Bun.spawn> | null = null

  if (!baseUrl) {
    const entry = 'apps/web/build/index.js'
    if (!existsSync(entry)) {
      console.error(
        `[SMOKE ECHEC] ${entry} introuvable. Lancez d'abord \`bun run --filter @bugdeloi/web build\`.`,
      )
      process.exit(1)
    }
    const port = process.env.SMOKE_PORT ?? '19088'
    baseUrl = `http://127.0.0.1:${port}`
    proc = Bun.spawn(['bun', entry], {
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: port,
        ORIGIN: baseUrl,
      },
      stdout: 'pipe',
      stderr: 'pipe',
    })
  }

  try {
    await waitForServer(baseUrl)
    const failures: string[] = []
    for (const route of ROUTES) {
      const res = await fetchRoute(`${baseUrl}${route}`)
      if (res.status !== 200) {
        failures.push(`${route} -> HTTP ${res.status}`)
      } else if (route === '/reformes') {
        // Date visible avant le choix, après les foyers types et près du budget personnalisé.
        const html = await res.text()
        if (html.split(`datetime="${DATE_DE_CALCUL}"`).length - 1 < 3)
          failures.push(
            `${route} -> date du droit de référence (${DATE_DE_CALCUL}) absente près des résultats`,
          )
      }
    }
    if (failures.length > 0) {
      console.error(`[SMOKE ECHEC] ${failures.length}/${ROUTES.length} routes en échec :`)
      for (const f of failures) console.error(`  - ${f}`)
      process.exit(1)
    }
    console.log(
      `[SMOKE OK] ${ROUTES.length}/${ROUTES.length} routes publiques ont répondu HTTP 200 (${baseUrl}).`,
    )
  } finally {
    if (proc) {
      proc.kill()
      await proc.exited
    }
  }
}

await main()
