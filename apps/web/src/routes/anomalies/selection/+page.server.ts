import { CACHE } from '#lib/server/http.ts'
import { selection } from '#lib/server/selection.ts'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.live })
  return selection()
}
