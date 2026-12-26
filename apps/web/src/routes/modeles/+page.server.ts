import { AGENT_STATS, modelStats } from '#lib/agent-stats.ts'
import { db } from '#lib/server/db.ts'
import { CACHE } from '#lib/server/http.ts'
import { workStats } from '#lib/server/model-stats.ts'
import { flowStats } from '#lib/server/work-flow.ts'
import type { PageServerLoad } from './$types'

/** Relevé du guichet en direct ; relevé des anciennes PR versionné avec le site. */
export const load: PageServerLoad = async ({ setHeaders }) => {
  const [stats, flow] = await Promise.all([
    workStats(db()).catch((error) => {
      console.error('[modeles] relevé du guichet', error)
      return null
    }),
    flowStats(db()).catch((error) => {
      console.error('[modeles] relevé du flux', error)
      return null
    }),
  ])
  setHeaders({ 'cache-control': stats ? CACHE.releve : CACHE.notFound })
  const anciens = modelStats(AGENT_STATS)
    .sort((a, b) => b.articles - a.articles)
    .map((s) => ({
      key: `${s.family}/${s.model}`,
      model: s.model,
      family: s.family,
      pulls: s.pulls,
      articles: s.articles,
      firstPassPulls: s.firstPassPulls,
    }))
  return { stats, flow, anciens, releveAnciens: AGENT_STATS.collected_at }
}
