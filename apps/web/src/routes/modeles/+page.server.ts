import { AGENT_STATS, recommendedSubagentsBySubscription } from '#lib/agent-stats.ts'
import { CACHE } from '#lib/server/http.ts'
import type { PageServerLoad } from './$types'

/** Relevé versionné : la page change au déploiement, sans lire la base. */
export const load: PageServerLoad = ({ setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.editorial })
  return { dataset: AGENT_STATS, recommendations: recommendedSubagentsBySubscription(AGENT_STATS) }
}
