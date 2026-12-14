#!/usr/bin/env bun
/**
 * Relève l'activité des agents contributeurs dans les PR fusionnées et écrit
 * `apps/web/src/lib/data/agent-stats.json`, lu par `/modeles` et `join.txt`.
 *
 *   bun scripts/collect-agent-stats.ts
 *
 * Demande `gh` connecté. Règles de comptage :
 *  - une PR compte si ses commits portent `BugDeLoi-Task:`, ou si elle vient d'une branche `corpus/` avec les
 *    trailers de famille et de modèle et un titre de production (« Traduire 5 articles… ») ;
 *  - rôle, famille et modèle viennent du premier commit de contribution ; ils sont déclarés, pas contrôlés ;
 *  - les commits de fusion ne comptent pas comme des corrections ;
 *  - les avis automatiques « relecture ignorée » ou « quota atteint » de CodeRabbit ne sont pas des échanges.
 * Le corps d'une PR est une donnée externe : seul le marqueur de métriques y est lu, borné et validé.
 */
import { join } from 'node:path'
import {
  AGENT_ROLES,
  type AgentModelRecord,
  type AgentRole,
  type AgentStatsDataset,
  MODEL_PATTERN,
  type RoleTotals,
} from '../apps/web/src/lib/agent-stats.ts'

const REPOSITORY = 'theonaciri/bugdeloi'
const OUTPUT = join(import.meta.dir, '..', 'apps', 'web', 'src', 'lib', 'data', 'agent-stats.json')
const FAMILIES = new Set([
  'anthropic',
  'openai',
  'google',
  'mistral',
  'meta',
  'deepseek',
  'qwen',
  'local-autre',
  'humain',
])
const MAX_LOCAL_SECONDS = 30 * 24 * 3600
const MAX_CHECK_ATTEMPTS = 10_000

interface Actor {
  login: string
}
export interface RawMessage {
  author: Actor | null
  body: string
}
export interface RawCommit {
  message: string
  parents: number
}
export interface RawPull {
  number: number
  title: string
  body: string
  headRefName: string
  createdAt: string
  mergedAt: string
  commits: RawCommit[]
  /** Commentaires de la conversation et revues, réunis. */
  messages: RawMessage[]
}

export interface PullRecord {
  number: number
  role: AgentRole
  family: string
  model: string
  /** Tâches livrées par cette PR, pour ne compter chaque tâche qu'une fois entre deux PR. */
  tasks: string[]
  articles: number
  fixCommits: number
  githubSeconds: number
  coderabbitExchanges: number
  localSeconds: number | null
  checkAttempts: number | null
}

const trailers = (message: string, key: string): string[] =>
  [...message.matchAll(new RegExp(`^BugDeLoi-${key}:[ \\t]*(.*?)[ \\t\\r]*$`, 'gm'))].map((m) => m[1] ?? '')

