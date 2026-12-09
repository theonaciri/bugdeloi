import { CACHE } from '#lib/server/http.ts'
import { getPublishedReferenceIndex, isValidLegiarti } from '#lib/server/reference-api.ts'
import type { RequestHandler } from './$types'

const CORS_HEADERS = { 'access-control-allow-origin': '*' } as const

/** Fiche JSON de référence commune pour un article N2–N4 donné (`LEGIARTI…`). */
export const GET: RequestHandler = async ({ params }) => {
  const legiarti = params.legiarti
  if (!isValidLegiarti(legiarti)) {
    return Response.json(
      { error: 'invalid_parameters' },
      { status: 400, headers: { 'cache-control': CACHE.none, ...CORS_HEADERS } },
    )
  }

  const index = getPublishedReferenceIndex()
  if (!index) {
    return Response.json(
      { error: 'reference_unavailable' },
      { status: 503, headers: { 'cache-control': 'no-store', 'retry-after': '5', ...CORS_HEADERS } },
    )
  }
  const article = index.byId.get(legiarti)
  if (!article) {
    return Response.json(
      { error: 'not_found' },
      { status: 404, headers: { 'cache-control': CACHE.notFound, ...CORS_HEADERS } },
    )
  }

  return Response.json(
    {
      version: 'v1',
      generated_at: index.generatedAt,
      article,
    },
    {
      headers: {
        'cache-control': CACHE.data,
        ...CORS_HEADERS,
      },
    },
  )
}
