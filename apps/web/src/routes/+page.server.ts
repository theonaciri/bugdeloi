import { ENQUETES } from '@bugdeloi/sociofiscal/enquetes'
import { lienSimulateur } from '#lib/foyer.ts'
import { CACHE } from '#lib/server/http.ts'
import { CAS_INSTRUMENT, PERTE_ACCUEIL } from '#lib/server/instrument.ts'
import type { PageServerLoad } from './$types'

/** L'accueil ne lit aucune base : tout vient du moteur socio-fiscal, calculé au démarrage. */
export const load: PageServerLoad = ({ setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.editorial })
  const premierCas = CAS_INSTRUMENT[0]
  return {
    perte: PERTE_ACCUEIL,
    courbeExemple: premierCas?.courbe ?? [],
    falaiseExemple: premierCas?.falaises.toSorted((a, b) => a.delta - b.delta)[0] ?? null,
    lienExempleSimulateur: premierCas ? lienSimulateur(premierCas.situation) : '/simuler',
    totalEnquetes: ENQUETES.length,
    enquetesUne: ENQUETES.slice(0, 3).map(({ slug, chiffreChoc, titre, chapeau, statut }) => ({
      slug,
      chiffreChoc,
      titre,
      chapeau,
      statut,
    })),
  }
}
