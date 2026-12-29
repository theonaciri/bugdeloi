import type { SituationFoyer } from '@bugdeloi/sociofiscal'
import { chasserFalaises } from '@bugdeloi/sociofiscal/chasseur'
import { FOYERS_TYPES } from '@bugdeloi/sociofiscal/reforms'
import { euros, lireLien } from '#lib/foyer.ts'
import { CACHE } from '#lib/server/http.ts'
import { CAS_INSTRUMENT } from '#lib/server/instrument.ts'
import type { PageServerLoad } from './$types'

const couple = FOYERS_TYPES.find((f) => f.id === 'couple-2-enfants-classe-moyenne')
const defaut = CAS_INSTRUMENT[0]?.situation
if (!couple || !defaut) throw new Error('Foyers de départ introuvables')

const outreMer: SituationFoyer = {
  revenuNetImposableEuros: 50_000,
  situationFamiliale: 'ImpositionCommune',
  enfantsAChargeExclusiveOuPrincipale: 2,
  appreciationVitSeul: false,
  domicileFiscal: 'GuyaneMayotte',
}
const presets = [
  ...CAS_INSTRUMENT.map((c) => ({ libelle: c.bouton, situation: c.situation })),
  {
    libelle: `Couple, deux enfants (${euros(couple.situation.revenuNetImposableEuros)})`,
    situation: couple.situation,
  },
  { libelle: `Guyane ou Mayotte (${euros(outreMer.revenuNetImposableEuros)})`, situation: outreMer },
]
const rapportDefaut = chasserFalaises(defaut)

export const load: PageServerLoad = ({ url, setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.editorial })
  const lu = lireLien(url.searchParams)
  // Un foyer reçu par lien : le navigateur trace sa courbe, le serveur n'a pas à la calculer.
  return { depart: lu ?? defaut, rapport: lu ? null : rapportDefaut, presets, origine: url.origin }
}
