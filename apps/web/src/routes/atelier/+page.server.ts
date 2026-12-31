import { comparerTransition } from '@bugdeloi/sociofiscal'
import { ENQUETES, trouverEnquete } from '@bugdeloi/sociofiscal/enquetes'
import { REFORMES_CATALOGUE } from '@bugdeloi/sociofiscal/reforms'
import { CACHE } from '#lib/server/http.ts'
import type { PageServerLoad } from './$types'

const temoin = trouverEnquete('falaise-rsa-apl')?.foyerTemoin
if (!temoin) throw new Error('Foyer témoin introuvable')
const requete = { situation: temoin.situation, deltaEuros: temoin.deltaEuros }
const t = comparerTransition(requete.situation, requete.deltaEuros)

/** Mêmes noms de champs que l'API ; seuls les écarts et la première règle qui bascule sont gardés. */
const reponse = {
  deltaRevenuEuros: t.deltaRevenuEuros,
  estFalaise: t.estFalaise,
  ecarts: t.ecarts,
  etapesBasculees: t.etapesBasculees.slice(0, 1).map(({ id, changement, ecartEuros, apres }) => ({
    id,
    changement,
    ecartEuros,
    apres: apres && {
      code: apres.code,
      article: apres.article,
      legiarti: apres.legiarti,
      version: apres.version,
      empreinte: apres.empreinte,
      extrait: apres.extrait,
      formule: apres.formule,
    },
  })),
}

export const load: PageServerLoad = ({ url, setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.editorial })
  return {
    origine: url.origin,
    libelle: temoin.libelle,
    requete: JSON.stringify(requete, null, 2),
    reponse: JSON.stringify(reponse, null, 2),
    nombres: { enquetes: ENQUETES.length, reformes: REFORMES_CATALOGUE.length },
  }
}
