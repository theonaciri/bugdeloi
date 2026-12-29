import { error } from '@sveltejs/kit'
import { CACHE } from '#lib/server/http.ts'
import { observationDetail } from '#lib/server/observations.ts'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ params, setHeaders }) => {
  const observation = await observationDetail(params.id)
  if (!observation) error(404, 'Observation introuvable')
  setHeaders({ 'cache-control': CACHE.live })
  return { observation }
}
