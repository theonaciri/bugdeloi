import { afterEach, beforeEach, expect, setDefaultTimeout, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { normalizeLegalText, sha256Hex } from '../packages/core/src/legi.ts'
import { type Context, main, todoNotes } from './bdl.ts'

// Chaque cas lance une dizaine de commandes Git.
setDefaultTimeout(30_000)

const id = 'analyst-LEGIARTI000000000001'
const token = '00000000-0000-4000-8000-000000000001'
const sheet = 'corpus/analyses/LEGIARTI000000000001.md'
const unit = {
  legiarti: 'LEGIARTI000000000001',
  text: 'Texte fictif.\n\nSecond alinéa.\n',
  text_sha256: 'a'.repeat(64),
  date_debut: '2024-01-01',
  date_fin: '2999-01-01',
}
const pull = 'https://github.com/theonaciri/bugdeloi/pull/1'

let root: string
let remote: string
let server: ReturnType<typeof Bun.serve>
let requests: string[]
let answers: Record<string, () => Response>
let ghCalls: { args: string[]; input?: string }[]
let gh: (args: string[]) => string | null
let scripts: string[][]
let scriptCode: number
let out: string[]
let errors: string[]

const inOneHour = () => new Date(Date.now() + 3_600_000).toISOString()
const claim = (task: Record<string, unknown> = {}) => ({
  lease: token,
  expires_at: inOneHour(),
  task: {
    id,
    role: 'analyst',
    allowed_paths: ['analyses/LEGIARTI000000000001.md'],
    blind_to: [],
    legal_units: [unit],
    context_pack: { article_number: '42', code_title: 'Code fictif', section_path: ['Livre I', 'Titre I. '] },
    ...task,
  },
})

function git(...args: string[]) {
  const result = Bun.spawnSync(['git', ...args], { cwd: root })
  if (result.exitCode !== 0) throw new Error(result.stderr.toString())
  return result.stdout.toString().trim()
}
function write(path: string, text: string) {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), text)
}
const read = (path: string) => readFileSync(join(root, path), 'utf8')
const leaseExists = (task = id) => existsSync(join(root, '.bdl', 'leases', `${task}.json`))

async function run(...args: string[]) {
  out = []
  errors = []
  const ctx: Context = {
    cwd: root,
    env: {
      BDL_ORIGIN: `http://127.0.0.1:${server.port}`,
      BDL_FAMILY: 'mistral',
      BDL_MODEL: 'devstral-3',
      BDL_HANDLE: 'camille',
    },
    gh: (ghArgs, _cwd, input) => {
      ghCalls.push({ args: ghArgs, input })
      const answer = gh(ghArgs)
      return { code: answer === null ? 1 : 0, stdout: answer ?? '', stderr: '' }
    },
    script: (scriptArgs) => {
      scripts.push(scriptArgs)
      return scriptCode
    },
    log: (text) => out.push(text),
    warn: (text) => errors.push(text),
    sleep: async () => {},
  }
  return main(args, ctx)
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'bdl-ts-'))
  remote = mkdtempSync(join(tmpdir(), 'bdl-ts-remote-'))
  const url = 'https://github.com/theonaciri/bugdeloi.git'
  Bun.spawnSync(['git', 'init', '--quiet', '--bare', '-b', 'main', remote])
  Bun.spawnSync(['git', 'init', '--quiet', '-b', 'main', root])
  git('config', `url.${remote.replaceAll('\\', '/')}.insteadOf`, url)
  git('config', 'user.name', 'Test')
  git('config', 'user.email', 'test@example.invalid')
  git('config', 'commit.gpgsign', 'false')
  git('remote', 'add', 'origin', url)
  write('.gitignore', '.bdl/\nnode_modules/\n')
  write('bun.lock', 'un\n')
  git('add', '.')
  git('commit', '--quiet', '-m', 'base')
  git('push', '--quiet', 'origin', 'main')
  requests = []
  answers = {}
  ghCalls = []
  gh = (args) => (args.includes('POST') ? pull : args.includes('.permissions.push') ? 'true' : '')
  scripts = []
  scriptCode = 0
  server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request) {
      const path = new URL(request.url)
      requests.push(`${request.method} ${path.pathname}${path.search} ${request.headers.get('origin') ?? ''}`)
      const action = path.pathname.replace('/desk/', '')
      const fallback: Record<string, () => Response> = {
        next: () => Response.json({ tasks: [claim()] }),
        beat: () => Response.json({ expires_at: inOneHour() }),
        release: () => new Response(null, { status: 204 }),
      }
      return (answers[action] ?? fallback[action])?.() ?? new Response(null, { status: 404 })
    },
  })
})
afterEach(async () => {
  await server.stop(true)
  for (const path of [root, remote]) rmSync(path, { recursive: true, force: true })
})

