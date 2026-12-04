import { findingList } from '#lib/server/finding-list.ts'
import { CACHE } from '#lib/server/http.ts'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = ({ url, setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.live })
  return findingList(url.searchParams, true)
}
