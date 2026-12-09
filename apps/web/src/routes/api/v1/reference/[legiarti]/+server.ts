import { CACHE } from '#lib/server/http.ts'
import { getReferenceIndex, isValidLegiarti } from '#lib/server/reference-api.ts'
import type { RequestHandler } from './$types'

/** Fiche JSON de référence commune pour un article N2–N4 donné (`LEGIARTI…`). */
export const GET: RequestHandler = async ({ params }) => {
  const legiarti = params.legiarti
  if (!isValidLegiarti(legiarti)) {
    return Response.json(
      { error: 'invalid_parameters' },
      { status: 400, headers: { 'cache-control': CACHE.none } },
    )
  }

  try {
    const index = await getReferenceIndex()
    const article = index.byId.get(legiarti)
    if (!article) {
      return Response.json(
        { error: 'not_found' },
        { status: 404, headers: { 'cache-control': CACHE.notFound, 'access-control-allow-origin': '*' } },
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
          'access-control-allow-origin': '*',
        },
      },
    )
  } catch {
    return Response.json(
      { error: 'reference_unavailable' },
      { status: 503, headers: { 'cache-control': 'no-store', 'retry-after': '30' } },
    )
  }
}
