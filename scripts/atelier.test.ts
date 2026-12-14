import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { deployment } from '../apps/web/src/lib/server/deployment.ts'
import {
  board,
  capacity,
  chunks,
  commonDeclarations,
  oldestBeat,
  overlaps,
  renewalDue,
  renewedIds,
  submittedIds,
  vmStatAvailable,
} from './atelier.ts'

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

test('plafond mémoire, sans plafond CPU, arrêt si la réserve est atteinte', () => {
  expect(capacity(24, 8, 1, 3)).toBe(8)
  expect(capacity(4, 8, 1, 3)).toBe(1)
  expect(capacity(8, 8, 2, 3)).toBe(2)
  expect(capacity(2, 8, 1, 3)).toBe(0)
  // Quatre agents installés ont fait passer la RAM libre de 11 à 7 Gio : quatre places restent.
  expect(capacity(7, 8, 1, 3, 4)).toBe(8)
  // Sous la réserve, le plafond descend sous le nombre d'agents en cours.
  expect(capacity(1.5, 8, 1, 3, 4)).toBe(2)
})

test('le dépôt découpe le lot en tranches de 30 tâches au plus', () => {
  expect(chunks([1, 2, 3, 4], 3)).toEqual([[1, 2, 3], [4]])
  expect(chunks(Array.from({ length: 61 }, (_, i) => i)).map((c) => c.length)).toEqual([30, 30, 1])
})

test('le renouvellement suit la plus vieille confirmation', () => {
  expect(renewalDue(null, 1000)).toBe(false)
  // Jamais confirmé : battement immédiat, même tout juste réservé.
  expect(renewalDue(0, 1000)).toBe(true)
  expect(renewalDue(1000, 1000 + 479999)).toBe(false)
  expect(renewalDue(1000, 1000 + 480000)).toBe(true)
  // Échec récent : pas de nouvel essai avant une minute.
  expect(renewalDue(1000, 1000 + 480000, 2000000)).toBe(false)
})

test('la plus vieille confirmation se lit en mémoire, sans la base', () => {
  const beats = new Map([
    ['a', 5000],
    ['b', 2000],
  ])
  expect(oldestBeat([], beats)).toBeNull()
  expect(oldestBeat(['a', 'b'], beats)).toBe(2000)
  // Un bail apparu entre deux cycles n'a pas de confirmation : renouvellement immédiat.
  expect(oldestBeat(['a', 'nouveau'], beats)).toBe(0)
})

