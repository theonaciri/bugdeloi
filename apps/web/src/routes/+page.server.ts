import { ENQUETES } from '@bugdeloi/sociofiscal/enquetes'
import { CACHE } from '#lib/server/http.ts'
import { CAS_INSTRUMENT, PERTE_ACCUEIL } from '#lib/server/instrument.ts'
import type { PageServerLoad } from './$types'

/** L'accueil ne lit aucune base : tout vient du moteur socio-fiscal, calculé au démarrage. */
export const load: PageServerLoad = ({ setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.editorial })
  return {
    cas: CAS_INSTRUMENT,
    perte: PERTE_ACCUEIL,
    enquetes: ENQUETES.map(({ slug, chiffreChoc, titre, statut }) => ({ slug, chiffreChoc, titre, statut })),
  }
}
