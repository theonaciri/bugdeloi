import { FINDING_TYPES } from '@bugdeloi/core/findings'
import { CACHE } from '#lib/server/http.ts'
import {
  FINDINGS_OFFSET_MAX,
  publicFindingCounts,
  validatedFindings,
  workingFindings,
} from '#lib/server/queries.ts'
import type { PageServerLoad } from './$types'

const pageSize = 20

export const load: PageServerLoad = async ({ url, setHeaders }) => {
  const requestedType = url.searchParams.get('type')
  const type = FINDING_TYPES.find((value) => value === requestedType)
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
  const [findings, activeList, counts] = await Promise.all([
    validatedFindings(),
    workingFindings({ status: 'reproduced', type, limit: pageSize, offset }),
    publicFindingCounts(),
  ])

  return {
    findings,
    counts,
    reproduced: {
      total: activeList.total,
      items: activeList.items,
      activeType: type ?? null,
      page,
      pageSize,
    },
  }
}
