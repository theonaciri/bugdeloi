import { randomUUID } from 'node:crypto'
import { legifranceArticleUrl, sha256Hex } from '@bugdeloi/core/legi'
import {
  type Db,
  type DeskLeaseContext,
  deskTask,
  event,
  legalArticle,
  legalText,
  workError,
  workSubmission,
} from '@bugdeloi/db'
import { and, asc, desc, eq, gt, inArray, isNull, lte, ne, not, or, sql } from 'drizzle-orm'
import {
  alreadyTranslatedTask,
  currentDeskTask,
  neededDeskTask,
  newDeskTask,
  newDeskTaskFilter,
  notaText,
  oracleObjective,
  returnedTaskOrder,
  sectionPathField,
  taskArticle,
  taskLabel,
} from './desk-catalog.ts'
import { catalaPath, compiledCorpusArticles, frozenInterfaces, sectionTitles } from './interfaces.ts'
import type { RoutingStage } from './work-routing.ts'

type TaskRow = typeof deskTask.$inferSelect
type Assignment = {
  /** Article demandé nommément : aucune autre tâche n'est réservée. */
  node?: string
  handle: string
  role: TaskRow['role']
  family: NonNullable<TaskRow['leaseFamily']>
  /** Guichet MCP : bail plus long sans battement, et accès aux suites d'un travail commencé. */
  context?: DeskLeaseContext
  /** Droit de tenter une critique selon les validations observées, jamais selon le nom du modèle. */
  critique?: boolean
  /** Une recommandation par étape n'est essayée que si la tâche est disponible ; toutes les protections restent. */
  stage?: RoutingStage
  /** Service des suites anciennes, avant une recommandation qui commencerait un nouveau travail. */
  urgentOnly?: boolean
  staleOnly?: boolean
}
type BatchAssignment = {
  handle: string
  role?: TaskRow['role']
  family: NonNullable<TaskRow['leaseFamily']>
  limit: number
}
type ReleaseReason = NonNullable<TaskRow['releaseReason']>
export type ClaimedTask = {
  task: TaskRow['payload'] & { id: string; role: TaskRow['role'] }
  lease: string
  expires_at: Date
}

const readWrite = { accessMode: 'read write' } as const
const time = sql`statement_timestamp()`
const RETRY_PAUSE = sql`interval '15 minutes'`
const heartbeatExpiry = sql`${time} + interval '20 minutes'`

/** Bail du guichet MCP : un agent sans tâche de fond ne peut pas envoyer de battement. */
const mcpExpiry = sql`${time} + interval '45 minutes'`

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/**
 * Journal public (append-only) : chaque réservation et chaque libération devient un événement.
 * C'est la seule mémoire du parcours d'une tâche : la ligne `desk_task` ne garde que le dernier bail.
 * Le battement (`/desk/beat`) n'est pas journalisé.
 */
export async function logDeskEvent(
  tx: Tx,
  type: 'desk.claimed' | 'desk.released',
  taskId: string,
  handle: string,
  payload: Record<string, unknown>,
) {
  await tx.insert(event).values({ type, actor: `github:${handle}`, subject: taskId, payload })
}

export async function claimOneInTx(tx: Tx, assignment: Assignment): Promise<ClaimedTask | null> {
  const claimed = await reserveInTx(tx, assignment)
  if (claimed) {
    const unit = claimed.task.legal_units[0]
    await logDeskEvent(tx, 'desk.claimed', claimed.task.id, assignment.handle.toLowerCase(), {
      role: assignment.role,
      family: assignment.family,
      legiarti: unit?.legiarti ?? null,
      label: taskLabel(claimed.task),
    })
  }
  return claimed
}

/** Une session qui a renoncé à une tâche ne la reçoit plus, à aucune étape. */
const pasRenoncee = (session: string) => sql`not exists (select 1 from ${workError}
  where ${workError.taskId} = ${deskTask.id} and ${workError.session} = ${session} and ${workError.code} = 'ABANDON')`

/** Priorité d'une fiche rédigée qui attend son critique. */
export const PRIORITE_CRITIQUE = 25
/** Une première traduction reste accessible par lots et respecte la pause du pseudo. */
export const FICHE_RELUE = 5
/** Baux antérieurs au 25/12 : conserver le formulaire déjà remis, pas une habilitation par modèle. */
const ANCIEN_MODE_REDACTION = /opus|sonnet|fable|gpt-6|gemini-(?:4(?!-hydrogen)|pro|helium)/i
export const classementDuBail = (context: DeskLeaseContext) =>
  context.tri ?? (!ANCIEN_MODE_REDACTION.test(context.model) && context.role !== 'translate')

