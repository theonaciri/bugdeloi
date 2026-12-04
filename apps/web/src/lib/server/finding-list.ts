import {
  ABROGATED_REFERENCE_TYPE,
  FINDING_TYPES,
  findingCategory,
  isFindingCategory,
  isFindingStage,
  isRemovedFindingStage,
} from '@bugdeloi/core/findings'
import { FINDINGS_OFFSET_MAX, publicFindingCounts, workingFindings } from './queries.ts'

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
  const requestedPage = params.get('page') ?? ''
  const pageNumber = Number(requestedPage)
  const page =
    /^[0-9]+$/u.test(requestedPage) &&
    pageNumber >= 1 &&
    pageNumber <= Math.floor(FINDINGS_OFFSET_MAX / pageSize) + 1
      ? pageNumber
      : 1

  const [list, counts] = await Promise.all([
    workingFindings({ category, stage, type, limit: pageSize, offset: (page - 1) * pageSize }),
    publicFindingCounts(),
  ])

  return { category, stage, type, removed, counts, list: { ...list, page, pageSize } }
}
