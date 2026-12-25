import { expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { deployment } from '../apps/web/src/lib/server/deployment.ts'
import {
  board,
  capacity,
  chunks,
  commonDeclarations,
  depositPlan,
  deskBudget,
  oldestBeat,
  overlaps,
  redundantTasks,
  refillCount,
  renewalDue,
  renewedIds,
  settings,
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
    // Sans suivi, aucune prise : refus « suivi », que take attend si le superviseur tourne. Un bail en retard ne
    // bloque que sa propre tâche.
    expect(b.take(tasks, 'A', two)).toBeNull()
    expect(b.refusal()).toBe('suivi')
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

test('réglages d’attente et de dépôt : valeurs prudentes par défaut, 0 désactive, valeur invalide refusée', () => {
  expect(settings({})).toEqual({
    waitMs: 540000,
    submitBatch: 30,
    submitAfterMs: 1200000,
    staleMs: 1800000,
    refillFree: 0,
    refillMax: 200,
    deskPerMinute: 24,
  })
  // Cadence locale bornée à 60 requêtes par minute.
  expect(settings({ BDL_DESK_PER_MINUTE: '90' }).deskPerMinute).toBe(60)
  expect(settings({ BDL_REFILL_FREE: '12', BDL_REFILL_MAX: '80' })).toMatchObject({
    refillFree: 12,
    refillMax: 80,
  })
  expect(() => settings({ BDL_REFILL_MAX: '0' })).toThrow('BDL_REFILL_MAX')
  expect(
    settings({ BDL_TAKE_WAIT_MINUTES: '0', BDL_SUBMIT_BATCH: '90', BDL_STALE_MINUTES: '5' }),
  ).toMatchObject({
    waitMs: 0,
    submitBatch: 30,
    staleMs: 300000,
  })
  expect(() => settings({ BDL_SUBMIT_BATCH: '0' })).toThrow('BDL_SUBMIT_BATCH')
  expect(() => settings({ BDL_STALE_MINUTES: 'vite' })).toThrow('BDL_STALE_MINUTES')
})

test('dépôt glissant : lot plein, attente trop longue ou fin de vague', () => {
  const now = 10 * 3600000
  const job = (id: string, phase: string | null, minutesAgo = 0) => ({
    id,
    phase,
    since: now - minutesAgo * 60000,
  })
  const after = 20 * 60000
  // Fin de vague : tout ce qui est prêt part, les bloquées restent à part.
  expect(depositPlan([job('a', 'prêt'), job('b', 'bloqué')], now, 30, after)).toEqual({
    ids: ['a'],
    partial: false,
  })
  // Une tâche en cours et peu de fiches récentes : attendre, avec l'échéance.
  const wait = depositPlan([job('a', 'prêt', 5), job('b', 'en cours')], now, 30, after)
  expect(wait).toEqual({ wait: expect.stringContaining('dans 15 min') })
  // La plus ancienne attend depuis 20 minutes : dépôt partiel, la plus ancienne d'abord.
  expect(depositPlan([job('a', 'prêt', 1), job('b', 'prêt', 25), job('c', null)], now, 30, after)).toEqual({
    ids: ['b', 'a'],
    partial: true,
  })
  // Assez de fiches pour une PR : dépôt sans attendre.
  expect(depositPlan([job('a', 'prêt'), job('b', 'prêt'), job('c', 'en cours')], now, 2, after)).toEqual({
    ids: ['a', 'b'],
    partial: true,
  })
  // Délai désactivé : seule la taille du lot déclenche.
  expect('wait' in depositPlan([job('a', 'prêt', 600), job('b', 'en cours')], now, 30, 0)).toBe(true)
  expect(depositPlan([job('b', 'en cours')], now, 30, after)).toEqual({ wait: 'Aucune fiche prête.' })
})

test('take distingue plafond et fin de file, et reprend une tâche sans écriture', () => {
  const root = mkdtempSync(join(tmpdir(), 'bdl-reprise-'))
  const b = board(root)
  try {
    const tasks = Array.from({ length: 2 }, (_, i) => ({
      id: 't' + i,
      key: 'k' + i,
      model: 'test',
      family: 'openai',
      role: 'analyst',
      paths: [],
      blind: [],
    }))
    const [t0] = tasks as [(typeof tasks)[0]]
    b.confirmed(tasks, Date.now())
    const one = () => 1
    expect(b.take(tasks, 'A', one)?.id).toBe('t0')
    // Plafond atteint alors que t1 attend : refus « place », l'agent doit patienter.
    expect(b.take(tasks, 'B', one)).toBeNull()
    expect(b.refusal()).toBe('place')
    expect(b.take(tasks, 'B', () => 2)?.id).toBe('t1')
    // Plus aucune tâche libre et des agents actifs : refus « fin ».
    const recent = () => Date.now()
    expect(b.take(tasks, 'C', () => 4, 60000, recent)).toBeNull()
    expect(b.refusal()).toBe('fin')
    // Sans écriture depuis plus d'une minute, la tâche de A revient à C. A ne peut plus la remettre.
    const old = () => Date.now() - 120000
    const since = Date.now()
    while (Date.now() === since) {}
    expect(b.take(tasks, 'C', () => 4, 1, old)?.id).toBe('t0')
    expect(b.state(t0)?.agent).toBe('C')
    expect(() => b.finish(t0, 'A', 'prêt')).toThrow('Affectation invalide')
    // Reprise désactivée (0) : rien n'est repris.
    expect(b.take(tasks, 'D', () => 4, 0, old)).toBeNull()
  } finally {
    b.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('un agent sans place attend et prend la tâche libérée par une remise', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bdl-attente-'))
  const file = resolve(import.meta.dir, 'atelier.ts')
  const env = {
    ...process.env,
    BDL_AGENTS: '1',
    BDL_AGENT_GIB: '0.01',
    BDL_RESERVE_GIB: '0.01',
    BDL_TAKE_WAIT_MINUTES: '0.5',
  }
  const run = (...args: string[]) =>
    Bun.spawn([process.execPath, file, ...args], { cwd: root, env, stdout: 'pipe', stderr: 'pipe' })
  try {
    mkdirSync(join(root, '.bdl', 'leases'), { recursive: true })
    mkdirSync(join(root, 'corpus', 'analyses'), { recursive: true })
    const keys = ['a', 'b'].map((id) => {
      writeFileSync(
        join(root, '.bdl', 'leases', id + '.json'),
        JSON.stringify({
          task: { id, role: 'analyst', allowed_paths: ['analyses/' + id + '.md'] },
          origin: 'https://example.org',
          family: 'openai',
          model: 'test',
          lease: 'privé' + id,
        }),
      )
      writeFileSync(join(root, 'corpus', 'analyses', id + '.md'), 'fiche')
      return {
        id,
        key: Bun.SHA256.hash('privé' + id, 'hex'),
        model: 'test',
        family: 'openai',
        role: 'analyst',
        paths: [],
        blind: [],
      }
    })
    const b = board(join(root, '.bdl'))
    b.confirmed(keys, Date.now())
    b.close()
    const first = run('take', 'A')
    const taken = JSON.parse(await new Response(first.stdout).text()).id
    expect(await first.exited).toBe(0)
    const started = Date.now()
    const waiting = run('take', 'B')
    await Bun.sleep(1000)
    expect(waiting.exitCode).toBeNull()
    expect(await run('ready', 'A', taken).exited).toBe(0)
    const out = await new Response(waiting.stdout).text()
    expect(await waiting.exited).toBe(0)
    expect(JSON.parse(out).id).toBe(taken === 'a' ? 'b' : 'a')
    // Réveillé par l'écriture de la remise, sans attendre le délai d'une minute.
    expect(Date.now() - started).toBeLessThan(20000)
    // Plus rien de libre : fin immédiate, sans attendre.
    const last = run('take', 'C')
    expect(await new Response(last.stdout).text()).toContain('Plus aucune tâche libre')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 30000)

test('réapprovisionnement : garde la file garnie sans dépasser le plafond du clone ni 30 baux par appel', () => {
  expect(refillCount(5, 50, 0, 200)).toBe(0)
  expect(refillCount(10, 50, 10, 200)).toBe(0)
  expect(refillCount(0, 50, 10, 200)).toBe(10)
  expect(refillCount(0, 50, 80, 200)).toBe(30)
  expect(refillCount(0, 195, 20, 200)).toBe(5)
  expect(refillCount(0, 210, 20, 200)).toBe(0)
})

test('une analyse dont la fiche existe déjà sur la base est redondante, pas une traduction', () => {
  const onBase = new Set(['corpus/analyses/LEGIARTI000000000001.md', 'corpus/cgi/article_1.catala_fr'])
  const tasks = [
    {
      id: 'analyst-LEGIARTI000000000001',
      role: 'analyst',
      paths: ['corpus/analyses/LEGIARTI000000000001.md'],
    },
    {
      id: 'analyst-LEGIARTI000000000002',
      role: 'analyst',
      paths: ['corpus/analyses/LEGIARTI000000000002.md'],
    },
    { id: 'translate-LEGIARTI000000000001-v1', role: 'translate', paths: ['corpus/cgi/article_1.catala_fr'] },
  ]
  expect(redundantTasks(tasks, (p) => onBase.has(p)).map((t) => t.id)).toEqual([
    'analyst-LEGIARTI000000000001',
  ])
})

test('battement du superviseur : take attend aussi quand le guichet est temporairement vide', () => {
  const root = mkdtempSync(join(tmpdir(), 'atelier-superviseur-'))
  const b = board(root)
  try {
    expect(b.supervisor()).toEqual({ alive: false, refilling: false, seen: false, wasRefilling: false })
    expect(b.supervisor('réappro')).toEqual({ alive: true, refilling: true, seen: true, wasRefilling: true })
    expect(b.supervisor('suivi')).toEqual({ alive: true, refilling: false, seen: true, wasRefilling: false })
    expect(b.supervisor('épuisé')).toEqual({ alive: true, refilling: true, seen: true, wasRefilling: true })
    // Plus de deux minutes sans passage : superviseur considéré comme arrêté, mais déjà vu dans ce clone.
    expect(b.supervisor('réappro', Date.now() - 120001)).toEqual({
      alive: false,
      refilling: false,
      seen: true,
      wasRefilling: true,
    })
  } finally {
    b.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('take signale hors-clone (code 4) et superviseur arrêté (code 3) sans confondre un lot terminé', async () => {
  const root = mkdtempSync(join(tmpdir(), 'atelier-gardefou-'))
  const file = resolve(import.meta.dir, 'atelier.ts')
  const run = (...args: string[]) =>
    Bun.spawn([process.execPath, file, ...args], { cwd: root, stdout: 'pipe', stderr: 'pipe' })
  try {
    // Aucun bail et aucun superviseur jamais vu : code 4 avec le dossier courant.
    const outside = run('take', 'A1')
    expect(await outside.exited).toBe(4)
    expect(await new Response(outside.stderr).text()).toContain(root)

    // Superviseur déjà vu mais lot vide (tous les baux déposés) : fin propre, pas code 4.
    const b = board(join(root, '.bdl'))
    b.supervisor('suivi', Date.now() - 120001)
    b.close()
    const finished = run('take', 'A1')
    expect(await finished.exited).toBe(0)
    expect(await new Response(finished.stdout).text()).toContain('Plus aucune tâche libre')

    // Bail non confirmé et superviseur arrêté : code 3.
    mkdirSync(join(root, '.bdl', 'leases'), { recursive: true })
    writeFileSync(
      join(root, '.bdl', 'leases', 'a.json'),
      JSON.stringify({
        task: { id: 'a', role: 'analyst', allowed_paths: ['analyses/a.md'] },
        origin: 'https://example.org',
        family: 'openai',
        model: 'test',
        lease: 'privé-a',
      }),
    )
    const stopped = run('take', 'A1')
    expect(await stopped.exited).toBe(3)
    expect(await new Response(stopped.stderr).text()).toContain('Superviseur arrêté')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 15000)

test('budget guichet : le superviseur ne compte que la dernière minute et ne dépasse jamais son plafond', () => {
  const now = 1_000_000
  expect(deskBudget([], now, 24)).toEqual({ recent: [], left: 24 })
  const stamps = [now - 61000, now - 59000, now - 1000, now]
  expect(deskBudget(stamps, now, 24)).toEqual({ recent: [now - 59000, now - 1000, now], left: 21 })
  expect(
    deskBudget(
      Array.from({ length: 30 }, () => now),
      now,
      24,
    ).left,
  ).toBe(0)
})

test('une analyse redondante marquée n’est ni donnée par take ni comptée dans le dépôt', () => {
  const root = mkdtempSync(join(tmpdir(), 'atelier-redondante-'))
  const b = board(root)
  try {
    const tasks = ['r', 'n'].map((id) => ({
      id,
      key: 'k' + id,
      model: 'test',
      family: 'anthropic',
      role: 'analyst',
      paths: [],
      blind: [],
    }))
    const [r, n] = tasks as [(typeof tasks)[0], (typeof tasks)[0]]
    b.confirmed(tasks, Date.now())
    b.mark(r, 'redondant')
    expect(b.jobs().get('kr')?.phase).toBe('redondant')
    expect(b.take(tasks, 'A', () => 4)?.id).toBe('n')
    expect(b.take(tasks, 'B', () => 4)).toBeNull()
    expect(b.refusal()).toBe('fin')
    b.finish(n, 'A', 'prêt')
    // Seule la redondante reste hors « prêt » : le lot est complet, pas partiel.
    const jobs = tasks.map((t) => ({ id: t.id, phase: b.state(t)?.phase ?? null, since: 0 }))
    expect(depositPlan(jobs, Date.now(), 30, 0)).toEqual({ ids: ['n'], partial: false })
    b.forget('kr')
    expect(b.jobs().has('kr')).toBe(false)
  } finally {
    b.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('le superviseur conserve le contexte de sa vague après disparition des baux', () => {
  const root = mkdtempSync(join(tmpdir(), 'atelier-contexte-'))
  const b = board(root)
  const resumed = board(root)
  const task = {
    id: 't',
    key: 'k',
    model: 'test',
    family: 'openai',
    role: 'translate',
    origin: 'https://example.org',
    paths: [],
    blind: [],
  }
  try {
    expect(b.pinLot([task])).toEqual({
      model: 'test',
      family: 'openai',
      role: 'translate',
      origin: 'https://example.org',
    })
    expect(resumed.pinLot([])?.role).toBe('translate')
    expect(() => resumed.pinLot([{ ...task, role: 'analyst' }])).toThrow('Le lot ne peut pas changer')
    b.beginSupervisor('réappro')
    expect(() => resumed.beginSupervisor('réappro')).toThrow('déjà actif')
    expect(b.pinLot([], true)).toBeNull()
  } finally {
    resumed.close()
    b.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('start borne la première réservation et reste actif sur un guichet vide', async () => {
  const root = mkdtempSync(join(tmpdir(), 'atelier-premiere-'))
  const file = resolve(import.meta.dir, 'atelier.ts')
  const env = {
    ...process.env,
    BDL_AGENTS: '1',
    BDL_AGENT_GIB: '0.01',
    BDL_RESERVE_GIB: '0.01',
    BDL_REFILL_FREE: '50',
    BDL_REFILL_MAX: '10',
    BDL_TAKE_WAIT_MINUTES: '0',
  }
  const call = join(root, 'calls')
  mkdirSync(join(root, 'tools'))
  writeFileSync(
    join(root, 'tools/bdl.sh'),
    `#!/bin/bash\nprintf '%s %s\n' "$1" "$2" >> calls\necho 'Aucune tâche disponible.'\n`,
  )
  const run = (...args: string[]) =>
    Bun.spawn([process.execPath, file, ...args], { cwd: root, env, stdout: 'pipe', stderr: 'pipe' })
  const p = run('start', '50')
  try {
    const until = Date.now() + 5000
    while (!existsSync(call) && Date.now() < until && p.exitCode === null) await Bun.sleep(20)
    expect(existsSync(call)).toBe(true)
    expect(readFileSync(call, 'utf8')).toBe('next 10\n')
    await Bun.sleep(1000)
    expect(p.exitCode).toBeNull()
    expect(readFileSync(call, 'utf8')).toBe('next 10\n')
    const take = run('take', 'A')
    expect(await new Response(take.stdout).text()).toContain('Aucune affectation disponible')
    expect(await take.exited).toBe(0)
  } finally {
    p.kill()
    await p.exited
    rmSync(root, { recursive: true, force: true })
  }
}, 12000)

test('watch redemande uniquement des traductions même si la configuration a changé', async () => {
  const root = mkdtempSync(join(tmpdir(), 'atelier-role-'))
  const file = resolve(import.meta.dir, 'atelier.ts')
  const env = {
    ...process.env,
    BDL_ROLE: 'analyst',
    BDL_MODEL: 'incorrect',
    BDL_FAMILY: 'anthropic',
    BDL_ORIGIN: 'https://incorrect.example',
    BDL_REFILL_FREE: '3',
    BDL_REFILL_MAX: '10',
  }
  const call = join(root, 'calls')
  mkdirSync(join(root, 'tools'))
  mkdirSync(join(root, '.bdl', 'leases'), { recursive: true })
  writeFileSync(
    join(root, '.bdl', 'leases', 'a.json'),
    JSON.stringify({
      task: { id: 'a', role: 'translate', allowed_paths: ['css/a.catala_fr'] },
      lease: 'privé-a',
      origin: 'https://example.org',
      family: 'openai',
      model: 'test',
    }),
  )
  writeFileSync(
    join(root, 'tools/bdl.sh'),
    `#!/bin/bash\nif [ "$1" = next ]; then printf '%s %s %s %s %s\n' "$2" "$BDL_ROLE" "$BDL_FAMILY" "$BDL_MODEL" "$BDL_ORIGIN" >> calls; echo 'Aucune tâche disponible.'; else echo 'a : Bail renouvelé.'; fi\n`,
  )
  const p = Bun.spawn([process.execPath, file, 'watch'], { cwd: root, env, stdout: 'pipe', stderr: 'pipe' })
  try {
    const until = Date.now() + 5000
    while (!existsSync(call) && Date.now() < until && p.exitCode === null) await Bun.sleep(20)
    expect(existsSync(call)).toBe(true)
    expect(readFileSync(call, 'utf8')).toBe('2 translate openai test https://example.org\n')
    expect(p.exitCode).toBeNull()
  } finally {
    p.kill()
    await p.exited
    rmSync(root, { recursive: true, force: true })
  }
}, 12000)
