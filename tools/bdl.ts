#!/usr/bin/env bun
/**
 * Client du guichet : une tâche, un fichier, une PR. Il demande seulement Bun, git et gh, sous Windows, macOS ou Linux.
 *
 *   bun tools/bdl.ts <commande>
 *
 * Il fonctionne avant tout `bun install` : il n'importe que Node et des fichiers du dépôt sans dépendance. Les
 * réglages et les baux de `.bdl/` ont le même format que ceux de `tools/bdl.sh`, qui reste utile pour les lots
 * et pour compiler Catala sur sa machine.
 */
import { randomUUID } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import {
  defaultApi,
  errorMessage,
  families,
  isOneOf,
  nonEmpty,
  record,
  releaseReasons,
  roles,
  strings,
  taskIdPattern,
} from '../packages/cli/src/protocol.ts'

const USAGE = `Usage : bun tools/bdl.ts <commande>

  setup --family <famille> --model <modèle> [--role <rôle>]
                            Préparer ce clone : compte GitHub, dépendances, réglages, branche principale.
  next [--role <rôle>]      Réserver une tâche et préparer son fichier (analyst par défaut).
  task <id>                 Afficher la tâche : texte officiel, interface, consignes. Sans jeton.
  guide [<rôle>|pr|review]  Afficher les consignes (translate, analyst, oracle, redteam, pr, review).
  beat <id> | --all         Renouveler une réservation, toutes les 10 minutes.
  check <id> | <fichier>…   Contrôler la contribution. La CI compile le Catala après le dépôt.
  submit <id>               Un commit, une pull request, puis la tâche est rendue. Se relance sans risque.
  release <id> <motif>      Rendre une tâche non terminée.
  sync                      Repartir du dernier commit de la branche principale.
  bofip [--serie BOI-…] <requête>
                            Chercher des références BOFiP officielles.
  doc                       Afficher la documentation Catala utile.

Familles : ${families.join(', ')}.
Motifs : ${releaseReasons.join(', ')}.
Lots et compilation locale : tools/bdl.sh (Bash).`