test.each([false, true])(
  'contrôle le squelette de next en conservant son commentaire (calculable : %s)',
  async (calculable) => {
    answers.next = () =>
      Response.json(
        claim({ legal_units: [{ ...unit, text_sha256: sha256Hex(normalizeLegalText(unit.text)) }] }),
      )
    expect(await run('next')).toBe(0)

    const draft = read(sheet)
    expect(draft).toContain('<!-- NE MODIFIE PAS')
    const interfaceText = [
      '',
      '`CalculRéel@v1`',
      '',
      '```catala',
      "déclaration champ d'application CalculRéel:",
      '  entrée date_d_application contenu date',
      '  résultat montant contenu argent',
      '```',
      '',
    ].join('\n')
    const contents = draft.replace(
      '## Classement des alinéas',
      `${calculable ? interfaceText : ''}\n## Classement des alinéas\n\n${calculable ? 'Calculable : montant.' : 'Hors périmètre : article déclaratif.'}`,
    )

    const check = (content: string) => {
      write(sheet, content)
      return Bun.spawnSync(
        [
          process.execPath,
          join(import.meta.dir, '../scripts/check-sheets.ts'),
          '--files',
          sheet,
          '--offline',
        ],
        { cwd: root },
      )
    }
    const valid = check(contents)
    expect(valid.stderr.toString()).toContain('[OK] 1 fiche')
    expect(valid.exitCode).toBe(0)

    if (calculable) {
      const mismatch = check(contents.replace('`CalculRéel@v1`', '`AutreNom@v1`'))
      expect(mismatch.exitCode).toBe(1)
      expect(mismatch.stderr.toString()).toContain('ne correspond pas au champ')
    }
  },
)

