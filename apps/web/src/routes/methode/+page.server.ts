import { ENQUETES } from '@bugdeloi/sociofiscal/enquetes'
import { CACHE } from '#lib/server/http.ts'
import { STATUTS } from '#lib/statuts.ts'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = ({ setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.editorial })
  return {
    badges: STATUTS.map((s) => ({ ...s, dossiers: ENQUETES.filter((e) => e.statut === s.id).length })),
  }
}
