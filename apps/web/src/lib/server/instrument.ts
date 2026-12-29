/** Cas de l'accueil : trois foyers témoins des enquêtes et leur courbe. Calculés une fois, sans base de données. */
import { calculerSituation, comparerTransition, type SituationFoyer } from '@bugdeloi/sociofiscal'
import { chasserFalaises, type Falaise, type PointCourbe } from '@bugdeloi/sociofiscal/chasseur'
import { trouverEnquete } from '@bugdeloi/sociofiscal/enquetes'
import { euros, pourcent } from '#lib/foyer.ts'

export interface CasInstrument {
  slug: string
  bouton: string
  foyer: string
  situation: SituationFoyer
  min: number
  max: number
  courbe: PointCourbe[]
  falaises: Falaise[]
}

function cas(
  slug: string,
  demiLargeur: number,
  nommer: (s: SituationFoyer) => string,
  revenu?: number,
): CasInstrument {
  const temoin = trouverEnquete(slug)?.foyerTemoin
  if (!temoin) throw new Error(`Enquête sans foyer témoin : ${slug}`)
  const depart = revenu ?? temoin.situation.revenuNetImposableEuros
  const situation = { ...temoin.situation, revenuNetImposableEuros: depart }
  const [min, max] = [depart - demiLargeur, depart + demiLargeur]
  const { courbe, falaises } = chasserFalaises(situation, { min, max })
  return {
    slug,
    bouton: `${nommer(situation)} (${euros(depart)})`,
    foyer: temoin.libelle,
    situation,
    min,
    max,
    courbe,
    falaises,
  }
}

export const CAS_INSTRUMENT: CasInstrument[] = [
  cas('falaise-rsa-apl', 2000, () => 'Sortie du RSA'),
  cas('seuil-recouvrement-61-euros', 300, () => 'Seuil 61 €'),
  // Revenu choisi au milieu de la zone de l'enquête.
  cas('pic-decote-43-pourcent', 300, (s) => `Pic ${pourcent(calculerSituation(s).tauxMarginalPct)}`, 29_585),
]

const [premier] = CAS_INSTRUMENT
if (!premier) throw new Error('Aucun cas pour l’accueil')
/** Perte annuelle du titre de l'accueil, arrondie à l'euro. */
export const PERTE_ACCUEIL = Math.round(-comparerTransition(premier.situation, 1).ecarts.revenuDisponible)
