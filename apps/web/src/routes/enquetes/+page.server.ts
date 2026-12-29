import { ENQUETES } from '@bugdeloi/sociofiscal/enquetes'
import { CACHE } from '#lib/server/http.ts'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = ({ setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.editorial })
  return {
    enquetes: ENQUETES.map(({ slug, categorie, chiffreChoc, titre, chapeau, statut }) => ({
      slug,
      categorie,
      chiffreChoc,
      titre,
      chapeau,
      statut,
    })),
  }
}
