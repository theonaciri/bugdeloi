import { expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { joinText } from './join-text.ts'

const root = join(import.meta.dir, '..', '..', '..', '..')
const bdl = readFileSync(join(root, 'tools', 'bdl.sh'), 'utf8').replaceAll('\r\n', '\n')
const text = joinText('https://bugdeloi.theonaciri.fr', true)

test('join.txt tient en une lecture et ne suppose ni machine ni modèle', () => {
  expect(text.length).toBeLessThan(9_000)
  for (const line of text.split('\n')) expect(line.length).toBeLessThanOrEqual(110)
  for (const word of [
    'macOS',
    'WSL',
    'ARM',
    'local-autre',
    'curl -fsSL https://bugdeloi.theonaciri.fr/join.txt',
  ]) {
    expect(text).toContain(word)
  }
  expect(text).not.toContain('export BDL_')
  expect(text).not.toMatch(/Add-MpPreference|ExclusionPath/i)
  expect(text).toContain('Git Bash')
  expect(text).toContain('Saute tools/bdl.sh try')
  expect(text).toContain('Pour traduire, lance BDL_ROLE=translate tools/bdl.sh next')
  expect(text).not.toContain('**')
  // Un shell lirait « <famille> » comme une redirection : les commandes se copient telles quelles.
  expect(text).not.toMatch(/[<>]/)
})

test('chaque commande citée existe dans tools/bdl.sh, chaque guide dans le dépôt', () => {
  const usage = /usage\(\) \{[\s\S]*?\nHELP\n/.exec(bdl)?.[0] ?? ''
  const commands = new Set([...text.matchAll(/tools\/bdl\.sh ([a-z-]+)/g)].map((m) => m[1]))
  expect(commands.size).toBeGreaterThan(6)
  for (const command of commands) expect(usage).toContain(`\n  ${command} `)
  for (const topic of ['translate', 'analyst', 'oracle', 'redteam', 'pr', 'review']) {
    expect(existsSync(join(root, 'tools', `bdl.guide-${topic}.md`))).toBe(true)
  }
})

test('les familles et les motifs annoncés sont ceux que le script accepte', () => {
  const accepted = (name: string) =>
    (new RegExp(`${name}\\(\\) \\{\\n  case \\$1 in\\n\\s+([a-z0-9_|-]+)\\)`).exec(bdl)?.[1] ?? '').split('|')
  for (const family of accepted('valid_family')) if (family !== 'humain') expect(text).toContain(family)
  for (const reason of accepted('valid_reason')) if (reason !== 'submitted') expect(text).toContain(reason)
})

test('une autre instance est transmise à setup, sans sortir des guillemets', () => {
  expect(text).not.toContain('--origin')
  expect(joinText('http://127.0.0.1:19070', true)).toContain(`--origin 'http://127.0.0.1:19070'`)
  expect(joinText("http://a'b", true)).toContain(`--origin 'http://a'\\''b'`)
  expect(joinText('https://bugdeloi.theonaciri.fr', false)).toContain('Le guichet est en pause')
})