/**
 * Dépôt fait depuis la réouverture d'une traduction publiée. Une lecture ou un refus plus ancien porte sur un programme
 * que la publication a remplacé : le reprendre effacerait ce qui est en ligne.
 */
export const depotDuCycle = sql`${workSubmission.createdAt} > coalesce((
  select (t.payload->'retraduction'->>'depuis')::timestamptz from desk_task t where t.id = ${workSubmission.taskId}
), '-infinity')`

/** Suite d'un travail commencé, à servir avant tout autre, jamais à une session qui a déjà travaillé sur l'article. */
const prioriteEtape = (stage?: RoutingStage) => {
  switch (stage) {
    case 'redaction':
      return and(eq(deskTask.priority, FICHE_RELUE), sql`not (${deskTask.payload} ? 'revision')`)
    case 'correction':
      return and(
        gt(deskTask.priority, 0),
        ne(deskTask.priority, PRIORITE_CRITIQUE),
        or(ne(deskTask.priority, FICHE_RELUE), sql`${deskTask.payload} ? 'revision'`),
      )
    case 'relecture':
      return eq(deskTask.priority, PRIORITE_CRITIQUE)
    case 'traduction':
      return eq(deskTask.priority, FICHE_RELUE) // traité par le chemin normal
    case 'tests':
      return eq(deskTask.priority, 10)
    case 'arbitrage':
      return eq(deskTask.priority, 20)
    case 'correction_traduction':
      return and(gt(deskTask.priority, FICHE_RELUE), ne(deskTask.priority, 10), ne(deskTask.priority, 20))
    default:
      return undefined
  }
}

async function urgentTask(
  tx: Tx,
  role: TaskRow['role'],
  session: string,
  critique: boolean,
  family: string,
  stage?: RoutingStage,
  staleOnly = false,
) {
  const [row] = await tx
    .select({ id: deskTask.id })
    .from(deskTask)
    .where(
      and(
        eq(deskTask.role, role),
        gt(deskTask.priority, role === 'translate' ? FICHE_RELUE : 0),
        prioriteEtape(stage),
        staleOnly
          ? or(isNull(deskTask.touchedAt), lte(deskTask.touchedAt, sql`${time} - interval '30 minutes'`))
          : undefined,
        isNull(deskTask.completedAt),
        or(isNull(deskTask.leaseExpiresAt), lte(deskTask.leaseExpiresAt, time)),
        currentDeskTask,
        not(alreadyTranslatedTask),
        // Le critique d'une fiche vient d'une autre famille que son auteur.
        sql`not (${deskTask.priority} = ${PRIORITE_CRITIQUE} and exists (select 1 from ${workSubmission}
          where ${workSubmission.taskId} = ${deskTask.id} and ${workSubmission.status} = 'a_critiquer'
            and ${workSubmission.family} = ${family}))`,
        // Les tests aveugles viennent d'une autre famille déclarée et d'une autre session.
        sql`not (${deskTask.role} = 'translate' and ${deskTask.priority} = 10 and exists (select 1 from ${workSubmission}
          where ${workSubmission.taskId} = ${deskTask.id} and ${workSubmission.status} = 'lecture'
            and ${depotDuCycle} and ${workSubmission.family} = ${family}))`,
        critique ? undefined : ne(deskTask.priority, PRIORITE_CRITIQUE),
        sql`not exists (select 1 from ${workSubmission}
          where ${workSubmission.taskId} = ${deskTask.id} and ${workSubmission.session} = ${session})`,
        pasRenoncee(session),
      ),
    )
    // Une fiche écrite passe devant une fiche à reprendre : finir avant de commencer.
    .orderBy(
      ...(staleOnly ? [sql`${deskTask.touchedAt} asc nulls last`] : []),
      desc(sql`${deskTask.priority} = ${PRIORITE_CRITIQUE}`),
      desc(deskTask.priority),
      asc(deskTask.touchedAt),
      asc(deskTask.id),
    )
    .limit(1)
    .for('update', { skipLocked: true })
  return row
}