test('mène une tâche de la réservation à la PR', async () => {
  expect(await run('next')).toBe(0)
  expect(requests[0]).toContain('role=analyst')
  const printed = out.join('\n')
  expect(printed).toContain(`${id} (rôle analyst) → ${sheet}`)
  expect(printed).not.toContain(token)
  expect(read(sheet)).toBe(`# Article 42 (Code fictif)

Source [LEGI LEGIARTI000000000001](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000000000001), version applicable du 2024-01-01 (sans date de fin connue).

Hiérarchie LEGI : Livre I > Titre I.

Empreinte normalisée SHA-256 \`${'a'.repeat(64)}\`.

> Texte fictif.
>
> Second alinéa.

## Interface proposée

<!-- NE MODIFIE PAS l'en-tête ni le texte cité en \`>\` ci-dessus (empreinte SHA-256). À compléter : nom d'interface versionné (identique au champ d'application), entrées/sorties typées et bloc Catala (déclaration uniquement : pas d'assertion, pas de \`:\` devant \`contenu\`, variables en minuscule, types/variantes en Majuscule sans \`°\`, 3 variantes pour tout fait daté qui peut manquer, préconditions/\`Inconnu\` vérifiés en premier). Laisser vide sans bloc catala si entièrement hors périmètre. -->

## Classement des alinéas

<!-- À compléter : classer chaque alinéa (calculable, entrée d’appréciation ou hors périmètre), lister les renvois et trancher les ambiguïtés éventuelles. -->
`)

  expect(await run('task', id)).toBe(0)
  expect(out.join('')).toContain('Second alinéa')
  expect(out.join('')).not.toContain(token)

  expect(await run('check', id)).toBe(0)
  expect(scripts).toEqual([
    ['scripts/check-corpus-pr.ts', '--local-cache'],
    ['scripts/check-sheets.ts', '--files', sheet],
  ])

  write('hors-sujet.txt', 'jamais déposé\n')
  write('.bdl/retour.md', 'rien à signaler\n')
  expect(await run('submit', id)).toBe(0)
  expect(out).toContain(`PR ouverte : ${pull}`)
  expect(git('diff', '--name-only', 'HEAD^', 'HEAD')).toBe(sheet)
  expect(git('ls-remote', 'origin', `corpus/${id}`)).toContain(git('rev-parse', 'HEAD'))
  expect(git('log', '-1', '--format=%B')).toBe(
    `Analyser l’article 42 (${id})\n\nBugDeLoi-Task: ${id}\nBugDeLoi-Role: analyst\nBugDeLoi-Family: mistral\nBugDeLoi-Model: devstral-3`,
  )
  const created = JSON.parse(ghCalls.at(-1)?.input ?? '{}')
  expect(created).toMatchObject({ head: `theonaciri:corpus/${id}`, base: 'main' })
  expect(created.body).toContain('"check_attempts":1')
  expect(created.body).toContain('rien à signaler')
  expect(created.body).not.toContain(token)
  expect(requests.at(-1)).toBe(
    `POST /desk/release?lease=${token}&reason=submitted http://127.0.0.1:${server.port}`,
  )
  expect(leaseExists()).toBe(false)
  expect(existsSync(join(root, '.bdl', 'retour.md'))).toBe(false)
})

test('propose une traduction quand il n’y a plus d’analyse, et réessaie après un quota', async () => {
  let calls = 0
  answers.next = () => {
    calls++
    if (calls === 1) return new Response(null, { status: 429, headers: { 'retry-after': '5' } })
    return calls === 2
      ? new Response(null, { status: 204 })
      : Response.json(
          claim({ id: 'translate-x', role: 'translate', allowed_paths: ['cgi/article_42.catala_fr'] }),
        )
  }
  expect(await run('next')).toBe(0)
  expect(errors.join()).toContain('dans 5 s')
  expect(read('corpus/cgi/article_42.catala_fr')).toBe(`#### Article 42|LEGIARTI000000000001\n\n${unit.text}`)
  answers.next = () => new Response(null, { status: 204 })
  expect(await run('next', '--role', 'oracle')).toBe(0)
  expect(requests.at(-1)).toContain('role=oracle')
  expect(out).toEqual(['Aucune tâche disponible.'])
})

test('refuse un chemin hors du corpus et garde un fichier déjà écrit', async () => {
  for (const path of ['../dehors.md', '.git/config', 'corpus/']) {
    answers.next = () => Response.json(claim({ allowed_paths: [path] }))
    expect(await run('next')).toBe(1)
  }
  expect(existsSync(join(root, '..', 'dehors.md'))).toBe(false)
  delete answers.next
  write(sheet, 'mon travail\n')
  expect(await run('next')).toBe(0)
  expect(read(sheet)).toBe('mon travail\n')
})

test('contrôle un oracle contre son seul bail, et refuse ailleurs un fichier à garder aveugle', async () => {
  const path = 'oracles/cgi/legiarti000000000001.yaml'
  const blind = { blind_to: ['cgi/article_42.catala_fr'], interface: 'Fictif@v1' }
  answers.next = () =>
    Response.json(claim({ ...blind, id: 'oracle-x', role: 'oracle', allowed_paths: [path] }))
  expect(await run('next', '--role', 'oracle')).toBe(0)
  const [first] = Bun.YAML.parse(read(`corpus/${path}`)) as Record<string, unknown>[]
  expect(first).toMatchObject({ interface: 'Fictif@v1', blind_to: blind.blind_to })
  expect(await run('check', 'oracle-x')).toBe(0)
  expect(scripts).toEqual([['scripts/check-oracle-lease.ts', `corpus/${path}`, '.bdl/leases/oracle-x.json']])
  answers.next = () => Response.json(claim(blind))
  expect(await run('next')).toBe(0)
  expect(await run('check', id)).toBe(1)
  expect(errors.join()).toContain('aveugles')
  expect(scripts).toHaveLength(1)
})