const bounded = (value: unknown, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : null

/** Marqueur écrit par `tools/bdl.sh submit` ; le premier l'emporte. */
export function parseMetricsMarker(body: string): {
  localSeconds: number | null
  checkAttempts: number | null
} {
  const none = { localSeconds: null, checkAttempts: null }
  const raw = /<!-- bugdeloi-metrics: (\{[^\n]{0,1000}\}) -->/.exec(body)?.[1]
  if (!raw) return none
  try {
    const value = JSON.parse(raw) as Record<string, unknown>
    return {
      localSeconds: bounded(value.local_seconds, MAX_LOCAL_SECONDS),
      checkAttempts: bounded(value.check_attempts, MAX_CHECK_ATTEMPTS),
    }
  } catch {
    return none
  }
}

const TITLE_ROLES: Record<string, AgentRole> = {
  Analyser: 'analyst',
  Traduire: 'translate',
  'Ajouter les oracles de': 'oracle',
}

/** Rôle et nombre d'articles annoncés par un titre de production ; `null` pour une correction ou autre chose. */
function fromTitle(title: string): { role: AgentRole | undefined; articles: number } | null {
  const found = /^(Analyser|Traduire|Ajouter les oracles de) (?:(\d{1,3}) articles|l’article )/.exec(title)
  if (!found) return null
  return { role: TITLE_ROLES[found[1] ?? ''], articles: found[2] ? Number(found[2]) : 1 }
}

const isCodeRabbit = (message: RawMessage) =>
  /^coderabbitai(\[bot\])?$/.test(message.author?.login ?? '') &&
  !/(skip review|rate limited) by coderabbit\.ai/.test(message.body)

/** `null` : PR hors du relevé ; `'ignored'` : PR de contribution aux trailers inexploitables. */
export function parsePull(pull: RawPull): PullRecord | 'ignored' | null {
  const commits = pull.commits.filter((c) => c.parents < 2)
  const tasks = new Set(
    commits
      .flatMap((c) => trailers(c.message, 'Task'))
      .filter((id) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)),
  )
  const corpus = pull.headRefName.startsWith('corpus/')
  if (tasks.size === 0 && !corpus) return null
  const source = commits.find((c) => trailers(c.message, tasks.size ? 'Task' : 'Model').length > 0)
  const titled = fromTitle(pull.title)
  const articles = tasks.size || (titled?.articles ?? 0)
  if (!source || articles === 0) return null

  const declaredRole = trailers(source.message, 'Role')[0] ?? [...tasks][0]?.split('-')[0] ?? titled?.role
  const role = AGENT_ROLES.find((r) => r === declaredRole)
  const family = trailers(source.message, 'Family')[0] ?? ''
  const model = trailers(source.message, 'Model')[0] ?? ''
  // Une correction sans tâche ne change pas l'auteur. Aucun crédit global au premier d'un lot mixte.
  for (const { message } of commits) {
    if (!trailers(message, 'Task').length) continue
    if (
      trailers(message, 'Family').join('\n') !== family ||
      trailers(message, 'Model').join('\n') !== model ||
      trailers(message, 'Role').some((r) => r !== role)
    )
      return 'ignored'
  }
  const githubSeconds = Math.round((Date.parse(pull.mergedAt) - Date.parse(pull.createdAt)) / 1000)
  if (!role || !FAMILIES.has(family) || !MODEL_PATTERN.test(model) || !(githubSeconds >= 0)) return 'ignored'

  return {
    number: pull.number,
    role,
    family,
    model,
    tasks: [...tasks],
    articles,
    fixCommits: Math.max(0, commits.length - 1),
    githubSeconds,
    coderabbitExchanges: pull.messages.filter(isCodeRabbit).length,
    ...parseMetricsMarker(pull.body),
  }
}

/**
 * Une tâche livrée par deux PR (branche republiée, PR remplacée) ne compte qu'une fois : la première PR fusionnée
 * la garde. Une PR dont toutes les tâches sont déjà comptées disparaît ; sinon seules les nouvelles comptent.
 */
export function dedupeTasks(records: readonly PullRecord[]): PullRecord[] {
  const seen = new Set<string>()
  const kept: PullRecord[] = []
  for (const record of records) {
    if (record.tasks.length === 0) {
      kept.push(record)
      continue
    }
    const fresh = record.tasks.filter((id) => !seen.has(id))
    if (fresh.length === 0) continue
    for (const id of fresh) seen.add(id)
    kept.push({ ...record, articles: fresh.length })
  }
  return kept
}

const emptyTotals = (number: number): RoleTotals => ({
  pulls: 0,
  articles: 0,
  first_pass_pulls: 0,
  fix_commits: 0,
  github_seconds: 0,
  coderabbit_reviewed_pulls: 0,
  coderabbit_exchanges: 0,
  local_pulls: 0,
  local_seconds: 0,
  check_pulls: 0,
  check_attempts: 0,
  first_pull: number,
  last_pull: number,
})

/** Sommes par (famille, modèle) puis par rôle, dans un ordre stable. */
export function aggregate(records: readonly PullRecord[]): AgentModelRecord[] {
  const models = new Map<string, AgentModelRecord>()
  for (const r of records) {
    const key = `${r.family}\n${r.model}`
    const entry = models.get(key) ?? { family: r.family, model: r.model, roles: {} }
    models.set(key, entry)
    const t = entry.roles[r.role] ?? emptyTotals(r.number)
    entry.roles[r.role] = t
    t.pulls += 1
    t.articles += r.articles
    t.first_pass_pulls += r.fixCommits === 0 ? 1 : 0
    t.fix_commits += r.fixCommits
    t.github_seconds += r.githubSeconds
    t.coderabbit_reviewed_pulls += r.coderabbitExchanges > 0 ? 1 : 0
    t.coderabbit_exchanges += r.coderabbitExchanges
    if (r.localSeconds !== null) {
      t.local_pulls += 1
      t.local_seconds += r.localSeconds
    }
    if (r.checkAttempts !== null) {
      t.check_pulls += 1
      t.check_attempts += r.checkAttempts
    }
    t.first_pull = Math.min(t.first_pull, r.number)
    t.last_pull = Math.max(t.last_pull, r.number)
  }
  return [...models.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, value]) => value)
}