/** Une fiche v1 peut être intégrée avant que sa première traduction existe dans desk_task. */
export async function nouvelleTraductionRelue(tx: Tx) {
  const fiches = await tx
    .select({ node: workSubmission.node, path: workSubmission.path, hash: workSubmission.textSha256 })
    .from(workSubmission)
    .where(
      and(
        eq(workSubmission.role, 'analyst'),
        eq(workSubmission.status, 'integree'),
        sql`not exists (select 1 from ${deskTask} where ${deskTask.role} = 'translate' and ${deskTask.payload}->>'node' = ${workSubmission.node})`,
      ),
    )
  const specs = frozenInterfaces()
  const ids = fiches.flatMap((f) => {
    const spec = specs.get(f.node)
    return spec?.analysisFile && spec.analysisFile === f.path && spec.hash === f.hash ? [f.node] : []
  })
  if (!ids.length) return undefined
  const [article] = await tx
    .select(taskArticle)
    .from(legalArticle)
    .innerJoin(legalText, eq(legalText.id, legalArticle.textId))
    .where(and(inArray(legalArticle.id, ids), newDeskTaskFilter('translate')))
    .orderBy(legalArticle.id)
    .limit(1)
    .for('update', { of: legalArticle, skipLocked: true })
  return article
}

async function reserveInTx(
  tx: Tx,
  { handle, role, family, context, critique, node, stage, urgentOnly, staleOnly }: Assignment,
): Promise<ClaimedTask | null> {
  // Le classement est une tâche explicite et facultative, accessible à tous les modèles.
  const tri = context?.tri === true
  const urgent =
    context && !tri && !node
      ? await urgentTask(tx, role, context.session, critique ?? true, family, stage, staleOnly)
      : undefined
  // Une révision peut être prioritaire (30), mais aussi remise à zéro après un nouveau contrat de traduction,
  // ou laissée à zéro lors de la reprise d'une ancienne exclusion. Cherche donc ces tâches existantes également.
  const reprise = stage === 'correction' || stage === 'correction_traduction'
  if (!urgent && (urgentOnly || (stage && stage !== 'redaction' && stage !== 'traduction' && !reprise)))
    return null
  let relue =
    !urgent && !node && context && role === 'translate' && !reprise
      ? await nouvelleTraductionRelue(tx)
      : undefined
  const [available] =
    urgent || relue
      ? [urgent]
      : await tx
          .select({ id: deskTask.id })
          .from(deskTask)
          .where(
            and(
              eq(deskTask.role, role),
              node ? sql`${deskTask.payload}->>'node' = ${node}` : undefined,
              role === 'translate' ? inArray(deskTask.priority, [0, FICHE_RELUE]) : eq(deskTask.priority, 0),
              stage === 'redaction' ? sql`not (${deskTask.payload} ? 'revision')` : undefined,
              stage === 'correction' ? sql`${deskTask.payload} ? 'revision'` : undefined,
              stage === 'traduction' ? sql`not (${deskTask.payload} ? 'retraduction')` : undefined,
              stage === 'correction_traduction' ? sql`${deskTask.payload} ? 'retraduction'` : undefined,
              currentDeskTask,
              neededDeskTask,
              context ? pasRenoncee(context.session) : undefined,
              tri
                ? sql`(not (${deskTask.payload} ? 'revision') or ${deskTask.payload}->'revision'->>'exclusion' = 'true') and not exists (select 1 from ${workSubmission}
                    where ${workSubmission.taskId} = ${deskTask.id}
                      and ${workSubmission.textSha256} = ${deskTask.payload}->'legal_units'->0->>'text_sha256')`
                : undefined,
              isNull(deskTask.completedAt),
              or(isNull(deskTask.leaseExpiresAt), lte(deskTask.leaseExpiresAt, time)),
              // Une même flotte partage souvent un seul pseudo : la pause évite de reprendre aussitôt la tâche rendue,
              // sans la cacher pour toujours. Les autres pseudos la reçoivent sans attendre.
              or(
                isNull(deskTask.releaseReason),
                isNull(deskTask.touchedAt),
                isNull(deskTask.leaseHandle),
                ne(deskTask.leaseHandle, handle.toLowerCase()),
                lte(deskTask.touchedAt, sql`${time} - ${RETRY_PAUSE}`),
              ),
            ),
          )
          .orderBy(desc(deskTask.priority), ...returnedTaskOrder)
          .limit(1)
          .for('update', { skipLocked: true })
  const lease = randomUUID()
  const reservation = {
    leaseDigest: sha256Hex(lease),
    leaseHandle: handle.toLowerCase(),
    leaseFamily: family,
    leaseStartedAt: time,
    leaseExpiresAt: context ? mcpExpiry : heartbeatExpiry,
    leaseContext: context ?? null,
    touchedAt: time,
    releaseReason: null,
  }
  const returned = { id: deskTask.id, payload: deskTask.payload, expires_at: deskTask.leaseExpiresAt }

  if (available) {
    const [row] = await tx
      .update(deskTask)
      .set(reservation)
      .where(eq(deskTask.id, available.id))
      .returning(returned)
    if (!row?.expires_at) throw new Error('Échéance du nouveau bail absente')
    const unitId = row.payload.legal_units[0]?.legiarti
    const [article] = unitId
      ? await tx
          .select({ notaHtml: legalArticle.notaHtml, sectionId: legalArticle.sectionId })
          .from(legalArticle)
          .where(eq(legalArticle.id, unitId))
      : []
    const compiledOracle = role === 'oracle' && unitId ? compiledCorpusArticles().get(unitId) : undefined
    const payload = article
      ? await (async () => {
          const sections = await sectionTitles(tx, article.sectionId)
          const { nota: _nota, section_path: _sectionPath, ...contextPack } = row.payload.context_pack
          return {
            ...row.payload,
            ...(compiledOracle
              ? {
                  interface: compiledOracle.interface,
                  module: compiledOracle.moduleName,
                  blind_to: [compiledOracle.file],
                }
              : {}),
            context_pack: {
              ...contextPack,
              ...(compiledOracle ? { objective: oracleObjective(compiledOracle) } : {}),
              ...notaText(article.notaHtml),
              ...sectionPathField(sections),
            },
          }
        })()
      : row.payload
    return { task: { ...payload, id: row.id, role }, lease, expires_at: row.expires_at }
  }
  if (reprise || (role !== 'analyst' && role !== 'translate' && role !== 'oracle')) return null

  for (;;) {
    const [article] = relue
      ? [relue]
      : await tx
          .select(taskArticle)
          .from(legalArticle)
          .innerJoin(legalText, eq(legalText.id, legalArticle.textId))
          .where(and(newDeskTaskFilter(role), node ? eq(legalArticle.id, node) : undefined))
          .orderBy(legalArticle.id)
          .limit(1)
          .for('update', { of: legalArticle, skipLocked: true })
    relue = undefined
    if (!article) return null

    const spec = role === 'translate' ? frozenInterfaces().get(article.id) : undefined
    const sections = await sectionTitles(tx, article.sectionId)
    const path =
      spec && !spec.path ? catalaPath(article.textId, sections, article.articleNumber, article.id) : undefined
    const others = article.versionIds.filter((v) => v !== article.id)
    const otherVersions = others.length
      ? (
          await tx
            .select({ id: legalArticle.id, dateDebut: legalArticle.dateDebut, dateFin: legalArticle.dateFin })
            .from(legalArticle)
            .where(inArray(legalArticle.id, others))
            .orderBy(asc(legalArticle.dateDebut))
        ).map((v) => ({
          legiarti: v.id,
          date_debut: v.dateDebut,
          date_fin: v.dateFin,
          source_url: legifranceArticleUrl(v.id),
        }))
      : []
    const task = newDeskTask(article, role, path, otherVersions, sections)
    const [row] = await tx
      .insert(deskTask)
      .values({ ...task, ...reservation })
      .onConflictDoNothing()
      .returning(returned)
    if (row?.expires_at)
      return { task: { ...row.payload, id: row.id, role }, lease, expires_at: row.expires_at }
  }
}

