import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Chaque cas lance des dizaines de processus (git, jq, curl) : le délai de 5 s de Bun dépend de la machine.
setDefaultTimeout(30_000)

const script = join(import.meta.dir, 'bdl.sh')
const task = 'translate-LEGIARTI000000000001'
const lease = '00000000-0000-4000-8000-000000000001'
const origin = 'https://desk.example'
const allowedPath = 'cgi/article_42.catala_fr'
const legalText = 'Texte fictif du test.\n\nUn alinéa avec espaces préservés.  \n\n'
const claim = {
  lease,
  expires_at: '2026-11-26T12:00:00.000Z',
  task: {
    id: task,
    role: 'translate',
    allowed_paths: [allowedPath],
    blind_to: [],
    context_pack: { article_number: '42' },
    legal_units: [{ legiarti: 'LEGIARTI000000000001', text: legalText }],
  },
}

const mockCurl = `#!/usr/bin/env bash
set -euo pipefail
method=GET
role=
limit=
origin=
while (( $# )); do
  case $1 in
    --request) method=$2; shift ;;
    --data-urlencode) [[ $2 != role=* ]] || role=\${2#role=}; [[ $2 != limit=* ]] || limit=\${2#limit=}; shift ;;
    --data-binary) [[ $2 == @- ]]; read -r payload; shift ;;
    */desk/beat-batch) url=$1 ;;
    --output) output=$2; shift ;;
    --header) [[ $2 != Origin:* ]] || origin=$2; shift ;;
    --config) read -r url; shift ;;
  esac
  shift
done
if [[ $method == POST ]]; then
  # Le jeton d'une reprise n'est jamais transmis aux processus enfants par l'environnement.
  [[ -z \${BDL_LEASE_TOKEN:-} ]] || printf 'env-token\\n' >> "$BDL_TEST_REQUESTS"
  printf '%s\\n' "$origin" "$url" >> "$BDL_TEST_REQUESTS"
  if [[ $url == */desk/beat-batch ]]; then
    printf '%s\\n' "$payload" >> "$BDL_TEST_REQUESTS"
    printf '%s' "\${BDL_TEST_BATCH_STATUS:-200}"
    jq '{results: [.leases[] | {lease: ., status: (if . == env.BDL_TEST_GONE then 410 else 200 end)}]}' <<< "$payload" > "$output"
    exit 0
  fi
  # Délai de réponse facultatif (battement encore en vol quand la commande se termine).
  [[ -z \${BDL_TEST_POST_DELAY:-} ]] || sleep "$BDL_TEST_POST_DELAY"
  # Réponse retenue jusqu'au signal du test (fichier BDL_TEST_POST_GATE), 10 s au plus : sans signal, la requête
  # échoue (000) et le journal le note, pour que le test échoue au lieu de passer par hasard.
  if [[ -n \${BDL_TEST_POST_GATE:-} ]]; then
    for _ in $(seq 200); do [[ -e $BDL_TEST_POST_GATE ]] && break; sleep 0.05; done
    [[ -e $BDL_TEST_POST_GATE ]] || { printf 'gate-timeout\\n' >> "$BDL_TEST_REQUESTS"; printf 000; exit 0; }
  fi
  # Un fichier de statut, s'il existe, remplace la valeur fixe (réponse qui change en cours de commande).
  status=$BDL_TEST_POST_STATUS
  # Échec ciblé d'une seule libération (lot dont la PR est déjà ouverte).
  [[ -z \${BDL_TEST_FAIL_RELEASE:-} || $url != *"$BDL_TEST_FAIL_RELEASE"*reason=* ]] || status=500
  if [[ -n \${BDL_TEST_STATUS_FILE:-} && -f $BDL_TEST_STATUS_FILE ]]; then status=$(<"$BDL_TEST_STATUS_FILE"); fi
  # Journal facultatif des statuts réellement renvoyés, avec le jeton du bail visé.
  [[ -z \${BDL_TEST_STATUS_LOG:-} ]] || printf '%s %s\\n' "$status" "\${url##*lease=}" >> "$BDL_TEST_STATUS_LOG"
  # Un battement n'est jamais confirmé par 204 : le 204 par défaut des libérations vaut 200 pour un battement,
  # avec une échéance dans une heure (confirmation des baux avant chaque publication).
  if [[ $url == *"/desk/beat?"* && $status == 204 ]]; then
    status=200
    [[ $output == /dev/null ]] || printf '{"expires_at":"%s"}' "$BDL_TEST_DEFAULT_EXPIRES" > "$output"
  fi
  # Corps facultatif de la réponse (échéance renvoyée par un battement).
  [[ -z \${BDL_TEST_POST_BODY:-} || $output == /dev/null ]] || printf '%s' "$BDL_TEST_POST_BODY" > "$output"
  # Corps propre à un bail : fichier nommé d'après le jeton dans BDL_TEST_BODY_DIR.
  body_token=$(printf '%s' "\${url##*lease=}" | tr -d '"')
  body_file=\${BDL_TEST_BODY_DIR:-/nonexistent}/$body_token
  [[ ! -f $body_file || $output == /dev/null ]] || cp "$body_file" "$output"
  printf '%s' "$status"
else
  printf '%s\\n' "$role" >> "$BDL_TEST_REQUESTS"
  [[ -z \${BDL_TEST_LIMIT:-} || $limit == "$BDL_TEST_LIMIT" ]] || exit 1
  if [[ -n \${BDL_TEST_THROTTLE:-} && $(wc -l < "$BDL_TEST_REQUESTS") -le $BDL_TEST_THROTTLE ]]; then
    printf 429
  elif [[ $role == translate && $BDL_TEST_FALLBACK == yes ]]; then
    printf 204
  else
    printf '%s' "$BDL_TEST_CLAIM" > "$output"
    printf 200
  fi
fi
`

let repo: string

