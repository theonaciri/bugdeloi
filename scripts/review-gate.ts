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
 * 2. arme la fusion automatique d'une PR admise qui n'ajoute que des fichiers du corpus.
 *
 * « --request-reviews » fait seulement une autre tâche : redemander la revue (« @coderabbitai review ») d'un
 * commit non relu (limite horaire, pause ou panne), une PR par passage. CodeRabbit ignore les demandes des
 * robots : ce mode tourne sous le compte du mainteneur, par une minuterie locale
 * (`infra/systemd/bugdeloi-review-requests.*`).
 */

export const GATE_CONTEXT = 'coderabbit-gate'
/** Ligne d'une revue (« Comment ») par laquelle un administrateur valide les garde-fous du commit relu. */
export const GUARD_PHRASE = 'garde-fous approuvés'
const REVIEWER = 'coderabbitai'
const REVIEWER_APP_ID = 347564
const ACTIONS_APP_ID = 15368
/** Seule branche protégée : les fusions sans humain n'ont lieu que vers elle. */
const PROTECTED_BRANCH = 'main'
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
  /** Branche visée. */
  base: string
  /** Le contrôle « corpus-check » a réussi sur ce commit. */
  corpusPassed: boolean
  /** Qui a armé la fusion automatique, s'il y en a une. */
  autoMergeBy: string | null
  /** Fichiers de la PR ; « previousPath » est l'ancien chemin d'un fichier renommé. */
  files: { path: string; previousPath?: string; status: string }[]
  changedFiles: number
  reviews: { author: string; bot: boolean; state: string; commit: string | null; submittedAt: string }[]
  threads: { openedBy: string; resolved: boolean; resolvedBy: string | null }[]
  /** Commentaires et corps de revue, avec leurs versions antérieures. */
  comments: { author: string; bodies: string[]; createdAt: string }[]
  deletedComments: { author: string }[]
  /** Revues portant la ligne de validation des garde-fous ; GitHub les lie à un commit. */
  guardApprovals: { admin: boolean; commit: string | null; edited: boolean }[]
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
  const guarded = pull.files.some(
    (f) => isGuardFile(f.path) || (f.previousPath !== undefined && isGuardFile(f.previousPath)),
  )
  if (guarded && !pull.guardApprovals.some((a) => a.admin && a.commit === pull.head && !a.edited))
    return wait(`Garde-fous modifiés : revue « ${GUARD_PHRASE} » d'un administrateur sur ce commit.`)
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
  // La demande d'un robot reste sans effet : elle ne retarde pas celle d'un compte.
  return !pull.comments.some(
    (c) =>
      c.author !== 'github-actions' &&
      c.bodies[0]?.trim() === REQUEST &&
      now - Date.parse(c.createdAt) < RETRY_MS,
  )
}

/** La fusion sans humain ne prend que des fichiers nouveaux du corpus. */
export function autoMergeable(pull: PullState): boolean {
  return (
    pull.files.length > 0 &&
    pull.files.length === pull.changedFiles &&
    pull.files.every(
      (f) =>
        f.status === 'added' &&
        ((f.path.startsWith('corpus/') && f.path.endsWith('.catala_fr')) ||
          /^corpus\/analyses\/[^/]+\.md$/.test(f.path)),
    )
  )
}

/** Une PR telle que la juge un passage. */
export interface Judged {
  id: string
  head: string
  /** Qui a armé la fusion automatique : lu avec la PR, sinon dans la liste des PR ouvertes. */
  autoMergeBy: string | null
  /** Absent si la PR n'a pas pu être lue. */
  pull: PullState | null
  verdict: Verdict
}

/**
 * Fusion sans humain : armée pour une PR admise qui n'ajoute que du corpus, vise la branche protégée et a
 * réussi le contrôle du corpus ; retirée, si le robot l'a armée, dès qu'une condition manque ou que la PR est
 * illisible.
 */