test('une tâche reprise par le guichet arrête la commande et retire le bail', async () => {
  await run('next')
  answers.beat = () => new Response(null, { status: 410 })
  expect(await run('submit', id)).toBe(1)
  expect(errors.join()).toContain('STOPPED')
  expect(leaseExists()).toBe(false)
  expect(scripts).toEqual([])
  expect(git('branch', '--list', 'corpus/*')).toBe('')
})

test('ne publie ni un bail presque expiré, ni un contrôle refusé, ni un dépôt sans changement', async () => {
  write(sheet, 'déjà intégré\n')
  git('add', sheet)
  git('commit', '--quiet', '-m', 'fiche')
  git('push', '--quiet', 'origin', 'main')
  await run('next')
  expect(await run('submit', id)).toBe(1)
  expect(errors.join()).toContain('Aucun changement')
  write(sheet, 'nouveau\n')
  scriptCode = 1
  expect(await run('submit', id)).toBe(1)
  expect(errors.join()).toContain('Contrôle refusé')
  scriptCode = 0
  answers.beat = () => Response.json({ expires_at: new Date(Date.now() + 120_000).toISOString() })
  expect(await run('submit', id)).toBe(1)
  expect(errors.join()).toContain('rien n’est envoyé')
  expect(git('branch', '--show-current')).toBe('main')
  expect(ghCalls.some(({ args }) => args.includes('POST'))).toBe(false)
  expect(leaseExists()).toBe(true)
})

test('submit relancé reprend le même commit et la PR déjà ouverte', async () => {
  await run('next')
  gh = () => null
  expect(await run('submit', id)).toBe(1)
  expect(errors.join()).toContain(`relancez submit ${id}`)
  expect(leaseExists()).toBe(true)
  const commit = git('rev-parse', 'HEAD')

  gh = () => `closed false ${pull}`
  expect(await run('submit', id)).toBe(1)
  expect(errors.join()).toContain('fermée sans fusion')

  gh = (args) => (args.includes('POST') ? null : `open false ${pull}`)
  expect(await run('submit', id)).toBe(0)
  expect(git('rev-parse', 'HEAD')).toBe(commit)
  expect(out).toContain(`PR ouverte : ${pull}`)
  expect(leaseExists()).toBe(false)
})

test('depuis un fork, la PR vise le dépôt d’origine', async () => {
  const fork = mkdtempSync(join(tmpdir(), 'bdl-ts-fork-'))
  try {
    Bun.spawnSync(['git', 'init', '--quiet', '--bare', fork])
    git('remote', 'rename', 'origin', 'upstream')
    git('remote', 'add', 'origin', 'https://github.com/camille/bugdeloi.git')
    git('config', `url.${fork.replaceAll('\\', '/')}.insteadOf`, 'https://github.com/camille/bugdeloi.git')
    await run('next')
    expect(await run('submit', id)).toBe(0)
    const created = ghCalls.at(-1)
    expect(created?.args).toContain('repos/theonaciri/bugdeloi/pulls')
    expect(JSON.parse(created?.input ?? '{}')).toMatchObject({ head: `camille:corpus/${id}` })
    expect(JSON.parse(created?.input ?? '{}').body).toEndWith('Relecture externe du corpus')
  } finally {
    rmSync(fork, { recursive: true, force: true })
  }
})

