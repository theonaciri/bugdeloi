import { joinCommands } from '#lib/join-text.ts'
import { deskUnavailable } from '#lib/server/desk-http.ts'
import { CACHE } from '#lib/server/http.ts'
import { getLevelCounts } from '#lib/server/queries.ts'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ setHeaders, url }) => {
  setHeaders({ 'cache-control': CACHE.live })
  try {
    const levels = await getLevelCounts()
    const totalInForce = Object.values(levels).reduce((sum, n) => sum + n, 0)
    return {
      available: !deskUnavailable(),
      commands: joinCommands(url.origin),
      origin: url.origin,
      statsAvailable: true,
      remaining: levels.N0,
      engaged: totalInForce - levels.N0,
      totalInForce,
    }
  } catch {
    return {
      available: !deskUnavailable(),
      commands: joinCommands(url.origin),
      origin: url.origin,
      statsAvailable: false,
      remaining: 0,
      engaged: 0,
      totalInForce: 0,
    }
  }
}
