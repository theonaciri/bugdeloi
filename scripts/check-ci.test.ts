import { expect, test } from 'bun:test'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const fiche = 'corpus/analyses/LEGIARTI000000000001.md'
const article = 'corpus/ct/livre1/article_l1.catala_fr'

/** Fichiers que `check-additions.sh` annonce entre deux commits, ou `null` si le contrôle complet s'impose. */
function ajouts(avant: Record<string, string>, apres: Record<string, string | null>, mode?: number) {
  const depot = mkdtempSync(join(tmpdir(), 'bdl-ajouts-'))
  const git = (...args: string[]) => {
    const r = Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: depot })
    if (!r.success) throw new Error(r.stderr.toString())
  }
  const ecrire = (l: Record<string, string | null>) => {
    for (const [nom, texte] of Object.entries(l)) {
      const chemin = join(depot, nom)
      if (texte === null) rmSync(chemin)
      else {
        mkdirSync(dirname(chemin), { recursive: true })
        writeFileSync(chemin, texte)
        if (mode) chmodSync(chemin, mode)
      }
    }
    git('add', '-A')
    git('commit', '--quiet', '--allow-empty', '-m', 'essai')
  }
  try {
    git('init', '--quiet', '-b', 'main')
    ecrire({ lisezmoi: 'x', ...avant })
    ecrire(apres)
    const r = Bun.spawnSync(['bash', join(import.meta.dir, 'check-additions.sh'), 'HEAD^1'], { cwd: depot })
    return r.success ? r.stdout.toString().split('\0').filter(Boolean) : null
  } finally {
    rmSync(depot, { recursive: true, force: true })
  }
}

test('des ajouts autonomes sont annoncés, tout le reste demande le contrôle complet', () => {
  expect(ajouts({}, { [fiche]: 'a', [article]: 'b' })).toEqual(['ct/livre1/article_l1.catala_fr'])
  expect(ajouts({}, { [fiche]: 'a' })).toEqual([])
  expect(ajouts({}, {})).toBeNull()
  // Modifier ou retirer une traduction peut changer un oracle qui l'inclut.
  expect(ajouts({ [article]: 'a' }, { [article]: 'b' })).toBeNull()
  expect(ajouts({ [article]: 'a' }, { [article]: null })).toBeNull()
  for (const autre of [
    'scripts/x.ts',
    'corpus/clerk.toml',
    'corpus/oracles/a.yaml',
    'corpus/ct/module.catala_fr',
    'corpus/xx/article_1.catala_fr',
  ])
    expect(ajouts({}, { [article]: 'a', [autre]: 'b' })).toBeNull()
  expect(ajouts({}, { [article]: 'a' }, 0o755)).toBeNull()
})

test('un ajout qui déclare ou utilise un module peut toucher les autres', () => {
  for (const cache of ['\ufeff', '\u00a0', '\u200b', 'ok\r'])
    expect(ajouts({}, { [article]: `${cache}> Module Faux\n` })).toBeNull()
  for (const ligne of [
    '> Module Noyau_ir',
    '> Usage de Noyau_ir',
    '> Inclusion: a.catala_fr',
    '  > Module X',
  ])
    expect(ajouts({}, { [article]: `#### Titre\n${ligne}\n` })).toBeNull()
})

const parallele = (...args: string[]) => {
  const r = Bun.spawnSync(['bash', join(import.meta.dir, 'check-parallel.sh'), ...args])
  return { code: r.exitCode, texte: r.stdout.toString() }
}
test('un seul contrôle en échec, même tué, fait échouer le lot, et tous les journaux sont rendus', () => {
  expect(parallele('a', 'echo un', 'b', 'echo deux').code).toBe(0)
  const r = parallele('a', 'echo un; exit 3', 'b', 'sleep 0.1; echo deux', 'c', 'kill -9 $$')
  expect(r.code).toBe(1)
  for (const x of ['un', 'deux', 'a : code 3', 'c : code 137']) expect(r.texte).toContain(x)
  // Une commande qui échoue au milieu n'est pas masquée par la suivante.
  expect(parallele('a', 'false\necho suite').code).toBe(1)
  expect(parallele('a').code).toBe(2)
})

