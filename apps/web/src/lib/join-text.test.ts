import { expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { families, releaseReasons } from '../../../../packages/cli/src/protocol.ts'
import { joinText } from './join-text.ts'

const root = join(import.meta.dir, '..', '..', '..', '..')
const bdl = readFileSync(join(root, 'tools', 'bdl.ts'), 'utf8')
const text = joinText('https://bugdeloi.theonaciri.fr', true)

test('join.txt tient en une lecture et ne suppose ni machine ni modèle', () => {
  expect(text.length).toBeLessThan(9_000)
  for (const line of text.split('\n')) expect(line.length).toBeLessThanOrEqual(110)
  for (const word of [
    'Windows',
    'macOS',
    'ARM',
    'local-autre',
    'curl -fsSL https://bugdeloi.theonaciri.fr/join.txt',
  ]) {
    expect(text).toContain(word)
  }
  expect(text).not.toContain('export BDL_')
  expect(text).not.toMatch(/Add-MpPreference|ExclusionPath/i)
  // Le parcours tient avec git, gh et Bun : ni Bash, ni jq, ni conteneur, ni variable propre à un shell.
  expect(text).not.toMatch(/Git Bash|Podman|Docker|BDL_ROLE|&&/)
  expect(text).toContain('ni conteneur, ni base de données')
  expect(text).toContain('bun scripts/atelier.ts start 30')
  expect(text).toContain('sous-agents persistants')
  expect(text).not.toContain('**')
  // Un shell lirait « <famille> » comme une redirection : les commandes se copient telles quelles.
  expect(text).not.toMatch(/[<>]/)
})

test('chaque commande citée existe dans tools/bdl.ts, chaque guide dans le dépôt', () => {
  const usage = /const USAGE = `[\s\S]*?`\r?\n/.exec(bdl)?.[0] ?? ''
  const commands = new Set([...text.matchAll(/bun tools\/bdl\.ts ([a-z-]+)/g)].map((m) => m[1]))
  expect(commands.size).toBeGreaterThan(6)
  for (const command of commands) expect(usage).toContain(`\n  ${command} `)
  for (const topic of ['translate', 'analyst', 'oracle', 'redteam', 'pr', 'review']) {
    expect(existsSync(join(root, 'tools', `bdl.guide-${topic}.md`))).toBe(true)
  }
})

test('les familles et les motifs annoncés sont ceux que le script accepte', () => {
  for (const family of families) if (family !== 'humain') expect(text).toContain(family)
  for (const reason of releaseReasons) if (reason !== 'submitted') expect(text).toContain(reason)
})

test('une autre instance est transmise à setup, sans sortir des guillemets', () => {
  expect(text).not.toContain('--origin')
  expect(joinText('http://127.0.0.1:19070', true)).toContain(`--origin 'http://127.0.0.1:19070'`)
  expect(joinText("http://a'b", true)).toContain(`--origin 'http://a'\\''b'`)
  expect(joinText('https://bugdeloi.theonaciri.fr', false)).toContain('Le guichet est en pause')
})