export function mergeAction(
  { autoMergeBy, pull }: Pick<Judged, 'autoMergeBy' | 'pull'>,
  verdict: Verdict,
): 'arm' | 'disarm' | 'none' {
  const allowed =
    pull !== null &&
    verdict.state === 'success' &&
    pull.base === PROTECTED_BRANCH &&
    pull.corpusPassed &&
    autoMergeable(pull)
  const ours = autoMergeBy?.replace(/\[bot\]$/, '') === 'github-actions'
  if (ours && !allowed) return 'disarm'
  return allowed && autoMergeBy === null ? 'arm' : 'none'
}

export interface Effects {
  disarm(id: string): Promise<void>
  publish(head: string, verdict: Verdict): Promise<void>
  arm(pull: PullState): Promise<void>
  report(error: unknown): void
}

function gateVerdict(judged: Judged[], head: string, listTruncated: boolean): Verdict {
  const verdict = strictest(judged.filter((j) => j.head === head).map((j) => j.verdict))
  if (listTruncated && verdict.state !== 'failure') {
    return {
      state: 'failure',
      reason: 'Liste des PR ouvertes incomplète ; nouvel essai au prochain passage.',
    }
  }
  return verdict
}

/**
 * Applique un passage : retire d'abord les fusions que le robot ne doit plus porter, puis publie les statuts et
 * arme. Un retrait qui échoue met le commit en échec et fait retirer les autres fusions du robot sur ce commit,
 * avant toute publication ; rien n'est armé sans statut publié.
 */
export async function apply(judged: Judged[], effects: Effects, listTruncated = false) {
  const stuck = new Set<string>()
  const verdictOf = (head: string): Verdict => {
    if (stuck.has(head))
      return { state: 'failure', reason: 'La fusion armée par le robot n’a pas pu être retirée.' }
    return gateVerdict(judged, head, listTruncated)
  }
  const tried = new Set<Judged>()
  const withdraw = async () => {
    for (const entry of judged) {
      if (tried.has(entry) || mergeAction(entry, verdictOf(entry.head)) !== 'disarm') continue
      tried.add(entry)
      await effects.disarm(entry.id).catch((error) => {
        stuck.add(entry.head)
        effects.report(error)
      })
    }
  }
  await withdraw()
  // Second tour : les PR vues avant l'échec, sur un commit désormais en échec.
  await withdraw()
  for (const entry of judged) {
    const verdict = verdictOf(entry.head)
    try {
      await effects.publish(entry.head, verdict)
      if (entry.pull && mergeAction(entry, verdict) === 'arm') await effects.arm(entry.pull)
    } catch (error) {
      effects.report(error)
    }
  }
}

/** Revue de validation des garde-fous : un « Comment » d'une personne, ni retiré ni autre, portant la ligne. */
export function isGuardReview(review: { author: Actor; state: string; body: string }): boolean {
  return (
    review.author?.__typename === 'User' &&
    review.state === 'COMMENTED' &&
    new RegExp(`^\\s*${GUARD_PHRASE}\\s*$`, 'im').test(review.body)
  )
}

/** Vrai si des versions d'un texte échappent au contrôle (trop nombreuses, effacées ou expurgées). */
export function hidesHistory(text: Pick<Written, 'author' | 'userContentEdits'>): boolean {
  if (isReviewer(text.author?.login ?? null)) return false
  const { pageInfo, nodes } = text.userContentEdits
  return pageInfo.hasNextPage || nodes.some((edit) => edit.diff === null || edit.deletedAt !== null)
}

export interface TargetFilter {
  prNumber?: number | null
  headSha?: string | null
}

/**
 * Restreint le passage à la PR ou au commit déclencheur, tout en gardant toutes les PR ouvertes
 * pointant sur le même commit `head` afin de préserver la règle `strictest`.
 */
export function selectTargets<T extends { number: number; head: { sha: string } }>(
  open: T[],
  filter: TargetFilter,
): T[] {
  if (filter.prNumber != null) {
    const match = open.find((p) => p.number === filter.prNumber)
    if (!match) return []
    const sha = match.head.sha.toLowerCase()
    return open.filter((p) => p.head.sha.toLowerCase() === sha)
  }
  if (filter.headSha) {
    const sha = filter.headSha.toLowerCase()
    return open.filter((p) => p.head.sha.toLowerCase() === sha)
  }
  return open
}