export async function claimTask(db: Db, assignment: Assignment): Promise<ClaimedTask | null> {
  return db.transaction((tx) => claimOneInTx(tx, assignment), readWrite)
}

/** Tâches réservées par transaction : une grosse demande devient une suite de transactions courtes, qui ne
 *  tiennent ni les verrous du catalogue ni le `transaction_timeout` de 6 s du guichet (/desk/*). */
export const CLAIM_CHUNK = 5

/** Budget temps avant de lancer une tranche supplémentaire : même si la dernière tranche frôle le
 *  `transaction_timeout` SQL de 6 s, la réponse partielle part avant l'abandon du CLI (`tools/bdl.sh`, 15 s)
 *  et aucun bail validé n'est perdu sans son jeton. */
export const CLAIM_BUDGET_MS = 8_000

/**
 * Calcule et attribue à la volée jusqu'à `limit` tâches (défaut 20), par transactions d'au plus `chunk` tâches.
 * Si `role` est omis, attribue d'abord des tâches `analyst`, puis complète avec `translate` s'il n'y en a plus.
 * Aucun plafond de baux actifs par pseudo ni budget par adresse.
 * Si une tranche échoue après d'autres ou si le budget temps est atteint, les baux déjà attribués sont rendus
 * au client plutôt que perdus.
 */
