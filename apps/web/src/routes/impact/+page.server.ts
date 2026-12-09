import { CACHE } from '#lib/server/http.ts'
import {
  buildImpactExamples,
  impactHref,
  listImpactCodes,
  parseImpactQuery,
  simulateAmendmentImpact,
} from '#lib/server/impact.ts'
import { optional } from '#lib/server/optional.ts'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ url, setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.data })

  const codes = await optional(listImpactCodes(), [], 'liste des codes pour /impact', 2500)
  const examples = buildImpactExamples(codes).map((ex) => ({
    ...ex,
    href: impactHref(ex),
  }))

  const query = parseImpactQuery(url.searchParams)
  if (!query) {
    return {
      codes,
      examples,
      query: null,
      result: null,
    }
  }

  const result = await optional(
    simulateAmendmentImpact(query, codes),
    {
      status: 'not_found' as const,
      query,
      reason: 'article_not_found' as const,
      message: 'La simulation n’a pas pu aboutir dans le délai imparti. Réessayez dans un instant.',
      durationMs: 0,
    },
    'simulation /impact',
    5000,
  )

  return {
    codes,
    examples,
    query,
    result,
  }
}