test('setup part du dernier commit, garde les réglages et ne touche pas au travail en cours', async () => {
  write('suite.txt', 'suite\n')
  git('add', '.')
  git('commit', '--quiet', '-m', 'suite')
  git('push', '--quiet', 'origin', 'main')
  const latest = git('rev-parse', 'HEAD')
  git('reset', '--quiet', '--hard', 'HEAD^')
  write('.bdl/config', 'engine=podman\nimage=localhost/essai\nPATH=/nulle-part\n')
  mkdirSync(join(root, 'node_modules'))

  expect(await run('setup', '--family', 'google', '--model', 'gemini')).toBe(0)
  expect(git('rev-parse', 'HEAD')).toBe(latest)
  expect(read('.bdl/config')).toBe(
    `origin=http://127.0.0.1:${server.port}\nfamily=google\nmodel=gemini\nengine=podman\nimage=localhost/essai\n`,
  )
  expect(await run('sync')).toBe(0)
  expect(scripts).toEqual([['install', '--frozen-lockfile']])

  git('switch', '--quiet', '-c', 'corpus/en-cours')
  expect(await run('setup')).toBe(0)
  expect(git('branch', '--show-current')).toBe('corpus/en-cours')
  write('suite.txt', 'modifié\n')
  expect(await run('sync')).toBe(1)
  expect(read('suite.txt')).toBe('modifié\n')

  expect(await run('setup', '--family', 'grok')).toBe(1)
  expect(errors.join()).toContain('local-autre')
  gh = () => null
  expect(await run('setup')).toBe(1)
  expect(errors.join()).toContain('gh auth login')
})

test('setup crée un fork seulement sans droit d’écriture', async () => {
  gh = (args) => {
    if (args[0] === 'repo') {
      git('remote', 'rename', 'origin', 'upstream')
      git('remote', 'add', 'origin', 'https://github.com/camille/bugdeloi.git')
    }
    return args.includes('.permissions.push') ? 'false' : ''
  }
  expect(await run('setup')).toBe(0)
  expect(await run('setup')).toBe(0)
  expect(ghCalls.filter(({ args }) => args[0] === 'repo')).toHaveLength(1)
})

test('renouvelle tous les baux, rend une tâche et refuse un mauvais appel', async () => {
  await run('next')
  expect(await run('beat', '--all')).toBe(0)
  expect(await run('release', id, 'sans-raison')).toBe(1)
  answers.release = () => new Response(null, { status: 500 })
  expect(await run('release', id, 'ambiguous_text')).toBe(1)
  expect(leaseExists()).toBe(true)
  delete answers.release
  expect(await run('release', id, 'ambiguous_text')).toBe(0)
  expect(leaseExists()).toBe(false)
  expect(readdirSync(join(root, '.bdl', 'leases'))).toEqual([])
  for (const args of [
    ['inconnue'],
    ['submit'],
    ['beat'],
    ['next', '3'],
    ['task', '../secret'],
    ['next', '--x'],
  ])
    expect(await run(...args)).toBe(1)
})

test('chaque commande de l’aide et des guides existe', async () => {
  await run('--help')
  const help = out.join('\n')
  const guides = readdirSync(import.meta.dir).filter((name) => name.startsWith('bdl.guide-'))
  const cited = guides.flatMap((name) => [
    ...readFileSync(join(import.meta.dir, name), 'utf8').matchAll(/bun tools\/bdl\.ts ([a-z-]+)/g),
  ])
  expect(cited.length).toBeGreaterThan(5)
  for (const [, command] of cited) expect(help).toContain(`\n  ${command} `)
  for (const topic of ['translate', 'analyst', 'oracle', 'redteam', 'pr', 'review'])
    expect(await run('guide', topic)).toBe(0)
  expect(await run('doc')).toBe(0)
})

test('relève les questions d’interprétation avec leurs suites de ligne', () => {
  write(
    'corpus/a.catala_fr',
    '# TODO juridique : borne\n# incluse ou exclue\n# CGI, art. 1\ndéfinition\n  # TODO juridique: seul\n',
  )
  expect(todoNotes(root, ['corpus/a.catala_fr', 'corpus/absent'])).toBe(
    '- `a.catala_fr:1` : borne incluse ou exclue\n- `a.catala_fr:5` : seul',
  )
})