test('le superviseur relit les affectations seulement quand un autre processus a écrit', () => {
  const root = mkdtempSync(join(tmpdir(), 'bdl-lecture-'))
  const supervisor = board(root)
  const agent = board(root)
  try {
    const tasks = Array.from({ length: 2 }, (_, i) => ({
      id: 't' + i,
      key: 'k' + i,
      model: 'm',
      family: 'f',
      role: 'analyst',
      paths: [],
      blind: [],
    }))
    const at = Date.now()
    agent.confirmed(tasks, at)
    expect([...supervisor.beats()]).toEqual([
      ['k0', at],
      ['k1', at],
    ])
    const first = supervisor.jobs()
    expect(first.size).toBe(0)
    // Sans écriture extérieure, la même carte est rendue sans nouvelle lecture.
    expect(supervisor.jobs()).toBe(first)
    agent.take(tasks, 'A', () => 4)
    const second = supervisor.jobs()
    expect(second).not.toBe(first)
    expect(second.get('k0')?.agent).toBe('A')
  } finally {
    supervisor.close()
    agent.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('la file sépare les agents tout juste lancés de ceux dont la mémoire est déjà prise', () => {
  const root = mkdtempSync(join(tmpdir(), 'bdl-plafond-'))
  const b = board(root)
  try {
    const tasks = Array.from({ length: 5 }, (_, i) => ({
      id: 't' + i,
      key: 'k' + i,
      model: 'test',
      family: 'openai',
      role: 'analyst',
      paths: [],
      blind: [],
    }))
    const two = (settled: number) => settled + 2
    // Sans suivi, aucune prise. Un bail en retard ne bloque que sa propre tâche.
    expect(() => b.take(tasks, 'A', two)).toThrow('Suivi absent')
    b.confirmed(tasks, Date.now())
    const late = { ...(tasks[0] as (typeof tasks)[0]), id: 'retard', key: 'retard' }
    b.confirmed([late], Date.now() - 600001)
    expect(b.take([late, ...tasks], 'Z', two)?.id).toBe('t0')
    b.finish(tasks[0] as (typeof tasks)[0], 'Z', 'reprendre')
    expect(b.take(tasks, 'A', two)?.id).toBe('t0')
    expect(b.take(tasks, 'B', two)?.id).toBe('t1')
    // La RAM libre n'a pas encore baissé : un troisième lancement simultané est refusé.
    expect(b.take(tasks, 'C', two)).toBeNull()
    // Un agent connu garde sa place quand il enchaîne, même sans mémoire supplémentaire.
    const full = (settled: number) => settled + 1
    b.finish(tasks[0] as (typeof tasks)[0], 'A', 'prêt')
    expect(b.take(tasks, 'C', full)).toBeNull()
    expect(b.take(tasks, 'A', full)?.id).toBe('t2')
    expect(b.load(tasks)).toEqual({ running: 2, settled: 1 })
  } finally {
    b.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('mémoire macOS : pages libres, inactives et spéculatives', () => {
  const raw =
    'Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:      10.\nPages active:    99.\nPages inactive:  20.\nPages speculative: 5.\n'
  expect(vmStatAvailable(raw)).toBe(35 * 16384)
  expect(vmStatAvailable('inattendu')).toBeNull()
})

test('ne retient que les baux renouvelés d’un lot partiellement refusé', () => {
  expect([...renewedIds('a : STOPPED\nb : Bail renouvelé.\r\nc : Bail renouvelé.\nd : ')]).toEqual(['b', 'c'])
})
test('déploiement distinct de la promotion, marqueur invalide jamais exposé', () => {
  const root = mkdtempSync(join(tmpdir(), 'bdl-deploy-'))
  try {
    const sha = 'a'.repeat(40),
      dir = join(root, 'releases', sha.slice(0, 12), 'apps', 'web')
    mkdirSync(dir, { recursive: true })
    expect(deployment(dir)).toBeNull()
    writeFileSync(join(dir, '../../REVISION'), sha)
    writeFileSync(join(root, 'promoted-revision'), 'invalid')
    expect(deployment(dir)).toEqual({ served: sha, promoted: null })
    writeFileSync(join(root, 'promoted-revision'), 'b'.repeat(40))
    expect(deployment(dir)?.promoted).toBe('b'.repeat(40))
    writeFileSync(join(dir, '../../REVISION'), 'c'.repeat(40))
    expect(deployment(dir)).toBeNull()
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
          task: {
            id,
            role: 'analyst',
            allowed_paths: ['analyses/' + id + '.md'],
            interface: 'Fictive@v1',
            legal_units: [{ legiarti: 'fictif', text: 'Texte fictif' }],
          },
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
    expect(JSON.parse(results.find((r) => r.out.startsWith('{'))?.out ?? '')).toMatchObject({
      interface: 'Fictive@v1',
      legal_units: [{ legiarti: 'fictif', text: 'Texte fictif' }],
    })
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

    // Un bail clos parmi deux : le suivi continue et confirme l'autre bail.
    seed('a', 'lot2')
    seed('b', 'lot2')
    mkdirSync(join(root, 'tools'))
    writeFileSync(
      join(root, 'tools', 'bdl.sh'),
      "rm .bdl/leases/a.json\nprintf 'a : STOPPED\\nb : Bail renouvelé.\\n'\nexit 1\n",
    )
    const watch = Bun.spawn([process.execPath, file, 'watch'], { cwd: root, stdout: 'pipe', stderr: 'pipe' })
    let seen = ''
    for await (const chunk of watch.stdout) {
      seen += new TextDecoder().decode(chunk)
      if (seen.includes('baux locaux')) break
    }
    expect(watch.exitCode).toBeNull()
    expect(JSON.parse((await run('take', 'suivi')).out).id).toBe('b')
    rmSync(join(root, '.bdl', 'leases', 'b.json'))
    expect(await watch.exited).toBe(0)
    expect(await new Response(watch.stderr).text()).toContain('arrêter ces tâches : a')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 30000)
