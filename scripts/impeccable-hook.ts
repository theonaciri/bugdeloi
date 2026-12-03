#!/usr/bin/env bun
/**
 * Hook Claude Code (`.claude/settings.json`, versionné) : toute modification du front-end passe par
 * Impeccable (AGENTS.md §9.6). Ne dépend que du paquet npm `impeccable` du dépôt, donc fonctionne dans
 * n'importe quel clone ou worktree.
 *
 * - PostToolUse (Edit/Write) sur `apps/web/src/**` : analyse statique du fichier modifié ; les
 *   constats sont renvoyés à l'agent (code 2) pour correction immédiate.
 * - Stop : si le front-end a changé depuis la dernière vérification réussie des pages rendues
 *   (`bun run impeccable:pages`, qui écrit l'empreinte `apps/web/.impeccable/pages.stamp`), l'agent
 *   ne peut pas conclure : il doit lancer cette vérification.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { frontendFingerprint } from './impeccable-stamp.ts'

const root = join(import.meta.dir, '..')
const UI_FILE = /^apps\/web\/src\/.+\.(svelte|css|ts|html)$/

interface HookInput {
  hook_event_name?: string
  tool_input?: { file_path?: string }
  session_id?: string
  source?: string
}

const input = JSON.parse((await new Response(Bun.stdin.stream()).text()) || '{}') as HookInput
const stampDir = join(root, 'apps', 'web', '.impeccable')
const sessionsDir = join(stampDir, 'sessions')
const sessionFile = input.session_id
  ? join(sessionsDir, createHash('sha256').update(input.session_id).digest('hex'))
  : null

if (input.hook_event_name === 'SessionStart') {
  if (sessionFile && (input.source === 'startup' || input.source === 'clear') && !existsSync(sessionFile)) {
    mkdirSync(sessionsDir, { recursive: true })
    writeFileSync(sessionFile, await frontendFingerprint(root))
  }
  process.exit(0)
}

if (input.hook_event_name === 'Stop') {
  // Claude Code borne les reprises consécutives. Chaque appel applique le même contrôle d'empreinte.
  const current = await frontendFingerprint(root).catch((error: unknown) => {
    console.error(`Impossible de contrôler l’empreinte Impeccable. ${error}`)
    process.exit(2)
  })
  if (sessionFile && existsSync(sessionFile) && readFileSync(sessionFile, 'utf8') === current) process.exit(0)
  const stampFile = join(stampDir, 'pages.stamp')
  const stamp = existsSync(stampFile) ? readFileSync(stampFile, 'utf8').trim() : ''
  if (stamp === current) process.exit(0)
  console.error(
    'L’empreinte du front-end ne correspond pas à un contrôle Impeccable réussi des pages rendues. ' +
      'Lancez `bun run impeccable:pages --build` et corrigez les constats avant de conclure (AGENTS.md §9.6).',
  )
  process.exit(2)
}

// PostToolUse : un seul fichier, analyse statique immédiate.
const file = input.tool_input?.file_path
if (!file) process.exit(0)
const rel = relative(root, file)
if (!UI_FILE.test(rel) || !existsSync(file)) process.exit(0)

const proc = Bun.spawn([join(root, 'node_modules', '.bin', 'impeccable'), 'detect', '--json', file], {
  cwd: join(root, 'apps', 'web'),
  stdout: 'pipe',
  stderr: 'pipe',
})
const out = await new Response(proc.stdout).text()
await proc.exited
let findings: { antipattern: string; line?: number; snippet?: string; description?: string }[] = []
try {
  findings = JSON.parse(out)
} catch {
  process.exit(0) // détecteur indisponible : la CI et le Stop prennent le relais
}
if (findings.length === 0) process.exit(0)
console.error(
  `Impeccable signale ${findings.length} constat(s) dans ${rel} :\n` +
    findings
      .slice(0, 8)
      .map(
        (f) =>
          `- ${f.antipattern}${f.line ? ` (ligne ${f.line})` : ''} : ${f.snippet ?? f.description ?? ''}`,
      )
      .join('\n') +
    '\nCorrigez-les avant de continuer (voir AGENTS.md §9.6).',
)
process.exit(2)
