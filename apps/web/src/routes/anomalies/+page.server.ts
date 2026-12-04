import {
  ABROGATED_REFERENCE_TYPE,
  FINDING_TYPES,
  findingCategory,
  isFindingCategory,
} from '@bugdeloi/core/findings'
import { CACHE } from '#lib/server/http.ts'
import { FINDINGS_OFFSET_MAX, publicFindingCounts, workingFindings } from '#lib/server/queries.ts'
import type { PageServerLoad } from './$types'

const pageSize = 20

export const load: PageServerLoad = async ({ url, setHeaders }) => {
  const requestedType = url.searchParams.get('type')
  const requestedCategory = url.searchParams.get('category')
  const category = isFindingCategory(requestedCategory)
    ? requestedCategory
    : requestedType === ABROGATED_REFERENCE_TYPE
      ? 'renvois'
      : 'anomalies'
  const type = FINDING_TYPES.find((value) => value === requestedType && findingCategory(value) === category)
  const requestedPage = url.searchParams.get('page') ?? ''
  const pageNumber = Number(requestedPage)
  const page =
    /^[0-9]+$/u.test(requestedPage) &&
    Number.isSafeInteger(pageNumber) &&
    pageNumber >= 1 &&
    pageNumber <= Math.floor(FINDINGS_OFFSET_MAX / pageSize) + 1
      ? pageNumber
      : 1
  const offset = (page - 1) * pageSize

  setHeaders({ 'cache-control': CACHE.live })
  const [activeList, counts] = await Promise.all([
    workingFindings({ category, type, limit: pageSize, offset }),
    publicFindingCounts(),
  ])

  return {
    category,
    counts,
    list: {
      total: activeList.total,
      items: activeList.items,
      activeType: type ?? null,
      page,
      pageSize,
    },
  }
}