async function gh(args: string[]): Promise<unknown> {
  // Sous Windows, l'installateur de GitHub CLI n'ajoute pas toujours son dossier au PATH des shells déjà ouverts.
  const PATH =
    process.platform === 'win32'
      ? `${process.env.PATH ?? ''};C:\\Program Files\\GitHub CLI`
      : (process.env.PATH ?? '')
  const binary = Bun.which('gh', { PATH })
  if (!binary) throw new Error('GitHub CLI (gh) introuvable.')
  const proc = Bun.spawn([binary, ...args], { stdout: 'pipe', stderr: 'pipe' })
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  if (code !== 0) throw new Error(`gh a échoué (${code}) : ${err.slice(0, 500)}`)
  return JSON.parse(out)
}

const QUERY = `query($endCursor: String) {
  repository(owner: "theonaciri", name: "bugdeloi") {
    pullRequests(states: MERGED, first: 30, after: $endCursor, orderBy: {field: CREATED_AT, direction: ASC}) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title body headRefName createdAt mergedAt
        commits(first: 100) { totalCount nodes { commit { message parents { totalCount } } } }
        comments(first: 100) { totalCount nodes { author { login } body } }
        reviews(first: 100) { totalCount nodes { author { login } body } }
      }
    }
  }
}`

interface Connection<T> {
  totalCount: number
  nodes: T[]
}
interface GraphPull extends Omit<RawPull, 'commits' | 'messages'> {
  commits: Connection<{ commit: { message: string; parents: { totalCount: number } } }>
  comments: Connection<RawMessage>
  reviews: Connection<RawMessage>
}
interface Page {
  data: { repository: { pullRequests: { nodes: GraphPull[] } } }
}

/** Liste REST complète, pour les rares PR qui dépassent les 100 entrées d'une page GraphQL. */
async function restList<T>(path: string): Promise<T[]> {
  const pages = (await gh([
    'api',
    '--paginate',
    '--slurp',
    `repos/${REPOSITORY}/${path}?per_page=100`,
  ])) as T[][]
  return pages.flat()
}

interface RestMessage {
  user: Actor | null
  body: string | null
}

async function messages(connection: Connection<RawMessage>, path: string): Promise<RawMessage[]> {
  if (connection.totalCount <= connection.nodes.length) return connection.nodes
  const items = await restList<RestMessage>(path)
  return items.map((m) => ({ author: m.user, body: m.body ?? '' }))
}

async function commitsOf(node: GraphPull): Promise<RawCommit[]> {
  const { totalCount, nodes } = node.commits
  if (totalCount <= nodes.length) {
    return nodes.map((c) => ({ message: c.commit.message, parents: c.commit.parents.totalCount }))
  }
  const items = await restList<{ commit: { message: string }; parents: unknown[] }>(
    `pulls/${node.number}/commits`,
  )
  return items.map((c) => ({ message: c.commit.message, parents: c.parents.length }))
}

async function toRawPull(node: GraphPull): Promise<RawPull> {
  const { commits: _, comments, reviews, ...pull } = node
  return {
    ...pull,
    commits: await commitsOf(node),
    messages: [
      ...(await messages(comments, `issues/${node.number}/comments`)),
      ...(await messages(reviews, `pulls/${node.number}/reviews`)),
    ],
  }
}

async function main(): Promise<void> {
  const pages = (await gh(['api', 'graphql', '--paginate', '--slurp', '-f', `query=${QUERY}`])) as Page[]
  const nodes = pages.flatMap((p) => p.data.repository.pullRequests.nodes)
  const records: PullRecord[] = []
  let ignored = 0
  for (const node of nodes) {
    const record = parsePull(await toRawPull(node))
    if (record === 'ignored') {
      ignored += 1
      console.warn(`PR #${node.number} ignorée : rôle, famille ou modèle inexploitable.`)
    } else if (record) records.push(record)
  }
  const kept = dedupeTasks(records)
  const dataset: AgentStatsDataset = {
    collected_at: new Date().toISOString(),
    repository: REPOSITORY,
    merged_pulls: nodes.length,
    task_pulls: kept.length,
    ignored_pulls: ignored,
    models: aggregate(kept),
  }
  await Bun.write(OUTPUT, `${JSON.stringify(dataset, null, 2)}\n`)
  console.log(
    `${nodes.length} PR fusionnées, ${kept.length} PR de contribution, ${ignored} ignorée(s), ` +
      `${dataset.models.length} modèles → ${OUTPUT}`,
  )
}

if (import.meta.main) await main()
