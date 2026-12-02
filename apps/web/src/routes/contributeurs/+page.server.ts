import { CACHE } from '#lib/server/http.ts'
import { contributorsSummary, getLevelCounts } from '#lib/server/queries.ts'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.live })
  try {
    const [contributors, levels] = await Promise.all([contributorsSummary(100), getLevelCounts()])
    const totalInForce = Object.values(levels).reduce((sum, n) => sum + n, 0)
    const totalSubmitted = contributors.reduce((sum, c) => sum + c.submitted, 0)
    return {
      contributors,
      totalSubmitted,
      remaining: levels.N0,
      totalInForce,
      engaged: totalInForce - levels.N0,
    }
  } catch {
    return {
      contributors: [],
      totalSubmitted: 0,
      remaining: 0,
      totalInForce: 0,
      engaged: 0,
    }
  }
}
