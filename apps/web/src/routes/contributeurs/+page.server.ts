import { CACHE } from '#lib/server/http.ts'
import { contributorsSummary, contributorTotals, getLevelCounts } from '#lib/server/queries.ts'
import type { PageServerLoad } from './$types'

const profileLimit = 100

export const load: PageServerLoad = async ({ setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.live })
  try {
    // Les totaux sont comptés sans limite ; seules les cartes sont limitées à 100.
    const [contributors, totals, levels] = await Promise.all([
      contributorsSummary(profileLimit + 1),
      contributorTotals(),
      getLevelCounts(),
    ])
    const totalInForce = Object.values(levels).reduce((sum, n) => sum + n, 0)
    return {
      available: true,
      contributors: contributors.slice(0, profileLimit),
      hasMoreContributors: contributors.length > profileLimit,
      totalContributors: totals.contributors,
      totalSubmitted: totals.submitted,
      remaining: levels.N0,
      totalInForce,
      engaged: totalInForce - levels.N0,
    }
  } catch {
    return {
      available: false,
      contributors: [],
      hasMoreContributors: false,
      totalContributors: 0,
      totalSubmitted: 0,
      remaining: 0,
      totalInForce: 0,
      engaged: 0,
    }
  }
}
