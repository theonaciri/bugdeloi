import { randomUUID } from 'node:crypto'
import { legifranceArticleUrl, sha256Hex } from '@bugdeloi/core/legi'
import { type Db, deskTask, event, legalArticle, legalText } from '@bugdeloi/db'
import { and, asc, eq, gt, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm'
import {
  currentDeskTask,
  neededDeskTask,
  newDeskTask,
  newDeskTaskFilter,
  notaText,
  oracleObjective,
  sectionPathField,
  taskArticle,
  taskLabel,
} from './desk-catalog.ts'
import { catalaPath, compiledCorpusArticles, frozenInterfaces, sectionTitles } from './interfaces.ts'

type TaskRow = typeof deskTask.$inferSelect
type Assignment = {
  handle: string
  role: TaskRow['role']
  family: NonNullable<TaskRow['leaseFamily']>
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
const heartbeatExpiry = sql`${time} + interval '20 minutes'`

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/**
 * Journal public (append-only) : chaque réservation et chaque libération devient un événement.
 * C'est la seule mémoire du parcours d'une tâche : la ligne `desk_task` ne garde que le dernier bail.
 * Le battement (`/desk/beat`) n'est pas journalisé.
 */
async function logDeskEvent(
  tx: Tx,
  type: 'desk.claimed' | 'desk.released',
  taskId: string,
  handle: string,
  payload: Record<string, unknown>,
) {
  await tx.insert(event).values({ type, actor: `github:${handle}`, subject: taskId, payload })
}

async function claimOneInTx(tx: Tx, assignment: Assignment): Promise<ClaimedTask | null> {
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

async function reserveInTx(tx: Tx, { handle, role, family }: Assignment): Promise<ClaimedTask | null> {
  const [available] = await tx
    .select({ id: deskTask.id })
    .from(deskTask)
    .where(
      and(
        eq(deskTask.role, role),
        currentDeskTask,
        neededDeskTask,
        isNull(deskTask.completedAt),
        or(isNull(deskTask.leaseExpiresAt), lte(deskTask.leaseExpiresAt, time)),
        // Une tâche rendue avec un motif revient en tête pour les autres, pas pour la personne qui vient de
        // la rendre : sans cela elle la reprend sans fin. Un bail expiré (sans motif) reste repris.
        or(
          isNull(deskTask.releaseReason),
          isNull(deskTask.leaseHandle),
          ne(deskTask.leaseHandle, handle.toLowerCase()),
        ),
      ),
    )
    .orderBy(deskTask.id)
    .limit(1)
    .for('update', { skipLocked: true })
  const lease = randomUUID()
  const reservation = {
    leaseDigest: sha256Hex(lease),
    leaseHandle: handle.toLowerCase(),
    leaseFamily: family,
    leaseStartedAt: time,
    leaseExpiresAt: heartbeatExpiry,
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
  if (role !== 'analyst' && role !== 'translate' && role !== 'oracle') return null

  for (;;) {
    const [article] = await tx
      .select(taskArticle)
      .from(legalArticle)
      .innerJoin(legalText, eq(legalText.id, legalArticle.textId))
      .where(newDeskTaskFilter(role))
      .orderBy(legalArticle.id)
      .limit(1)
      .for('update', { of: legalArticle, skipLocked: true })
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

/** Baux actifs au plus par pseudo (proposition à ajuster). `anonymous` en est exempté : ce pseudo par défaut
 *  est partagé par tous ; il reste borné par le budget de tâches par adresse (`DESK_TASKS_PER_HOUR`). */
export const MAX_ACTIVE_LEASES_PER_HANDLE = 1000
/** Tâches réservées par transaction : une grosse demande devient une suite de transactions courtes, qui ne
 *  tiennent pas les verrous du catalogue le temps de 1 000 réservations. */
export const CLAIM_CHUNK = 50

async function activeLeases(tx: Tx, handle: string) {
  const [row] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(deskTask)
    .where(
      and(eq(deskTask.leaseHandle, handle), isNull(deskTask.completedAt), gt(deskTask.leaseExpiresAt, time)),
    )
  return row?.count ?? 0
}

/**
 * Calcule et attribue à la volée jusqu'à `limit` tâches (défaut 20), par transactions d'au plus `chunk` tâches.
 * Si `role` est omis, attribue d'abord des tâches `analyst`, puis complète avec `translate` s'il n'y en a plus.
 * Un pseudo ne dépasse pas `maxActive` baux actifs : le compte se fait sous un verrou consultatif propre au
 * pseudo, si bien que deux demandes simultanées du même pseudo ne le franchissent pas ensemble.
 * Si une tranche échoue après d'autres, les baux déjà attribués sont rendus au client plutôt que perdus.
 */
export async function claimTasks(
  db: Db,
  { handle, role, family, limit }: BatchAssignment,
  { maxActive = MAX_ACTIVE_LEASES_PER_HANDLE, chunk = CLAIM_CHUNK } = {},
): Promise<ClaimedTask[]> {
  const owner = handle.toLowerCase()
  const capped = owner !== 'anonymous'
  const claimed: ClaimedTask[] = []
  const rolesToTry: TaskRow['role'][] = role ? [role] : ['analyst', 'translate', 'oracle']
  let roleIndex = 0
  while (claimed.length < limit && roleIndex < rolesToTry.length) {
    let batch: { tasks: ClaimedTask[]; exhausted: boolean; full: boolean }
    try {
      batch = await db.transaction(async (tx) => {
        let room = Math.min(chunk, limit - claimed.length)
        if (capped) {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`desk:${owner}`}, 0))`)
          room = Math.min(room, maxActive - (await activeLeases(tx, owner)))
          if (room <= 0) return { tasks: [], exhausted: false, full: true }
        }
        const tasks: ClaimedTask[] = []
        while (tasks.length < room) {
          const next = await claimOneInTx(tx, {
            handle,
            role: rolesToTry[roleIndex] as TaskRow['role'],
            family,
          })
          if (!next) return { tasks, exhausted: true, full: false }
          tasks.push(next)
        }
        return { tasks, exhausted: false, full: false }
      }, readWrite)
    } catch (error) {
      if (!claimed.length) throw error
      console.error('Réservation interrompue après', claimed.length, 'tâches :', error)
      break
    }
    claimed.push(...batch.tasks)
    if (batch.full) break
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