export async function claimTasks(
  db: Db,
  { handle, role, family, limit }: BatchAssignment,
  { chunk = CLAIM_CHUNK, budgetMs = CLAIM_BUDGET_MS, now = Date.now } = {},
): Promise<ClaimedTask[]> {
  const claimed: ClaimedTask[] = []
  const started = now()
  const rolesToTry: TaskRow['role'][] = role ? [role] : ['analyst', 'translate', 'oracle']
  let roleIndex = 0
  while (claimed.length < limit && roleIndex < rolesToTry.length) {
    if (claimed.length > 0 && now() - started >= budgetMs) break
    let batch: { tasks: ClaimedTask[]; exhausted: boolean }
    try {
      batch = await db.transaction(async (tx) => {
        const room = Math.min(chunk, limit - claimed.length)
        const tasks: ClaimedTask[] = []
        while (tasks.length < room) {
          const next = await claimOneInTx(tx, {
            handle,
            role: rolesToTry[roleIndex] as TaskRow['role'],
            family,
          })
          if (!next) return { tasks, exhausted: true }
          tasks.push(next)
        }
        return { tasks, exhausted: false }
      }, readWrite)
    } catch (error) {
      if (!claimed.length) throw error
      console.error('Réservation interrompue après', claimed.length, 'tâches :', error)
      break
    }
    claimed.push(...batch.tasks)
    if (batch.exhausted) roleIndex++
  }
  return claimed
}

const renewal = sql`least(${heartbeatExpiry}, ${deskTask.leaseStartedAt} + interval '6 hours')`

export function beatResults(leases: string[], renewed: Map<string, Date>) {
  return leases.map((lease) => {
    const expiry = renewed.get(sha256Hex(lease))
    return expiry ? { lease, status: 200, expires_at: expiry.toISOString() } : { lease, status: 410 }
  })
}

export async function renewLeases(db: Db, leases: string[]) {
  const matches = inArray(
    deskTask.leaseDigest,
    leases.map((value) => sha256Hex(value)),
  )
  return db.transaction(async (tx) => {
    // Ordre stable pour les lots qui se chevauchent. Lire l'heure après l'attente des verrous.
    const locked = await tx
      .select({ id: deskTask.id })
      .from(deskTask)
      .where(matches)
      .orderBy(deskTask.id)
      .for('update')
    const renewed = new Map<string, Date>()
    if (locked.length) {
      const rows = await tx
        .update(deskTask)
        .set({ leaseExpiresAt: renewal })
        .where(
          and(
            inArray(
              deskTask.id,
              locked.map((row) => row.id),
            ),
            gt(deskTask.leaseExpiresAt, time),
          ),
        )
        .returning({ digest: deskTask.leaseDigest, expiry: deskTask.leaseExpiresAt })
      for (const { digest, expiry } of rows) if (digest && expiry) renewed.set(digest, expiry)
    }
    return beatResults(leases, renewed)
  }, readWrite)
}

export async function updateLease(db: Db, lease: string, reason?: ReleaseReason) {
  return db.transaction(async (tx) => {
    const leaseMatches = eq(deskTask.leaseDigest, sha256Hex(lease))
    const [current] = await tx
      .select({
        id: deskTask.id,
        role: deskTask.role,
        handle: deskTask.leaseHandle,
        family: deskTask.leaseFamily,
        payload: deskTask.payload,
      })
      .from(deskTask)
      .where(leaseMatches)
      .for('update')
    if (!current) {
      // Dépôt rejoué (réponse perdue, reprise d'un lot) sous le jeton déjà rendu « submitted » : confirmé sans
      // nouvel événement. Tout autre usage d'un jeton consommé reste refusé.
      if (reason !== 'submitted') return null
      const [done] = await tx
        .select({ id: deskTask.id })
        .from(deskTask)
        .where(eq(deskTask.submittedLeaseDigest, sha256Hex(lease)))
      return done ? { expires_at: null } : null
    }

    // L'heure est lue au début de l'UPDATE, après toute attente du verrou.
    const [row] = await tx
      .update(deskTask)
      .set(
        reason
          ? {
              leaseDigest: null,
              leaseExpiresAt: null,
              releaseReason: reason,
              touchedAt: time,
              completedAt: reason === 'submitted' ? time : null,
              submittedLeaseDigest: reason === 'submitted' ? sha256Hex(lease) : null,
            }
          : {
              leaseExpiresAt: renewal,
            },
      )
      .where(and(eq(deskTask.id, current.id), gt(deskTask.leaseExpiresAt, time)))
      .returning({ expires_at: deskTask.leaseExpiresAt })
    if (row && reason) {
      await logDeskEvent(tx, 'desk.released', current.id, current.handle ?? 'anonymous', {
        role: current.role,
        family: current.family,
        reason,
        legiarti: current.payload.legal_units[0]?.legiarti ?? null,
        label: taskLabel(current.payload),
      })
    }
    return row ?? null
  }, readWrite)
}
