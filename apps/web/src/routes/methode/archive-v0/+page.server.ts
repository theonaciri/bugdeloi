import { getAnalysesSummary } from '#lib/server/analyses.ts'
import { CACHE } from '#lib/server/http.ts'
import { getLevelCounts, ingestedCodeTitles } from '#lib/server/queries.ts'
import type { PageServerLoad } from './$types'

/** Page éditoriale + compteurs par niveau de preuve (cache 60 s) et analyses pré-N1. */
export const load: PageServerLoad = async ({ setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.data })
  const [counts, codeTitles] = await Promise.all([getLevelCounts(), ingestedCodeTitles()])
  const a = getAnalysesSummary()
  return {
    counts,
    codeTitles,
    analyses: { total: a.total, byCategory: a.byCategory },
  }
}