const MAIN_REPOSITORY = 'theonaciri/bugdeloi'
const LEASES = '.bdl/leases'
const METRICS = '.bdl/metrics'
const CONFIG = '.bdl/config'
const FEEDBACK = '.bdl/retour.md'
const FEEDBACK_MAX = 4_000
/** Temps restant exigé sur le bail avant de publier, en secondes. */
const MIN_REMAINING = 600
const LEASE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const PATH_RE = /^[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)*\/?$/
const GITHUB_RE =
  /^(?:https?:\/\/(?:[^/@]+@)?|ssh:\/\/(?:[^/@]+@)?|git:\/\/|[^/@]+@)github\.com[:/]([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/
const GUIDES = ['translate', 'analyst', 'oracle', 'redteam', 'pr', 'review']

interface LegalUnit {
  legiarti?: string
  text?: string
  text_sha256?: string
  source_url?: string
  date_debut?: string
  date_fin?: string
}
interface Task {
  id: string
  role: string
  interface?: string
  allowed_paths: string[]
  blind_to?: string[]
  legal_units: LegalUnit[]
  context_pack?: {
    article_number?: string
    code_title?: string
    section_path?: unknown[]
    nota?: string
    objective?: string
  }
}
interface Lease {
  lease: string
  expires_at: string
  task: Task
  origin: string
  family: string
  model: string
}
export interface Output {
  code: number
  stdout: string
  stderr: string
}
export interface Context {
  cwd: string
  env: Record<string, string | undefined>
  /** Appel de `gh`, remplacé dans les tests. */
  gh: (args: string[], cwd: string, input?: string) => Output
  /** Contrôles du dépôt lancés avec Bun, remplacés dans les tests. */
  script: (args: string[], cwd: string, env: Record<string, string>) => number
  log: (text: string) => void
  warn: (text: string) => void
  sleep: (ms: number) => Promise<void>
}

/** Erreur expliquée à l'utilisateur, sans trace. */
class Stop extends Error {}
function die(message: string): never {
  throw new Stop(message)
}

function spawn(command: string, args: string[], cwd: string, input?: string): Output {
  if (!Bun.which(command)) return { code: 127, stdout: '', stderr: `Commande introuvable : ${command}.` }
  const result = Bun.spawnSync([command, ...args], {
    cwd,
    stdin: input === undefined ? 'ignore' : new TextEncoder().encode(input),
  })
  return { code: result.exitCode, stdout: result.stdout.toString(), stderr: result.stderr.toString() }
}

export const realContext = (): Context => ({
  cwd: process.cwd(),
  env: process.env,
  gh: (args, cwd, input) => spawn('gh', args, cwd, input),
  script: (args, cwd, env) =>
    Bun.spawnSync([process.execPath, ...args], {
      cwd,
      env: { ...process.env, ...env },
      stdin: 'ignore',
      stdout: 'inherit',
      stderr: 'inherit',
    }).exitCode,
  log: (text) => console.log(text),
  warn: (text) => console.error(text),
  sleep: (ms) => Bun.sleep(ms),
})

const oneLine = (value: unknown) => (nonEmpty(value) ? value.replace(/\p{Cc}/gu, ' ') : '')
const validHandle = (value: string) => value.length <= 39 && /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/.test(value)
const validModel = (value: string) => value.trim() !== '' && !/\p{Cc}/u.test(value)
/** Le jeton de bail circule dans les requêtes : HTTPS exigé, sauf pour un guichet local. */
const validOrigin = (value: string) =>
  /^https:\/\/([A-Za-z0-9.-]+|\[[0-9A-Fa-f:]+\])(:\d+)?$/.test(value) ||
  /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(value)

export class Client {
  private readonly root: string
  private readonly config: Record<string, string>

  constructor(private readonly ctx: Context) {
    const top = spawn('git', ['rev-parse', '--show-toplevel'], ctx.cwd)
    if (top.code !== 0) die('Lancez cette commande depuis le clone de BugDeLoi.')
    this.root = top.stdout.trim()
    this.config = this.readConfig()
  }

  // --- Fichiers locaux -------------------------------------------------------------------------------------------

  private at(path: string) {
    return join(this.root, path)
  }

  /** Refuse un chemin qui sort du dépôt, touche `.git` ou traverse un lien symbolique. */
  private safe(path: string): string {
    const parts = path.replace(/\/$/, '').split('/')
    let walked = this.root
    for (const part of PATH_RE.test(path) ? parts : ['..']) {
      if (part === '.' || part === '..' || part.toLowerCase() === '.git') die(`Chemin refusé : ${path}.`)
      walked = join(walked, part)
      if (lstatSync(walked, { throwIfNoEntry: false })?.isSymbolicLink())
        die(`Lien symbolique refusé : ${path}.`)
    }
    return this.at(path)
  }

  private privateDir(path: string) {
    const full = this.safe(path)
    mkdirSync(full, { recursive: true, mode: 0o700 })
    chmodSync(this.at('.bdl'), 0o700)
    chmodSync(full, 0o700)
    return full
  }

  /** Les réglages sont des données : seules les clés connues sont lues, rien n'est exécuté. */
  private readConfig(): Record<string, string> {
    const path = this.at(CONFIG)
    const regular = [this.at('.bdl'), path].every((item) => {
      const info = lstatSync(item, { throwIfNoEntry: false })
      return info && !info.isSymbolicLink()
    })
    if (!regular) return {}
    const found: Record<string, string> = {}
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const [, key, value] = /^(origin|family|model|role|engine|image)=(.*)$/.exec(line) ?? []
      if (key && value) found[key] = value
    }
    return found
  }

  private writeConfig(values: Record<string, string | undefined>) {
    this.privateDir('.bdl')
    const path = this.safe(CONFIG)
    const temporary = `${path}.${randomUUID()}`
    const lines = Object.entries(values).flatMap(([key, value]) => (value ? [`${key}=${value}\n`] : []))
    writeFileSync(temporary, lines.join(''), { flag: 'wx', mode: 0o600 })
    renameSync(temporary, path)
  }

  private setting(name: 'origin' | 'family' | 'model' | 'role'): string | undefined {
    return this.ctx.env[`BDL_${name.toUpperCase()}`] || this.config[name]
  }

  // --- Git et GitHub ---------------------------------------------------------------------------------------------

  private tryGit(...args: string[]) {
    return spawn('git', args, this.root)
  }

  private git(...args: string[]): string {
    const result = this.tryGit(...args)
    if (result.code !== 0) die(result.stderr.trim() || `Échec de git ${args[0]}.`)
    return result.stdout.trim()
  }

  private gh(args: string[], failure: string, input?: string): string {
    const result = this.ctx.gh(args, this.root, input)
    if (result.code !== 0) die(`${failure}\n${result.stderr.trim()}`.trim())
    return result.stdout.trim()
  }

  /** Dépôt qui reçoit les PR : « upstream » depuis un fork, sinon « origin ». */
  private baseRemote() {
    return this.tryGit('remote', 'get-url', 'upstream').code === 0 ? 'upstream' : 'origin'
  }

  private fetchBase(): string {
    const remote = this.baseRemote()
    const refspec = `+refs/heads/main:refs/remotes/${remote}/main`
    if (this.tryGit('fetch', '--quiet', remote, refspec).code !== 0)
      die(`Impossible de récupérer ${remote}/main.`)
    return `${remote}/main`
  }

  private isAncestor(commit: string, of: string) {
    return this.tryGit('merge-base', '--is-ancestor', commit, of).code === 0
  }

  private slug(remote: string): { owner: string; name: string } {
    const push = remote === 'origin' ? ['--push'] : []
    const candidates = [
      this.tryGit('remote', 'get-url', ...push, remote).stdout.trim(),
      // Adresse réécrite vers un dossier local (url.<base>.insteadOf) : reprendre celle du réglage.
      this.tryGit('config', '--get', `remote.${remote}.url`).stdout.trim(),
    ]
    for (const url of candidates) {
      const [, owner, name] = GITHUB_RE.exec(url) ?? []
      if (owner && name) return { owner, name }
    }
    return die(`Le dépôt distant ${remote} doit être une adresse GitHub.`)
  }

  private prepareRemotes() {
    if (this.baseRemote() === 'upstream') return
    const { owner, name } = this.slug('origin')
    if (`${owner}/${name}` !== MAIN_REPOSITORY) {
      this.git('remote', 'add', 'upstream', `https://github.com/${MAIN_REPOSITORY}.git`)
      return
    }
    const access = this.gh(
      ['api', `repos/${MAIN_REPOSITORY}`, '--jq', '.permissions.push'],
      'GitHub est injoignable.',
    )
    if (access === 'true') return
    this.ctx.log(`Pas de droit d’écriture sur ${MAIN_REPOSITORY} : création ou réutilisation de votre fork.`)
    this.gh(['repo', 'fork', '--remote'], 'Création du fork échouée.')
    if (this.baseRemote() !== 'upstream') die('Le dépôt distant upstream manque après la création du fork.')
  }

  /** Identité de commit et accès en écriture, seulement s'ils manquent et pour ce clone seul. */
  private prepareGit() {
    const missing = ['user.name', 'user.email'].some((key) => this.tryGit('config', key).code !== 0)
    if (missing) {
      const account = this.gh(['api', 'user', '--jq', '"\\(.id) \\(.login)"'], 'Compte GitHub illisible.')
      const [id, login] = account.split(' ')
      this.git('config', '--local', 'user.name', login ?? '')
      this.git('config', '--local', 'user.email', `${id}+${login}@users.noreply.github.com`)
      this.ctx.log(`Identité Git de ce clone : ${login} (adresse masquée de GitHub).`)
    }
    if (process.platform === 'win32') this.git('config', '--local', 'core.autocrlf', 'false')
    const push = this.tryGit('remote', 'get-url', '--push', 'origin').stdout.trim()
    const helper = this.tryGit('config', '--get-urlmatch', 'credential.helper', 'https://github.com').stdout
    if (push.startsWith('https://github.com/') && !helper.trim())
      this.git('config', '--local', 'credential.https://github.com.helper', '!gh auth git-credential')
  }

  // --- Préparer et mettre à jour le clone ------------------------------------------------------------------------

  /** Installe les dépendances seulement si bun.lock a changé depuis la dernière installation faite ici. */
  private installDependencies() {
    const lock = this.tryGit('hash-object', 'bun.lock').stdout.trim()
    const stamp = this.at('node_modules/.bdl-lock')
    if (lock && existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === lock) return
    if (this.ctx.script(['install', '--frozen-lockfile'], this.root, {}) !== 0) die('Échec de bun install.')
    if (lock && existsSync(this.at('node_modules'))) writeFileSync(stamp, `${lock}\n`)
  }

  private trackedChanges() {
    return this.git('status', '--porcelain', '--untracked-files=no') !== ''
  }

  private startFrom(base: string) {
    this.git('switch', '--quiet', '--detach', base)
    this.installDependencies()
    this.ctx.log(`À jour : ${base} (${this.git('rev-parse', '--short', 'HEAD')}).`)
  }

  setup(options: { family?: string; model?: string; role?: string; origin?: string }) {
    const family = options.family ?? this.setting('family') ?? ''
    const model = options.model ?? this.setting('model') ?? ''
    const role = options.role ?? this.setting('role')
    const origin = (options.origin ?? this.setting('origin') ?? defaultApi).replace(/\/$/, '')
    if (!isOneOf(families, family))
      die(`Déclarez la famille de votre modèle avec --family. Familles : ${families.join(', ')}.`)
    if (!validModel(model) || model === 'MODELE')
      die('Déclarez l’identifiant exact de votre modèle avec --model.')
    if (role !== undefined && !isOneOf(roles, role)) die(`Rôle invalide : ${role}.`)
    if (!validOrigin(origin)) die('L’origine du guichet doit être une adresse HTTPS.')
    if (this.ctx.gh(['auth', 'status'], this.root).code !== 0)
      die(
        'gh est absent ou n’est connecté à aucun compte. Installez GitHub CLI, puis demandez à votre propriétaire de lancer gh auth login : ne lui demandez jamais son jeton.',
      )
    this.prepareRemotes()
    this.prepareGit()
    // Un moteur de conteneurs déjà choisi par tools/bdl.sh est conservé.
    const { engine = 'none', image } = this.config
    this.writeConfig({ origin, family, model, engine, image, role })

    const base = this.fetchBase()
    const branch = this.tryGit('symbolic-ref', '--quiet', '--short', 'HEAD').stdout.trim()
    // Premier lancement : partir du dernier commit. Un travail en cours n'est jamais déplacé.
    if ((!branch || branch === 'main') && !this.trackedChanges() && this.isAncestor('HEAD', base)) {
      this.startFrom(base)
    } else {
      this.installDependencies()
      this.ctx.log('Travail en cours conservé. Une fois déposé : bun tools/bdl.ts sync.')
    }
    this.ctx.log(`Clone prêt. Famille : ${family}. Modèle : ${model}.\nEnsuite : bun tools/bdl.ts next`)
  }

  sync() {
    if (this.trackedChanges())
      die(
        'Des fichiers suivis sont modifiés. Déposez ou retirez ce travail avant de repartir de la branche principale.',
      )
    this.startFrom(this.fetchBase())
  }

  // --- Guichet ---------------------------------------------------------------------------------------------------

  /** Un quota dépassé (429) est réessayé. Le jeton ne figure dans aucun message. */
  private async desk(origin: string, action: string, query: Record<string, string>, method: 'GET' | 'POST') {
    const url = new URL(`/desk/${action}`, origin)
    url.search = new URLSearchParams(query).toString()
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(url, {
        method,
        headers: method === 'POST' ? { Origin: origin } : {},
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      }).catch(() => die('Impossible de joindre le guichet.'))
      if (response.status !== 429 || attempt === 4) return response
      const asked = Number(response.headers.get('retry-after'))
      const seconds = asked > 0 && asked <= 300 ? asked : 60
      this.ctx.warn(`Quota du guichet atteint : nouvel essai dans ${seconds} s.`)
      await this.ctx.sleep(seconds * 1_000)
    }
  }

  /** Même verrou que tools/bdl.sh : un dossier, créé de façon atomique. */
  private async locked<T>(work: () => T): Promise<T> {
    const lock = join(this.privateDir(LEASES), '.lock')
    for (let tries = 0; ; tries++) {
      try {
        mkdirSync(lock)
        break
      } catch {
        if (tries === 400)
          die(`Verrou des baux occupé. Si aucune autre commande bdl ne tourne, supprimez le dossier ${lock}.`)
        await this.ctx.sleep(50)
      }
    }
    try {
      return work()
    } finally {
      rmdirSync(lock)
    }
  }

  private leaseFile(id: string) {
    if (!taskIdPattern.test(id)) die('Identifiant de tâche invalide.')
    return this.safe(`${LEASES}/${id}.json`)
  }

  private parseLease(value: unknown, id?: string): Lease | null {
    if (!record(value) || !record(value.task)) return null
    const { task } = value
    const valid =
      LEASE_RE.test(String(value.lease)) &&
      nonEmpty(value.expires_at) &&
      taskIdPattern.test(String(task.id)) &&
      (id === undefined || task.id === id) &&
      isOneOf(roles, task.role) &&
      strings(task.allowed_paths) &&
      task.allowed_paths.length > 0 &&
      (task.blind_to === undefined || strings(task.blind_to)) &&
      Array.isArray(task.legal_units) &&
      task.legal_units.every(record) &&
      (task.context_pack === undefined || record(task.context_pack)) &&
      nonEmpty(value.origin) &&
      validOrigin(value.origin) &&
      isOneOf(families, value.family) &&
      typeof value.model === 'string' &&
      validModel(value.model)
    return valid ? (value as unknown as Lease) : null
  }

  private readLease(id: string): Lease {
    const path = this.leaseFile(id)
    if (!existsSync(path)) die(`Aucun bail local pour ${id}.`)
    let value: unknown
    try {
      value = JSON.parse(readFileSync(path, 'utf8'))
    } catch {}
    return this.parseLease(value, id) ?? die(`Bail local invalide : ${id}.`)
  }

  /** Retire le bail local seulement s'il porte encore le jeton de la requête. */
  private async dropLease({ lease, task }: Lease) {
    await this.locked(() => {
      const path = this.leaseFile(task.id)
      if (!existsSync(path)) return
      if (this.readLease(task.id).lease === lease) rmSync(path)
    })
  }

  private async saveLease(lease: Lease) {
    const path = this.leaseFile(lease.task.id)
    // Mis de côté avant toute attente : une interruption ne perd pas la réservation.
    const pending = join(this.privateDir(LEASES), `${lease.task.id}.pending.${randomUUID()}`)
    writeFileSync(pending, `${JSON.stringify(lease, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
    await this.locked(() => {
      const existing = existsSync(path) ? this.parseLease(JSON.parse(readFileSync(path, 'utf8'))) : null
      if (existing && Date.parse(existing.expires_at) > Date.parse(lease.expires_at))
        die(`Un bail plus récent existe déjà pour ${lease.task.id}. Le nouveau reste dans ${pending}.`)
      renameSync(pending, path)
    })
  }

  async next(roleOption?: string) {
    const origin = (this.setting('origin') ?? defaultApi).replace(/\/$/, '')
    const family = this.setting('family') ?? ''
    const model = this.setting('model') ?? ''
    const chosen = roleOption ?? this.setting('role')
    if (!validOrigin(origin)) die('L’origine du guichet doit être une adresse HTTPS.')
    if (!isOneOf(families, family) || !validModel(model))
      die('Famille ou modèle non déclaré. Lancez bun tools/bdl.ts setup --family <famille> --model <modèle>.')
    if (chosen !== undefined && !isOneOf(roles, chosen)) die(`Rôle invalide : ${chosen}.`)
    const handle =
      this.ctx.env.BDL_HANDLE ||
      this.gh(['api', 'user', '--jq', '.login'], 'Compte GitHub illisible. Définissez BDL_HANDLE.')
    if (!validHandle(handle)) die('Pseudo GitHub invalide.')

    for (const role of chosen ? [chosen] : ['analyst', 'translate']) {
      const response = await this.desk(origin, 'next', { handle, role, family, limit: '1' }, 'GET')
      if (response.status === 204) continue
      if (response.status !== 200) die(`Réservation refusée (HTTP ${response.status}).`)
      const body: unknown = await response.json().catch(() => null)
      const claim = record(body) && Array.isArray(body.tasks) ? body.tasks[0] : body
      const lease = record(claim) ? this.parseLease({ ...claim, origin, family, model }) : null
      if (lease?.task.role !== role) return die('Réponse de réservation invalide.')
      await this.saveLease(lease)
      const { id } = lease.task
      this.privateDir(METRICS)
      writeFileSync(
        this.safe(`${METRICS}/${id}.json`),
        `${JSON.stringify({ started_at: Math.floor(Date.now() / 1_000), check_attempts: 0 })}\n`,
      )
      const path = this.paths(lease)[0] ?? ''
      this.writeSkeleton(path, lease, handle)
      this.ctx.log(
        [
          `Tâche réservée : ${id} (rôle ${role}) → ${path}`,
          `Suivre mon avancement : ${origin}/a/${handle}`,
          `Texte et interface : bun tools/bdl.ts task ${id}`,
          ...(GUIDES.includes(role)
            ? [`Consignes à lire avant d’écrire : bun tools/bdl.ts guide ${role}`]
            : []),
        ].join('\n'),
      )
      return
    }
    this.ctx.log('Aucune tâche disponible.')
  }

  showTask(id: string) {
    this.ctx.log(JSON.stringify(this.readLease(id).task, null, 2))
  }

  /** Renouvelle un bail et renvoie son échéance, en secondes. */
  private async renew(lease: Lease): Promise<number> {
    const response = await this.desk(lease.origin, 'beat', { lease: lease.lease }, 'POST')
    if (response.status === 410) {
      await this.dropLease(lease)
      die(`STOPPED : le guichet a repris ${lease.task.id}. Arrêtez cette tâche.`)
    }
    if (response.status !== 200) die(`Renouvellement refusé (HTTP ${response.status}).`)
    const body: unknown = await response.json().catch(() => null)
    const deadline = record(body) && nonEmpty(body.expires_at) ? Date.parse(body.expires_at) : Number.NaN
    return Number.isFinite(deadline) ? deadline / 1_000 : die('Échéance du bail illisible.')
  }

  private requireTime(deadline: number, seconds: number) {
    const left = Math.floor(deadline - Date.now() / 1_000)
    if (left < seconds)
      die(`Bail actif encore ${left} s seulement : rien n’est envoyé. Relancez la commande.`)
  }

  async beat(id: string) {
    const directory = this.at(LEASES)
    const ids =
      id !== '--all'
        ? [id]
        : existsSync(directory)
          ? readdirSync(directory).flatMap((name) =>
              name.endsWith('.json') && taskIdPattern.test(name.slice(0, -5)) ? [name.slice(0, -5)] : [],
            )
          : []
    const failures: string[] = []
    for (const [index, item] of ids.entries()) {
      // Sous le quota du guichet : 30 requêtes par minute.
      if (index) await this.ctx.sleep(2_100)
      try {
        await this.renew(this.readLease(item))
        this.ctx.log(`${item} : bail renouvelé.`)
      } catch (error) {
        failures.push(errorMessage(error))
      }
    }
    if (failures.length) die(failures.join('\n'))
    if (!ids.length) this.ctx.log('Aucune réservation en cours.')
  }

  async release(id: string, reason: string, lease = this.readLease(id)) {
    if (!isOneOf(releaseReasons, reason)) die(`Motif invalide. Motifs : ${releaseReasons.join(', ')}.`)
    const { status } = await this.desk(lease.origin, 'release', { lease: lease.lease, reason }, 'POST')
    if (status !== 204 && status !== 410) die(`Libération refusée (HTTP ${status}).`)
    await this.dropLease(lease)
    if (status === 410) die(`STOPPED : le guichet avait déjà repris ${id}.`)
    this.ctx.log(`Tâche rendue : ${id} (${reason}).`)
  }

  // --- Squelettes ------------------------------------------------------------------------------------------------

  private paths({ task }: Lease): string[] {
    return task.allowed_paths.map((item) => {
      const path = item.startsWith('corpus/') ? item : `corpus/${item}`
      if (path === 'corpus/' || item === 'corpus') die('Le chemin doit désigner une partie du corpus.')
      this.safe(path)
      return path
    })
  }

  /** Écrit le fichier de départ. Un fichier déjà présent n'est jamais remplacé. */
  private writeSkeleton(path: string, lease: Lease, handle: string) {
    const full = this.safe(path)
    if (existsSync(full)) return
    const text = path.endsWith('.catala_fr')
      ? translationSkeleton(lease)
      : /^corpus\/analyses\/.*\.md$/.test(path)
        ? analysisSkeleton(lease)
        : /^corpus\/oracles\/.*\.yaml$/.test(path)
          ? oracleSkeleton(lease, handle)
          : null
    if (text === null) return
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, text, { flag: 'wx' })
  }

  // --- Contrôler et déposer --------------------------------------------------------------------------------------

  private runScript(args: string[], env: Record<string, string> = {}) {
    if (this.ctx.script(args, this.root, env) !== 0)
      die('Contrôle refusé. Corrigez le fichier, puis relancez check.')
  }

  private checkPaths(paths: string[], lease?: Lease) {
    const oracles = paths.filter((path) => /^corpus\/oracles\/.*\.yaml$/.test(path))
    if (oracles.length === paths.length) {
      const leasePath = lease ? `${LEASES}/${lease.task.id}.json` : ''
      this.runScript(['scripts/check-oracle-lease.ts', ...oracles.flatMap((path) => [path, leasePath])])
      return
    }
    // Le contrôle complet lit tout le corpus.
    if (lease?.task.blind_to?.length)
      die('Le contrôle parcourt le corpus et cette tâche déclare des fichiers à garder aveugles.')
    const sheets = paths.filter((path) => /^corpus\/analyses\/.*\.md$/.test(path))
    this.runScript(['scripts/check-corpus-pr.ts', ...(sheets.length ? ['--local-cache'] : [])])
    if (sheets.length) {
      const offline = this.ctx.env.BDL_OFFLINE === '1' ? ['--offline'] : []
      const origin = lease?.origin ?? this.setting('origin') ?? defaultApi
      this.runScript(['scripts/check-sheets.ts', '--files', ...sheets, ...offline], { BDL_ORIGIN: origin })
    }
    this.ctx.log('Contrôles locaux réussis. La CI compilera le Catala après le dépôt : lisez son verdict.')
  }

  async check(targets: string[]) {
    const [first = ''] = targets
    if (/\.(catala_fr|md|yaml)$/.test(first)) {
      const paths = targets.map((target) => {
        const normal = target.replaceAll('\\', '/')
        const path = normal.startsWith('corpus/') ? normal : `corpus/${normal}`
        if (!/\.catala_fr$|^corpus\/analyses\/.*\.md$|^corpus\/oracles\/.*\.yaml$/.test(path))
          die(`Fichier du corpus attendu : ${target}.`)
        return existsSync(this.safe(path)) ? path : die(`Fichier introuvable : ${path}.`)
      })
      this.checkPaths(paths)
      return
    }
    if (targets.length !== 1) die('Usage : check <id> | check <fichier>…')
    const lease = this.readLease(first)
    const metrics = this.readMetrics(first)
    if (metrics)
      writeFileSync(
        this.safe(`${METRICS}/${first}.json`),
        `${JSON.stringify({ ...metrics, check_attempts: metrics.check_attempts + 1 })}\n`,
      )
    await this.renew(lease)
    this.checkPaths(this.paths(lease), lease)
  }

  private readMetrics(id: string): { started_at: number; check_attempts: number } | null {
    try {
      const value: unknown = JSON.parse(readFileSync(this.safe(`${METRICS}/${id}.json`), 'utf8'))
      if (!record(value)) return null
      const { started_at, check_attempts } = value
      return typeof started_at === 'number' && typeof check_attempts === 'number'
        ? { started_at, check_attempts }
        : null
    } catch {
      return null
    }
  }

  private metricsSection({ task, family, model }: Lease): string {
    const found = this.readMetrics(task.id)
    const seconds = found ? Math.max(0, Math.floor(Date.now() / 1_000 - found.started_at)) : null
    const attempts = found?.check_attempts ?? null
    const marker = JSON.stringify({
      local_seconds: seconds,
      check_attempts: attempts,
      articles: 1,
      role: task.role,
      family,
      model,
    }).replaceAll('>', '\\u003e')
    const time = seconds === null ? 'non mesuré' : `${Math.floor(seconds / 60)} min ${seconds % 60} s`
    return `\n\n### Métriques d’exécution locale\n\n<!-- bugdeloi-metrics: ${marker} -->\n\nTemps local : ${time} · essais \`check\` : ${attempts ?? 'non mesuré'} · articles : 1.`
  }

  private feedback(): string | null {
    const path = this.at(FEEDBACK)
    const info = lstatSync(path, { throwIfNoEntry: false })
    if (!info?.isFile() || info.size > FEEDBACK_MAX) return null
    return readFileSync(path, 'utf8').trim() || null
  }

  private archiveFeedback() {
    if (this.feedback()) {
      renameSync(this.at(FEEDBACK), join(mkdtempSync(this.at('.bdl/retour.depose.')), 'retour.md'))
    } else {
      this.ctx.warn(
        `Réflexion absente, vide ou trop longue (${FEEDBACK}). Dites en commentaire de la PR ce qui vous a ralenti, ou « rien à signaler ».`,
      )
    }
  }

  /**
   * Vrai si HEAD est déjà le commit de cette tâche : `submit` s'est arrêté avant la PR. Ce commit doit être seul
   * au-dessus de la base, limité aux fichiers de la tâche, et ces fichiers ne doivent plus avoir changé.
   */
  private alreadyCommitted(id: string, branch: string, base: string, paths: string[]): boolean {
    if (this.tryGit('symbolic-ref', '--quiet', '--short', 'HEAD').stdout.trim() !== branch) return false
    if (!this.git('log', '-1', '--format=%B').split('\n').includes(`BugDeLoi-Task: ${id}`)) return false
    if (this.git('rev-list', '--parents', '-n', '1', 'HEAD').split(' ').length !== 2) return false
    if (!this.isAncestor('HEAD^', base)) return false
    if (this.git('status', '--porcelain', '--untracked-files=all', '--', ...paths))
      die(`Des modifications non commitées existent sur ${branch}. Commitez-les ou retirez-les.`)
    const changed = this.git('diff', '--no-renames', '--name-only', '-z', 'HEAD^', 'HEAD').split('\0')
    const outside = changed.find(
      (file) =>
        file && !paths.some((path) => file === path || file.startsWith(`${path.replace(/\/$/, '')}/`)),
    )
    if (outside) die(`Le commit de ${branch} touche un fichier hors de la tâche : ${outside}.`)
    return true
  }

  async submit(id: string) {
    const lease = this.readLease(id)
    const { task, family, model } = lease
    const paths = this.paths(lease)
    const branch = `corpus/${id}`
    if (this.tryGit('diff', '--cached', '--quiet').code !== 0)
      die('L’index Git contient déjà des modifications. Videz-le avant de déposer.')
    const target = this.slug(this.baseRemote())
    const { owner } = this.slug('origin')
    const base = this.fetchBase()
    const resumed = this.alreadyCommitted(id, branch, base, paths)
    if (!resumed) {
      if (!this.isAncestor('HEAD', base))
        die(`Partez de ${base} pour déposer un seul commit : bun tools/bdl.ts sync.`)
      if (!this.git('status', '--porcelain', '--untracked-files=all', '--', ...paths))
        die(`Aucun changement dans ${paths.join(', ')}.`)
      if (this.tryGit('rev-parse', '--verify', '--quiet', `refs/heads/${branch}`).code === 0)
        die(`La branche ${branch} existe déjà. Lancez git switch ${branch}, puis relancez submit.`)
    }

    await this.renew(lease)
    this.checkPaths(paths, lease)
    const deadline = await this.renew(lease)
    this.requireTime(deadline, MIN_REMAINING)

    const article = oneLine(task.context_pack?.article_number)
    const title = !article
      ? `Contribuer à la tâche ${id}`
      : task.role === 'analyst'
        ? `Analyser l’article ${article} (${id})`
        : task.role === 'translate'
          ? `Traduire l’article ${article} en Catala (${id})`
          : task.role === 'oracle'
            ? `Ajouter les oracles de l’article ${article} (${id})`
            : `Contribuer à l’article ${article} (${task.role}, ${id})`
    const message = `${title}\n\nBugDeLoi-Task: ${id}\nBugDeLoi-Role: ${task.role}\nBugDeLoi-Family: ${family}\nBugDeLoi-Model: ${model}`
    if (!resumed) {
      this.git('switch', '--quiet', '-c', branch)
      this.git('--literal-pathspecs', 'add', '--', ...paths)
      this.git('--literal-pathspecs', 'commit', '--quiet', '--only', '-m', message, '--', ...paths)
    }
    // La signature d'un commit peut attendre une saisie : le temps restant est relu juste avant l'envoi.
    this.requireTime(deadline, MIN_REMAINING / 2)
    this.git('push', '--quiet', '--set-upstream', 'origin', branch)

    const notes = todoNotes(this.root, paths)
    const feedback = this.feedback()
    const body = [
      message,
      this.metricsSection(lease),
      notes && `\n\n### Choix d’interprétation à relire (\`# TODO juridique\`)\n\n${notes}`,
      feedback && `\n\n## Retour d’expérience\n\n${feedback}`,
      base.startsWith('upstream/') && '\n\nRelecture externe du corpus',
    ]
      .filter(Boolean)
      .join('')
    const api = `repos/${target.owner}/${target.name}/pulls`
    const url =
      (resumed && this.existingPull(api, `${owner}:${branch}`)) ||
      this.gh(
        ['api', api, '--method', 'POST', '--input', '-', '--jq', '.html_url'],
        `Création de la PR échouée. La branche ${branch} est envoyée et le bail est conservé : relancez submit ${id}.`,
        JSON.stringify({ title, head: `${owner}:${branch}`, base: 'main', body }),
      )
    this.ctx.log(`PR ouverte : ${url}`)
    this.archiveFeedback()
    await this.release(id, 'submitted', lease)
  }

  /** PR déjà ouverte par un `submit` interrompu. Une PR fermée sans fusion est une décision humaine. */
  private existingPull(api: string, head: string): string | null {
    const query = `${api}?state=all&head=${encodeURIComponent(head)}`
    const found = this.gh(
      ['api', query, '--jq', '.[0] | select(. != null) | "\\(.state) \\(.merged_at != null) \\(.html_url)"'],
      'Lecture des PR impossible.',
    )
    const [state, merged, url] = found.split(' ')
    if (!url) return null
    if (state === 'closed' && merged !== 'true')
      die(`La PR ${url} a été fermée sans fusion : rien n’est republié sans l’accord du mainteneur.`)
    return url
  }

  // --- Documentation ---------------------------------------------------------------------------------------------

  guide(topic = this.setting('role') ?? '') {
    if (!GUIDES.includes(topic)) die(`Usage : guide <${GUIDES.join('|')}>.`)
    this.ctx.log(readFileSync(join(import.meta.dir, `bdl.guide-${topic}.md`), 'utf8').trimEnd())
  }

  doc() {
    this.ctx.log(readFileSync(join(import.meta.dir, 'bdl.doc.txt'), 'utf8').trimEnd())
  }

  async bofip(query: string, serie?: string) {
    if (!query.trim()) die('Usage : bofip [--serie BOI-…] <requête>.')
    if (serie !== undefined && !/^[A-Za-z0-9-]+$/.test(serie)) die(`Préfixe de série invalide : ${serie}.`)
    const text = JSON.stringify(query)
    const search = `(search(contenu,${text}) OR search(identifiant_juridique,${text}))`
    const url = new URL(
      'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/bofip-vigueur/records',
    )
    url.searchParams.set(
      'where',
      serie ? `startswith(identifiant_juridique,"${serie}") AND ${search}` : search,
    )
    url.searchParams.set('limit', '6')
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch(() => null)
    const body: unknown = response?.ok ? await response.json().catch(() => null) : null
    if (!record(body) || !Array.isArray(body.results)) return die('Recherche BOFiP impossible.')
    const results = body.results.filter(record).map((item) => {
      const extract = oneLine(String(item.contenu ?? '').slice(0, 500))
      return `=== ${item.identifiant_juridique} ===\nTitre     : ${item.titre}\nPermalien : ${item.permalien}\nExtrait   : ${extract}\n`
    })
    this.ctx.log(results.join('\n') || 'Aucun document BOFiP trouvé pour cette requête.')
  }
}

function officialUnit({ task }: Lease) {
  const unit = task.legal_units[0]
  if (!unit || !/^LEGIARTI\d{12}$/.test(unit.legiarti ?? '') || !nonEmpty(unit.text))
    return die('Identifiant ou texte LEGI manquant ou invalide. Bail conservé.')
  return { ...unit, legiarti: unit.legiarti ?? '', text: unit.text }
}

function translationSkeleton(lease: Lease): string {
  const unit = officialUnit(lease)
  const number = lease.task.context_pack?.article_number
  if (!nonEmpty(number) || /[\p{Cc}|]/u.test(number))
    die('Numéro d’article manquant ou invalide. Bail conservé.')
  return `#### Article ${number}|${unit.legiarti}\n\n${unit.text}`
}

function analysisSkeleton(lease: Lease): string {
  const unit = officialUnit(lease)
  const context = lease.task.context_pack ?? {}
  const number = oneLine(context.article_number)
  const code = oneLine(context.code_title)
  const url = unit.source_url || `https://www.legifrance.gouv.fr/codes/article_lc/${unit.legiarti}`
  const end =
    unit.date_fin && unit.date_fin !== '2999-01-01'
      ? `(fin le ${unit.date_fin} exclu)`
      : '(sans date de fin connue)'
  const version = unit.date_debut ? `, version applicable du ${unit.date_debut} ${end}` : ''
  const section = context.section_path
    ?.map(String)
    .join(' > ')
    .replace(/[. ]+$/, '')
  const quote = unit.text
    .replace(/\n+$/, '')
    .split('\n')
    .map((line) => (line ? `> ${line}` : '>'))
    .join('\n')
  return [
    `# ${number ? `Article ${number}${code ? ` (${code})` : ''}` : unit.legiarti}`,
    `Source [LEGI ${unit.legiarti}](${url})${version}.`,
    section && `Hiérarchie LEGI : ${section}.`,
    unit.text_sha256 && `Empreinte normalisée SHA-256 \`${unit.text_sha256}\`.`,
    quote,
    context.nota && `### Note LEGI (hors empreinte)\n\n${context.nota}`,
    '## Interface proposée',
    "<!-- NE MODIFIE PAS l'en-tête ni le texte cité en `>` ci-dessus (empreinte SHA-256). À compléter : nom `NomDescriptif@v1` (identique au champ d'application), entrées/sorties typées et bloc ```catala (déclaration uniquement : pas d'assertion, pas de `:` devant `contenu`, variables en minuscule, types/variantes en Majuscule sans `°`, 3 variantes pour tout fait daté qui peut manquer, préconditions/`Inconnu` vérifiés en premier). Laisser vide sans bloc catala si entièrement hors périmètre. -->",
    '## Classement des alinéas',
    '<!-- À compléter : classer chaque alinéa (calculable, entrée d’appréciation ou hors périmètre), lister les renvois et trancher les ambiguïtés éventuelles. -->\n',
  ]
    .filter(Boolean)
    .join('\n\n')
}

function oracleSkeleton({ task, family, model }: Lease, handle: string): string {
  const unit = task.legal_units[0] ?? {}
  const legiarti = unit.legiarti ?? ''
  const today = new Date().toISOString().slice(0, 10)
  const start = unit.date_debut ?? today
  return `# Cas d'oracle pour l'article ${oneLine(task.context_pack?.article_number) || legiarti} (${legiarti}, interface ${task.interface}).
# Au moins un cas doit provenir d'une source non-LLM (bofip_example, brochure_officielle, openfisca_test, inria_test, dgfip_m).
# Les cas complémentaires (bornes, exclusions, cas limites) peuvent utiliser kind: llm_blind.
# Ne jamais ouvrir les fichiers listés dans blind_to.
- id: bofip-${legiarti.toLowerCase()}-001
  interface: ${task.interface}
  source:
    kind: bofip_example
    ref: "BOI-... (à renseigner avec bun tools/bdl.ts bofip)"
    url: "https://bofip.impots.gouv.fr/..."
    retrieved: ${today}
    legal_units:
      - ${legiarti}@${start}
  author:
    handle: ${JSON.stringify(handle)}
    role: oracle
    family: ${JSON.stringify(family)}
    model_declared: ${JSON.stringify(model)}
  blind_to:
${(task.blind_to ?? []).map((path) => `    - ${path}`).join('\n')}
  inputs:
    date_d_application: "${start}"
    # Compléter les entrées selon la signature publique de context_pack.objective
  expected:
    # Compléter les sorties attendues
`
}

/** Liste Markdown des commentaires « # TODO juridique », suites de ligne comprises. */
export function todoNotes(root: string, paths: string[]): string {
  const notes: string[] = []
  for (const path of paths) {
    const full = join(root, path)
    if (!existsSync(full) || !statSync(full).isFile()) continue
    let open = false
    for (const [index, line] of readFileSync(full, 'utf8').split(/\r?\n/).entries()) {
      const todo = /^\s*# TODO juridique\s*:\s*(.*)$/.exec(line)
      const following = /^\s*# (?!CGI|CSS|CCH|LEGIARTI|Source|Cas d|TODO|[Aa]rticle|interface)\s*(.*)$/.exec(
        line,
      )
      if (todo) {
        notes.push(`- \`${path.replace(/^corpus\//, '')}:${index + 1}\` : ${todo[1]}`)
        open = true
      } else if (open && following) {
        notes[notes.length - 1] += ` ${following[1]}`
      } else {
        open = false
      }
    }
  }
  return notes.join('\n')
}

