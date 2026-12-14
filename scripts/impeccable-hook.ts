#!/usr/bin/env bun
/**
 * Hook Claude Code (`.claude/settings.json`, versionné) : toute modification du front-end passe par
 * Impeccable (AGENTS.md §9.6). Ne dépend que du paquet npm `impeccable` du dépôt, donc fonctionne dans
 * n'importe quel clone ou worktree.
 *
 * PostToolUse (Edit/Write) sur `apps/web/src/**` : analyse statique du fichier modifié ; les constats
 * sont renvoyés à l'agent (code 2) pour correction immédiate. La CI contrôle les pages rendues.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { frontendFile } from './impeccable-stamp.ts'

const root = join(import.meta.dir, '..')

interface HookInput {
  hook_event_name?: string
  tool_input?: { file_path?: string }
}

const input = JSON.parse((await new Response(Bun.stdin.stream()).text()) || '{}') as HookInput
// Une session ouverte avant ce changement appelle encore le script à l'arrêt : ne jamais la bloquer.
if (input.hook_event_name !== 'PostToolUse') process.exit(0)

// PostToolUse : un seul fichier, analyse statique immédiate.
const file = input.tool_input?.file_path
if (!file) process.exit(0)
const rel = frontendFile(root, file)
if (!rel || !existsSync(file)) process.exit(0)

let findings: { antipattern: string; line?: number; snippet?: string; description?: string }[] = []
try {
  const proc = Bun.spawn([join(root, 'node_modules', '.bin', 'impeccable'), 'detect', '--json', file], {
    cwd: join(root, 'apps', 'web'),
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const out = await new Response(proc.stdout).text()
  await proc.exited
  findings = JSON.parse(out)
} catch {
  process.exit(0) // détecteur indisponible : la CI prend le relais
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
