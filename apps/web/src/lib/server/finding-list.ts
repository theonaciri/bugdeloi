import {
  ABROGATED_REFERENCE_TYPE,
  FINDING_TYPES,
  findingCategory,
  isFindingCategory,
  isFindingStage,
  isRemovedFindingStage,
  PUBLIC_FINDING_STATUSES,
  REMOVED_FINDING_STATUSES,
} from '@bugdeloi/core/findings'
import { finding } from '@bugdeloi/db'
import { and, asc, count, eq, inArray, lt, ne, notInArray, or, sql } from 'drizzle-orm'
import { isRoundingFinding } from '#lib/finding-rounding.ts'
import { db } from './db.ts'
import { FINDINGS_LIMIT_MAX, FINDINGS_OFFSET_MAX, publicFindingCounts, workingFindings } from './queries.ts'

const pageSize = 20

export async function findingList(params: URLSearchParams, cemetery = false) {
  const requestedType = params.get('type')
  const requestedCategory = params.get('category')
  const requestedStage = params.get('stage')
  const removed = cemetery || isRemovedFindingStage(requestedStage)
  const category = isFindingCategory(requestedCategory)
    ? requestedCategory
    : removed
      ? undefined
      : requestedType === ABROGATED_REFERENCE_TYPE
        ? 'renvois'
        : 'anomalies'
  const stage =
    isFindingStage(requestedStage) && isRemovedFindingStage(requestedStage) === removed
      ? requestedStage
      : removed
        ? 'removed'
        : undefined
  const type = FINDING_TYPES.find(
    (value) => value === requestedType && (!category || findingCategory(value) === category),
  )
  const showRounding = params.get('arrondis') === '1' || type === 'ARRONDI'
  const requestedPage = params.get('page') ?? ''
  const pageNumber = Number(requestedPage)
  const page =
    /^[0-9]+$/u.test(requestedPage) &&
    pageNumber >= 1 &&
    pageNumber <= Math.floor(FINDINGS_OFFSET_MAX / pageSize) + 1
      ? pageNumber
      : 1

  const stageFilter =
    stage === undefined
      ? inArray(finding.status, PUBLIC_FINDING_STATUSES)
      : stage === 'removed'
        ? inArray(finding.status, REMOVED_FINDING_STATUSES)
        : eq(finding.status, stage)
  const categoryFilter =
    category === 'renvois'
      ? eq(finding.type, ABROGATED_REFERENCE_TYPE)
      : category === 'anomalies'
        ? ne(finding.type, ABROGATED_REFERENCE_TYPE)
        : undefined
  const typeFilter = type === undefined ? undefined : eq(finding.type, type)
  const baseFilter = and(stageFilter, categoryFilter, typeFilter)

  const [counts, roundingCandidates] = await Promise.all([
    publicFindingCounts(),
    category === 'renvois'
      ? ([] as { id: string; type: string; certificate: unknown }[])
      : db()
          .select({ id: finding.id, type: finding.type, certificate: finding.certificate })
          .from(finding)
          .where(
            and(
              baseFilter,
              or(
                inArray(finding.type, ['ARRONDI', 'DIVERGENCE_SIMULATEUR']),
                sql`${finding.certificate}->>'divergence_kind' = 'arrondi'`,
              ),
            ),
          ),
  ])

  const roundingIds = new Set<string>(
    roundingCandidates.filter((row) => isRoundingFinding(row)).map((row) => row.id),
  )
  const roundingCount = roundingIds.size

  if (showRounding || roundingCount === 0) {
    const raw = await workingFindings({
      category,
      stage,
      type,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    })
    return {
      category,
      stage,
      type,
      removed,
      showRounding,
      roundingCount,
      counts,
      list: {
        total: raw.total,
        items: raw.items.map((item) => ({ ...item, isRounding: roundingIds.has(item.id) })),
        page,
        pageSize,
      },
    }
  }

  const excludeFilter = and(baseFilter, notInArray(finding.id, [...roundingIds]))
  const [totalRows, pageIdRows] = await Promise.all([
    db().select({ total: count() }).from(finding).where(excludeFilter),
    db()
      .select({ id: finding.id })
      .from(finding)
      .where(excludeFilter)
      .orderBy(asc(finding.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
  ])

  const total = totalRows[0]?.total ?? 0
  const targetIds = pageIdRows.map((row) => row.id)
  const firstTargetId = targetIds[0]

  if (!firstTargetId) {
    return {
      category,
      stage,
      type,
      removed,
      showRounding,
      roundingCount,
      counts,
      list: { total, items: [], page, pageSize },
    }
  }

  const targetSet = new Set(targetIds)
  const beforeRows = await db()
    .select({ beforeCount: count() })
    .from(finding)
    .where(and(baseFilter, lt(finding.id, firstTargetId)))
  let cursorOffset = beforeRows[0]?.beforeCount ?? 0

  type PreviewItem = Awaited<ReturnType<typeof workingFindings>>['items'][number]
  const collected = new Map<string, PreviewItem>()
  const batchLimit = Math.min(FINDINGS_LIMIT_MAX, pageSize + roundingCount)

  while (collected.size < targetIds.length) {
    const batch = await workingFindings({
      category,
      stage,
      type,
      limit: batchLimit,
      offset: cursorOffset,
    })
    for (const item of batch.items) {
      if (targetSet.has(item.id)) collected.set(item.id, item)
    }
    if (batch.items.length < batchLimit) break
    cursorOffset += batch.items.length
  }

  const items = targetIds.flatMap((id) => {
    const item = collected.get(id)
    return item ? [{ ...item, isRounding: false }] : []
  })

  return {
    category,
    stage,
    type,
    removed,
    showRounding,
    roundingCount,
    counts,
    list: { total, items, page, pageSize },
  }
}