/** Réunit des verdicts écrits par les machines, comme le contrôle exigé. */
function reunir(ecrits: Record<string, [string, string, number]>, attendus: string[], resultats = '') {
  const d = mkdtempSync(join(tmpdir(), 'bdl-verdicts-'))
  try {
    for (const [nom, [verdict, etape, code]] of Object.entries(ecrits))
      writeFileSync(join(d, nom), `${verdict}\n${etape}\n${code}\nZXh0cmFpdA==\n`)
    const sortie = join(d, 'sortie')
    const r = Bun.spawnSync(
      ['bash', join(import.meta.dir, 'check-corpus-ci.sh'), 'verdict', d, ...attendus],
      {
        env: { ...process.env, GITHUB_OUTPUT: sortie, RESULTATS: resultats },
      },
    )
    const lu = new Map(
      readFileSync(sortie, 'utf8')
        .trim()
        .split('\n')
        .map((l: string) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
    )
    return { code: r.exitCode, verdict: lu.get('verdict'), etape: lu.get('step') }
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
}
const fiches: [string, string, number] = ['ACCEPTED (N1 Analysé)', 'N1', 0]
const n2: [string, string, number] = ['ACCEPTED (N2 Compilé)', 'N2', 0]
const n3: [string, string, number] = ['ACCEPTED (N2 Compilé + N3 Oracles)', 'N3', 0]
const rien: [string, string, number] = ['SKIPPED', 'rien', 0]

test('le verdict réuni annonce le plus haut niveau contrôlé', () => {
  expect(reunir({ i: fiches, t: n2, o: n3 }, ['i', 't', 'o'])).toEqual({
    code: 0,
    verdict: n3[0],
    etape: 'N3',
  })
  expect(reunir({ i: fiches, t: n2, o: rien }, ['i', 't', 'o']).verdict).toBe(n2[0])
  expect(reunir({ i: fiches, t: rien, o: rien }, ['i', 't', 'o']).verdict).toBe(fiches[0])
})
test('un refus, une panne ou une machine muette ne passent jamais', () => {
  const refus: [string, string, number] = ['REJECTED', 'N2 · clerk test', 123]
  expect(reunir({ i: fiches, t: refus, o: n3 }, ['i', 't', 'o'])).toEqual({
    code: 123,
    verdict: 'REJECTED',
    etape: 'N2 · clerk test',
  })
  expect(reunir({ i: fiches, o: n3 }, ['i', 't', 'o'])).toMatchObject({ code: 2, verdict: 'FAULT' })
  // Le refus dit quoi corriger : il passe avant la panne.
  expect(reunir({ i: ['FAULT', 'docker', 125], t: refus }, ['i', 't', 'o']).verdict).toBe('REJECTED')
  expect(reunir({ t: refus }, ['i', 't', 'o']).verdict).toBe('REJECTED')
  // Verdict et code contradictoires, ou code mal écrit : jamais un succès.
  for (const faux of [
    ['REJECTED', 'x', 0],
    ['FAULT', 'x', 0],
    ['REJECTED', 'x', '00'],
  ] as [string, string, number][])
    expect(reunir({ i: fiches, t: faux }, ['i', 't'])).toMatchObject({ code: 2, verdict: 'FAULT' })
  expect(reunir({ i: fiches }, ['i'], 'success failure success')).toMatchObject({ code: 2, verdict: 'FAULT' })
  expect(reunir({ i: fiches }, ['i'], 'success success success').code).toBe(0)
  expect(reunir({}, ['i']).code).toBe(2)
  expect(reunir({ i: rien, t: rien }, ['i', 't']).code).toBe(2)
})

test('chaque machine de la matrice est attendue par le contrôle exigé', async () => {
  const w = await Bun.file(join(import.meta.dir, '../.github/workflows/corpus-check.yml')).text()
  const matrice = (nom: string) =>
    /rang: \[([\d, ]+)\]/
      .exec(w.slice(w.indexOf(`  ${nom}:`)))?.[1]
      ?.split(', ')
      .map((n) => `${nom}-${n}`) ?? []
  const attendus = /verdict verdicts ([\s\S]*?)\n\s*#/.exec(w)?.[1]?.replace(/\\\n/g, ' ').trim().split(/\s+/)
  expect(attendus).toEqual(['integrite-1', ...matrice('traductions'), ...matrice('oracles')])
})

test('le contrôle complet de main reste programmé, et n’est jamais réduit aux ajouts', async () => {
  const lire = (f: string) => Bun.file(join(import.meta.dir, f)).text()
  expect(await lire('../.github/workflows/corpus-check.yml')).toMatch(
    /schedule:\n\s+- cron: "\d+ \* \* \* \*"/,
  )
  // Seules une PR et une fusion peuvent prendre le chemin court.
  const portee =
    /if (\[\[.*?\]\]) && bash scripts\/check-additions\.sh/.exec(await lire('check-corpus-ci.sh'))?.[1] ?? ''
  const court = (evenement: string) =>
    Bun.spawnSync(['bash', '-c', portee], { env: { ...process.env, GITHUB_EVENT_NAME: evenement } }).success
  expect(['pull_request', 'push', 'schedule', 'workflow_dispatch'].map(court)).toEqual([
    true,
    true,
    false,
    false,
  ])
})

test('sur main, la base est le dernier contrôle réussi de ce dépôt ; sans elle, tout est contrôlé', async () => {
  const d = mkdtempSync(join(tmpdir(), 'base-main-'))
  try {
    const tete = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: import.meta.dir })
      .stdout.toString()
      .trim()
    const run = (event: string, sha: string, depot = 'moi/depot') => ({
      event,
      head_sha: sha,
      head_repository: { full_name: depot },
    })
    const base = (reponse: unknown, code = 0) => {
      writeFileSync(join(d, 'reponse.json'), JSON.stringify(reponse))
      // Le faux `gh` applique le vrai filtre jq du script.
      writeFileSync(
        join(d, 'gh'),
        `#!/bin/bash\n[ ${code} = 0 ] || exit ${code}\njq -r "\${@: -1}" '${join(d, 'reponse.json')}'\n`,
        { mode: 0o755 },
      )
      const p = Bun.spawnSync(['bash', join(import.meta.dir, 'check-main-base.sh')], {
        cwd: import.meta.dir,
        env: { ...process.env, PATH: `${d}:${process.env.PATH}`, GITHUB_REPOSITORY: 'moi/depot' },
      })
      return p.success ? p.stdout.toString().trim() : null
    }
    const autre = 'f'.repeat(40)
    expect(base({ workflow_runs: [run('push', tete)] })).toBe(tete)
    // Une branche « main » d'un dépôt dérivé, ou une PR, ne donne jamais la base.
    expect(
      base({
        workflow_runs: [run('pull_request', autre), run('push', autre, 'x/depot'), run('schedule', tete)],
      }),
    ).toBe(tete)
    expect(base({ workflow_runs: [] })).toBeNull()
    expect(base({ workflow_runs: [run('push', 'main; rm -rf x')] })).toBeNull()
    expect(base({}, 1)).toBeNull()
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
  const lire = (f: string) => Bun.file(join(import.meta.dir, f)).text()
  // Une fusion en attente peut en remplacer une autre, jamais interrompre celle qui tourne ni le contrôle complet.
  const w = await lire('../.github/workflows/corpus-check.yml')
  expect(w).toContain('group: corpus-check-${{ github.event.pull_request.number || github.event_name }}')
  expect(w).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}")
  // La base est calculée une fois : chaque machine reçoit la même, relances partielles comprises.
  for (const partie of ['integrite', 'traductions', 'oracles']) {
    const job = w.slice(w.indexOf(`\n  ${partie}:\n`)).split(/\n {2}\S/)[1] ?? ''
    expect(job).toContain('needs: base')
    expect(job).toContain('BASE_MAIN: ${{ needs.base.outputs.sha }}')
  }
  expect(await lire('check-corpus-ci.sh')).not.toContain('check-main-base.sh')
})

test('sur main, une machine sans la base commune est en panne, jamais sur une autre base', () => {
  const d = mkdtempSync(join(tmpdir(), 'base-commune-'))
  try {
    for (const base of ['', 'main', 'f'.repeat(40)]) {
      const p = Bun.spawnSync(['bash', 'scripts/check-corpus-ci.sh', 'traductions', '2', '4'], {
        cwd: join(import.meta.dir, '..'),
        env: { ...process.env, GITHUB_EVENT_NAME: 'push', BASE_MAIN: base, VERDICT_DIR: d, IMAGE: 'x' },
      })
      expect(p.exitCode).toBe(2)
      expect(readFileSync(join(d, 'traductions-2'), 'utf8')).toStartWith('FAULT\nbase de main')
    }
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})
