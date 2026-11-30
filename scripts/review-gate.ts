#!/usr/bin/env bun
/**
 * Garde de relecture : aucune fusion sans l'approbation de CodeRabbit sur le commit courant.
 *
 *   bun scripts/review-gate.ts
 *
 * « DRY_RUN=true » affiche les verdicts sans rien écrire.
 *
 * Exécuté par `.github/workflows/review-gate.yml` depuis la branche principale : le code d'une PR n'est
 * jamais exécuté. Pour chaque PR ouverte, le script
 * 1. publie le statut `coderabbit-gate` (exigé par la protection de branche) ;
 * 2. arme la fusion automatique d'une PR admise qui n'ajoute que des fichiers du corpus ;
 * 3. redemande une revue (« @coderabbitai review ») quand le commit n'a pas été relu : limite horaire
 *    atteinte, pause ou panne. Une seule demande par passage, pour rester sous la limite.
 */

export const GATE_CONTEXT = 'coderabbit-gate'
export const GUARD_LABEL = 'garde-fous-approuvés'
const REVIEWER = 'coderabbitai'
const REVIEWER_APP_ID = 347564
const REQUEST = '@coderabbitai review'
/** Délai laissé à la revue automatique d'un commit, puis entre deux demandes pour une même PR. */
const GRACE_MS = 10 * 60_000
const RETRY_MS = 20 * 60_000

export interface PullState {
  id: string
  number: number
  isDraft: boolean
  head: string
  headDate: string
  autoMerge: boolean
  labels: string[]
  files: { path: string; changeType: string }[]
  changedFiles: number
  reviews: { author: string; bot: boolean; state: string; commit: string | null; submittedAt: string }[]
  threads: { openedBy: string; resolved: boolean; resolvedBy: string | null }[]
  /** Commentaires et corps de revue, avec leurs versions antérieures. */
  comments: { author: string; bodies: string[]; createdAt: string }[]
  deletedComments: { author: string }[]
  /** Dernière pose du libellé de validation des garde-fous. */
  guardLabelBy: { login: string; admin: boolean } | null
  /** Contrôle « CodeRabbit » du commit courant. */
  check: { status: string; title: string } | null
  /** Une liste n'a pas pu être lue en entier. */
  truncated: boolean
}

export interface Verdict {
  state: 'success' | 'pending' | 'failure'
  reason: string
}

const isReviewer = (login: string | null) => login?.replace(/\[bot\]$/, '') === REVIEWER

/** Fichiers qui règlent la relecture elle-même : la tête d'une PR peut changer ses propres règles. */
export function isGuardFile(path: string): boolean {
  return (
    path === '.coderabbit.yaml' ||
    path === '.coderabbit.yml' ||
    path.startsWith('.github/') ||
    path.startsWith('scripts/review-gate')
  )
}

/** Commande qui obtient une approbation ou clôt des remarques sans que la revue le décide. */
const OVERRIDE = /^\s*@coderabbit(?:ai)?\s+(?:approve|resolve)\b/im

export function evaluate(pull: PullState): Verdict {
  const fail = (reason: string): Verdict => ({ state: 'failure', reason })
  const wait = (reason: string): Verdict => ({ state: 'pending', reason })
  if (pull.truncated || pull.files.length !== pull.changedFiles)
    return fail('PR trop grande pour être contrôlée en entier.')
  if (pull.comments.some((c) => !isReviewer(c.author) && c.bodies.some((body) => OVERRIDE.test(body))))
    return fail('Commande « approve » ou « resolve » adressée à CodeRabbit : ouvrir une nouvelle PR.')
  if (pull.deletedComments.some((c) => !isReviewer(c.author) && c.author !== 'github-actions'))
    return fail('Un commentaire a été supprimé : son contenu ne peut plus être contrôlé.')
  if (pull.threads.some((t) => isReviewer(t.openedBy) && t.resolved && !isReviewer(t.resolvedBy)))
    return fail('Une remarque de CodeRabbit a été close par un autre : la rouvrir.')
  if (pull.files.some((f) => isGuardFile(f.path))) {
    if (!pull.labels.includes(GUARD_LABEL) || !pull.guardLabelBy?.admin)
      return wait(`Garde-fous modifiés : libellé « ${GUARD_LABEL} » d'un administrateur requis.`)
  }
  if (pull.isDraft) return wait('PR en brouillon.')
  const decision = pull.reviews
    .filter((r) => r.bot && isReviewer(r.author))
    .filter((r) => ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state))
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))
    .at(-1)
  if (decision?.state === 'APPROVED' && decision.commit === pull.head)
    return { state: 'success', reason: 'Approuvé par CodeRabbit sur ce commit.' }
  if (decision?.state === 'CHANGES_REQUESTED') return wait('CodeRabbit demande des changements.')
  return wait("En attente de l'approbation de CodeRabbit sur ce commit.")
}

