import { ENQUETES } from '@bugdeloi/sociofiscal/enquetes'
import { lienSimulateur } from '#lib/foyer.ts'
import { CACHE } from '#lib/server/http.ts'
import { CAS_INSTRUMENT, PERTE_ACCUEIL } from '#lib/server/instrument.ts'
import type { PageServerLoad } from './$types'

const ENQUETES_UNE = new Set(['falaise-rsa-apl', 'seuil-recouvrement-61-euros', 'ecarts-openfisca-arrondis'])

/** L'accueil ne lit aucune base : tout vient du moteur socio-fiscal, calculé au démarrage. */
export const load: PageServerLoad = ({ setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.editorial })
  const premierCas = CAS_INSTRUMENT[0]
  return {
    perte: PERTE_ACCUEIL,
    lienExempleSimulateur: premierCas ? lienSimulateur(premierCas.situation) : '/simuler',
    totalEnquetes: ENQUETES.length,
    enquetesUne: ENQUETES.filter((e) => ENQUETES_UNE.has(e.slug)).map(
      ({ slug, chiffreChoc, titre, chapeau, statut }) => ({ slug, chiffreChoc, titre, chapeau, statut }),
    ),
  }
}
