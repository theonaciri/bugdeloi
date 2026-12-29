import { error } from '@sveltejs/kit'
import { findingTexts } from '#lib/server/finding-texts.ts'
import { CACHE } from '#lib/server/http.ts'
import { findingObservations } from '#lib/server/observations.ts'
import { findingDetail } from '#lib/server/queries.ts'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ params, setHeaders }) => {
  const finding = await findingDetail(params.id)
  if (!finding) error(404, 'Anomalie introuvable')
  const cited = [finding.source?.id, finding.target?.id, ...finding.articles.map((article) => article.id)]
  const articles = [...new Set(cited.filter((id) => id !== undefined))]
  const [texts, observation] = await Promise.all([
    findingTexts(finding),
    findingObservations(finding.id, articles),
  ])
  setHeaders({ 'cache-control': CACHE.live })
  return { finding, texts, observation }
}
