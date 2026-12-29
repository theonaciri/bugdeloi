import type { SituationFoyer } from '@bugdeloi/sociofiscal'
import { chasserFalaises } from '@bugdeloi/sociofiscal/chasseur'
import { FOYERS_TYPES } from '@bugdeloi/sociofiscal/reforms'
import { euros, lireLien } from '#lib/foyer.ts'
import { CACHE } from '#lib/server/http.ts'
import { CAS_INSTRUMENT } from '#lib/server/instrument.ts'
import type { PageServerLoad } from './$types'

const celibataireCourant: SituationFoyer = {
  revenuNetImposableEuros: 28_000,
  situationFamiliale: 'Célibataire',
  enfantsAChargeExclusiveOuPrincipale: 0,
  appreciationVitSeul: true,
  domicileFiscal: 'Métropole',
  logement: { zone: 2, loyerMensuelEuros: 650 },
  activite: { deuxRevenus: false },
}

const couple = FOYERS_TYPES.find((f) => f.id === 'couple-2-enfants-classe-moyenne')
const rsaApl = CAS_INSTRUMENT[0]?.situation
const seuil61 = CAS_INSTRUMENT[1]?.situation
if (!couple || !rsaApl || !seuil61) throw new Error('Foyers de départ introuvables')

const outreMer: SituationFoyer = {
  revenuNetImposableEuros: 50_000,
  situationFamiliale: 'ImpositionCommune',
  enfantsAChargeExclusiveOuPrincipale: 2,
  appreciationVitSeul: false,
  domicileFiscal: 'GuyaneMayotte',
}

const presets = [
  {
    libelle: `Célibataire (${euros(celibataireCourant.revenuNetImposableEuros)})`,
    situation: celibataireCourant,
  },
  {
    libelle: `Couple, deux enfants (${euros(couple.situation.revenuNetImposableEuros)})`,
    situation: couple.situation,
  },
  { libelle: 'Cas de seuil : sortie du RSA', situation: rsaApl },
  { libelle: 'Cas de seuil : impôt à 61 €', situation: seuil61 },
  { libelle: `Outre-mer (${euros(outreMer.revenuNetImposableEuros)})`, situation: outreMer },
]

const rapportDefaut = chasserFalaises(celibataireCourant)

export const load: PageServerLoad = ({ url, setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.editorial })
  const lu = lireLien(url.searchParams)
  // Un foyer reçu par lien : le navigateur trace sa courbe, le serveur n'a pas à la calculer.
  return {
    depart: lu ?? celibataireCourant,
    rapport: lu ? null : rapportDefaut,
    presets,
    origine: url.origin,
  }
}