/**
 * Vrai si, après un passage ciblé, une PR non jugée porte désormais un commit `head` présent dans `judged`
 * ou si une PR jugée a changé de commit `head` entre-temps.
 */
export function needsFullSweepAfterScoped(
  judged: Pick<Judged, 'id' | 'head'>[],
  openAfter: { node_id: string; head: { sha: string } }[],
): boolean {
  const judgedById = new Map(judged.map((j) => [j.id, j.head.toLowerCase()]))
  const judgedHeads = new Set(judgedById.values())
  for (const listed of openAfter) {
    const sha = listed.head.sha.toLowerCase()
    const knownHead = judgedById.get(listed.node_id)
    if (knownHead !== undefined) {
      if (knownHead !== sha) return true
    } else if (judgedHeads.has(sha)) {
      return true
    }
  }
  return false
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

/** Toutes les pages d'une liste de l'API REST (30 pages au plus). */
export async function pages<T>(path: string, read: (url: string) => Promise<T[]> = (url) => api<T[]>(url)) {
  const nodes: T[] = []
  for (let page = 1; page <= 30; page++) {
    const batch = await read(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`)
    nodes.push(...batch)
    if (batch.length < 100) return { nodes, truncated: false }
  }
  return { nodes, truncated: true }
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
  userContentEdits: {
    pageInfo: { hasNextPage: boolean }
    nodes: { diff: string | null; deletedAt: string | null }[]
  }
}
const written =
  'author{login} body createdAt userContentEdits(first:20){pageInfo{hasNextPage} nodes{diff deletedAt}}'

/** Ce que l'on sait d'une PR avant d'en avoir tout lu. */
type Glimpse = Pick<Judged, 'id' | 'head' | 'autoMergeBy'>

async function readPull(number: number, seen: (glimpse: Glimpse) => void): Promise<PullState> {
  const data = await graphql<{
    repository: {
      pullRequest: {
        id: string
        isDraft: boolean
        headRefOid: string
        baseRefOid: string
        baseRefName: string
        changedFiles: number
        autoMergeRequest: { enabledBy: { login: string } | null } | null
        commits: { nodes: { commit: { committedDate: string } }[] }
      }
    }
  }>(
    `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){
      id isDraft headRefOid baseRefOid baseRefName changedFiles autoMergeRequest{enabledBy{login}}
      commits(last:1){nodes{commit{committedDate}}}}}}`,
    { owner, name, number },
  )
  const pr = data.repository.pullRequest
  const autoMergeBy = pr.autoMergeRequest ? (pr.autoMergeRequest.enabledBy?.login ?? '') : null
  seen({ id: pr.id, head: pr.headRefOid, autoMergeBy })
  // Les fichiers du commit jugé lui-même, par comparaison entre SHA : lus par numéro de PR, ils pourraient être
  // ceux d'un commit poussé entre-temps. L'API REST donne aussi l'ancien chemin d'un renommage. Elle s'arrête
  // à 300 fichiers : au-delà, le nombre ne concorde plus et la PR est refusée.
  const compared = await api<{ files?: { filename: string; previous_filename?: string; status: string }[] }>(
    `/repos/${repository}/compare/${pr.baseRefOid}...${pr.headRefOid}`,
  )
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
  const events = await all<{ deletedCommentAuthor: Actor }>(
    number,
    'timelineItems(itemTypes:[COMMENT_DELETED_EVENT])',
    '... on CommentDeletedEvent{deletedCommentAuthor{login}}',
  )
  const texts: Written[] = [
    ...comments.nodes,
    ...reviews.nodes,
    ...threads.nodes.flatMap((t) => t.comments.nodes),
  ]
  const guardApprovals: PullState['guardApprovals'] = []
  for (const review of reviews.nodes) {
    if (!isGuardReview(review) || !review.author) continue
    const access = await api<{ permission: string }>(
      `/repos/${repository}/collaborators/${encodeURIComponent(review.author.login)}/permission`,
    ).catch(() => ({ permission: 'none' }))
    guardApprovals.push({
      admin: access.permission === 'admin',
      commit: review.commit?.oid ?? null,
      edited: review.userContentEdits.nodes.length > 0,
    })
  }
  const latestRun = async (check: string, app: number) => {
    const { check_runs } = await api<{
      check_runs: {
        app: { id: number }
        status: string
        conclusion: string | null
        started_at: string
        output: { title: string | null }
      }[]
    }>(`/repos/${repository}/commits/${pr.headRefOid}/check-runs?check_name=${check}&per_page=100`)
    return check_runs
      .filter((r) => r.app.id === app)
      .sort((a, b) => a.started_at.localeCompare(b.started_at))
      .at(-1)
  }
  const run = await latestRun('CodeRabbit', REVIEWER_APP_ID)
  const corpus = await latestRun('corpus-check', ACTIONS_APP_ID)
  return {
    id: pr.id,
    number,
    isDraft: pr.isDraft,
    head: pr.headRefOid,
    base: pr.baseRefName,
    corpusPassed: corpus?.conclusion === 'success',
    headDate: pr.commits.nodes[0]?.commit.committedDate ?? new Date().toISOString(),
    autoMergeBy,
    files: (compared.files ?? []).map((f) => ({
      path: f.filename,
      previousPath: f.previous_filename,
      status: f.status,
    })),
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
    deletedComments: events.nodes.map((e) => ({ author: e.deletedCommentAuthor?.login ?? '' })),
    guardApprovals,
    check: run ? { status: run.status, title: run.output.title ?? '' } : null,
    truncated:
      reviews.truncated ||
      comments.truncated ||
      threads.truncated ||
      events.truncated ||
      threads.nodes.some((t) => t.comments.pageInfo.hasNextPage) ||
      texts.some(hidesHistory),
  }
}

/**
 * Un statut porte sur un commit, que plusieurs PR peuvent partager : le verdict le plus sévère l'emporte.
 */
export function strictest(verdicts: Verdict[]): Verdict {
  const rank = { failure: 0, pending: 1, success: 2 }
  return verdicts.reduce((worst, v) => (rank[v.state] < rank[worst.state] ? v : worst))
}

/** Publie le statut seulement quand il change (GitHub en limite le nombre par commit). */
async function publish(head: string, verdict: Verdict) {
  const description = verdict.reason.slice(0, 140)
  const statuses = await api<{ context: string; state: string; description: string }[]>(
    `/repos/${repository}/commits/${head}/statuses?per_page=100`,
  )
  const current = statuses.find((s) => s.context === GATE_CONTEXT)
  if (current?.state === verdict.state && current.description === description) return
  await api(`/repos/${repository}/statuses/${head}`, {
    method: 'POST',
    body: JSON.stringify({ context: GATE_CONTEXT, state: verdict.state, description }),
  })
}

async function disarmAutoMerge(id: string) {
  await graphql(
    `mutation($id:ID!){disablePullRequestAutoMerge(input:{pullRequestId:$id}){clientMutationId}}`,
    { id },
  )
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
  const requestsOnly = process.argv.includes('--request-reviews')
  const open = await pages<{
    number: number
    node_id: string
    head: { sha: string }
    auto_merge: { enabled_by: { login: string } | null } | null
  }>(`/repos/${repository}/pulls?state=open`)
  const rawPr = process.env.TARGET_PR_NUMBER?.trim() ?? ''
  const rawSha = process.env.TARGET_HEAD_SHA?.trim() ?? ''
  const prNumber = /^\d+$/.test(rawPr) ? Number(rawPr) : null
  const headSha = /^[0-9a-f]{40}$/i.test(rawSha) ? rawSha.toLowerCase() : null
  const initialTargets =
    requestsOnly || open.truncated ? open.nodes : selectTargets(open.nodes, { prNumber, headSha })
  const scoped = initialTargets.length < open.nodes.length
  let judged: Judged[] = []
  let listTruncated = open.truncated
  let failed = listTruncated
  const report = (error: unknown) => {
    failed = true
    console.error(error instanceof Error ? error.message : String(error))
  }
  const judgeAll = async (list: typeof open.nodes, checkHeadDrift: boolean): Promise<boolean> => {
    const out: Judged[] = []
    for (const listed of list) {
      // Remplacé par la lecture de la PR dès sa première réponse : un commit a pu être poussé entre-temps.
      let known: Glimpse = {
        id: listed.node_id,
        head: listed.head.sha,
        autoMergeBy: listed.auto_merge ? (listed.auto_merge.enabled_by?.login ?? '') : null,
      }
      try {
        const pull = await readPull(listed.number, (glimpse) => {
          known = glimpse
        })
        if (checkHeadDrift && known.head.toLowerCase() !== listed.head.sha.toLowerCase()) {
          return false
        }
        const verdict = evaluate(pull)
        out.push({ ...known, pull, verdict })
        console.log(`#${listed.number} ${pull.head.slice(0, 7)} ${verdict.state} : ${verdict.reason}`)
      } catch (error) {
        if (checkHeadDrift && known.head.toLowerCase() !== listed.head.sha.toLowerCase()) {
          return false
        }
        // Une PR illisible ne garde ni un ancien « réussi » ni une fusion armée par le robot.
        out.push({
          ...known,
          pull: null,
          verdict: {
            state: 'failure',
            reason: 'La PR n’a pas pu être contrôlée ; nouvel essai au prochain passage.',
          },
        })
        report(error)
      }
    }
    judged = out
    return true
  }
  const okScoped = await judgeAll(initialTargets, scoped)
  let fallbackNodes: typeof open.nodes | null = null
  if (!okScoped) {
    fallbackNodes = open.nodes
  } else if (scoped && judged.length > 0) {
    const after = await pages<{
      number: number
      node_id: string
      head: { sha: string }
      auto_merge: { enabled_by: { login: string } | null } | null
    }>(`/repos/${repository}/pulls?state=open`)
    if (after.truncated || needsFullSweepAfterScoped(judged, after.nodes)) {
      listTruncated = after.truncated
      failed ||= listTruncated
      fallbackNodes = after.nodes
    }
  }
  if (fallbackNodes) {
    // Un commit a été poussé ou une autre PR a rejoint ce commit pendant la sélection ciblée : balayage complet.
    console.log('Mouvement de commit détecté pendant le passage ciblé : bascule sur le balayage complet.')
    // Si la liste est tronquée, conserver les refus déjà lus sur les PR désormais absentes.
    const retainedFailures = listTruncated
      ? judged.filter((j) => j.verdict.state === 'failure' && !fallbackNodes.some((p) => p.node_id === j.id))
      : []
    await judgeAll(fallbackNodes, false)
    judged.push(...retainedFailures)
  }
  const waiting: PullState[] = []
  if (dryRun) {
    for (const { pull, head } of judged) {
      if (!pull) continue
      const verdict = gateVerdict(judged, head, listTruncated)
      console.log(
        `  #${pull.number} statut ${verdict.state} ; revue à redemander : ${needsReview(pull, Date.now())} ; fusion automatique : ${autoMergeable(pull)}`,
      )
    }
  } else if (requestsOnly) {
    for (const { pull } of judged) if (pull && needsReview(pull, Date.now())) waiting.push(pull)
  } else {
    await apply(judged, { disarm: disarmAutoMerge, publish, arm: armAutoMerge, report }, listTruncated)
  }
  // La plus ancienne d'abord, une par passage.
  const next = waiting.sort((a, b) => a.headDate.localeCompare(b.headDate))[0]
  if (next) {
    await api(`/repos/${repository}/issues/${next.number}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: REQUEST }),
    })
    console.log(`#${next.number} : revue redemandée.`)
  }
  if (failed) process.exit(1)
}