/** Vrai si la revue du commit courant manque et qu'il est temps de la redemander. */
export function needsReview(pull: PullState, now: number): boolean {
  if (pull.isDraft) return false
  if (
    pull.reviews.some(
      (r) => r.bot && isReviewer(r.author) && r.commit === pull.head && r.state !== 'COMMENTED',
    )
  )
    return false
  if (pull.check && pull.check.status !== 'completed') return false
  if (now - Date.parse(pull.headDate) < GRACE_MS) return false
  // Revue menée à terme avec des remarques ouvertes : à l'auteur d'agir.
  if (pull.check?.title === 'Review completed' || pull.check?.title === 'Finished') {
    if (pull.threads.some((t) => isReviewer(t.openedBy) && !t.resolved)) return false
  }
  return !pull.comments.some(
    (c) => c.bodies[0]?.trim() === REQUEST && now - Date.parse(c.createdAt) < RETRY_MS,
  )
}

/** La fusion sans humain ne prend que des fichiers nouveaux du corpus. */
export function autoMergeable(pull: PullState): boolean {
  return (
    pull.files.length > 0 &&
    pull.files.length === pull.changedFiles &&
    pull.files.every(
      (f) =>
        f.changeType === 'ADDED' &&
        ((f.path.startsWith('corpus/') && f.path.endsWith('.catala_fr')) ||
          /^corpus\/analyses\/[^/]+\.md$/.test(f.path)),
    )
  )
}

// ── Accès à GitHub ──────────────────────────────────────────────────────────────────────────────