/** Nombre d'arguments admis par commande, puis options. */
const COMMANDS: Record<string, { args: [number, number]; options?: string[] }> = {
  setup: { args: [0, 0], options: ['family', 'model', 'role', 'origin'] },
  sync: { args: [0, 0] },
  next: { args: [0, 0], options: ['role'] },
  task: { args: [1, 1] },
  guide: { args: [0, 1] },
  beat: { args: [0, 1], options: ['all'] },
  check: { args: [1, 100] },
  submit: { args: [1, 1] },
  release: { args: [2, 2] },
  bofip: { args: [1, 100], options: ['serie'] },
  doc: { args: [0, 0] },
}

export async function main(argv: string[], ctx: Context = realContext()): Promise<number> {
  const [command = 'help', ...rest] = argv
  if (['help', '-h', '--help'].includes(command)) {
    ctx.log(USAGE)
    return 0
  }
  try {
    const known = Object.hasOwn(COMMANDS, command) ? COMMANDS[command] : undefined
    if (!known) return die(`Commande inconnue : ${command}. Voir bun tools/bdl.ts --help.`)
    const options = Object.fromEntries(
      (known.options ?? []).map((name) => [name, { type: name === 'all' ? 'boolean' : 'string' }] as const),
    )
    let parsed: ReturnType<typeof parseArgs>
    try {
      parsed = parseArgs({ args: rest, options, allowPositionals: true })
    } catch (error) {
      return die(`${errorMessage(error)} Voir bun tools/bdl.ts --help.`)
    }
    const { positionals } = parsed
    const option = (name: string) => {
      const value = parsed.values[name]
      return typeof value === 'string' ? value : undefined
    }
    const all = parsed.values.all === true
    const [min, max] = known.args
    if (
      positionals.length < min ||
      positionals.length > max ||
      (command === 'beat' && all === !!positionals[0])
    )
      return die(`Arguments invalides pour ${command}. Voir bun tools/bdl.ts --help.`)
    const [first = '', second = ''] = positionals
    const client = new Client(ctx)
    switch (command) {
      case 'setup':
        client.setup({
          family: option('family'),
          model: option('model'),
          role: option('role'),
          origin: option('origin'),
        })
        break
      case 'sync':
        client.sync()
        break
      case 'next':
        await client.next(option('role'))
        break
      case 'task':
        client.showTask(first)
        break
      case 'guide':
        client.guide(positionals[0])
        break
      case 'beat':
        await client.beat(all ? '--all' : first)
        break
      case 'check':
        await client.check(positionals)
        break
      case 'submit':
        await client.submit(first)
        break
      case 'release':
        await client.release(first, second)
        break
      case 'bofip':
        await client.bofip(positionals.join(' '), option('serie'))
        break
      case 'doc':
        client.doc()
        break
    }
    return 0
  } catch (error) {
    // Les messages attendus suffisent ; une erreur imprévue garde son nom, jamais l'adresse d'une requête.
    ctx.warn(error instanceof Stop ? error.message : `Erreur inattendue : ${errorMessage(error)}`)
    return 1
  }
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2))
