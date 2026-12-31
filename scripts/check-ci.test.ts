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

test('base de PR : le second parent doit être la tête exacte, même pour une branche de fork', () => {
  const depot = mkdtempSync(join(tmpdir(), 'bdl-fusion-'))
  try {
    const git = (...args: string[]) => {
      const r = Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: depot })
      if (!r.success) throw new Error(r.stderr.toString())
      return r.stdout.toString().trim()
    }
    git('init', '--quiet', '-b', 'main')
    git('commit', '--allow-empty', '-m', 'initial')
    git('checkout', '-b', 'fork')
    git('commit', '--allow-empty', '-m', 'tete')
    const tete = git('rev-parse', 'HEAD')
    git('checkout', 'main')
    git('commit', '--allow-empty', '-m', 'base')
    const base = git('rev-parse', 'HEAD')
    git('merge', '--no-ff', 'fork', '-m', 'fusion')
    const lire = (head: string) => {
      const r = Bun.spawnSync(['bash', join(import.meta.dir, 'check-pr-base.sh'), head], { cwd: depot })
      return r.success ? r.stdout.toString().trim() : null
    }
    expect(lire(tete)).toBe(base)
    expect(lire(base)).toBeNull()
    expect(lire('')).toBeNull()
  } finally {
    rmSync(depot, { recursive: true, force: true })
  }
})