beforeEach(async () => {
  // Chemin réel : sous macOS, le dossier temporaire passe par un lien symbolique.
  repo = await realpath(await mkdtemp(join(tmpdir(), 'bdl-wrapper-')))
  const init = Bun.spawnSync(['git', 'init', '--quiet', repo])
  if (init.exitCode !== 0) throw new Error(init.stderr.toString())
  await mkdir(join(repo, 'bin'))
  await writeFile(join(repo, 'bin', 'curl'), mockCurl, { mode: 0o755 })
  await writeFile(join(repo, 'bin', 'gh'), '#!/bin/sh\nprintf "default-handle\\n"\n', { mode: 0o755 })
  // Machine avec un conteneur, que celle qui lance les tests en ait un ou non.
  await writeFile(join(repo, 'bin', 'podman'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
})

afterEach(async () => {
  await rm(repo, { recursive: true, force: true })
})

function envFor(overrides: Record<string, string | undefined> = {}) {
  return {
    ...process.env,
    PATH: `${join(repo, 'bin')}:${process.env.PATH}`,
    BDL_HANDLE: 'test-handle',
    BDL_ORIGIN: origin,
    BDL_FAMILY: 'openai',
    BDL_MODEL: 'modele-test',
    BDL_ROLE: undefined,
    BDL_TEST_CLAIM: JSON.stringify(claim),
    BDL_TEST_REQUESTS: join(repo, 'requests'),
    BDL_TEST_FALLBACK: 'no',
    BDL_TEST_POST_STATUS: '204',
    // Renouvellement automatique coupé par défaut : les tests vérifient la liste exacte des requêtes.
    BDL_KEEPALIVE: '0',
    // Confirmation des baux avant publication sans espacement entre battements.
    BDL_BEAT_SPACING: '0',
    // Échéance renvoyée par le faux guichet : calculée ici, sans dépendre du « date » GNU ou BSD.
    BDL_TEST_DEFAULT_EXPIRES: new Date(Date.now() + 3_600_000).toISOString().replace(/\.\d+Z$/, 'Z'),
    ...overrides,
  }
}

function run(args: string[], overrides: Record<string, string | undefined> = {}) {
  const result = Bun.spawnSync([script, ...args], {
    cwd: repo,
    env: envFor(overrides),
  })
  return {
    code: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }
}

const savedLease = () => join(repo, '.bdl', 'leases', `${task}.json`)
// Fichier propre à une réservation en attente du verrou (<id>.pending.XXXXXXXX), ou undefined.
const pendingLease = async () => {
  const dir = join(repo, '.bdl', 'leases')
  const name = (await readdir(dir).catch(() => [] as string[])).find((n) => n.startsWith(`${task}.pending.`))
  return name ? join(dir, name) : undefined
}
const skeleton = () => join(repo, 'corpus', allowedPath)
const requests = () => readFile(join(repo, 'requests'), 'utf8')
const isDir = (path: string) =>
  stat(path).then(
    (s) => s.isDirectory(),
    () => false,
  )

describe('tools/bdl.sh', () => {
  test('lists contributor commands without calling the desk', async () => {
    const result = run(['--help'])
    expect(result.code).toBe(0)
    for (const command of [
      'setup',
      'sync',
      'guide',
      'next',
      'beat',
      'check',
      'submit',
      'submit-batch',
      'release',
      'doc',
    ]) {
      expect(result.stdout).toContain(command)
    }
    expect((await readdir(repo)).sort()).toEqual(['.git', 'bin'])
  })

  test('rejects invalid or missing arguments before calling the desk', async () => {
    const invalid = [
      ['unknown'],
      ['next', 'extra'],
      ['next', '0'],
      ['next', '2', 'extra'],
      ['beat'],
      ['beat', '../escape'],
      ['submit-batch', task],
      ['check', '../escape'],
      ['submit', '--all'],
      ['release', task],
      ['release', task, 'invalid'],
    ]
    for (const args of invalid) {
      expect(run(args).code).toBe(1)
    }
    expect((await readdir(repo)).sort()).toEqual(['.git', 'bin'])
  })

  test('writes the verbatim skeleton and stores the lease privately', async () => {
    const result = run(['next'], { BDL_HANDLE: undefined })
    expect(result).toEqual({
      code: 0,
      stderr: '',
      stdout: `Tâche réservée : ${task} (rôle translate) → corpus/${allowedPath}\nJ’ai rejoint BugDeLoi. Suivre mon avancement : ${origin}/a/default-handle\nConsignes à lire avant d’écrire : tools/bdl.sh guide translate\n`,
    })
    expect(await readFile(skeleton(), 'utf8')).toBe(`#### Article 42|LEGIARTI000000000001\n\n${legalText}`)
    expect(JSON.parse(await readFile(savedLease(), 'utf8'))).toEqual({
      ...claim,
      origin,
      family: 'openai',
      model: 'modele-test',
    })
    expect((await stat(savedLease())).mode & 0o777).toBe(0o600)
    expect((await stat(join(repo, '.bdl', 'leases'))).mode & 0o777).toBe(0o700)
    expect(await readdir(join(repo, '.bdl', 'leases'))).toEqual([`${task}.json`])

    await writeFile(skeleton(), 'Contribution en cours\n')
    expect(run(['next']).code).toBe(0)
    expect(await readFile(skeleton(), 'utf8')).toBe('Contribution en cours\n')
  })

  test('falls back to analyst only when the role is implicit', async () => {
    const analyst = { ...claim, task: { ...claim.task, role: 'analyst', allowed_paths: ['analyses/a.md'] } }
    const fallback = { BDL_TEST_FALLBACK: 'yes', BDL_TEST_CLAIM: JSON.stringify(analyst) }
    const forced = run(['next'], { ...fallback, BDL_ROLE: 'translate' })
    expect(forced).toEqual({ code: 0, stderr: '', stdout: 'Aucune tâche disponible.\n' })
    expect(await readdir(join(repo, '.bdl', 'leases'))).toEqual([])

    expect(run(['next'], fallback).code).toBe(0)
    expect(JSON.parse(await readFile(savedLease(), 'utf8')).task.role).toBe('analyst')
    expect(await Bun.file(skeleton()).exists()).toBe(false)
    expect(await requests()).toBe('translate\ntranslate\nanalyst\n')
  })

  test('rejects skeleton paths outside the corpus and preserves the lease', async () => {
    const invalid = { ...claim, task: { ...claim.task, allowed_paths: ['../article_42.catala_fr'] } }
    expect(run(['next'], { BDL_TEST_CLAIM: JSON.stringify(invalid) }).code).toBe(1)
    expect(await Bun.file(join(repo, 'article_42.catala_fr')).exists()).toBe(false)
    expect(await Bun.file(savedLease()).exists()).toBe(true)
  })

  test('records the reservation time and counts every check of a task', async () => {
    for (const name of ['bun', 'podman']) {
      await writeFile(join(repo, 'bin', name), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
    }
    const metrics = async () =>
      JSON.parse(await readFile(join(repo, '.bdl', 'metrics', `${task}.json`), 'utf8'))
    const before = Math.floor(Date.now() / 1000)
    expect(run(['next']).code).toBe(0)
    const started = await metrics()
    expect(started.check_attempts).toBe(0)
    expect(started.started_at).toBeGreaterThanOrEqual(before)
    expect(run(['check', task]).code).toBe(0)
    expect(run(['check', task]).code).toBe(0)
    expect(await metrics()).toEqual({ ...started, check_attempts: 2 })

    // Un verrou actif (propriétaire vivant) n'est jamais retiré : attente bornée, relevé abandonné.
    const lock = join(repo, '.bdl', 'metrics', `${task}.lock`)
    await mkdir(lock, { recursive: true })
    await writeFile(join(lock, 'pid'), `${process.pid}\n`)
    expect(run(['check', task]).code).toBe(0)
    expect(await metrics()).toEqual({ ...started, check_attempts: 2 })
    expect(await isDir(lock)).toBe(true)
    // Un verrou frais sans propriétaire déclaré est préservé lui aussi.
    await rm(join(lock, 'pid'))
    expect(run(['check', task]).code).toBe(0)
    expect(await metrics()).toEqual({ ...started, check_attempts: 2 })
    // Un verrou orphelin (propriétaire disparu) est récupéré : l'essai est de nouveau compté.
    await writeFile(join(lock, 'pid'), '999999\n')
    expect(run(['check', task]).code).toBe(0)
    expect(await metrics()).toEqual({ ...started, check_attempts: 3 })
    expect(await isDir(lock)).toBe(false)
    // Un verrou ancien sans propriétaire déclaré est aussi récupéré.
    await mkdir(lock, { recursive: true })
    Bun.spawnSync(['touch', '-d', '10 minutes ago', lock])
    expect(run(['check', task]).code).toBe(0)
    expect(await metrics()).toEqual({ ...started, check_attempts: 4 })
    expect(await isDir(lock)).toBe(false)
    // Une récupération déjà tenue par un autre processus ne touche jamais au verrou.
    await mkdir(lock, { recursive: true })
    await writeFile(join(lock, 'pid'), '999999\n')
    await mkdir(`${lock}.recover`)
    expect(run(['check', task]).code).toBe(0)
    expect(await metrics()).toEqual({ ...started, check_attempts: 4 })
    expect(await isDir(lock)).toBe(true)
    // Un verrou de récupération ancien garde son propriétaire vivant : il est préservé, car ce
    // propriétaire peut reprendre et supprimerait sinon un verrou actif.
    await writeFile(join(`${lock}.recover`, 'pid'), `${process.pid}\n`)
    Bun.spawnSync(['touch', '-d', '10 minutes ago', `${lock}.recover`])
    expect(run(['check', task]).code).toBe(0)
    expect(await metrics()).toEqual({ ...started, check_attempts: 4 })
    expect(await isDir(`${lock}.recover`)).toBe(true)
    // Un verrou de récupération au propriétaire disparu est retiré, puis la récupération suit.
    await writeFile(join(`${lock}.recover`, 'pid'), '999999\n')
    expect(run(['check', task]).code).toBe(0)
    expect(await isDir(`${lock}.recover`)).toBe(false)
    expect(await metrics()).toEqual({ ...started, check_attempts: 4 })
    expect(run(['check', task]).code).toBe(0)
    expect(await metrics()).toEqual({ ...started, check_attempts: 5 })
    expect(await isDir(lock)).toBe(false)
    // Deux récupérations concurrentes ne suppriment jamais le verrou actif de l'autre.
    await mkdir(lock, { recursive: true })
    await writeFile(join(lock, 'pid'), '999999\n')
    const codes = await Promise.all(
      [1, 2].map(async () => (await Bun.spawn([script, 'check', task], { cwd: repo, env: envFor() })).exited),
    )
    expect(codes).toEqual([0, 0])
    const concurrent = (await metrics()).check_attempts
    expect(concurrent).toBeGreaterThanOrEqual(6)
    expect(concurrent).toBeLessThanOrEqual(7)
    expect(await isDir(lock)).toBe(false)
    expect(await isDir(`${lock}.recover`)).toBe(false)
    // Ni verrou ni fichier temporaire ne restent, et le relevé est toujours un JSON entier.
    expect(await readdir(join(repo, '.bdl', 'metrics'))).toEqual([`${task}.json`])

    // Sans relevé, check reste silencieux et n'en invente pas.
    await rm(join(repo, '.bdl', 'metrics'), { recursive: true })
    const checked = run(['check', task])
    expect(checked.code).toBe(0)
    expect(checked.stderr).toBe('')
    expect(await Bun.file(join(repo, '.bdl', 'metrics', `${task}.json`)).exists()).toBe(false)
  })

  test('retains the lease on failed release and removes it after HTTP 204', async () => {
    expect(run(['next']).code).toBe(0)
    expect(run(['release', task, 'submitted'], { BDL_TEST_POST_STATUS: '503' }).code).toBe(1)
    expect(await Bun.file(savedLease()).exists()).toBe(true)
    expect(run(['release', task, 'submitted'], { BDL_ORIGIN: 'https://other.example' }).code).toBe(0)
    expect(await Bun.file(savedLease()).exists()).toBe(false)
    const release = `Origin: ${origin}\nurl = "${origin}/desk/release?lease=${lease}&reason=submitted"\n`
    expect(await requests()).toBe(`translate\n${release}${release}`)
  })

  test('renews active leases and stops and cleans up after HTTP 410', async () => {
    expect(run(['next']).code).toBe(0)
    expect(run(['beat', task], { BDL_TEST_POST_STATUS: '200' }).code).toBe(0)
    expect(await Bun.file(savedLease()).exists()).toBe(true)
    expect(run(['beat', task], { BDL_TEST_POST_STATUS: '410' })).toEqual({
      code: 1,
      stdout: 'STOPPED\n',
      stderr: '',
    })
    expect(await Bun.file(savedLease()).exists()).toBe(false)
    const beat = `Origin: ${origin}\nurl = "${origin}/desk/beat?lease=${lease}"\n`
    expect(await requests()).toBe(`translate\n${beat}${beat}`)
  })

  test('checks the corpus and tests the leased path in the container', async () => {
    for (const name of ['bun', 'podman']) {
      await writeFile(
        join(repo, 'bin', name),
        `#!/bin/bash\nprintf "%s\\n" "${name}" "$@" >> "$BDL_TEST_REQUESTS"\n`,
        {
          mode: 0o755,
        },
      )
    }
    expect(run(['next']).code).toBe(0)
    expect(run(['check', task]).code).toBe(0)
    const commands = await requests()
    expect(commands).toStartWith('translate\nbun\nscripts/check-corpus-pr.ts\npodman\nrun\n')
    expect(commands).toContain(`--network=none\n--read-only\n`)
    expect(commands).toContain(`-v\n${repo}/corpus:/work:ro\n`)
    expect(commands).toEndWith(
      `/work\nghcr.io/theonaciri/bugdeloi-catala:1.3.2\nclerk\ntest\n--color=never\n${allowedPath}\n`,
    )
  })

  test('leaves a translation to CI without a container, after the static checks', async () => {
    const mock = (exit: number) =>
      writeFile(
        join(repo, 'bin', 'bun'),
        `#!/bin/bash\nprintf "%s\\n" bun "$@" >> "$BDL_TEST_REQUESTS"\nexit ${exit}\n`,
        { mode: 0o755 },
      )
    await mock(0)
    expect(run(['next']).code).toBe(0)
    await writeFile(join(repo, '.bdl', 'config'), 'engine=none\n')
    const checked = run(['check', task])
    expect(checked.code).toBe(0)
    expect(checked.stderr).toContain('Traduction non compilée ici')
    expect(await requests()).toBe('translate\nbun\nscripts/check-corpus-pr.ts\n')
    // Les contrôles sans conteneur (texte LEGI, citations, tests) restent bloquants.
    await mock(1)
    expect(run(['check', task]).code).not.toBe(0)
  })

  test('renews the lease before a long check and stops when the desk took the task back', async () => {
    for (const name of ['bun', 'podman']) {
      await writeFile(
        join(repo, 'bin', name),
        `#!/bin/bash\nprintf "%s\\n" "${name}" "$@" >> "$BDL_TEST_REQUESTS"\n`,
        { mode: 0o755 },
      )
    }
    expect(run(['next']).code).toBe(0)
    const renewed = run(['check', task], { BDL_KEEPALIVE: '1', BDL_TEST_POST_STATUS: '200' })
    expect(renewed.code).toBe(0)
    expect(await requests()).toContain(`url = "${origin}/desk/beat?lease=${lease}"\nbun\n`)

    // Guichet momentanément indisponible : le contrôle continue, le bail reste en place.
    expect(run(['check', task], { BDL_KEEPALIVE: '1', BDL_TEST_POST_STATUS: '503' }).code).toBe(0)

    const stopped = run(['check', task], { BDL_KEEPALIVE: '1', BDL_TEST_POST_STATUS: '410' })
    expect(stopped.code).toBe(1)
    expect(stopped.stderr).toContain('STOPPED')
    // Le bail refusé reste en place jusqu'au prochain beat, qui reçoit 410 et le retire.
    expect(await Bun.file(join(repo, '.bdl', 'leases', `${task}.json`)).exists()).toBe(true)
    expect(run(['beat', task], { BDL_TEST_POST_STATUS: '410' }).code).toBe(1)
    expect(await Bun.file(join(repo, '.bdl', 'leases', `${task}.json`)).exists()).toBe(false)
  })

  test('reports a lease revoked by the desk while a long check runs', async () => {
    const statusFile = join(repo, 'post-status')
    await writeFile(join(repo, 'bin', 'bun'), '#!/bin/bash\nexit 0\n', { mode: 0o755 })
    // Pendant le contrôle, le guichet se met à répondre 410 ; le renouvellement (1 s) le voit.
    await writeFile(join(repo, 'bin', 'podman'), `#!/bin/bash\nprintf 410 > "${statusFile}"\nsleep 3\n`, {
      mode: 0o755,
    })
    expect(run(['next']).code).toBe(0)
    const result = run(['check', task], {
      BDL_KEEPALIVE: '1',
      BDL_KEEPALIVE_SECONDS: '1',
      BDL_TEST_POST_STATUS: '200',
      BDL_TEST_STATUS_FILE: statusFile,
    })
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('pendant la commande')
    // Le bail refusé reste en place jusqu'au prochain beat, qui reçoit 410 et le retire.
    expect(await Bun.file(join(repo, '.bdl', 'leases', `${task}.json`)).exists()).toBe(true)
    expect(run(['beat', task], { BDL_TEST_POST_STATUS: '410' }).code).toBe(1)
    expect(await Bun.file(join(repo, '.bdl', 'leases', `${task}.json`)).exists()).toBe(false)
  })

  test('waits for a heartbeat still in flight before deciding the command succeeded', async () => {
    const statusFile = join(repo, 'post-status')
    await writeFile(join(repo, 'bin', 'bun'), '#!/bin/bash\nexit 0\n', { mode: 0o755 })
    expect(run(['next']).code).toBe(0)
    // Battement parti vers 1 s, réponse 410 seulement 1,5 s plus tard : le contrôle (1,3 s) est fini.
    await writeFile(join(repo, 'bin', 'podman'), `#!/bin/bash\nprintf 410 > "${statusFile}"\nsleep 1.3\n`, {
      mode: 0o755,
    })
    const result = run(['check', task], {
      BDL_KEEPALIVE: '1',
      BDL_KEEPALIVE_SECONDS: '1',
      BDL_TEST_POST_STATUS: '200',
      BDL_TEST_POST_DELAY: '1.5',
      BDL_TEST_STATUS_FILE: statusFile,
    })
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('pendant la commande')
  })

  test('does not revoke a lease reserved again while the old one was refused', async () => {
    const statusFile = join(repo, 'post-status')
    const statusLog = join(repo, 'status-log')
    const leaseFile = join(repo, '.bdl', 'leases', `${task}.json`)
    const newLease = '11111111-2222-4333-8444-555555555555'
    await writeFile(join(repo, 'bin', 'bun'), '#!/bin/bash\nexit 0\n', { mode: 0o755 })
    expect(run(['next']).code).toBe(0)
    // Le guichet refuse l'ancien bail ; dès que ce 410 est réellement renvoyé (journal), une nouvelle
    // réservation remplace le bail et le guichet redevient disponible. Aucune attente à l'aveugle.
    await writeFile(
      join(repo, 'bin', 'podman'),
      [
        '#!/bin/bash',
        `printf 410 > "${statusFile}"`,
        `for _ in $(seq 100); do grep -q '^410 ${lease}' "${statusLog}" 2>/dev/null && break; sleep 0.05; done`,
        `rm -f "${statusFile}"`,
        `jq '.lease = "${newLease}"' "${leaseFile}" > "${leaseFile}.new" && mv "${leaseFile}.new" "${leaseFile}"`,
        'sleep 1.5',
        '',
      ].join('\n'),
      { mode: 0o755 },
    )
    const result = run(['check', task], {
      BDL_KEEPALIVE: '1',
      BDL_KEEPALIVE_SECONDS: '1',
      BDL_TEST_POST_STATUS: '200',
      BDL_TEST_STATUS_FILE: statusFile,
      BDL_TEST_STATUS_LOG: statusLog,
    })
    // L'ancien bail a bien reçu un 410 pendant la commande : c'est la course visée.
    expect(await Bun.file(statusLog).text()).toContain(`410 ${lease}`)
    expect(result.code).toBe(0)
    expect(result.stderr).not.toContain('pendant la commande')
    expect(await Bun.file(leaseFile).text()).toContain(newLease)
  })

  test('checks corpus files without a lease, for fixes after submission', async () => {
    for (const name of ['bun', 'podman']) {
      await writeFile(
        join(repo, 'bin', name),
        `#!/bin/bash\nprintf "%s\\n" "${name}" "$@" >> "$BDL_TEST_REQUESTS"\n`,
        { mode: 0o755 },
      )
    }
    await mkdir(join(repo, 'corpus', 'cgi'), { recursive: true })
    await writeFile(
      join(repo, 'corpus', 'cgi', 'article_1.catala_fr'),
      '#### Article 1|LEGIARTI000000000001\n',
    )
    expect(run(['check', 'corpus/cgi/article_1.catala_fr']).code).toBe(0)
    const commands = await requests()
    expect(commands).toStartWith('bun\nscripts/check-corpus-pr.ts\npodman\nrun\n')
    expect(commands).toEndWith('clerk\ntest\n--color=never\ncgi/article_1.catala_fr\n')
    const missing = run(['check', 'cgi/absent.catala_fr'])
    expect(missing.code).toBe(1)
    expect(missing.stderr).toContain('introuvable')
  })

  test('prints the pinned Catala documentation without calling the desk', async () => {
    const result = run(['doc'])
    expect(result.code).toBe(0)
    expect(result.stdout).toContain(
      'https://github.com/CatalaLang/catala/blob/1.3.2/doc/syntax/syntax_fr.catala_fr',
    )
    expect(result.stdout).toContain('corpus/CATALA.md')
    expect((await readdir(repo)).sort()).toEqual(['.git', 'bin'])
  })

  test('reserves next 3 in one request and announces the owner link once', async () => {
    const tasks = [1, 2, 3].map((i) => ({
      ...claim,
      lease: crypto.randomUUID(),
      task: { ...claim.task, id: task + i, allowed_paths: [`cgi/article_${i}.catala_fr`] },
    }))
    const result = run(['next', '3'], {
      BDL_TEST_LIMIT: '3',
      BDL_TEST_CLAIM: JSON.stringify({ count: 3, tasks }),
    })
    expect(result.code).toBe(0)
    expect(result.stdout.match(/Tâche réservée/g)?.length).toBe(3)
    expect(result.stdout.match(/J’ai rejoint/g)?.length).toBe(1)
    expect(await requests()).toBe('translate\n')
    for (const item of tasks) {
      const saved = JSON.parse(await readFile(join(repo, '.bdl', 'leases', `${item.task.id}.json`), 'utf8'))
      expect(saved.lease).toBe(item.lease)
      expect(saved.tasks).toBeUndefined()
      expect(await readFile(join(repo, 'corpus', item.task.allowed_paths[0] ?? ''), 'utf8')).toContain(
        legalText,
      )
    }
  })

  test('retries next on 429 and accepts a legacy single claim', async () => {
    const result = run(['next', '3'], { BDL_TEST_THROTTLE: '2', BDL_THROTTLE_SECONDS: '0' })
    expect(result.code).toBe(0)
    expect(await requests()).toBe('translate\n'.repeat(3))
    expect(JSON.parse(await readFile(savedLease(), 'utf8')).lease).toBe(lease)
  })

  test('stops after three throttled attempts', async () => {
    expect(run(['next'], { BDL_TEST_THROTTLE: '4', BDL_THROTTLE_SECONDS: '0' }).code).toBe(1)
    expect(await requests()).toBe('translate\n'.repeat(3))
  })

  test('stops next N at the first empty queue', async () => {
    const result = run(['next', '3'], { BDL_ROLE: 'translate', BDL_TEST_FALLBACK: 'yes' })
    expect(result).toEqual({ code: 0, stderr: '', stdout: 'Aucune tâche disponible.\n' })
    expect(await requests()).toBe('translate\n')
  })

  test('retries a release refused by the desk quota (HTTP 429)', async () => {
    const statusFile = join(repo, 'post-status')
    const statusLog = join(repo, 'status-log')
    expect(run(['next']).code).toBe(0)
    await writeFile(statusFile, '429')
    // Le quota se lève seulement après la première réponse 429 réellement renvoyée (journal).
    // Sans 429 observé dans le délai, l'auxiliaire échoue sans lever le quota (le test échoue alors).
    const helper = Bun.spawn([
      'bash',
      '-c',
      `for _ in $(seq 200); do if grep -q '^429 ' "${statusLog}" 2>/dev/null; then rm -f "${statusFile}"; exit 0; fi; sleep 0.05; done; exit 1`,
    ])
    const result = run(['release', task, 'submitted'], {
      BDL_TEST_POST_STATUS: '204',
      BDL_TEST_STATUS_FILE: statusFile,
      BDL_TEST_STATUS_LOG: statusLog,
      BDL_THROTTLE_SECONDS: '1',
    })
    expect(await helper.exited).toBe(0)
    expect(result.code).toBe(0)
    expect(result.stderr).toContain('Quota du guichet')
    expect(await Bun.file(statusLog).text()).toMatch(/^429 [\s\S]*\n204 /)
    expect(await Bun.file(join(repo, '.bdl', 'leases', `${task}.json`)).exists()).toBe(false)
  })

  test('retries a beat refused by the desk quota (HTTP 429), bound to the expected lease', async () => {
    const statusFile = join(repo, 'post-status')
    const statusLog = join(repo, 'status-log')
    expect(run(['next']).code).toBe(0)
    const leaseFile = join(repo, '.bdl', 'leases', `${task}.json`)
    const token = JSON.parse(await readFile(leaseFile, 'utf8')).lease
    // Jeton attendu différent du bail local : rien n'est envoyé au guichet.
    const before = await requests()
    const other = run(['beat', task, '--lease'], { BDL_LEASE_TOKEN: '00000000-0000-4000-8000-00000000000f' })
    expect(other.code).toBe(1)
    expect(other.stderr).toContain('n’est plus celui du lot consigné')
    expect(await requests()).toBe(before)
    await writeFile(statusFile, '429')
    const helper = Bun.spawn([
      'bash',
      '-c',
      `for _ in $(seq 200); do if grep -q '^429 ' "${statusLog}" 2>/dev/null; then rm -f "${statusFile}"; exit 0; fi; sleep 0.05; done; exit 1`,
    ])
    const result = run(['beat', task, '--lease'], {
      BDL_LEASE_TOKEN: token,
      BDL_TEST_POST_STATUS: '200',
      BDL_TEST_STATUS_FILE: statusFile,
      BDL_TEST_STATUS_LOG: statusLog,
      BDL_THROTTLE_SECONDS: '1',
    })
    expect(await helper.exited).toBe(0)
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('Bail renouvelé')
    expect(await Bun.file(statusLog).text()).toMatch(new RegExp(`^429 [\\s\\S]*\\n200 ${token}`))
    // Premier processus enfant du script (realpath) : il n'hérite pas non plus du jeton.
    const realRealpath = Bun.which('realpath')
    await writeFile(
      join(repo, 'bin', 'realpath'),
      `#!/bin/sh\n[ -z "$BDL_LEASE_TOKEN" ] || printf 'env-token\\n' >> "$BDL_TEST_REQUESTS"\nexec "${realRealpath}" "$@"\n`,
      { mode: 0o755 },
    )
    // Durée minimale lue en base 10 : « 0900 » vaut 900 s, pas une valeur octale invalide.
    const body = JSON.stringify({ expires_at: new Date(Date.now() + 1_200_000).toISOString() })
    const decimal = run(['beat', task, '--lease', '--min', '0900'], {
      BDL_LEASE_TOKEN: token,
      BDL_TEST_POST_STATUS: '200',
      BDL_TEST_POST_BODY: body,
    })
    expect(decimal.stderr).toBe('')
    expect(decimal.code).toBe(0)
    expect(decimal.stdout).toContain('Bail actif encore')
    // date BSD (macOS) : « date -d » ne lit pas une date ISO. L'échéance est convertie sans lui.
    await writeFile(
      join(repo, 'bin', 'date'),
      '#!/bin/bash\nfor a in "$@"; do [[ $a == -d* ]] && { echo "date: illegal option -- d" >&2; exit 1; }; done\nexec /bin/date "$@"\n',
      { mode: 0o755 },
    )
    const bsd = run(['beat', task, '--lease', '--min', '900'], {
      BDL_LEASE_TOKEN: token,
      BDL_TEST_POST_STATUS: '200',
      BDL_TEST_POST_BODY: body,
    })
    await rm(join(repo, 'bin', 'date'))
    expect(bsd.stderr).toBe('')
    expect(bsd.code).toBe(0)
    expect(bsd.stdout).toContain('Bail actif encore')
    // Échéance illisible : signalée comme telle, pas comme une marge insuffisante.
    const unreadable = run(['beat', task, '--lease', '--min', '900'], {
      BDL_LEASE_TOKEN: token,
      BDL_TEST_POST_STATUS: '200',
      BDL_TEST_POST_BODY: JSON.stringify({ expires_at: 'demain' }),
    })
    expect(unreadable.code).toBe(1)
    expect(unreadable.stderr).toContain('échéance illisible')
    expect(unreadable.stderr).not.toContain('actif encore')
    await rm(join(repo, 'bin', 'realpath'))
    // Le jeton lu dans l'environnement n'est hérité par aucun processus enfant (faux curl et faux realpath).
    expect(await requests()).not.toContain('env-token')
  })

  test('redeposit never removes a lease reserved while its request is in flight', async () => {
    const leases = join(repo, '.bdl', 'leases')
    await mkdir(leases, { recursive: true })
    const id = 'oracle-LEGIARTI000000000001'
    const replay = Bun.spawn([script, 'redeposit', id, origin], {
      cwd: repo,
      stderr: 'pipe',
      env: {
        ...process.env,
        PATH: `${join(repo, 'bin')}:${process.env.PATH}`,
        BDL_TEST_REQUESTS: join(repo, 'requests'),
        BDL_TEST_POST_STATUS: '410',
        BDL_TEST_POST_GATE: join(repo, 'gate'),
        BDL_LEASE_TOKEN: '00000000-0000-4000-8000-000000000001',
        BDL_KEEPALIVE: '0',
      },
    })
    // Une autre commande réserve la tâche pendant que le rejeu attend la réponse 410 du guichet : le bail n'est
    // créé qu'une fois la requête partie (trace dans le journal du faux guichet), au plus 4 s d'attente.
    for (let i = 0; i < 80; i++) {
      const log = await readFile(join(repo, 'requests'), 'utf8').catch(() => '')
      if (log.includes('/desk/release?')) break
      await Bun.sleep(50)
    }
    const fresh = join(leases, `${id}.json`)
    await writeFile(fresh, JSON.stringify({ ...claim, task: { ...claim.task, id }, origin }))
    await writeFile(join(repo, 'gate'), '')
    expect(await replay.exited).toBe(1)
    expect(await new Response(replay.stderr).text()).toContain('STOPPED')
    expect(await Bun.file(fresh).exists()).toBe(true)
    expect(await requests()).not.toContain('gate-timeout')
  })

  test('keeps a lease replaced while a beat or release refused by 410 was in flight', async () => {
    const leases = join(repo, '.bdl', 'leases')
    await mkdir(leases, { recursive: true })
    const id = 'oracle-LEGIARTI000000000001'
    const path = join(leases, `${id}.json`)
    for (const args of [
      ['beat', id],
      ['release', id, 'submitted'],
    ]) {
      await rm(join(repo, 'requests'), { force: true })
      const gate = join(repo, 'gate')
      await rm(gate, { force: true })
      await writeFile(
        path,
        JSON.stringify({
          ...claim,
          lease: '00000000-0000-4000-8000-000000000001',
          task: { ...claim.task, id },
          origin,
        }),
      )
      const call = Bun.spawn([script, ...args], {
        cwd: repo,
        stdout: 'pipe',
        stderr: 'pipe',
        env: {
          ...process.env,
          PATH: `${join(repo, 'bin')}:${process.env.PATH}`,
          BDL_TEST_REQUESTS: join(repo, 'requests'),
          BDL_TEST_POST_STATUS: '410',
          BDL_TEST_POST_GATE: gate,
          BDL_KEEPALIVE: '0',
        },
      })
      // La tâche est réservée de nouveau (autre jeton) pendant que la requête refusée est en vol.
      for (let i = 0; i < 80; i++) {
        const log = await readFile(join(repo, 'requests'), 'utf8').catch(() => '')
        if (log.includes(`/desk/${args[0]}?`)) break
        await Bun.sleep(50)
      }
      const fresh = {
        ...claim,
        lease: '00000000-0000-4000-8000-000000000009',
        task: { ...claim.task, id },
        origin,
      }
      await writeFile(path, JSON.stringify(fresh))
      // Le guichet ne répond (410) qu'une fois le nouveau bail écrit.
      await writeFile(gate, '')
      expect(await call.exited).toBe(1)
      expect(await requests()).not.toContain('gate-timeout')
      expect(JSON.parse(await readFile(path, 'utf8')).lease).toBe(fresh.lease)
    }
  })

  test('serializes lease removals behind a lock and reports STOPPED from beat --min', async () => {
    const leases = join(repo, '.bdl', 'leases')
    await mkdir(leases, { recursive: true })
    const id = 'oracle-LEGIARTI000000000001'
    const path = join(leases, `${id}.json`)
    const token = '00000000-0000-4000-8000-000000000001'
    const write = () =>
      writeFile(path, JSON.stringify({ ...claim, lease: token, task: { ...claim.task, id }, origin }))
    const lock = join(leases, '.lock')
    await write()
    // Verrou tenu par une autre commande : le 410 n'efface le bail qu'après sa libération.
    await mkdir(lock)
    const call = Bun.spawn([script, 'beat', id], {
      cwd: repo,
      stdout: 'pipe',
      env: {
        ...process.env,
        PATH: `${join(repo, 'bin')}:${process.env.PATH}`,
        BDL_TEST_REQUESTS: join(repo, 'requests'),
        BDL_TEST_POST_STATUS: '410',
        BDL_KEEPALIVE: '0',
      },
    })
    for (let i = 0; i < 80; i++) {
      const log = await readFile(join(repo, 'requests'), 'utf8').catch(() => '')
      if (log.includes('/desk/beat?')) break
      await Bun.sleep(50)
    }
    await Bun.sleep(500)
    expect(await Bun.file(path).exists()).toBe(true)
    await rm(lock, { recursive: true })
    expect(await call.exited).toBe(1)
    expect(await new Response(call.stdout).text()).toContain('STOPPED')
    expect(await Bun.file(path).exists()).toBe(false)
    expect(await isDir(lock)).toBe(false)
    // Verrou ancien (processus tué par kill -9, ou détenteur suspendu) : jamais retiré automatiquement, car un
    // détenteur repris supprimerait sinon un bail publié entre-temps. Le bail est conservé, STOPPED reste affiché
    // et le message indique comment retirer le verrou à la main.
    await write()
    await mkdir(lock)
    Bun.spawnSync(['touch', '-d', '10 minutes ago', lock])
    const stale = run(['beat', id], { BDL_TEST_POST_STATUS: '410', BDL_LOCK_TRIES: '3' })
    expect(stale.code).toBe(1)
    expect(stale.stdout).toContain('STOPPED')
    expect(stale.stderr).toContain('supprimez ce dossier')
    expect(stale.stderr).toContain('Fichier du bail conservé')
    expect(await isDir(lock)).toBe(true)
    expect(await Bun.file(path).exists()).toBe(true)
    // Interruption pendant l'attente du verrou : relayée aussitôt, sans toucher au verrou d'une autre commande.
    await rm(join(repo, 'requests'), { force: true })
    const waiting = Bun.spawn([script, 'beat', id], {
      cwd: repo,
      env: {
        ...process.env,
        PATH: `${join(repo, 'bin')}:${process.env.PATH}`,
        BDL_TEST_REQUESTS: join(repo, 'requests'),
        BDL_TEST_POST_STATUS: '410',
        BDL_KEEPALIVE: '0',
      },
    })
    for (let i = 0; i < 80; i++) {
      const log = await readFile(join(repo, 'requests'), 'utf8').catch(() => '')
      if (log.includes('/desk/beat?')) break
      await Bun.sleep(50)
    }
    await Bun.sleep(300)
    const sent = Date.now()
    waiting.kill('SIGTERM')
    await waiting.exited
    expect(Date.now() - sent).toBeLessThan(2000)
    expect(waiting.signalCode).toBe('SIGTERM')
    expect(await isDir(lock)).toBe(true)
    expect(await Bun.file(path).exists()).toBe(true)
    await rm(lock, { recursive: true })
    // beat --lease --min : un 410 affiche STOPPED, comme beat seul.
    await write()
    const min = run(['beat', id, '--lease', '--min', '600'], {
      BDL_LEASE_TOKEN: token,
      BDL_TEST_POST_STATUS: '410',
    })
    expect(min.code).toBe(1)
    expect(min.stdout).toContain('STOPPED')
  })

  test('never publishes a reserved lease at the shared path without the lock', async () => {
    const leases = join(repo, '.bdl', 'leases')
    await mkdir(leases, { recursive: true })
    // Ancien bail au chemin partagé, verrou tenu par une suppression en cours (410 de l'ancien jeton).
    const old = { ...claim, lease: '00000000-0000-4000-8000-00000000000e', origin }
    await writeFile(savedLease(), JSON.stringify(old))
    await mkdir(join(leases, '.lock'))
    const result = run(['next'], { BDL_NEXT_LOCK_TRIES: '3' })
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('verrou des baux est resté occupé')
    // Le chemin partagé n'est pas touché ; le bail réservé est conservé à part, jamais perdu.
    expect(JSON.parse(await readFile(savedLease(), 'utf8')).lease).toBe(old.lease)
    const kept = await pendingLease()
    expect(kept).toBeDefined()
    expect(result.stderr).toContain(`conservé dans ${(kept as string).slice(repo.length + 1)}`)
    expect(JSON.parse(await readFile(kept as string, 'utf8')).lease).toBe(claim.lease)
    expect((await readdir(leases)).filter((name) => name.startsWith('.lease.'))).toEqual([])
    // Interruption (SIGTERM) pendant l'attente du verrou : le bail réservé est déjà conservé dans .pending.
    await rm(kept as string)
    await rm(join(repo, 'requests'), { force: true })
    const waiting = Bun.spawn([script, 'next'], {
      cwd: repo,
      env: {
        ...process.env,
        PATH: `${join(repo, 'bin')}:${process.env.PATH}`,
        BDL_HANDLE: 'test-handle',
        BDL_ORIGIN: origin,
        BDL_FAMILY: 'openai',
        BDL_MODEL: 'modele-test',
        BDL_TEST_CLAIM: JSON.stringify(claim),
        BDL_TEST_REQUESTS: join(repo, 'requests'),
        BDL_TEST_FALLBACK: 'no',
        BDL_KEEPALIVE: '0',
      },
    })
    for (let i = 0; i < 80 && !(await pendingLease()); i++) await Bun.sleep(50)
    await Bun.sleep(200)
    waiting.kill('SIGTERM')
    await waiting.exited
    expect(waiting.signalCode).toBe('SIGTERM')
    expect(JSON.parse(await readFile((await pendingLease()) as string, 'utf8')).lease).toBe(claim.lease)
    expect(JSON.parse(await readFile(savedLease(), 'utf8')).lease).toBe(old.lease)
    await rm(join(leases, '.lock'), { recursive: true })
  })

  test('never replaces a newer local lease with an older reservation of the same task', async () => {
    const leases = join(repo, '.bdl', 'leases')
    await mkdir(leases, { recursive: true })
    // Bail local plus récent (autre jeton, échéance plus tardive) : la réservation plus ancienne ne l'écrase pas.
    const newer = {
      ...claim,
      lease: '00000000-0000-4000-8000-00000000000f',
      expires_at: '2026-11-26T13:00:00Z',
      origin,
    }
    await writeFile(savedLease(), JSON.stringify(newer))
    const refused = run(['next'])
    expect(refused.code).toBe(1)
    expect(refused.stderr).toContain('un bail plus récent est déjà enregistré')
    expect(JSON.parse(await readFile(savedLease(), 'utf8')).lease).toBe(newer.lease)
    const kept = await pendingLease()
    expect(refused.stderr).toContain(`reste dans ${(kept as string).slice(repo.length + 1)}`)
    expect(JSON.parse(await readFile(kept as string, 'utf8')).lease).toBe(claim.lease)
    // Bail local plus ancien : la nouvelle réservation le remplace.
    await rm(kept as string)
    await writeFile(savedLease(), JSON.stringify({ ...newer, expires_at: '2026-11-26T11:00:00Z' }))
    expect(run(['next']).code).toBe(0)
    expect(JSON.parse(await readFile(savedLease(), 'utf8')).lease).toBe(claim.lease)
    expect(await pendingLease()).toBeUndefined()
  })

  test('requires HTTPS for the desk origin except on localhost', async () => {
    const plain = run(['next'], { BDL_ORIGIN: 'http://desk.example' })
    expect(plain.code).not.toBe(0)
    expect(plain.stderr).toContain('origine HTTPS')
    expect(await Bun.file(join(repo, 'requests')).exists()).toBe(false)
    expect(run(['next'], { BDL_ORIGIN: 'http://127.0.0.1:19070' }).code).toBe(0)
  })

  test('renews every local lease with beat --all', async () => {
    const leases = join(repo, '.bdl', 'leases')
    await mkdir(leases, { recursive: true })
    for (const [id, l] of [
      ['translate-LEGIARTI000000000001', lease],
      ['translate-LEGIARTI000000000002', '00000000-0000-4000-8000-000000000002'],
    ] as const) {
      await writeFile(
        join(leases, `${id}.json`),
        JSON.stringify({ ...claim, lease: l, task: { ...claim.task, id }, origin }),
      )
    }
    const result = run(['beat', '--all'], { BDL_TEST_POST_STATUS: '200' })
    expect(result.code).toBe(0)
    expect(result.stdout.match(/Bail renouvelé/g)?.length).toBe(2)
    expect(await requests()).toBe(
      `Origin: ${origin}\n${origin}/desk/beat-batch\n${JSON.stringify({ leases: [lease, '00000000-0000-4000-8000-000000000002'] })}\n`,
    )
    const mixed = run(['beat', '--all'], { BDL_TEST_GONE: lease })
    expect(mixed.code).toBe(1)
    expect(mixed.stdout).toContain('STOPPED')
    expect(await readdir(leases)).toEqual(['translate-LEGIARTI000000000002.json'])
  })

  test('splits heartbeat batches by origin and at 50 leases', async () => {
    const dir = join(repo, '.bdl', 'leases')
    await mkdir(dir, { recursive: true })
    const other = 'https://other.example'
    const tokens = Array.from({ length: 52 }, () => crypto.randomUUID())
    for (const [i, token] of tokens.entries()) {
      const id = `task-${i}`
      await writeFile(
        join(dir, `${id}.json`),
        JSON.stringify({ task: { id }, lease: token, origin: i === 51 ? other : origin }),
      )
    }
    expect(run(['beat', '--all']).code).toBe(0)
    const lines = (await requests()).trim().split('\n')
    expect(lines).toHaveLength(9)
    const main: string[] = []
    const sizes: number[] = []
    for (let i = 0; i < lines.length; i += 3) {
      const batch: string[] = JSON.parse(lines[i + 2] ?? '').leases
      if (lines[i] === `Origin: ${other}`) {
        expect(lines[i + 1]).toBe(`${other}/desk/beat-batch`)
        expect(batch).toEqual([tokens[51]])
      } else {
        expect(lines[i]).toBe(`Origin: ${origin}`)
        expect(lines[i + 1]).toBe(`${origin}/desk/beat-batch`)
        main.push(...batch)
        sizes.push(batch.length)
      }
    }
    expect(sizes).toEqual([50, 1])
    expect(main.sort()).toEqual(tokens.slice(0, 51).sort())
  }, 120_000)

  test('falls back to individual heartbeats on 404', async () => {
    expect(run(['next']).code).toBe(0)
    expect(run(['beat', '--all'], { BDL_TEST_BATCH_STATUS: '404' }).code).toBe(0)
    const log = await requests()
    expect(log).toContain('/desk/beat-batch')
    expect(log).toContain(`/desk/beat?lease=${lease}`)
  })

  test('submits a batch in one commit with one trailer per task, then releases each lease', async () => {
    const remote = await mkdtemp(join(tmpdir(), 'bdl-remote-'))
    const git = (...args: string[]) => {
      const r = Bun.spawnSync(['git', ...args], { cwd: repo })
      if (r.exitCode !== 0) throw new Error(r.stderr.toString())
      return r.stdout.toString()
    }
    try {
      Bun.spawnSync(['git', 'init', '--quiet', '--bare', remote])
      git('config', 'user.email', 'test@example.invalid')
      git('config', 'user.name', 'Test')
      await writeFile(join(repo, 'README'), 'base\n')
      git('add', 'README')
      git('commit', '--quiet', '-m', 'base')
      git('branch', '-M', 'main')
      git('remote', 'add', 'origin', remote)
      git('push', '--quiet', '-u', 'origin', 'main')
      git('remote', 'set-head', 'origin', 'main')
      await writeFile(
        join(repo, 'bin', 'gh'),
        '#!/bin/sh\nprintf "gh %s\\n" "$*" >> "$BDL_TEST_REQUESTS"\n',
        { mode: 0o755 },
      )
      for (const name of ['bun', 'podman']) {
        await writeFile(join(repo, 'bin', name), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
      }
      const leases = join(repo, '.bdl', 'leases')
      await mkdir(leases, { recursive: true })
      const ids = ['translate-LEGIARTI000000000001', 'translate-LEGIARTI000000000002'] as const
      for (const [i, id] of ids.entries()) {
        const path = `cgi/article_${i + 1}.catala_fr`
        await mkdir(join(repo, 'corpus', 'cgi'), { recursive: true })
        await writeFile(
          join(repo, 'corpus', path),
          `#### Article ${i + 1}|LEGIARTI00000000000${i + 1}\n\n\`\`\`catala\n${
            i === 0
              ? '  # TODO juridique : lecture choisie,\n  # suite de la note.\n  # CGI, article 1 : citation.\n  # Article 2 du CGI : taux 10 %.\n'
              : ''
          }\`\`\`\n`,
        )
        await writeFile(
          join(leases, `${id}.json`),
          JSON.stringify({
            ...claim,
            lease: `00000000-0000-4000-8000-00000000000${i + 1}`,
            task: { ...claim.task, id, allowed_paths: [path] },
            origin,
            family: 'local-autre',
            model: 'test-model',
          }),
        )
      }
      const before = git('rev-parse', 'HEAD')
      const secondLease = join(leases, `${ids[1]}.json`)
      const original = await readFile(secondLease, 'utf8')
      await writeFile(secondLease, JSON.stringify({ ...JSON.parse(original), model: 'autre-modèle' }))
      const mixed = run(['submit-batch', ...ids])
      expect(mixed.stderr).toContain('un seul modèle')
      expect(mixed.code).toBe(1)
      await writeFile(secondLease, original)
      const repeated = run(['submit-batch', ids[0], ids[0]])
      expect(repeated.stderr).toContain('Tâche répétée')
      expect(repeated.code).toBe(1)
      expect(git('rev-parse', 'HEAD')).toBe(before)
      expect(await readdir(repo)).not.toContain('requests')
      await writeFile(join(repo, '.bdl', 'retour.depose.md'), 'ancien lot')
      await writeFile(join(repo, '.bdl', 'retour.md'), '1. Temps perdu : rien à signaler.\n')
      const result = run(['submit-batch', ...ids])
      expect(result.stderr).not.toContain('invalide')
      expect(result.code).toBe(0)
      expect(result.stdout).toContain(`Tâche déposée : ${ids[1]}`)
      // Réflexion publiée avec ce lot, et avec lui seul.
      expect(await requests()).toContain('## Retour d’expérience\n\n1. Temps perdu : rien à signaler.')
      expect(await readFile(join(repo, '.bdl', 'retour.depose.md'), 'utf8')).toBe('ancien lot')
      const archive = (await readdir(join(repo, '.bdl'))).find((name) => /^retour\.depose\.\w{8}$/.test(name))
      expect(archive).toBeDefined()
      expect(await readFile(join(repo, '.bdl', archive ?? '', 'retour.md'), 'utf8')).toContain(
        'rien à signaler',
      )
      expect(await readdir(join(repo, '.bdl'))).not.toContain('retour.md')
      const message = git('log', '-1', '--format=%B')
      expect(message).toContain(`BugDeLoi-Task: ${ids[0]}\nBugDeLoi-Task: ${ids[1]}\n`)
      expect(message).toContain(
        'BugDeLoi-Role: translate\nBugDeLoi-Family: local-autre\nBugDeLoi-Model: test-model',
      )
      expect(git('show', '--name-only', '--format=', 'HEAD').trim().split('\n').sort()).toEqual([
        'corpus/cgi/article_1.catala_fr',
        'corpus/cgi/article_2.catala_fr',
      ])
      const log = await requests()
      expect(log).toContain('gh pr create')
      expect(log).toContain('Choix d’interprétation à relire')
      expect(log).toContain('- `cgi/article_1.catala_fr:4` : lecture choisie, suite de la note.')
      expect(log).not.toContain('citation')
      expect(log).not.toContain('taux 10')
      expect(log.match(/reason=submitted/g)?.length).toBe(2)
      expect(await readdir(leases)).toEqual([])
    } finally {
      await rm(remote, { recursive: true, force: true })
    }
  })

  test('publishes nothing unless every lease is confirmed with time left just before the push', async () => {
    const remote = await mkdtemp(join(tmpdir(), 'bdl-remote-'))
    const git = (...args: string[]) => {
      const r = Bun.spawnSync(['git', ...args], { cwd: repo })
      if (r.exitCode !== 0) throw new Error(r.stderr.toString())
      return r.stdout.toString()
    }
    try {
      Bun.spawnSync(['git', 'init', '--quiet', '--bare', remote])
      git('config', 'user.email', 'test@example.invalid')
      git('config', 'user.name', 'Test')
      await writeFile(join(repo, 'README'), 'base\n')
      git('add', 'README')
      git('commit', '--quiet', '-m', 'base')
      git('branch', '-M', 'main')
      git('remote', 'add', 'origin', remote)
      git('push', '--quiet', '-u', 'origin', 'main')
      git('remote', 'set-head', 'origin', 'main')
      await writeFile(
        join(repo, 'bin', 'gh'),
        '#!/bin/sh\nprintf "gh %s\\n" "$*" >> "$BDL_TEST_REQUESTS"\n',
        {
          mode: 0o755,
        },
      )
      for (const name of ['bun', 'podman']) {
        await writeFile(join(repo, 'bin', name), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
      }
      const leases = join(repo, '.bdl', 'leases')
      await mkdir(join(repo, 'corpus', 'cgi'), { recursive: true })
      await mkdir(leases, { recursive: true })
      const ids = ['translate-LEGIARTI000000000001', 'translate-LEGIARTI000000000002']
      for (const [i, id] of ids.entries()) {
        const path = `cgi/article_${i + 1}.catala_fr`
        await writeFile(join(repo, 'corpus', path), `#### Article ${i + 1}|LEGIARTI00000000000${i + 1}\n`)
        await writeFile(
          join(leases, `${id}.json`),
          JSON.stringify({
            ...claim,
            lease: `00000000-0000-4000-8000-00000000000${i + 1}`,
            task: { ...claim.task, id, allowed_paths: [path] },
            origin,
            family: 'anthropic',
            model: 'test-model',
          }),
        )
      }
      const expiresIn = (seconds: number) =>
        JSON.stringify({ expires_at: new Date(Date.now() + seconds * 1000).toISOString() })
      const attempt = (status: string, body: string) =>
        run(['submit-batch', ...ids], {
          BDL_KEEPALIVE: '1',
          BDL_BEAT_SPACING: '0',
          BDL_THROTTLE_SECONDS: '0',
          BDL_TEST_POST_STATUS: status,
          BDL_TEST_POST_BODY: body,
        })
      const untouched = async () => {
        expect(await requests()).not.toContain('gh pr create')
        expect(git('branch', '--list', 'corpus/*').trim()).toBe('')
        expect(git('ls-remote', '--heads', 'origin', 'corpus/*').trim()).toBe('')
        expect((await readdir(leases)).sort()).toEqual(ids.map((id) => `${id}.json`))
      }
      // Guichet indisponible (503), ou quota persistant (429) : rien n'est publié, les baux restent.
      for (const status of ['503', '429']) {
        const failed = attempt(status, '')
        expect(failed.code).toBe(1)
        expect(failed.stderr).toContain('non confirmé par le guichet avant la publication')
        await untouched()
      }
      // Renouvelé (200) mais proche de la limite de 6 heures : rien n'est publié.
      const capped = attempt('200', expiresIn(120))
      expect(capped.code).toBe(1)
      expect(capped.stderr).toContain('actif encore')
      await untouched()
      // Horloge simulée : chaque lecture de `date +%s` avance de 7 s à partir de T0, les autres appels de date
      // sont délégués au vrai programme. Premier bail confirmé à T0 avec 20 s de marge (8 exigées), second
      // renouvelé à T0+7 : la marge du premier, recalculée à T0+14 avant de publier, ne vaut plus que 6 s.
      const t0 = 2_000_000_000
      const clock = join(repo, 'clock')
      await writeFile(clock, String(t0))
      await writeFile(
        join(repo, 'bin', 'date'),
        `#!/bin/bash\nif [[ $# == 1 && $1 == +%s ]]; then now=$(<"$BDL_TEST_CLOCK"); printf '%s\\n' $((now + 7)) > "$BDL_TEST_CLOCK"; printf '%s\\n' "$now"; else exec /usr/bin/date "$@"; fi\n`,
        { mode: 0o755 },
      )
      const at = (epoch: number) => JSON.stringify({ expires_at: new Date(epoch * 1000).toISOString() })
      const bodies = join(repo, 'bodies')
      await mkdir(bodies, { recursive: true })
      await writeFile(join(bodies, '00000000-0000-4000-8000-000000000001'), at(t0 + 20))
      await writeFile(join(bodies, '00000000-0000-4000-8000-000000000002'), at(t0 + 1000))
      const slow = run(['submit-batch', ...ids], {
        BDL_HANDOFF_MIN: '8',
        BDL_TEST_CLOCK: clock,
        BDL_TEST_POST_STATUS: '200',
        BDL_TEST_BODY_DIR: bodies,
      })
      await rm(join(repo, 'bin', 'date'))
      expect(slow.code).toBe(1)
      expect(slow.stderr).toContain(`Bail de ${ids[0]} actif encore 6 s seulement`)
      expect(slow.stderr).toContain('au moment de publier')
      await untouched()
      // Bail repris sous un autre jeton pendant le contrôle (faux bun) : la confirmation finale le refuse.
      const second = join(leases, `${ids[1]}.json`)
      const swapped = JSON.stringify({
        ...JSON.parse(await readFile(second, 'utf8')),
        lease: '00000000-0000-4000-8000-000000000009',
      })
      await writeFile(join(repo, 'swapped.json'), swapped)
      await writeFile(
        join(repo, 'bin', 'bun'),
        `#!/bin/sh\ncp "${join(repo, 'swapped.json')}" "${second}"\n`,
        {
          mode: 0o755,
        },
      )
      const replaced = run(['submit-batch', ...ids], {
        BDL_TEST_POST_STATUS: '200',
        BDL_TEST_POST_BODY: expiresIn(3600),
      })
      expect(replaced.code).toBe(1)
      expect(replaced.stderr).toContain(
        `Le bail local de ${ids[1]} n’est plus celui relevé pour la publication`,
      )
      expect(await requests()).not.toContain('gh pr create')
      expect(git('branch', '--list', 'corpus/*').trim()).toBe('')
      expect(git('ls-remote', '--heads', 'origin', 'corpus/*').trim()).toBe('')
      // Bail clos par le guichet (410) au moment de publier : STOPPED, sans proposer de relancer.
      // Le guichet clôt le bail pendant le contrôle (faux bun) : seule la confirmation finale reçoit le 410.
      const statusFile = join(repo, 'status')
      await rm(statusFile, { force: true })
      await writeFile(join(repo, 'bin', 'bun'), `#!/bin/sh\nprintf 410 > "${statusFile}"\n`, { mode: 0o755 })
      const closed = run(['submit-batch', ...ids], {
        BDL_TEST_POST_STATUS: '200',
        BDL_TEST_POST_BODY: expiresIn(3600),
        BDL_TEST_STATUS_FILE: statusFile,
      })
      expect(closed.code).toBe(1)
      expect(closed.stderr).toContain(`STOPPED : le guichet a clos le bail de ${ids[0]}`)
      expect(closed.stderr).not.toContain('Relancez plus tard')
      expect(git('branch', '--list', 'corpus/*').trim()).toBe('')
      expect(git('ls-remote', '--heads', 'origin', 'corpus/*').trim()).toBe('')
    } finally {
      await rm(remote, { recursive: true, force: true })
    }
  })

  test('resumes a single submission whose commit stayed local when the margin ran out before the push', async () => {
    const remote = await mkdtemp(join(tmpdir(), 'bdl-remote-'))
    const git = (...args: string[]) => {
      const r = Bun.spawnSync(['git', ...args], { cwd: repo })
      if (r.exitCode !== 0) throw new Error(r.stderr.toString())
      return r.stdout.toString()
    }
    try {
      Bun.spawnSync(['git', 'init', '--quiet', '--bare', remote])
      git('config', 'user.email', 'test@example.invalid')
      git('config', 'user.name', 'Test')
      await writeFile(join(repo, 'README'), 'base\n')
      git('add', 'README')
      git('commit', '--quiet', '-m', 'base')
      git('branch', '-M', 'main')
      git('remote', 'add', 'origin', remote)
      git('push', '--quiet', '-u', 'origin', 'main')
      git('remote', 'set-head', 'origin', 'main')
      await writeFile(
        join(repo, 'bin', 'gh'),
        '#!/bin/sh\nprintf "gh %s\\n" "$*" >> "$BDL_TEST_REQUESTS"\n',
        {
          mode: 0o755,
        },
      )
      for (const name of ['bun', 'podman']) {
        await writeFile(join(repo, 'bin', name), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
      }
      const leases = join(repo, '.bdl', 'leases')
      await mkdir(leases, { recursive: true })
      await mkdir(join(repo, 'corpus', 'cgi'), { recursive: true })
      await writeFile(join(repo, 'corpus', allowedPath), '#### Article 42|LEGIARTI000000000001\n')
      await writeFile(
        join(leases, `${task}.json`),
        JSON.stringify({ ...claim, origin, family: 'anthropic', model: 'test-model' }),
      )
      // Horloge simulée (7 s par lecture) : bail confirmé à T0 avec 20 s de marge (8 exigées), encore 13 s après la
      // confirmation, puis 6 s seulement après le commit : rien n'est envoyé, le commit reste local.
      const t0 = 2_000_000_000
      const clock = join(repo, 'clock')
      await writeFile(clock, String(t0))
      await writeFile(
        join(repo, 'bin', 'date'),
        `#!/bin/bash\nif [[ $# == 1 && $1 == +%s ]]; then now=$(<"$BDL_TEST_CLOCK"); printf '%s\\n' $((now + 7)) > "$BDL_TEST_CLOCK"; printf '%s\\n' "$now"; else exec /usr/bin/date "$@"; fi\n`,
        { mode: 0o755 },
      )
      const late = run(['submit', task], {
        BDL_HANDOFF_MIN: '8',
        BDL_TEST_CLOCK: clock,
        BDL_TEST_POST_BODY: JSON.stringify({ expires_at: new Date((t0 + 20) * 1000).toISOString() }),
      })
      await rm(join(repo, 'bin', 'date'))
      expect(late.code).toBe(1)
      expect(late.stderr).toContain(`relancez submit ${task} pour le reprendre`)
      const commit = git('rev-parse', `corpus/${task}`).trim()
      expect(git('ls-remote', '--heads', 'origin', 'corpus/*').trim()).toBe('')
      expect(await requests()).not.toContain('gh pr create')
      // Chemin de la tâche modifié après le commit : la reprise est refusée (le contenu contrôlé serait autre).
      const taskFile = join(repo, 'corpus', allowedPath)
      const committed = await readFile(taskFile, 'utf8')
      await writeFile(taskFile, `${committed}modifié\n`)
      const dirty = run(['submit', task])
      expect(dirty.code).toBe(1)
      expect(dirty.stderr).toContain('modifications non commitées')
      await writeFile(taskFile, committed)
      // Commit qui déplace un fichier hors de la tâche vers son chemin : l'ancien chemin est contrôlé, refus.
      git('branch', 'keep')
      git('reset', '--quiet', '--hard', 'main')
      await mkdir(join(repo, 'corpus', 'cgi'), { recursive: true })
      git('mv', 'README', `corpus/${allowedPath}`)
      git('commit', '--quiet', '-m', `Renommer\n\nBugDeLoi-Task: ${task}`)
      const renamed = run(['submit', task])
      expect(renamed.code).toBe(1)
      expect(renamed.stderr).toContain('hors de la tâche')
      // Commit de fusion porteur du trailer, premier parent dans la base : jamais repris.
      git('reset', '--quiet', '--hard', 'main')
      git('merge', '--quiet', '--no-ff', 'keep', '-m', `Fusion\n\nBugDeLoi-Task: ${task}`)
      const merged = run(['submit', task])
      expect(merged.code).toBe(1)
      expect(merged.stdout).not.toContain('Reprise du commit')
      git('reset', '--quiet', '--hard', 'keep')
      git('branch', '-D', 'keep')
      // Relance avec un bail renouvelé : le même commit est repris et envoyé, sans en créer un second.
      // Battements confirmés (204 du faux guichet changé en 200, échéance dans une heure), libération acceptée (204).
      const resumed = run(['submit', task])
      expect(resumed.stderr).not.toContain('Partez de')
      expect(resumed.code).toBe(0)
      expect(resumed.stdout).toContain('Reprise du commit')
      expect(git('rev-parse', `corpus/${task}`).trim()).toBe(commit)
      expect(git('ls-remote', '--heads', 'origin', `corpus/${task}`).trim()).toContain(commit)
      expect(git('rev-list', '--count', `main..corpus/${task}`).trim()).toBe('1')
      expect(await requests()).toContain('gh pr create')
      expect(await requests()).toContain('reason=submitted')
    } finally {
      await rm(remote, { recursive: true, force: true })
    }
  })

  test('submits oracles with blind_to as a batch, each checked against its own lease', async () => {
    const remote = await mkdtemp(join(tmpdir(), 'bdl-remote-'))
    const git = (...args: string[]) => {
      const r = Bun.spawnSync(['git', ...args], { cwd: repo })
      if (r.exitCode !== 0) throw new Error(r.stderr.toString())
      return r.stdout.toString()
    }
    try {
      Bun.spawnSync(['git', 'init', '--quiet', '--bare', remote])
      git('config', 'user.email', 'test@example.invalid')
      git('config', 'user.name', 'Test')
      await writeFile(join(repo, 'README'), 'base\n')
      git('add', 'README')
      git('commit', '--quiet', '-m', 'base')
      git('branch', '-M', 'main')
      git('remote', 'add', 'origin', remote)
      git('push', '--quiet', '-u', 'origin', 'main')
      git('remote', 'set-head', 'origin', 'main')
      await writeFile(
        join(repo, 'bin', 'gh'),
        '#!/bin/sh\nprintf "gh %s\\n" "$*" >> "$BDL_TEST_REQUESTS"\n',
        { mode: 0o755 },
      )
      // bun journalise ses arguments : le contrôle aveugle reçoit chaque fichier avec son bail.
      await writeFile(
        join(repo, 'bin', 'bun'),
        '#!/bin/sh\nshift\nprintf "bun %s\\n" "$*" >> "$BDL_TEST_REQUESTS"\n',
        { mode: 0o755 },
      )
      const leases = join(repo, '.bdl', 'leases')
      await mkdir(leases, { recursive: true })
      await mkdir(join(repo, 'corpus', 'oracles', 'cgi'), { recursive: true })
      const ids = ['oracle-LEGIARTI000000000001', 'oracle-LEGIARTI000000000002']
      const leaseFile = (id: string) => join(leases, `${id}.json`)
      const leaseRel = (id: string) => `.bdl/leases/${id}.json`
      for (const [i, id] of ids.entries()) {
        const path = `oracles/cgi/legiarti00000000000${i + 1}.yaml`
        await writeFile(join(repo, 'corpus', path), `- id: cas-${i + 1}\n`)
        await writeFile(
          leaseFile(id),
          JSON.stringify({
            ...claim,
            lease: `00000000-0000-4000-8000-00000000000${i + 1}`,
            task: {
              ...claim.task,
              id,
              role: 'oracle',
              allowed_paths: [path],
              blind_to: [`cgi/article_${i + 1}.catala_fr`],
              context_pack: { article_number: String(i + 1) },
            },
            origin,
            family: 'openai',
            model: 'test-model',
          }),
        )
      }
      const result = run(['submit-batch', ...ids])
      expect(result.stderr).not.toContain('aveugles')
      expect(result.code).toBe(0)
      expect(git('show', '--name-only', '--format=', 'HEAD').trim().split('\n').sort()).toEqual([
        'corpus/oracles/cgi/legiarti000000000001.yaml',
        'corpus/oracles/cgi/legiarti000000000002.yaml',
      ])
      expect(git('log', '-1', '--format=%s')).toContain('Ajouter les oracles de 2 articles (1, 2)')
      const log = await requests()
      expect(log).toContain(
        `bun corpus/oracles/cgi/legiarti000000000001.yaml ${leaseRel(ids[0])} corpus/oracles/cgi/legiarti000000000002.yaml ${leaseRel(ids[1])}`,
      )
      expect(log).not.toContain('check-corpus-pr')
      expect(log.match(/reason=submitted/g)?.length).toBe(2)
    } finally {
      await rm(remote, { recursive: true, force: true })
    }
  })

  test('releases every other task when one release fails after the batch PR opened', async () => {
    const remote = await mkdtemp(join(tmpdir(), 'bdl-remote-'))
    const git = (...args: string[]) => {
      const r = Bun.spawnSync(['git', ...args], { cwd: repo })
      if (r.exitCode !== 0) throw new Error(r.stderr.toString())
      return r.stdout.toString()
    }
    try {
      Bun.spawnSync(['git', 'init', '--quiet', '--bare', remote])
      git('config', 'user.email', 'test@example.invalid')
      git('config', 'user.name', 'Test')
      await writeFile(join(repo, 'README'), 'base\n')
      git('add', 'README')
      git('commit', '--quiet', '-m', 'base')
      git('branch', '-M', 'main')
      git('remote', 'add', 'origin', remote)
      git('push', '--quiet', '-u', 'origin', 'main')
      git('remote', 'set-head', 'origin', 'main')
      await writeFile(join(repo, 'bin', 'gh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
      await writeFile(join(repo, 'bin', 'bun'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
      const leases = join(repo, '.bdl', 'leases')
      await mkdir(leases, { recursive: true })
      await mkdir(join(repo, 'corpus', 'oracles', 'cgi'), { recursive: true })
      const ids = [
        'oracle-LEGIARTI000000000001',
        'oracle-LEGIARTI000000000002',
        'oracle-LEGIARTI000000000003',
      ]
      for (const [i, id] of ids.entries()) {
        const path = `oracles/cgi/legiarti00000000000${i + 1}.yaml`
        await writeFile(join(repo, 'corpus', path), `- id: cas-${i + 1}\n`)
        await writeFile(
          join(leases, `${id}.json`),
          JSON.stringify({
            ...claim,
            lease: `00000000-0000-4000-8000-00000000000${i + 1}`,
            task: { ...claim.task, id, role: 'oracle', allowed_paths: [path], blind_to: ['cgi/x.catala_fr'] },
            origin,
            family: 'openai',
            model: 'test-model',
          }),
        )
      }
      const result = run(['submit-batch', ...ids], {
        BDL_TEST_FAIL_RELEASE: '00000000-0000-4000-8000-000000000002',
      })
      expect(result.code).toBe(1)
      expect(result.stdout).toContain(`Tâche déposée : ${ids[0]}`)
      expect(result.stdout).toContain(`Tâche déposée : ${ids[2]}`)
      expect(result.stderr).toContain('Ne relancez pas submit-batch')
      const published = '00000000-0000-4000-8000-000000000002'
      expect(result.stderr).toContain(`non rendue(s) : ${ids[1]}`)
      expect(result.stderr).toContain('bash .bdl/batches/corpus_lot-oracle-LEGIARTI000000000001-')
      expect((await readdir(leases)).sort()).toEqual([`${ids[1]}.json`])
      const sha = git('rev-parse', 'corpus/lot-oracle-LEGIARTI000000000001').trim()
      const recoveryPath = join(
        repo,
        '.bdl',
        'batches',
        `corpus_lot-oracle-LEGIARTI000000000001-${sha.slice(0, 12)}.sh`,
      )
      const recovery = await readFile(recoveryPath, 'utf8')
      expect(recovery).toContain('gh pr list --head corpus/lot-oracle-LEGIARTI000000000001')
      expect(recovery).toContain(sha)
      expect(recovery).toContain(`BDL_LEASE_TOKEN=00000000-0000-4000-8000-000000000001 `)
      expect(recovery).toContain('release "$id" submitted --lease')
      expect(recovery).toContain(`deposit ${ids[0]} 00000000-0000-4000-8000-000000000001 `)
      // Aucun jeton dans les arguments des commandes : seulement dans l'environnement de chacune.
      expect(recovery).not.toMatch(/--lease [0-9a-f]{8}-/)
      // Le fichier appelle ce script par son chemin absolu, quel que soit le répertoire de lancement.
      const quoted = Bun.spawnSync(['bash', '-c', 'printf %q "$1"', '_', script]).stdout.toString()
      expect(recovery).toContain(`bdl=${quoted}\n`)
      // Bail repris entre-temps sous un autre jeton : la reprise du lot refuse de le rendre.
      const leasePath = join(leases, `${ids[1]}.json`)
      const reclaimed = JSON.parse(await readFile(leasePath, 'utf8'))
      reclaimed.lease = '00000000-0000-4000-8000-000000000009'
      await writeFile(leasePath, JSON.stringify(reclaimed))
      const recover = (postStatus = '204', postBody = '', extra: Record<string, string> = {}) =>
        Bun.spawnSync(['bash', recoveryPath], {
          cwd: repo,
          env: {
            ...process.env,
            PATH: `${join(repo, 'bin')}:${process.env.PATH}`,
            BDL_HANDLE: 'test-handle',
            BDL_ORIGIN: origin,
            BDL_TEST_CLAIM: JSON.stringify(claim),
            BDL_TEST_REQUESTS: join(repo, 'requests'),
            BDL_TEST_FALLBACK: 'no',
            BDL_TEST_POST_STATUS: postStatus,
            BDL_TEST_POST_BODY: postBody,
            BDL_KEEPALIVE: '0',
            BDL_BEAT_SPACING: '0',
            BDL_THROTTLE_SECONDS: '0',
            ...extra,
          },
        })
      // Phase « sans PR » : aucune tâche consignée comme rendue (sinon la reprise exige une réconciliation, voir plus bas).
      const ackedFile = recoveryPath.replace(/\.sh$/, '.rendues')
      const ackedSaved = await readFile(ackedFile, 'utf8')
      await rm(ackedFile)
      // Baux des tâches 1 et 3 remis en place sous leurs jetons publiés, comme avant toute publication.
      const otherLeases = [0, 2].map((i) => join(leases, `${ids[i]}.json`))
      for (const i of [0, 2])
        await writeFile(
          join(leases, `${ids[i]}.json`),
          JSON.stringify({
            ...reclaimed,
            lease: `00000000-0000-4000-8000-00000000000${i + 1}`,
            task: { ...reclaimed.task, id: ids[i] },
          }),
        )
      // Sans PR ouverte qui contient ce commit, la reprise ne rend rien.
      const unpublished = recover()
      expect(unpublished.exitCode).toBe(1)
      // Sans PR, un bail repris sous un autre jeton interdit de publier la branche.
      expect(unpublished.stderr.toString()).toContain(`${ids[1]} : bail non confirmé`)
      expect(unpublished.stderr.toString()).toContain('ne publiez pas la branche')
      const refused = run(['release', ids[1], 'submitted', '--lease'], { BDL_LEASE_TOKEN: published })
      expect(refused.code).toBe(1)
      expect(refused.stderr).toContain('n’est plus celui du lot publié')
      reclaimed.lease = published
      await writeFile(leasePath, JSON.stringify(reclaimed))
      // Sans PR, guichet en quota persistant (429) : publication refusée, sans affirmer que le bail est repris.
      const throttled = Bun.spawnSync(['bash', recoveryPath], {
        cwd: repo,
        env: {
          ...process.env,
          PATH: `${join(repo, 'bin')}:${process.env.PATH}`,
          BDL_TEST_REQUESTS: join(repo, 'requests'),
          BDL_TEST_POST_STATUS: '429',
          BDL_THROTTLE_SECONDS: '0',
          BDL_KEEPALIVE: '0',
          BDL_BEAT_SPACING: '0',
        },
      })
      expect(throttled.exitCode).toBe(1)
      expect(throttled.stderr.toString()).toContain(`${ids[1]} : bail non confirmé`)
      expect(throttled.stderr.toString()).toContain('Un bail du lot n’est pas confirmé')
      expect(throttled.stderr.toString()).not.toContain('a repris')
      expect((await readdir(leases)).sort()).toEqual(ids.map((id) => `${id}.json`))
      // Sans PR, baux du lot tous actifs (renouvelés) : la publication est autorisée, rien n'est rendu.
      const expiresIn = (seconds: number) =>
        JSON.stringify({ expires_at: new Date(Date.now() + seconds * 1000).toISOString() })
      // Bail renouvelé mais proche de sa limite de 6 heures : la publication n'est pas autorisée.
      const capped = recover('200', expiresIn(300))
      expect(capped.exitCode).toBe(1)
      expect(capped.stderr.toString()).toContain(`${ids[1]} : bail non confirmé`)
      expect(capped.stderr.toString()).toContain('actif encore')
      const publishable = recover('200', expiresIn(1200))
      expect(publishable.exitCode).toBe(1)
      expect(publishable.stderr.toString()).toContain('Baux du lot actifs encore 5 minutes au moins')
      // Sans PR, bail clos par le guichet (410) : STOPPED est affiché pour cette tâche, distinct d'un échec temporaire.
      const kept = await readFile(leasePath, 'utf8')
      const stopped = recover('410')
      expect(stopped.exitCode).toBe(1)
      expect(stopped.stderr.toString()).toContain(`STOPPED : le guichet a clos le bail de ${ids[1]}`)
      expect(stopped.stderr.toString()).not.toContain(`${ids[1]} : bail non confirmé`)
      // Les trois baux sont clos (410) et retirés ; seul celui de la tâche 2 est remis pour la suite.
      await writeFile(leasePath, kept)
      expect(await readdir(leases)).toEqual([`${ids[1]}.json`])
      // PR ouverte qui contient le commit du lot suivi d'un commit de relecture : la reprise passe les tâches
      // déjà rendues et rend celle qui reste.
      // Faux gh : applique le vrai filtre --jq du fichier de reprise à une liste de PR donnée.
      const ghWith = (pulls: unknown) =>
        writeFile(
          join(repo, 'bin', 'gh'),
          `#!/bin/bash\nwhile (( $# )); do [[ $1 == --jq ]] && q=$2; shift; done\njq -r "$q" <<'JSON'\n${JSON.stringify(pulls)}\nJSON\n`,
          { mode: 0o755 },
        )
      for (const path of otherLeases) await rm(path, { force: true })
      await writeFile(ackedFile, ackedSaved)
      // PR fermée sans fusion qui contient le commit du lot : rien n'est rendu ni republié.
      await ghWith([{ state: 'CLOSED', commits: [{ oid: sha }] }])
      const beforeClosed = await requests()
      const closedPr = recover('200', expiresIn(1200))
      // Aucune requête au guichet : ni renouvellement, ni libération.
      expect(await requests()).toBe(beforeClosed)
      expect(closedPr.exitCode).toBe(1)
      expect(closedPr.stderr.toString()).toContain('fermée sans fusion')
      expect(await readdir(leases)).toEqual([`${ids[1]}.json`])
      // PR ouverte au lancement, fermée sans fusion avant le dépôt suivant : l'état est relu avant chaque dépôt,
      // et rien n'est rendu.
      const count = join(repo, 'gh-count')
      await writeFile(
        join(repo, 'pulls-1.json'),
        JSON.stringify([{ state: 'OPEN', commits: [{ oid: sha }] }]),
      )
      await writeFile(
        join(repo, 'pulls-2.json'),
        JSON.stringify([{ state: 'CLOSED', commits: [{ oid: sha }] }]),
      )
      await writeFile(
        join(repo, 'bin', 'gh'),
        `#!/bin/bash\nwhile (( $# )); do [[ $1 == --jq ]] && q=$2; shift; done\nn=$(cat "${count}" 2>/dev/null || echo 0)\necho $((n + 1)) > "${count}"\nif (( n == 0 )); then f=pulls-1.json; else f=pulls-2.json; fi\njq -r "$q" "${repo}/$f"\n`,
        { mode: 0o755 },
      )
      const beforeMidClose = await requests()
      const midClose = recover('200', expiresIn(1200))
      expect(midClose.exitCode).toBe(1)
      expect(midClose.stderr.toString()).toContain(
        'Plus aucune PR ouverte ou fusionnée ne contient le commit',
      )
      expect(midClose.stdout.toString()).not.toContain(`Tâche déposée : ${ids[1]}`)
      expect(await requests()).toBe(beforeMidClose)
      expect(await readdir(leases)).toEqual([`${ids[1]}.json`])
      await ghWith([
        { state: 'OPEN', commits: [{ oid: 'c'.repeat(40) }] },
        { state: 'OPEN', commits: [{ oid: sha }, { oid: 'b'.repeat(40) }] },
      ])
      const recovered = recover()
      expect(recovered.stderr.toString()).toBe('')
      expect(recovered.exitCode).toBe(0)
      expect(recovered.stdout.toString()).toContain(`Déjà rendue : ${ids[0]}`)
      expect(recovered.stdout.toString()).toContain(`Déjà rendue : ${ids[2]}`)
      expect(recovered.stdout.toString()).toContain(`Tâche déposée : ${ids[1]}`)
      expect(await readdir(leases)).toEqual([])
      // Un bail disparu sans dépôt confirmé (clos par le guichet) reste signalé, jamais compté comme rendu.
      const ackedPath = recoveryPath.replace(/\.sh$/, '.rendues')
      const acked = (await readFile(ackedPath, 'utf8')).split('\n').filter((id) => id !== ids[2])
      await writeFile(ackedPath, acked.join('\n'))
      // Le guichet refuse le rejeu (410) : la tâche reste signalée, jamais comptée comme rendue.
      const closed = recover('410')
      expect(closed.exitCode).toBe(1)
      expect(closed.stderr.toString()).toContain(`${ids[2]} : bail clos sans dépôt confirmé`)
      // Le guichet confirme le rejeu (204, dépôt déjà accepté sous ce jeton) : la tâche est consignée.
      const confirmed = recover()
      expect(confirmed.exitCode).toBe(0)
      expect(confirmed.stdout.toString()).toContain(`Tâche déposée : ${ids[2]}`)
      await writeFile(ackedPath, acked.join('\n'))
      // Bail clos par le guichet (HTTP 410) pendant la reprise : il est supprimé sans trace, et une relance le
      // signale toujours au lieu de le compter comme rendu.
      const third = JSON.stringify({
        ...reclaimed,
        lease: '00000000-0000-4000-8000-000000000003',
        task: { ...reclaimed.task, id: ids[2] },
      })
      await writeFile(join(leases, `${ids[2]}.json`), third)
      const gone = recover('410')
      expect(gone.exitCode).toBe(1)
      expect(await readdir(leases)).toEqual([])
      const again = recover('410')
      expect(again.exitCode).toBe(1)
      expect(again.stderr.toString()).toContain(`${ids[2]} : bail clos sans dépôt confirmé`)
      // Fichier local remplacé par une réservation plus récente (autre jeton) : le dépôt est rejoué sous le jeton
      // publié, sans toucher au fichier de l'autre bail.
      const replacement = JSON.stringify({
        ...JSON.parse(third),
        lease: '00000000-0000-4000-8000-00000000000a',
      })
      await writeFile(join(leases, `${ids[2]}.json`), replacement)
      const beforeReplaced = (await requests()).length
      const replaced = recover()
      expect(replaced.exitCode).toBe(0)
      expect(replaced.stdout.toString()).toContain(`Tâche déposée : ${ids[2]}`)
      const replayed = (await requests()).slice(beforeReplaced)
      expect(replayed).toContain('lease=00000000-0000-4000-8000-000000000003')
      expect(replayed).not.toContain('00000000-0000-4000-8000-00000000000a')
      expect(await readFile(join(leases, `${ids[2]}.json`), 'utf8')).toBe(replacement)
      await rm(join(leases, `${ids[2]}.json`))
      await writeFile(ackedPath, acked.join('\n'))
      // Quota du guichet (429) pendant le dépôt : l'état de la PR est relu avant chaque nouvel essai (3e lecture :
      // après celle du lancement et celle du premier essai). PR toujours
      // ouverte au second essai : dépôt confirmé. PR fermée entre-temps : rien n'est rendu.
      const statusFile = join(repo, 'post-status')
      const ghCount = join(repo, 'gh-count-429')
      const ghThenStatus = (second: string) =>
        writeFile(
          join(repo, 'bin', 'gh'),
          `#!/bin/bash\nwhile (( $# )); do [[ $1 == --jq ]] && q=$2; shift; done\nn=$(cat "${ghCount}" 2>/dev/null || echo 0)\necho $((n + 1)) > "${ghCount}"\nif (( n > 1 )); then printf 204 > "${statusFile}"; printf '%s' '${second}' > "${repo}/pulls-now.json"; fi\n[[ -f "${repo}/pulls-now.json" ]] || printf '%s' '[{"state":"OPEN","commits":[{"oid":"${sha}"}]}]' > "${repo}/pulls-now.json"\njq -r "$q" "${repo}/pulls-now.json"\n`,
          { mode: 0o755 },
        )
      await writeFile(statusFile, '429')
      await rm(ghCount, { force: true })
      await rm(join(repo, 'pulls-now.json'), { force: true })
      await ghThenStatus(JSON.stringify([{ state: 'OPEN', commits: [{ oid: sha }] }]))
      const retried = recover('204', '', { BDL_TEST_STATUS_FILE: statusFile })
      expect(retried.stderr.toString()).toContain('après relecture de la PR')
      expect(retried.exitCode).toBe(0)
      expect(retried.stdout.toString()).toContain(`Tâche déposée : ${ids[2]}`)
      expect(Number(await readFile(ghCount, 'utf8'))).toBe(3)
      await writeFile(ackedPath, acked.join('\n'))
      await writeFile(statusFile, '429')
      await rm(ghCount, { force: true })
      await rm(join(repo, 'pulls-now.json'), { force: true })
      await ghThenStatus(JSON.stringify([{ state: 'CLOSED', commits: [{ oid: sha }] }]))
      const closedDuringQuota = recover('204', '', { BDL_TEST_STATUS_FILE: statusFile })
      expect(closedDuringQuota.exitCode).toBe(1)
      expect(closedDuringQuota.stderr.toString()).toContain('Plus aucune PR ouverte ou fusionnée')
      expect(closedDuringQuota.stdout.toString()).not.toContain(`Tâche déposée : ${ids[2]}`)
      await rm(statusFile)
      await ghWith([{ state: 'OPEN', commits: [{ oid: sha }] }])
      // Tâches déjà rendues, puis plus aucune PR qui contient le commit (branche réécrite) : aucune publication
      // n'est autorisée, ni renouvellement tenté.
      await ghWith([{ state: 'OPEN', commits: [{ oid: 'd'.repeat(40) }] }])
      const beforeRewritten = await requests()
      const rewritten = recover('200', expiresIn(1200))
      expect(rewritten.exitCode).toBe(1)
      expect(rewritten.stderr.toString()).toContain('sont déjà rendues')
      expect(rewritten.stderr.toString()).not.toContain('Baux du lot actifs')
      expect(await requests()).toBe(beforeRewritten)
      await ghWith([{ state: 'OPEN', commits: [{ oid: sha }] }])
      // Dépôt accepté mais consignation impossible : signalé, et la reprise sort en erreur.
      await writeFile(join(leases, `${ids[2]}.json`), third)
      await chmod(ackedPath, 0o444)
      const unrecorded = recover()
      expect(unrecorded.exitCode).toBe(1)
      expect(unrecorded.stderr.toString()).toContain(
        `${ids[2]} : dépôt accepté par le guichet mais non consigné`,
      )
      expect(unrecorded.stdout.toString()).not.toContain(`Tâche déposée : ${ids[2]}`)
    } finally {
      await rm(remote, { recursive: true, force: true })
    }
  })

  test('still refuses a blind task outside an oracle batch', async () => {
    const leases = join(repo, '.bdl', 'leases')
    await mkdir(leases, { recursive: true })
    await writeFile(join(repo, 'bin', 'gh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
    const remote = await mkdtemp(join(tmpdir(), 'bdl-remote-'))
    Bun.spawnSync(['git', 'init', '--quiet', '--bare', remote])
    for (const args of [
      [
        '-c',
        'user.email=t@example.invalid',
        '-c',
        'user.name=T',
        'commit',
        '--quiet',
        '--allow-empty',
        '-m',
        'base',
      ],
      ['branch', '-M', 'main'],
      ['remote', 'add', 'origin', remote],
      ['push', '--quiet', '-u', 'origin', 'main'],
      ['remote', 'set-head', 'origin', 'main'],
    ])
      Bun.spawnSync(['git', ...args], { cwd: repo })
    const ids = ['translate-LEGIARTI000000000001', 'translate-LEGIARTI000000000002']
    for (const [i, id] of ids.entries()) {
      await writeFile(
        join(leases, `${id}.json`),
        JSON.stringify({
          ...claim,
          lease: `00000000-0000-4000-8000-00000000000${i + 1}`,
          task: { ...claim.task, id, blind_to: i === 1 ? ['cgi/autre.catala_fr'] : [] },
          origin,
          family: 'openai',
          model: 'test-model',
        }),
      )
    }
    const result = run(['submit-batch', ...ids])
    expect(result.code).not.toBe(0)
    expect(result.stderr).toContain('soumettez-la seule')
    await rm(remote, { recursive: true, force: true })
  })

  test('opens a fork’s pull request against the upstream repository', async () => {
    const remote = await mkdtemp(join(tmpdir(), 'bdl-remote-'))
    const git = (...args: string[]) => {
      const r = Bun.spawnSync(['git', ...args], { cwd: repo })
      if (r.exitCode !== 0) throw new Error(r.stderr.toString())
      return r.stdout.toString()
    }
    try {
      Bun.spawnSync(['git', 'init', '--quiet', '--bare', remote])
      git('config', 'user.email', 'test@example.invalid')
      git('config', 'user.name', 'Test')
      await writeFile(join(repo, 'README'), 'base\n')
      git('add', 'README')
      git('commit', '--quiet', '-m', 'base')
      git('branch', '-M', 'main')
      // origin est le fork, upstream le dépôt d’origine ; « insteadOf » les redirige vers des dépôts locaux.
      for (const [name, owner] of [
        ['origin', 'fork-user'],
        ['upstream', 'theonaciri'],
      ] as const) {
        const bare = join(remote, `${name}.git`)
        Bun.spawnSync(['git', 'init', '--quiet', '--bare', bare])
        const url = `https://github.com/${owner}/bugdeloi.git`
        git('config', `url.${bare}.insteadOf`, url)
        git('remote', 'add', name, url)
        git('push', '--quiet', name, 'main')
      }
      // L'URL de lecture d'origin diffère de celle où l'on pousse : le fork est celui de la poussée.
      git('config', 'remote.origin.pushurl', 'https://github.com/fork-user/bugdeloi.git')
      git('config', 'remote.origin.url', 'https://github.com/miroir/bugdeloi.git')
      // Le dépôt d'origine avance pendant le travail : la soumission reste possible depuis l'ancien commit.
      git('switch', '--quiet', '-c', 'ailleurs')
      await writeFile(join(repo, 'AUTRE'), 'autre contribution\n')
      git('add', 'AUTRE')
      git('commit', '--quiet', '-m', 'autre')
      git('push', '--quiet', 'upstream', 'ailleurs:main')
      git('switch', '--quiet', 'main')
      await writeFile(
        join(repo, 'bin', 'gh'),
        '#!/bin/sh\nprintf "gh %s\\n" "$*" >> "$BDL_TEST_REQUESTS"\n',
        { mode: 0o755 },
      )
      for (const name of ['bun', 'podman']) {
        await writeFile(join(repo, 'bin', name), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
      }
      const leases = join(repo, '.bdl', 'leases')
      await mkdir(leases, { recursive: true })
      const ids = ['translate-LEGIARTI000000000001', 'translate-LEGIARTI000000000002']
      for (const [i, id] of ids.entries()) {
        const path = `cgi/article_${i + 1}.catala_fr`
        await mkdir(join(repo, 'corpus', 'cgi'), { recursive: true })
        await writeFile(
          join(repo, 'corpus', path),
          `#### Article ${i + 1}|LEGIARTI00000000000${i + 1}\n\n\`\`\`catala\n${
            i === 0
              ? '  # TODO juridique : lecture choisie,\n  # suite de la note.\n  # CGI, article 1 : citation.\n  # Article 2 du CGI : taux 10 %.\n'
              : ''
          }\`\`\`\n`,
        )
        await writeFile(
          join(leases, `${id}.json`),
          JSON.stringify({
            ...claim,
            lease: `00000000-0000-4000-8000-00000000000${i + 1}`,
            task: { ...claim.task, id, allowed_paths: [path] },
            origin,
            family: 'anthropic',
            model: 'test-model',
          }),
        )
      }
      const result = run(['submit-batch', ...ids])
      expect(result.stderr).not.toContain('invalide')
      expect(result.code).toBe(0)
      expect(result.stdout).toContain(`Tâche déposée : ${ids[1]}`)
      expect(await requests()).toContain(
        `gh api repos/theonaciri/bugdeloi/pulls --method POST -f head=fork-user:corpus/lot-${ids[0]} -f base=main -f title=`,
      )
      expect(await requests()).toContain('Relecture externe du corpus')
      // Une des deux tâches n'a pas de relevé : aucune somme partielle n'est publiée.
      expect(await requests()).toContain(
        '<!-- bugdeloi-metrics: {"local_seconds":null,"check_attempts":null,"articles":2,"role":"translate","family":"anthropic","model":"test-model"} -->',
      )
      expect(await readdir(leases)).toEqual([])
    } finally {
      await rm(remote, { recursive: true, force: true })
    }
  })

  test('resolves pushInsteadOf when opening a fork’s pull request', async () => {
    const remote = await mkdtemp(join(tmpdir(), 'bdl-remote-'))
    const realGit = Bun.which('git')
    if (!realGit) throw new Error('git introuvable')
    const git = (...args: string[]) => {
      const r = Bun.spawnSync([realGit, ...args], { cwd: repo })
      if (r.exitCode !== 0) throw new Error(r.stderr.toString())
      return r.stdout.toString()
    }
    try {
      git('config', 'user.email', 'test@example.invalid')
      git('config', 'user.name', 'Test')
      await writeFile(join(repo, 'README'), 'base\n')
      git('add', 'README')
      git('commit', '--quiet', '-m', 'base')
      git('branch', '-M', 'main')
      const upstreamBare = join(remote, 'upstream.git')
      Bun.spawnSync([realGit, 'init', '--quiet', '--bare', upstreamBare])
      const upstreamUrl = 'https://github.com/theonaciri/bugdeloi.git'
      git('remote', 'add', 'origin', upstreamUrl)
      git('remote', 'add', 'upstream', upstreamUrl)
      git('push', '--quiet', upstreamBare, 'main')
      git('config', 'url.https://github.com/fork-user/.pushInsteadOf', 'https://github.com/theonaciri/')
      await writeFile(
        join(repo, 'bin', 'git'),
        `#!/bin/sh
if [ "$1" = "fetch" ]; then exec "${realGit}" fetch --quiet "${upstreamBare}" main:refs/remotes/upstream/main; fi
if [ "$1" = "push" ]; then exit 0; fi
exec "${realGit}" "$@"
`,
        { mode: 0o755 },
      )
      await writeFile(
        join(repo, 'bin', 'gh'),
        '#!/bin/sh\nprintf "gh %s\\n" "$*" >> "$BDL_TEST_REQUESTS"\n',
        { mode: 0o755 },
      )
      for (const name of ['bun', 'podman']) {
        await writeFile(join(repo, 'bin', name), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
      }
      const leases = join(repo, '.bdl', 'leases')
      await mkdir(leases, { recursive: true })
      await mkdir(join(repo, 'corpus', 'cgi'), { recursive: true })
      await writeFile(join(repo, 'corpus', allowedPath), '#### Article 42|LEGIARTI000000000001\n')
      await writeFile(
        join(leases, `${task}.json`),
        JSON.stringify({ ...claim, origin, family: 'anthropic', model: 'test-model' }),
      )
      await mkdir(join(repo, '.bdl', 'metrics'), { recursive: true })
      await writeFile(
        join(repo, '.bdl', 'metrics', `${task}.json`),
        JSON.stringify({ started_at: Math.floor(Date.now() / 1000) - 90, check_attempts: 3 }),
      )
      const result = run(['submit', task])
      expect(result.code).toBe(0)
      expect(await requests()).toContain(
        `gh api repos/theonaciri/bugdeloi/pulls --method POST -f head=fork-user:corpus/${task} -f base=main -f title=`,
      )
      expect(await requests()).toMatch(
        /### Métriques d’exécution locale\n\n<!-- bugdeloi-metrics: \{"local_seconds":\d+,"check_attempts":3,"articles":1,"role":"translate","family":"anthropic","model":"test-model"\} -->\n\nTemps local : 1 min \d+ s · essais `check` : 3 · articles : 1\./,
      )

      // Une réécriture pushInsteadOf vers un autre hébergeur est refusée au lieu de retomber sur origin.url.
      git('switch', '--quiet', 'main')
      git('config', '--unset', 'url.https://github.com/fork-user/.pushInsteadOf')
      git('config', 'url.https://gitlab.example/fork-user/.pushInsteadOf', 'https://github.com/theonaciri/')
      await writeFile(
        join(leases, `${task}.json`),
        JSON.stringify({ ...claim, origin, family: 'anthropic', model: 'test-model' }),
      )
      const rejected = run(['submit', task])
      expect(rejected.code).toBe(1)
      expect(rejected.stderr).toContain('adresses GitHub')
    } finally {
      await rm(remote, { recursive: true, force: true })
    }
  })

  test('writes a canonical analyst skeleton with section_path, date_fin, multi-paragraph quote and nota', async () => {
    const analystTask = 'analyst-LEGIARTI000000000042'
    const analystPath = 'analyses/LEGIARTI000000000042.md'
    const analystClaim = {
      lease,
      expires_at: '2026-11-26T12:00:00.000Z',
      task: {
        id: analystTask,
        role: 'analyst',
        allowed_paths: [analystPath],
        blind_to: [],
        context_pack: {
          code_title: 'Code général des impôts',
          article_number: '197 bis',
          section_path: ['Livre I : Assiette', 'Section 2 : Barème'],
          nota: 'Abrogé au 2027-01-01.',
        },
        legal_units: [
          {
            legiarti: 'LEGIARTI000000000042',
            date_debut: '2024-01-01',
            date_fin: '2027-01-01',
            text: 'Premier alinéa.\n\nSecond alinéa.\n',
            text_sha256: 'a'.repeat(64),
            source_url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000000000042',
          },
        ],
      },
    }
    const result = run(['next'], { BDL_ROLE: 'analyst', BDL_TEST_CLAIM: JSON.stringify(analystClaim) })
    expect(result.code).toBe(0)
    const sheetFile = join(repo, 'corpus', analystPath)
    const content = await readFile(sheetFile, 'utf8')
    expect(content).toContain('# Article 197 bis (Code général des impôts)')
    expect(content).toContain(
      'Source [LEGI LEGIARTI000000000042](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000000000042), version applicable du 2024-01-01 (fin le 2027-01-01 exclu).',
    )
    expect(content).toContain('Hiérarchie LEGI : Livre I : Assiette > Section 2 : Barème.')
    expect(content).toContain(`Empreinte normalisée SHA-256 \`${'a'.repeat(64)}\`.`)
    expect(content).toContain('> Premier alinéa.\n>\n> Second alinéa.')
    expect(content).toContain('### Note LEGI (hors empreinte)\n\nAbrogé au 2027-01-01.')
    expect(content).toContain('## Interface proposée')
    expect(content).toContain('## Classement des alinéas')

    await writeFile(sheetFile, 'Analyse en cours\n')
    expect(run(['next'], { BDL_ROLE: 'analyst', BDL_TEST_CLAIM: JSON.stringify(analystClaim) }).code).toBe(0)
    expect(await readFile(sheetFile, 'utf8')).toBe('Analyse en cours\n')
  })

  test('checks analyst sheets via check-sheets.ts and typechecks emitted Catala blocks in the container', async () => {
    await writeFile(
      join(repo, 'bin', 'bun'),
      `#!/bin/bash
printf "%s\\n" "bun" "$@" >> "$BDL_TEST_REQUESTS"
emit_dir=
while (( $# )); do
  if [[ $1 == --emit-dir ]]; then emit_dir=$2; shift; fi
  shift
done
if [[ -n $emit_dir ]]; then
  printf '## Interface\\n' > "$emit_dir/LEGIARTI000000000042.catala_fr"
fi
`,
      { mode: 0o755 },
    )
    await writeFile(
      join(repo, 'bin', 'podman'),
      '#!/bin/bash\nprintf "%s\\n" "podman" "$@" >> "$BDL_TEST_REQUESTS"\n',
      { mode: 0o755 },
    )
    await mkdir(join(repo, 'corpus', 'analyses'), { recursive: true })
    await writeFile(
      join(repo, 'corpus', 'analyses', 'LEGIARTI000000000042.md'),
      '# Article 42\n\nSource, version du 2024-01-01.\n',
    )
    const result = run(['check', 'corpus/analyses/LEGIARTI000000000042.md'], { BDL_OFFLINE: '1' })
    expect(result.code).toBe(0)
    const commands = await requests()
    expect(commands).toContain('bun\nscripts/check-corpus-pr.ts\n')
    expect(commands).toContain(
      'bun\nscripts/check-sheets.ts\n--files\ncorpus/analyses/LEGIARTI000000000042.md\n--emit-dir\n',
    )
    expect(commands).toContain('--offline\n')
    expect(commands).toContain('clerk typecheck --color=never "$f"')
    expect(commands).toContain('./LEGIARTI000000000042.catala_fr\n')
  })

  test('tries a sheet interface: writes a template, runs it once filled, reads a sheet at a commit', async () => {
    const git = (...args: string[]) => {
      const r = Bun.spawnSync(['git', '-c', 'user.email=t@example.invalid', '-c', 'user.name=T', ...args], {
        cwd: repo,
      })
      if (r.exitCode !== 0) throw new Error(r.stderr.toString())
      return r.stdout.toString().trim()
    }
    await mkdir(join(repo, 'corpus', 'analyses'), { recursive: true })
    const real = join(import.meta.dir, '..', 'scripts', 'sheet-try.ts')
    // Le dépôt fictif n'a pas de scripts : le faux bun lance le vrai avec les mêmes arguments.
    await writeFile(
      join(repo, 'bin', 'bun'),
      `#!/bin/bash\nshift\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(real)} "$@"\n`,
      { mode: 0o755 },
    )
    await writeFile(
      join(repo, 'bin', 'podman'),
      `#!/bin/bash\n[[ "$*" == *" timeout -k 5s 300s clerk test "* ]] || exit 125
for arg; do [[ $arg != *:/work:ro ]] || cat "\${arg%:/work:ro}/essai.catala_fr" >> "$BDL_TEST_REQUESTS"; done
exit "\${BDL_TEST_TRIAL_STATUS:-0}"\n`,
      { mode: 0o755 },
    )
    const name = 'LEGIARTI000000000042'
    await writeFile(
      join(repo, 'corpus', 'analyses', `${name}.md`),
      "# Article 42\n\n## Interface proposée\n\n```catala\ndéclaration champ d'application T:\n  entrée a contenu entier\n  résultat b contenu entier\n```\n",
    )
    const first = run(['try', `analyses/${name}.md`])
    expect(first.code).toBe(0)
    expect(first.stdout).toContain('Modèle écrit')
    const trial = join(repo, '.bdl', 'essais', `${name}.catala_fr`)
    expect(run(['try', `analyses/${name}.md`]).stderr).toContain('à écrire')
    await writeFile(trial, (await readFile(trial, 'utf8')).replaceAll('??', '1'))
    const second = run(['try', `corpus/analyses/${name}.md`])
    expect(second.code).toBe(0)
    expect(second.stdout).toContain('[OK] Essai réussi')
    for (const [status, message] of [
      ['124', 'Délai'],
      ['137', 'Conteneur tué'],
      ['127', 'timeout ou clerk'],
    ] as const) {
      const failed = run(['try', `analyses/${name}.md`], { BDL_TEST_TRIAL_STATUS: status })
      expect(failed.code).not.toBe(0)
      expect(failed.stderr).toContain(message)
      expect(failed.stdout).not.toContain('Essai réussi')
    }
    expect(await requests()).toContain("déclaration champ d'application T:\n  entrée a contenu entier")

    git('add', 'corpus')
    git('commit', '--quiet', '-m', 'fiche')
    const commit = git('rev-parse', 'HEAD')
    await rm(join(repo, 'corpus', 'analyses', `${name}.md`))
    expect(run(['try', `${commit}:analyses/${name}.md`]).stdout).toContain(`${name}-${commit.slice(0, 8)}`)
    expect(run(['try', `${'0'.repeat(40)}:analyses/${name}.md`]).stderr).toContain('absent de ce clone')
    expect(run(['try', `${commit}:analyses/LEGIARTI000000000043.md`]).stderr).toContain('ne contient pas')
    for (const refused of [
      'analyses/../../secret.md',
      'cgi/article_42.catala_fr',
      `HEAD~1:analyses/${name}.md`,
    ])
      expect(run(['try', refused]).code).toBe(1)

    // Sans moteur de conteneurs, try échoue dès le premier appel sans créer de modèle inutile.
    await mkdir(join(repo, '.bdl'), { recursive: true })
    await writeFile(join(repo, '.bdl', 'config'), 'engine=none\n')
    await rm(join(repo, '.bdl', 'essais'), { recursive: true, force: true })
    const noEngine = run(['try', `${commit}:analyses/${name}.md`])
    expect(noEngine.code).toBe(1)
    expect(noEngine.stderr).toContain('sautez try')
    expect(await stat(join(repo, '.bdl', 'essais')).catch(() => null)).toBeNull()
  })

  test('checks oracle YAML against the lease public signature without reading blind_to', async () => {
    const oracleTask = 'oracle-LEGIARTI000006302200'
    const oraclePath = 'oracles/cgi/legiarti000006302200.yaml'
    const leases = join(repo, '.bdl', 'leases')
    await mkdir(leases, { recursive: true })
    await mkdir(join(repo, 'corpus', 'oracles', 'cgi'), { recursive: true })
    await mkdir(join(repo, 'packages', 'core', 'src'), { recursive: true })
    await mkdir(join(repo, 'scripts'))
    // Copie le vrai contrôle et son module dans le dépôt temporaire.
    for (const path of ['scripts/check-oracle-lease.ts', 'packages/core/src/oracles.ts'])
      await writeFile(join(repo, path), await readFile(join(import.meta.dir, '..', path), 'utf8'))
    await mkdir(join(repo, 'corpus', 'interfaces'), { recursive: true })
    await writeFile(
      join(repo, 'corpus', 'interfaces', 'TypesAccent.catala_fr'),
      [
        '> Module TypesAccent',
        '',
        '```catala-metadata',
        'déclaration énumération État:',
        '  -- Actif',
        '  -- Clos',
        '```',
      ].join('\n'),
    )
    const objective = [
      'Rédiger des cas d’oracle YAML. Interface publique :',
      '> Usage de TypesAccent en tant que TA',
      '',
      'déclaration structure RevenuItem:',
      '  donnée montant contenu argent',
      '  donnée source_française contenu booléen',
      "déclaration champ d'application AssietteTest:",
      '  entrée date_d_application contenu date',
      '  entrée etat_alias contenu TA.État',
      '  entrée etat_direct contenu TypesAccent.État',
      '  entrée revenus contenu liste de RevenuItem',
      '  résultat revenus_retenus contenu liste de RevenuItem',
    ].join('\n')
    await writeFile(
      join(leases, `${oracleTask}.json`),
      JSON.stringify({
        lease,
        origin,
        family: 'openai',
        model: 'gpt-6.2-sol',
        task: {
          id: oracleTask,
          role: 'oracle',
          interface: 'AssietteTest@v2',
          module: null,
          allowed_paths: [oraclePath],
          blind_to: ['cgi/inexistant.catala_fr'],
          context_pack: { objective },
          legal_units: [{ legiarti: 'LEGIARTI000006302200', text: legalText }],
        },
      }),
    )
    const validYaml = `- id: cgi-4a-test-001
  interface: AssietteTest@v2
  source:
    kind: bofip_example
    ref: "BOI-IR-DOMIC § 390"
    retrieved: "2026-12-02"
    legal_units: [LEGIARTI000006302200@1979-07-01]
  author: { handle: tester, role: oracle, family: openai }
  blind_to: ["cgi/inexistant.catala_fr"]
  inputs:
    date_d_application: "2024-12-31"
    etat_alias: Actif
    etat_direct: Clos
    revenus:
      - { montant: "7 500 €", source_française: true }
  expected:
    revenus_retenus:
      - { montant: "7 500 €", source_française: true }
`
    await writeFile(join(repo, 'corpus', oraclePath), validYaml)
    const ok = run(['check', oracleTask])
    expect(ok.code).toBe(0)
    expect(ok.stdout).toContain('Schéma d’oracles valide')

    // Une mauvaise version d'interface (v1 au lieu de v2) est refusée contre le bail.
    await writeFile(join(repo, 'corpus', oraclePath), validYaml.replace('AssietteTest@v2', 'AssietteTest@v1'))
    const badVersion = run(['check', oracleTask])
    expect(badVersion.code).toBe(1)
    expect(badVersion.stderr).toContain('[N3 ORACLE INTERFACE]')

    // Un module déclaré incompatible avec le bail (ici `module: null`) est refusé localement.
    await writeFile(
      join(repo, 'corpus', oraclePath),
      validYaml.replace('interface: AssietteTest@v2', 'interface: AssietteTest@v2\n  module: AutreModule'),
    )
    const badModule = run(['check', oracleTask])
    expect(badModule.code).toBe(1)
    expect(badModule.stderr).toContain('[N3 ORACLE MODULE]')

    // Un lien symbolique dans `corpus/interfaces/` vers un fichier `blind_to` est ignoré.
    await mkdir(join(repo, 'corpus', 'cgi'), { recursive: true })
    await writeFile(
      join(repo, 'corpus', 'cgi', 'inexistant.catala_fr'),
      [
        '> Module SecretBlind',
        '',
        '```catala-metadata',
        'déclaration structure SecretItem:',
        '  donnée x contenu entier',
        '```',
      ].join('\n'),
    )
    await symlink(
      join(repo, 'corpus', 'cgi', 'inexistant.catala_fr'),
      join(repo, 'corpus', 'interfaces', 'SecretBlind.catala_fr'),
    )
    const objectiveWithSecret = objective.replace(
      'entrée etat_direct contenu TypesAccent.État',
      'entrée etat_direct contenu TypesAccent.État\n  entrée secret contenu SecretBlind.SecretItem',
    )
    await writeFile(
      join(leases, `${oracleTask}.json`),
      JSON.stringify({
        lease,
        origin,
        family: 'openai',
        model: 'gpt-6.2-sol',
        task: {
          id: oracleTask,
          role: 'oracle',
          interface: 'AssietteTest@v2',
          module: null,
          allowed_paths: [oraclePath],
          blind_to: ['cgi/inexistant.catala_fr'],
          context_pack: { objective: objectiveWithSecret },
          legal_units: [{ legiarti: 'LEGIARTI000006302200', text: legalText }],
        },
      }),
    )
    await writeFile(
      join(repo, 'corpus', oraclePath),
      validYaml.replace('etat_direct: Clos', 'etat_direct: Clos\n    secret: { x: 1 }'),
    )
    const symlinkBlocked = run(['check', oracleTask])
    expect(symlinkBlocked.code).toBe(1)
    expect(symlinkBlocked.stderr).toContain('[N3 ORACLE TYPE]')

    // Restaure le bail nominal et vérifie qu'un champ erroné est détecté sans ouvrir blind_to.
    await writeFile(
      join(leases, `${oracleTask}.json`),
      JSON.stringify({
        lease,
        origin,
        family: 'openai',
        model: 'gpt-6.2-sol',
        task: {
          id: oracleTask,
          role: 'oracle',
          interface: 'AssietteTest@v2',
          module: null,
          allowed_paths: [oraclePath],
          blind_to: ['cgi/inexistant.catala_fr'],
          context_pack: { objective },
          legal_units: [{ legiarti: 'LEGIARTI000006302200', text: legalText }],
        },
      }),
    )
    await writeFile(
      join(repo, 'corpus', oraclePath),
      validYaml.replace('source_française: true', 'source_fr: true'),
    )
    const bad = run(['check', oracleTask])
    expect(bad.code).toBe(1)
    expect(bad.stderr).toContain('[N3 ORACLE TYPE]')
  })
})

describe('tools/bdl.sh : préparer une machine', () => {
  const published = 'ghcr.io/theonaciri/bugdeloi-catala:1.3.2'
  const settings = () => readFile(join(repo, '.bdl', 'config'), 'utf8')
  const git = (...args: string[]) => {
    const r = Bun.spawnSync(['git', ...args], { cwd: repo })
    if (r.exitCode !== 0) throw new Error(r.stderr.toString())
    return r.stdout.toString().trim()
  }
  const mock = (name: string, body: string) =>
    writeFile(join(repo, 'bin', name), `#!/usr/bin/env bash\n${body}`, { mode: 0o755 })
  let remote: string

  /**
   * Fausse machine. `BDL_TEST_PULL` liste les images que le registre sert à cette architecture ; `BDL_TEST_EMULATED`
   * vaut 1 si une image x86_64 s'exécute aussi ici. Une image ne tourne qu'après « pull » ou « build ».
   */
  beforeEach(async () => {
    remote = await mkdtemp(join(tmpdir(), 'bdl-setup-'))
    const url = 'https://github.com/theonaciri/bugdeloi.git'
    Bun.spawnSync(['git', 'init', '--quiet', '--bare', '-b', 'main', remote])
    git('config', `url.${remote}.insteadOf`, url)
    git('config', 'commit.gpgsign', 'false')
    git('remote', 'add', 'origin', url)
    git(
      '-c',
      'user.name=T',
      '-c',
      'user.email=t@example.invalid',
      'commit',
      '--quiet',
      '--allow-empty',
      '-m',
      'base',
    )
    git('branch', '-M', 'main')
    git('push', '--quiet', 'origin', 'main')
    await mock('uname', '[[ $1 == -m ]] && printf "%s\\n" "${BDL_TEST_ARCH:-x86_64}" || printf "Linux\\n"\n')
    await mock('bun', 'exit 0\n')
    const engine = `name=\${0##*/}
printf '%s %s\\n' "$name" "$*" >> "$BDL_TEST_REQUESTS"
here=$BDL_TEST_REQUESTS.images
last=
for arg; do last=$arg; done
case $1 in
  info) [[ $name == "\${BDL_TEST_ENGINE:-podman}" ]] ;;
  pull)
    if [[ $2 == --platform ]]; then [[ \${BDL_TEST_EMULATED:-0} == 1 ]] || exit 0; printf '%s\\n' "$last" >> "$here"; exit 0; fi
    grep -qxF -- "$last" <<<"\${BDL_TEST_PULL:-}" || exit 1
    printf '%s\\n' "$last" >> "$here" ;;
  build) [[ -z \${BDL_TEST_NO_BUILD:-} && "$2 $3 $4" == '-f infra/catala/Containerfile -t' ]] && printf '%s\\n' "$5" >> "$here" ;;
  run) grep -qsxF -- "\${@: -3:1}" "$here" ;;
esac
`
    for (const name of ['podman', 'docker']) await mock(name, engine)
    await mock(
      'gh',
      `printf 'gh %s\\n' "$*" >> "$BDL_TEST_REQUESTS"
case "$1 $2" in
  'auth status') exit "\${BDL_TEST_GH_DOWN:-0}" ;;
  'api user') [[ $* == *.id* ]] && printf '42 camille\\n' || printf 'camille\\n' ;;
  'api repos/theonaciri/bugdeloi') printf '%s\\n' "\${BDL_TEST_PUSH:-true}" ;;
  'repo fork') git remote rename origin upstream && git remote add origin https://github.com/camille/bugdeloi.git ;;
esac
`,
    )
  })
  afterEach(() => rm(remote, { recursive: true, force: true }))

  // Réglages Git de l'utilisateur ignorés : le test vérifie ce que setup ajoute sur une machine neuve.
  const fresh = {
    BDL_ORIGIN: undefined,
    BDL_FAMILY: undefined,
    BDL_MODEL: undefined,
    BDL_HANDLE: undefined,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_SYSTEM: '/dev/null',
    BDL_TEST_PULL: published,
  }
  const declared = ['setup', '--family', 'mistral', '--model', 'devstral-3']

  test('remembers the declared model for every later shell, and the environment still wins', async () => {
    // La lecture passe par le dépôt local ; l'adresse de poussée, sans « .git », reste celle de GitHub.
    git('config', 'remote.origin.pushurl', 'https://github.com/theonaciri/bugdeloi')
    const result = run([...declared, '--local-catala'], fresh)
    expect(result.stderr).toBe('')
    expect(result.code).toBe(0)
    expect(result.stdout).toContain(`Contrôles Catala : podman, image ${published}.`)
    expect((await stat(join(repo, '.bdl', 'config'))).mode & 0o777).toBe(0o600)
    // Un lien posé à l'ancien nom temporaire n'est jamais suivi, et rien ne reste à côté des réglages.
    await writeFile(join(repo, 'precieux'), 'intact\n')
    await symlink(join(repo, 'precieux'), join(repo, '.bdl', 'config.tmp'))
    expect(run(declared, fresh).code).toBe(0)
    expect(await readFile(join(repo, 'precieux'), 'utf8')).toBe('intact\n')
    expect((await readdir(join(repo, '.bdl'))).sort()).toEqual(['config', 'config.tmp'])
    expect(git('config', '--local', 'user.email')).toBe('42+camille@users.noreply.github.com')
    expect(git('config', '--local', 'credential.https://github.com.helper')).toBe('!gh auth git-credential')
    // Nouveau shell, sans aucune variable BDL_*.
    expect(run(['next'], fresh).code).toBe(0)
    expect(JSON.parse(await readFile(savedLease(), 'utf8'))).toMatchObject({
      origin: 'https://bugdeloi.theonaciri.fr',
      family: 'mistral',
      model: 'devstral-3',
    })
    expect(run(['next'], { ...fresh, BDL_FAMILY: 'qwen' }).code).toBe(0)
    expect(JSON.parse(await readFile(savedLease(), 'utf8')).family).toBe('qwen')
  })

  test('never passes a container option taken from the settings file', async () => {
    expect(run([...declared, '--local-catala'], fresh).code).toBe(0)
    await writeFile(
      join(repo, '.bdl', 'config'),
      (await settings()).replace(/^image=.*$/m, 'image=--privileged'),
    )
    await mkdir(join(repo, 'corpus', 'cgi'), { recursive: true })
    await writeFile(skeleton(), 'fictif\n')
    await rm(join(repo, 'requests'))
    run(['check', allowedPath], fresh)
    expect(await requests()).toContain(`podman run`)
    expect(await requests()).toContain(`${published} clerk test`)
    expect(await requests()).not.toContain('--privileged')
  })

  test('restarts an old Bash without leaking the batch token to a child process', async () => {
    const source = await readFile(script, 'utf8')
    const seen = join(repo, 'bash-seen')
    // Bash 3.2 simulé : la condition de version est forcée, et le « Bash récent » note le jeton reçu par chaque appel.
    const newer = join(repo, 'bin', 'bash-recent')
    await writeFile(newer, `#!/bin/sh\nprintf '%s %s\\n' "$1" "\${BDL_LEASE_TOKEN:-aucun}" >> '${seen}'\n`, {
      mode: 0o755,
    })
    const old = join(repo, 'bdl-ancien.sh')
    const patched = source
      .replace('if ((BASH_VERSINFO[0] * 100 + BASH_VERSINFO[1] < 404)); then', 'if true; then')
      .replace(/for newer in .*; do/, `for newer in '${newer}'; do`)
    expect(patched).not.toBe(source)
    await writeFile(old, patched, { mode: 0o755 })
    Bun.spawnSync([old, 'doc'], { cwd: repo, env: { ...process.env, BDL_LEASE_TOKEN: lease } })
    // Sondage de version sans jeton ; seul le script relancé, dans le même processus, le reprend.
    expect(await readFile(seen, 'utf8')).toBe(`-c aucun\n${old} ${lease}\n`)
  })

  test('refuses to guess a family or a model', async () => {
    expect(run(['setup', '--family', 'openai', '--model', 'MODELE'], fresh).stderr).toContain('--model')
    expect(run(['setup'], fresh).stderr).toContain('--family <famille>')
    expect(run(['setup', '--family', 'grok', '--model', 'x'], fresh).stderr).toContain('local-autre')
    expect(run(['setup', '--family', 'google'], fresh).stderr).toContain('--model')
    expect(run(['next'], fresh).stderr).toContain('tools/bdl.sh setup')
    expect(await requests()).not.toContain('translate')
  })

  test('names every missing tool at once and leaves the login to the owner', async () => {
    expect(run(declared, { ...fresh, BDL_TEST_GH_DOWN: '1' }).stderr).toContain('gh auth login')
    const tools = join(repo, 'minimal')
    await mkdir(tools)
    for (const name of ['bash', 'git', 'realpath', 'env', 'cat'])
      await symlink(Bun.which(name) ?? '', join(tools, name))
    const result = run(declared, { ...fresh, PATH: tools })
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('Outils manquants : gh curl jq bun.')
    expect(result.stderr).toContain('https://bun.sh/install')
  })

  test('builds the ARM image once, and keeps emulation as a last resort', async () => {
    const arm = { ...fresh, BDL_TEST_ARCH: 'arm64' }
    const local = [...declared, '--local-catala']
    expect(run(local, arm).code).toBe(0)
    expect(await settings()).toContain('\nimage=localhost/bugdeloi-catala:1.3.2\n')
    await rm(join(repo, 'requests'))
    expect(run(local, arm).code).toBe(0)
    expect(await requests()).not.toMatch(/podman (pull|build)/)
    // Docker exige le nom du Containerfile : mêmes arguments pour les deux moteurs.
    await rm(join(repo, 'requests.images'))
    expect(run(local, { ...arm, BDL_TEST_ENGINE: 'docker' }).stdout).toContain('Contrôles Catala : docker')
    expect(await settings()).toContain('\nengine=docker\nimage=localhost/bugdeloi-catala:1.3.2\n')
    await rm(join(repo, 'requests.images'))
    expect(run(local, { ...arm, BDL_TEST_NO_BUILD: '1', BDL_TEST_EMULATED: '1' }).code).toBe(0)
    expect(await settings()).toContain(`\nimage=${published}\n`)
    // Sans émulation, l'image x86_64 se télécharge mais ne s'exécute pas : elle n'est jamais retenue.
    await rm(join(repo, 'requests.images'))
    const failed = run(local, { ...arm, BDL_TEST_NO_BUILD: '1' })
    expect(failed.code).toBe(1)
    expect(failed.stderr).toContain('L’image Catala n’a pas pu être préparée')
  })

  test('downloads no image unless asked, and reuses the one already there', async () => {
    const result = run(declared, fresh)
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('setup --local-catala')
    expect(await requests()).not.toMatch(/podman (pull|build)/)
    expect(await settings()).toContain('\nengine=none\n')
    expect(run([...declared, '--local-catala'], fresh).code).toBe(0)
    await rm(join(repo, 'requests'))
    expect(run(declared, fresh).stdout).toContain(`Contrôles Catala : podman, image ${published}.`)
    expect(await requests()).not.toMatch(/podman (pull|build)/)
    const missing = run([...declared, '--local-catala'], { ...fresh, BDL_TEST_ENGINE: 'aucun' })
    expect(missing.code).toBe(1)
    expect(missing.stderr).toContain('--local-catala demande Podman ou Docker')
  })

  test('setup starts from the latest main, installs once, and leaves unfinished work alone', async () => {
    const commit = (message: string) =>
      git('-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '--quiet', '-m', message)
    await mock('bun', 'printf "bun %s\\n" "$*" >> "$BDL_TEST_REQUESTS"; mkdir -p node_modules\n')
    await writeFile(join(repo, 'bun.lock'), 'un\n')
    git('add', 'bun.lock')
    commit('verrou')
    git('push', '--quiet', 'origin', 'HEAD:main')
    const latest = git('rev-parse', 'HEAD')
    git('reset', '--quiet', '--hard', 'HEAD^')
    const result = run(declared, fresh)
    expect(result.stdout).toContain('À jour : origin/main')
    expect(git('rev-parse', 'HEAD')).toBe(latest)
    expect(run(['sync'], fresh).code).toBe(0)
    expect((await requests()).match(/bun install/g)).toHaveLength(1)
    git('switch', '--quiet', '-c', 'corpus/en-cours')
    expect(run(declared, fresh).stdout).toContain('Travail en cours conservé')
    expect(git('symbolic-ref', '--short', 'HEAD')).toBe('corpus/en-cours')
    git('switch', '--quiet', 'main')
    git('reset', '--quiet', '--hard', latest)
    await writeFile(join(repo, 'bun.lock'), 'modifié\n')
    expect(run(declared, fresh).stdout).toContain('Travail en cours conservé')
    expect(await readFile(join(repo, 'bun.lock'), 'utf8')).toBe('modifié\n')
    expect((await requests()).match(/bun install/g)).toHaveLength(2)
  })

  test('works without a container, with analyses by default and translations on request', async () => {
    const bare = { ...fresh, BDL_TEST_ENGINE: 'aucun' }
    const result = run(declared, bare)
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('la CI compile le Catala après le dépôt')
    expect(await settings()).toContain('\nengine=none\n')
    await rm(join(repo, 'requests'))
    run(['next'], bare)
    expect(await requests()).toContain('analyst')
    expect(await requests()).not.toContain('translate')
    await rm(join(repo, 'requests'))
    run(['next'], { ...bare, BDL_ROLE: 'translate' })
    expect(await requests()).toContain('translate')
  })

  test('creates the owner’s fork only without write access', async () => {
    expect(run(declared, fresh).code).toBe(0)
    expect(await requests()).not.toContain('gh repo fork')
    const result = run(declared, { ...fresh, BDL_TEST_PUSH: 'false' })
    expect(result.code).toBe(0)
    expect(git('config', 'remote.origin.url')).toBe('https://github.com/camille/bugdeloi.git')
    expect(git('config', 'remote.upstream.url')).toBe('https://github.com/theonaciri/bugdeloi.git')
    await rm(join(repo, 'requests'))
    expect(run(declared, { ...fresh, BDL_TEST_PUSH: 'false' }).code).toBe(0)
    expect(await requests()).not.toContain('gh repo fork')
  })

  test('declares the main repository when the clone comes from a fork', () => {
    git('remote', 'set-url', 'origin', 'https://github.com/camille/bugdeloi.git')
    expect(run(declared, fresh).code).toBe(0)
    expect(git('config', 'remote.upstream.url')).toBe('https://github.com/theonaciri/bugdeloi.git')
  })

  test('syncs to the main branch without touching unfinished work', async () => {
    await writeFile(join(repo, 'suivi'), 'a\n')
    git('add', 'suivi')
    git('-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '--quiet', '-m', 'suite')
    git('push', '--quiet', 'origin', 'HEAD:main')
    git('switch', '--quiet', '-c', 'ancienne', 'HEAD^')
    await writeFile(join(repo, 'brouillon'), 'en cours\n')
    expect(run(['sync']).stdout).toContain('À jour : origin/main')
    expect(git('rev-parse', 'HEAD')).toBe(git('rev-parse', 'origin/main'))
    expect(await readFile(join(repo, 'brouillon'), 'utf8')).toBe('en cours\n')
    await writeFile(join(repo, 'suivi'), 'modifié\n')
    expect(run(['sync']).code).toBe(1)
    expect(await readFile(join(repo, 'suivi'), 'utf8')).toBe('modifié\n')
  })

  test('ignores a settings file that is not one, and never executes it', async () => {
    await mkdir(join(repo, '.bdl'))
    await writeFile(join(repo, '.bdl', 'config'), 'family=$(touch piege)\nPATH=/nulle-part\n`touch piege`\n')
    expect(run(['next'], fresh).stderr).toContain('Famille de modèle non déclarée ou invalide')
    expect(await readdir(repo)).not.toContain('piege')
  })

  test('prints the guide of every role named by the desk and in join.txt', () => {
    for (const [topic, title] of [
      ['translate', '# Traduire un article'],
      ['analyst', '# Analyser un article'],
      ['oracle', '# Écrire des cas d'],
      ['redteam', '# Éprouver un article'],
      ['pr', '# Relire, déposer et suivre une PR'],
      ['review', "# Relire le travail d'un autre"],
    ] as const) {
      expect(run(['guide', topic]).stdout).toStartWith(title)
    }
    expect(run(['guide']).code).toBe(1)
    expect(run(['guide', '../secret']).code).toBe(1)
  })
})
