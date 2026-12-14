import { LEGIARTI_RE } from '@bugdeloi/core/legi'
import { legalArticle } from '@bugdeloi/db/schema'
import { inArray } from 'drizzle-orm'
import { db } from '#lib/server/db.ts'
import { createDeskRateLimiter } from '#lib/server/desk-http.ts'
import { CACHE } from '#lib/server/http.ts'

const limit = createDeskRateLimiter()
const headers = { 'cache-control': CACHE.none }

// Même version que get_article, sans charger les liens, les sections ni les versions voisines.
async function loadRows(ids: string[]) {
  return db()
    .select({ id: legalArticle.id, textSha256: legalArticle.textSha256, dateDebut: legalArticle.dateDebut })
    .from(legalArticle)
    .where(inArray(legalArticle.id, ids))
}
export async function legiBatch(url: URL, getClientAddress: () => string, load = loadRows) {
  let address = ''
  try {
    address = getClientAddress()
  } catch {
    /* quota commun sans adresse */
  }
  const limited = limit(address)
  if (limited) {
    limited.headers.set('cache-control', CACHE.none)
    return limited
  }
  const ids = url.searchParams.get('ids')?.split(',') ?? []
  if (
    url.searchParams.size !== 1 ||
    !ids.length ||
    ids.length > 100 ||
    !ids.every((id) => LEGIARTI_RE.test(id))
  ) {
    return Response.json({ error: 'invalid_parameters' }, { status: 400, headers })
  }
  const rows = await load(ids)
  const byId = new Map(rows.map((row) => [row.id, row]))
  return Response.json(Object.fromEntries(ids.map((id) => [id, byId.get(id) ?? null])), { headers })
}