test('un Git qui annonce un ajout mais échoue ne permet jamais le chemin court', () => {
  const d = mkdtempSync(join(tmpdir(), 'bdl-diff-partiel-'))
  try {
    writeFileSync(
      join(d, 'git'),
      `#!/bin/bash
printf ':000000 100644 a b A\0%s\0' '${fiche}'
exit 1
`,
      { mode: 0o755 },
    )
    const r = Bun.spawnSync(['bash', join(import.meta.dir, 'check-additions.sh'), 'base'], {
      env: { ...process.env, PATH: `${d}:${process.env.PATH}` },
    })
    expect(r.success).toBe(false)
    expect(r.stdout.toString()).toBe('')
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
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

test('les deux contrôles exigés ont chacun une machine, sans matrice ni privilège d’écriture', async () => {
  const lire = (f: string) => Bun.file(join(import.meta.dir, f)).text()
  for (const [f, nom, job] of [
    ['verify.yml', 'Vérification', 'verify'],
    ['corpus-check.yml', 'Vérification du corpus Catala', 'corpus-check'],
  ]) {
    const texte = await lire(`../.github/workflows/${f}`)
    const w = Bun.YAML.parse(texte) as {
      name: string
      jobs: Record<string, { permissions?: Record<string, string>; strategy?: unknown; steps: unknown[] }>
      permissions: Record<string, string>
    }
    expect(w.name).toBe(nom)
    expect(Object.keys(w.jobs)).toEqual(job === 'verify' ? [job] : [job, 'comment-verdict'])
    expect(w.jobs[job]?.strategy).toBeUndefined()
    expect(Object.values(w.jobs[job]?.permissions ?? w.permissions).every((p) => p === 'read')).toBe(true)
    expect(texte).not.toContain('strategy:')
  }
  const verify = await lire('../.github/workflows/verify.yml')
  expect(verify.indexOf('check-pr-base.sh')).toBeLessThan(verify.indexOf('bun install'))
  expect(verify).toContain('bun test')
  expect(verify).toContain('docker run --detach --rm')
  expect(verify).toContain('bun run impeccable:pages --build --fixtures')
  const corpus = await lire('../.github/workflows/corpus-check.yml')
  expect(corpus).toContain('run: scripts/check-corpus-ci.sh lot')
  // verify exécute la parité Catala avec la même image épinglée que corpus-check, et refuse de la sauter.
  const image = /ghcr\.io\/\S+@sha256:[0-9a-f]{64}/.exec(corpus)?.[0]
  expect(image).toBeDefined()
  expect(verify).toContain(`IMAGE: ${image}`)
  expect(verify).toContain('BDL_EXIGE_CATALA: "1"')
  expect(corpus).toContain('needs: corpus-check')
  expect(corpus).not.toContain('upload-artifact')
  expect(corpus).not.toContain('download-artifact')
})

/** Remplace seulement les trois sous-processus métier, jamais le vrai agrégateur. */
function lot(
  ecrits: Record<string, [string, string, number]>,
  codes: Record<string, number> = {},
  court = true,
) {
  const d = mkdtempSync(join(tmpdir(), 'bdl-lot-'))
  try {
    writeFileSync(join(d, 'donnees.json'), JSON.stringify({ ecrits, codes }))
    // Un shell enfant est ignoré sauf si c'est une des trois parties du lot ; le vrai verdict est conservé.
    const chemin = join(d, 'bash')
    writeFileSync(
      chemin,
      `#!/bin/bash
if [[ "$1" == scripts/check-pr-base.sh && "$COURT" == oui ]]; then
  printf '%.0s1' {1..40}
  printf '\n'
  exit 0
fi
if [[ "$1" == scripts/check-additions.sh && "$COURT" == oui ]]; then exit 0; fi
case "$2" in
  integrite|traductions|oracles)
    [[ "$3 $4" == '1 1' || "$COURT" == non ]] || exit 99
    echo "$2-$3/$4" >> "$TRACE"
    ligne=$(jq -r --arg p "$2" '.ecrits[$p] // empty | .[]' "$DONNEES")
    if [[ -n $ligne ]]; then
      printf '%s\n\n' "$ligne" > "$VERDICT_DIR/$2-$3"
    fi
    exit "$(jq -r --arg p "$2" '.codes[$p] // 0' "$DONNEES")"
    ;;
  *) exec /bin/bash "$@" ;;
esac
`,
      { mode: 0o755 },
    )
    const sortie = join(d, 'sortie')
    const trace = join(d, 'trace')
    const r = Bun.spawnSync(['/bin/bash', join(import.meta.dir, 'check-corpus-ci.sh'), 'lot'], {
      env: {
        ...process.env,
        PATH: `${d}:${process.env.PATH}`,
        GITHUB_OUTPUT: sortie,
        TRACE: trace,
        DONNEES: join(d, 'donnees.json'),
        GITHUB_EVENT_NAME: 'pull_request',
        COURT: court ? 'oui' : 'non',
        PR_HEAD_SHA: '',
      },
    })
    return {
      code: r.exitCode,
      sortie: readFileSync(sortie, 'utf8'),
      parties: readFileSync(trace, 'utf8').trim().split('\n'),
    }
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
}

test('lot unique : aucune partie ni aucun échec ne disparaît', () => {
  const integrite = fiches
  const traductions = n2
  const oracles = rien
  const ok = lot({ integrite, traductions, oracles })
  expect(ok).toMatchObject({ code: 0, parties: ['integrite-1/1', 'traductions-1/1', 'oracles-1/1'] })
  expect(ok.sortie).toContain('verdict=ACCEPTED (N2 Compilé)')
  const n1 = lot({ integrite, traductions: rien, oracles })
  expect(n1.sortie).toContain('verdict=ACCEPTED (N1 Analysé)')
  expect(n1.code).toBe(0)
  for (const mauvais of [
    lot({ integrite, traductions }),
    lot({ integrite, traductions, oracles }, { oracles: 137 }),
  ]) {
    expect(mauvais.code).not.toBe(0)
    expect(mauvais.parties).toEqual(['integrite-1/1', 'traductions-1/1', 'oracles-1/1'])
  }
  const refuse = lot({ integrite, traductions: ['REJECTED', 'N2', 1], oracles }, { traductions: 1 })
  expect(refuse.code).not.toBe(0)
  expect(refuse.sortie).toContain('verdict=REJECTED')
  expect(refuse.parties).toEqual(['integrite-1/1', 'traductions-1/1'])
  const muet = lot({ traductions, oracles })
  expect(muet.code).not.toBe(0)
  expect(muet.parties).toEqual(['integrite-1/1'])
  const complet = lot({ integrite, traductions, oracles: n3 }, {}, false)
  expect(complet.code).toBe(0)
  expect(complet.parties).toEqual([
    'integrite-1/1',
    'traductions-1/4',
    'traductions-2/4',
    'traductions-3/4',
    'traductions-4/4',
    'oracles-1/2',
    'oracles-2/2',
  ])
})

test('le contrôle complet de main reste programmé, et n’est jamais réduit aux ajouts', async () => {
  const lire = (f: string) => Bun.file(join(import.meta.dir, f)).text()
  expect(await lire('../.github/workflows/corpus-check.yml')).toMatch(
    /schedule:\n\s+- cron: "\d+ \* \* \* \*"/,
  )
  // Seules une PR et une fusion peuvent prendre le chemin court.
  const portee =
    /if (\[\[ \$GITHUB_EVENT_NAME.*?\]\]) && bash scripts\/check-additions\.sh/.exec(
      await lire('check-corpus-ci.sh'),
    )?.[1] ?? ''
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
  // Une seule base est calculée, puis transmise au lot entier.
  expect(w).toContain('id: base')
  expect(w).toContain('BASE_MAIN: ${{ steps.base.outputs.sha }}')
  expect(w).toContain('run: scripts/check-corpus-ci.sh lot')
  expect(await lire('check-corpus-ci.sh')).not.toContain('check-main-base.sh')
})

test('sur main, une machine sans la base commune est en panne, jamais sur une autre base', () => {
  const d = mkdtempSync(join(tmpdir(), 'base-commune-'))
  try {
    for (const base of ['', 'main', 'f'.repeat(40)]) {
      const p = Bun.spawnSync(['bash', 'scripts/check-corpus-ci.sh', 'traductions', '2', '4'], {
        cwd: join(import.meta.dir, '..'),
        env: {
          ...process.env,
          GITHUB_EVENT_NAME: 'push',
          BASE_MAIN: base,
          VERDICT_DIR: d,
          IMAGE: 'x',
          // Le faux SHA n'existe pas. Ne jamais appeler le vrai réseau dans ce test.
          GIT_CONFIG_COUNT: '1',
          GIT_CONFIG_KEY_0: 'url.file:///inexistant-bdl-test/.insteadOf',
          GIT_CONFIG_VALUE_0: 'https://github.com/',
        },
      })
      expect(p.exitCode).toBe(2)
      expect(readFileSync(join(d, 'traductions-2'), 'utf8')).toStartWith('FAULT\nbase de main')
    }
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})