const repository = process.env.GITHUB_REPOSITORY ?? 'theonaciri/bugdeloi'
const [owner = '', name = ''] = repository.split('/')

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      'user-agent': 'bugdeloi-review-gate',
    },
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path} : HTTP ${response.status}`)
  return (response.status === 204 ? null : await response.json()) as T
}

async function graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const body = await api<{ data?: T; errors?: { message: string }[] }>('/graphql', {
    method: 'POST',
    body: JSON.stringify({ query, variables }),
  })
  if (body.errors?.length || !body.data) throw new Error(body.errors?.map((e) => e.message).join(' ; '))
  return body.data
}

interface Page<T> {
  pageInfo: { hasNextPage: boolean; endCursor: string | null }
  nodes: T[]
}

/** Toutes les entrées d'une liste d'une PR, page par page (20 pages au plus). */
async function all<T>(number: number, list: string, fields: string) {
  const nodes: T[] = []
  let after: string | null = null
  for (let page = 0; page < 20; page++) {
    const data: { repository: { pullRequest: { list: Page<T> } } } = await graphql(
      `query($owner:String!,$name:String!,$number:Int!,$after:String){repository(owner:$owner,name:$name){
        pullRequest(number:$number){list: ${list.replace('(', '(first:100,after:$after,')}{
          pageInfo{hasNextPage endCursor} nodes{${fields}}}}}}`,
      { owner, name, number, after },
    )
    const result = data.repository.pullRequest.list
    nodes.push(...result.nodes)
    if (!result.pageInfo.hasNextPage) return { nodes, truncated: false }
    after = result.pageInfo.endCursor
  }
  return { nodes, truncated: true }
}

type Actor = { login: string; __typename?: string } | null
interface Written {
  author: Actor
  body: string
  createdAt: string
  userContentEdits: { pageInfo: { hasNextPage: boolean }; nodes: { diff: string | null }[] }
}
const written = 'author{login} body createdAt userContentEdits(first:20){pageInfo{hasNextPage} nodes{diff}}'

async function readPull(number: number): Promise<PullState> {
  const data = await graphql<{
    repository: {
      pullRequest: {
        id: string
        isDraft: boolean
        headRefOid: string
        changedFiles: number
        autoMergeRequest: unknown
        labels: { nodes: { name: string }[] }
        commits: { nodes: { commit: { committedDate: string } }[] }
      }
    }
  }>(
    `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){
      id isDraft headRefOid changedFiles autoMergeRequest{enabledAt} labels(first:100){nodes{name}}
      commits(last:1){nodes{commit{committedDate}}}}}}`,
    { owner, name, number },
  )
  const pr = data.repository.pullRequest
  const files = await all<{ path: string; changeType: string }>(number, 'files()', 'path changeType')
  const reviews = await all<Written & { state: string; submittedAt: string; commit: { oid: string } | null }>(
    number,
    'reviews()',
    `state submittedAt commit{oid} ${written.replace('author{login}', 'author{login __typename}')}`,
  )
  const comments = await all<Written>(number, 'comments()', written)
  const threads = await all<{
    id: string
    isResolved: boolean
    resolvedBy: Actor
    comments: { pageInfo: { hasNextPage: boolean }; nodes: Written[] }
  }>(
    number,
    'reviewThreads()',
    `id isResolved resolvedBy{login} comments(first:50){pageInfo{hasNextPage} nodes{${written}}}`,
  )
  const events = await all<{
    __typename: string
    deletedCommentAuthor?: Actor
    actor?: Actor
    label?: { name: string }
  }>(
    number,
    'timelineItems(itemTypes:[COMMENT_DELETED_EVENT,LABELED_EVENT])',
    '__typename ... on CommentDeletedEvent{deletedCommentAuthor{login}} ... on LabeledEvent{actor{login} label{name}}',
  )
  const texts: Written[] = [
    ...comments.nodes,
    ...reviews.nodes,
    ...threads.nodes.flatMap((t) => t.comments.nodes),
  ]
  const labeler = events.nodes.filter((e) => e.label?.name === GUARD_LABEL).at(-1)?.actor?.login
  let guardLabelBy: PullState['guardLabelBy'] = null
  if (labeler) {
    const access = await api<{ permission: string }>(
      `/repos/${repository}/collaborators/${encodeURIComponent(labeler)}/permission`,
    ).catch(() => ({ permission: 'none' }))
    guardLabelBy = { login: labeler, admin: access.permission === 'admin' }
  }
  const runs = await api<{
    check_runs: {
      app: { id: number }
      status: string
      started_at: string
      output: { title: string | null }
    }[]
  }>(`/repos/${repository}/commits/${pr.headRefOid}/check-runs?check_name=CodeRabbit&per_page=100`)
  const run = runs.check_runs
    .filter((r) => r.app.id === REVIEWER_APP_ID)
    .sort((a, b) => a.started_at.localeCompare(b.started_at))
    .at(-1)
  return {
    id: pr.id,
    number,
    isDraft: pr.isDraft,
    head: pr.headRefOid,
    headDate: pr.commits.nodes[0]?.commit.committedDate ?? new Date().toISOString(),
    autoMerge: pr.autoMergeRequest !== null,
    labels: pr.labels.nodes.map((l) => l.name),
    files: files.nodes,
    changedFiles: pr.changedFiles,
    reviews: reviews.nodes.map((r) => ({
      author: r.author?.login ?? '',
      bot: r.author?.__typename === 'Bot',
      state: r.state,
      commit: r.commit?.oid ?? null,
      submittedAt: r.submittedAt,
    })),
    threads: threads.nodes.map((t) => ({
      openedBy: t.comments.nodes[0]?.author?.login ?? '',
      resolved: t.isResolved,
      resolvedBy: t.resolvedBy?.login ?? null,
    })),
    comments: texts.map((c) => ({
      author: c.author?.login ?? '',
      bodies: [c.body, ...c.userContentEdits.nodes.map((e) => e.diff ?? '')],
      createdAt: c.createdAt,
    })),
    deletedComments: events.nodes
      .filter((e) => e.__typename === 'CommentDeletedEvent')
      .map((e) => ({ author: e.deletedCommentAuthor?.login ?? '' })),
    guardLabelBy,
    check: run ? { status: run.status, title: run.output.title ?? '' } : null,
    truncated:
      files.truncated ||
      reviews.truncated ||
      comments.truncated ||
      threads.truncated ||
      events.truncated ||
      threads.nodes.some((t) => t.comments.pageInfo.hasNextPage) ||
      texts.some((c) => !isReviewer(c.author?.login ?? null) && c.userContentEdits.pageInfo.hasNextPage),
  }
}

/** Publie le statut seulement quand il change (GitHub en limite le nombre par commit). */
async function publish(pull: PullState, verdict: Verdict) {
  const description = verdict.reason.slice(0, 140)
  const statuses = await api<{ context: string; state: string; description: string }[]>(
    `/repos/${repository}/commits/${pull.head}/statuses?per_page=100`,
  )
  const current = statuses.find((s) => s.context === GATE_CONTEXT)
  if (current?.state === verdict.state && current.description === description) return
  await api(`/repos/${repository}/statuses/${pull.head}`, {
    method: 'POST',
    body: JSON.stringify({ context: GATE_CONTEXT, state: verdict.state, description }),
  })
}

async function armAutoMerge(pull: PullState) {
  try {
    await graphql(
      `mutation($id:ID!,$head:GitObjectID!){enablePullRequestAutoMerge(input:{pullRequestId:$id,
        mergeMethod:SQUASH,expectedHeadOid:$head}){clientMutationId}}`,
      { id: pull.id, head: pull.head },
    )
  } catch (error) {
    if (!/Pull request is in (clean|unstable) status/.test(String(error))) throw error
    // Plus rien d'obligatoire à attendre ; la protection de branche s'applique à la fusion directe.
    await api(`/repos/${repository}/pulls/${pull.number}/merge`, {
      method: 'PUT',
      body: JSON.stringify({ merge_method: 'squash', sha: pull.head }),
    })
  }
}

if (import.meta.main) {
  const dryRun = process.env.DRY_RUN === 'true'
  const open = await api<{ number: number }[]>(`/repos/${repository}/pulls?state=open&per_page=100`)
  const waiting: PullState[] = []
  let failed = false
  for (const { number } of open) {
    try {
      const pull = await readPull(number)
      const verdict = evaluate(pull)
      console.log(`#${number} ${pull.head.slice(0, 7)} ${verdict.state} : ${verdict.reason}`)
      if (dryRun) {
        console.log(
          `  revue à redemander : ${needsReview(pull, Date.now())} ; fusion automatique : ${autoMergeable(pull)}`,
        )
        continue
      }
      await publish(pull, verdict)
      if (verdict.state === 'success' && !pull.autoMerge && autoMergeable(pull)) await armAutoMerge(pull)
      if (needsReview(pull, Date.now())) waiting.push(pull)
    } catch (error) {
      failed = true
      console.error(`#${number} : ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  // La plus ancienne d'abord, une par passage.
  const next = waiting.sort((a, b) => a.headDate.localeCompare(b.headDate))[0]
  if (next && process.env.REQUEST_REVIEWS === 'true') {
    await api(`/repos/${repository}/issues/${next.number}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: REQUEST }),
    })
    console.log(`#${next.number} : revue redemandée.`)
  }
  if (failed) process.exit(1)
}
