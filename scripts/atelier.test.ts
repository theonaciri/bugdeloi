import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { deployment } from '../apps/web/src/lib/server/deployment.ts'
import { board, capacity, commonDeclarations, overlaps, submittedIds } from './atelier.ts'

test('repère les champs de même nom entre deux traductions distinctes en excluant tests et prose', () => {
  const file = (path: string, scope: string) => ({
    ref: path,
    path,
    raw:
      "déclaration structure Prose:\n```catala\ndéclaration champ d'application " +
      scope +
      ":\ndéclaration champ d'application TestCommun:\n```",
  })
  const a = file('d221-91', 'RetraitLivretJeune')
  expect(commonDeclarations([a, file('r221-89', 'RetraitLivretJeune')]).map((x) => x.path)).toEqual([
    'd221-91',
    'r221-89',
  ])
  expect(commonDeclarations([a, file('r221-89', 'RetraitTitulaireLivretJeuneR22189')])).toEqual([])
})

test('compte les chemins communs et distingue deux versions d’une copie identique', () => {
  const row = (hash: string, file: string) => `:000000 100644 0000000 ${hash} A\tcorpus/analyses/${file}.md\n`
  const report = overlaps([
    { ref: 'a', delta: row('aaa', '1') + row('bbb', '2') },
    { ref: 'b', delta: row('ccc', '1') + row('bbb', '2') + row('ddd', '3') },
  ])
  expect(report.distinct).toBe(3)
  expect(report.duplicates.map((d) => d.versions)).toEqual([2, 1])
})

test('le bilan ne reprend que les identifiants publics distincts', () => {
  const id = 'translate-LEGIARTI000006742704-v1'
  expect(
    submittedIds(
      ['Sujet', id, id, '../secret', 'analyst-LEGIARTI1'].map((v) => 'BugDeLoi-Task: ' + v).join('\r\n'),
    ),
  ).toEqual([id])
})

test('plafond CPU, mémoire et fournisseur, arrêt si la réserve est atteinte', () => {
  expect(capacity(32, 24, 8, 1, 3)).toBe(8)
  expect(capacity(2, 24, 8, 1, 3)).toBe(2)
  expect(capacity(32, 8, 8, 2, 3)).toBe(2)
  expect(capacity(32, 2, 8, 1, 3)).toBe(0)
})
test('déploiement distinct de la promotion, marqueur invalide jamais exposé', () => {
  const root = mkdtempSync(join(tmpdir(), 'bdl-deploy-'))
  try {
    const sha = 'a'.repeat(40),
      dir = join(root, 'releases', sha, 'apps', 'web')
    mkdirSync(dir, { recursive: true })
    expect(deployment(dir)).toBeNull()
    writeFileSync(join(dir, '../../REVISION'), sha)
    writeFileSync(join(root, 'promoted-revision'), 'invalid')
    expect(deployment(dir)).toEqual({ served: sha, promoted: null })
    writeFileSync(join(root, 'promoted-revision'), 'b'.repeat(40))
    expect(deployment(dir)?.promoted).toBe('b'.repeat(40))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
test('huit processus partagent la file, reprise, blocage et nouvelle réservation', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bdl-atelier-'))
  const file = resolve(import.meta.dir, 'atelier.ts')
  const run = async (...args: string[]) => {
    const p = Bun.spawn([process.execPath, file, ...args], {
      cwd: root,
      env: { ...process.env, BDL_AGENTS: '8', BDL_AGENT_GIB: '0.01', BDL_RESERVE_GIB: '0.01' },
      stderr: 'pipe',
    })
    const out = await new Response(p.stdout).text()
    const err = await new Response(p.stderr).text()
    expect(out + err).not.toContain('privé')
    return { code: await p.exited, out, err }
  }
  try {
    mkdirSync(join(root, '.bdl', 'leases'), { recursive: true })
    mkdirSync(join(root, 'corpus', 'analyses'), { recursive: true })
    const seed = (id: string, suffix = '') => {
      writeFileSync(
        join(root, '.bdl', 'leases', id + '.json'),
        JSON.stringify({
          task: { id, role: 'analyst', allowed_paths: ['analyses/' + id + '.md'] },
          origin: 'https://example.org',
          family: 'openai',
          model: 'test',
          lease: 'privé' + id + suffix,
        }),
      )
      writeFileSync(join(root, 'corpus', 'analyses', id + '.md'), 'fiche')
    }
    seed('a')
    seed('b')
    const confirm = (lease: string) => {
      const b = board(join(root, '.bdl'))
      const task = {
        id: 'a',
        key: Bun.SHA256.hash(lease, 'hex'),
        model: 'test',
        family: 'openai',
        role: 'analyst',
        paths: [],
        blind: [],
      }
      b.confirmed([task], Date.now() - 600001)
      expect(() => b.requireWatch([task])).toThrow()
      b.confirmed([task], Date.now())
      b.close()
    }
    confirm('privéa')
    confirm('privéb')
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => run('take', 'agent' + i)))
    for (const r of results) expect(r.code, r.err).toBe(0)
    const winners = results.flatMap((r, i) =>
      r.out.startsWith('{') ? [{ id: JSON.parse(r.out).id, agent: 'agent' + i }] : [],
    )
    expect(new Set(winners.map((w) => w.id)).size).toBe(winners.length)
    const first = winners[0]
    if (!first) throw Error('Aucune affectation')
    expect(JSON.parse((await run('take', first.agent)).out).id).toBe(first.id)
    expect((await run('ready', 'intrus', first.id)).code).not.toBe(0)
    expect((await run('blocked', first.agent, first.id)).code).toBe(0)
    expect((await run('reset', first.agent, first.id)).code).toBe(0)
    expect(JSON.parse((await run('take', first.agent)).out).id).toBe(first.id)
    expect((await run('ready', first.agent, first.id)).code).toBe(0)
    seed(first.id, 'nouveau')
    expect((await run('take', first.agent)).code).not.toBe(0)
    confirm('privé' + first.id + 'nouveau')
    expect(JSON.parse((await run('take', first.agent)).out).id).toBe(first.id)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 20000)
