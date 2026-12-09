import { CACHE } from '#lib/server/http.ts'
import {
  getPublishedReferenceIndex,
  isValidCodeFilter,
  isValidLegiarti,
  isValidProofLevelFilter,
  REFERENCE_LIMIT_DEFAULT,
  REFERENCE_LIMIT_MAX,
  REFERENCE_OFFSET_MAX,
} from '#lib/server/reference-api.ts'
import type { RequestHandler } from './$types'

const ALLOWED_PARAMS = new Set(['legiarti', 'code', 'level', 'limit', 'offset'])
const CORS_HEADERS = { 'access-control-allow-origin': '*' } as const

/** API publique versionnée v1 — Référence commune des constantes, seuils, taux et dates (N2–N4). */
export const GET: RequestHandler = async ({ url }) => {
  const params = url.searchParams
  const legiarti = params.get('legiarti')
  const code = params.get('code')
  const level = params.get('level')
  const limit = params.get('limit') ?? String(REFERENCE_LIMIT_DEFAULT)
  const offset = params.get('offset') ?? '0'
  const keys = new Set(params.keys())

  if (
    keys.size !== params.size ||
    [...keys].some((key) => !ALLOWED_PARAMS.has(key)) ||
    (legiarti !== null && !isValidLegiarti(legiarti)) ||
    (code !== null && !isValidCodeFilter(code)) ||
    (level !== null && !isValidProofLevelFilter(level)) ||
    !/^[1-9]\d{0,2}$/u.test(limit) ||
    Number(limit) > REFERENCE_LIMIT_MAX ||
    !/^\d{1,10}$/u.test(offset) ||
    Number(offset) > REFERENCE_OFFSET_MAX
  ) {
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
  const filtered = index.articles.filter(
    (article) =>
      (!legiarti || article.legiarti === legiarti) &&
      (!code || article.code === code) &&
      (!level || article.level === level),
  )
  const offsetNum = Number(offset)
  const limitNum = Number(limit)
  const page = filtered.slice(offsetNum, offsetNum + limitNum)

  return Response.json(
    {
      version: 'v1',
      generated_at: index.generatedAt,
      total: filtered.length,
      limit: limitNum,
      offset: offsetNum,
      articles: page,
    },
    {
      headers: {
        'cache-control': CACHE.data,
        ...CORS_HEADERS,
      },
    },
  )
}
