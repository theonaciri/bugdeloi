import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { batchShell, gitBash, planBuild } from './batch-build'

test('trouve Git Bash hors des dossiers standards depuis cmd et mingw64', () => {
  const root = mkdtempSync(join(tmpdir(), 'bdl-git-'))
  try {
    const bash = join(root, 'bin', 'bash.exe')
    mkdirSync(join(root, 'bin'))
    writeFileSync(bash, '')
    expect(gitBash(join(root, 'cmd', 'git.exe'))).toBe(bash)
    expect(gitBash(join(root, 'mingw64', 'bin', 'git.exe'))).toBe(bash)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

function lease(id: string, role = 'analyst') {
  const path =
    role === 'oracle'
      ? `oracles/cgi/${id}.yaml`
      : role === 'translate'
        ? `cgi/${id}.catala_fr`
        : `analyses/${id}.md`
  return {
    origin: 'https://example.org',
    family: 'openai',
    model: 'fixture',
    task: { id, role, allowed_paths: [path], blind_to: role === 'oracle' ? ['cgi/secret.catala_fr'] : [] },
  }
}

describe('Contrôle groupé des contributions prêtes', () => {
  test('un seul contrôle de toutes les traductions, indépendamment du modèle', () => {
    const load = (id: string) => ({ ...lease(id, 'translate'), model: id })
    expect(planBuild(['a', 'b'], false, load)).toEqual([
      ['check', 'corpus/cgi/a.catala_fr', 'corpus/cgi/b.catala_fr'],
    ])
    expect(() => planBuild(['a', 'b'], true, load)).toThrow('modèles')
  })

  test('la soumission inclut déjà le contrôle, même pour un seul fichier', () => {
    expect(planBuild(['a', 'b'], true, lease)).toEqual([['submit-batch', 'a', 'b']])
    expect(planBuild(['a'], true, lease)).toEqual([['submit', 'a']])
    expect(planBuild(['a'], false, lease)).toEqual([['check', 'a']])
  })

  test('les oracles conservent leur propre bail, y compris en soumission groupée', () => {
    const load = (id: string) => lease(id, 'oracle')
    expect(planBuild(['a', 'b'], false, load)).toEqual([
      ['check', 'a'],
      ['check', 'b'],
    ])
    expect(planBuild(['a', 'b'], true, load)).toEqual([['submit-batch', 'a', 'b']])
    expect(() => planBuild(['a', 'b'], false, (id) => (id === 'a' ? load(id) : lease(id)))).toThrow('rôles')
  })

  test('refus avant appel du client si le lot ou les chemins sont incompatibles', () => {
    for (const ids of [
      [],
      ['a', 'a'],
      ['../secret'],
      ['--help'],
      Array.from({ length: 101 }, (_, i) => String(i)),
    ]) {
      expect(() => planBuild(ids, false, lease)).toThrow()
    }
    for (const changes of [
      { blind_to: ['cgi/a.catala_fr'] },
      { allowed_paths: ['../a.md'] },
      { allowed_paths: ['analyses/a.md', 'corpus/analyses/a.md'] },
      { allowed_paths: ['a.catala_fr'] },
    ]) {
      const a = lease('a')
      expect(() => planBuild(['a'], false, () => ({ ...a, task: { ...a.task, ...changes } }))).toThrow()
    }
  })

  test('le shell choisi lance le client du dépôt sans accès au guichet', () => {
    const result = Bun.spawnSync([batchShell(), 'tools/bdl.sh', '--help'])
    expect(result.exitCode).toBe(0)
    expect(result.stdout.toString()).toContain('submit-batch')
  }, 15000)

  test("l'atelier valide l'homogénéité d'un lot plus grand que la limite de dépôt", () => {
    const ids = Array.from({ length: 48 }, (_, i) => `t${i}`)
    expect(() => planBuild(ids, true, lease)).toThrow()
    expect(planBuild(ids, true, lease, ids.length)).toEqual([['submit-batch', ...ids]])
  })
})
