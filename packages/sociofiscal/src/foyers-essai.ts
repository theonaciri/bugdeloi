/** Foyers de la comparaison avec Catala : témoins, seuils et tirage à graine fixe. Réservé aux essais et aux rejeux. */
import { DOMICILES, SITUATIONS, type SituationFoyer } from './engine.ts'
import { ENQUETES } from './enquetes.ts'
import { FOYERS_TYPES } from './reforms.ts'

/** Tirage reproductible (mulberry32). */
function tirage(graine: number) {
  let etat = graine
  return () => {
    etat = (etat + 0x6d2b79f5) | 0
    let t = Math.imul(etat ^ (etat >>> 15), 1 | etat)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function foyerAleatoire(alea: () => number): SituationFoyer {
  const entier = (max: number) => Math.floor(alea() * (max + 1))
  const choisir = <T>(liste: readonly T[]) => liste[entier(liste.length - 1)] as T
  const situationFamiliale = choisir(SITUATIONS)
  const domicileFiscal = alea() < 0.8 ? 'Métropole' : choisir(DOMICILES)
  const metropole = domicileFiscal === 'Métropole'
  const exclusifs = entier(alea() < 0.1 ? 8 : 3)
  const alternes = situationFamiliale !== 'Veuf' && alea() < 0.35 ? entier(3) : 0
  // Revenus surtout modestes, là où les aides jouent ; un sur trois porte des centimes.
  const plafond = alea() < 0.75 ? 30_000 : 220_000
  const revenu = alea() < 0.33 ? Math.round(alea() * plafond * 100) / 100 : entier(plafond)
  return {
    revenuNetImposableEuros: revenu,
    situationFamiliale,
    enfantsAChargeExclusiveOuPrincipale: exclusifs,
    enfantsEnResidenceAlternee: alternes,
    appreciationVitSeul: alea() < 0.6,
    domicileFiscal,
    adultesInvalides: alea() < 0.2 ? entier(situationFamiliale === 'ImpositionCommune' ? 2 : 1) : 0,
    ancienCombattantPlus74: alea() < 0.15,
    enfantsOuvrantMajoration: alternes === 0 ? entier(exclusifs) : 0,
    logement:
      metropole && alea() < 0.75
        ? { zone: choisir([1, 2, 3] as const), loyerMensuelEuros: Math.round(alea() * 180_000) / 100 }
        : undefined,
    activite:
      metropole && alea() < 0.8
        ? {
            deuxRevenus: alea() < 0.5,
            appreciationIsoleMajore: alea() < 0.3,
            appreciationCompterEnfantsAlternes: alea() < 0.5,
          }
        : undefined,
  }
}

/** Les deux côtés des seuils, puis un tirage à graine fixe. */
export function situations(): SituationFoyer[] {
  const temoins = ENQUETES.flatMap(({ foyerTemoin }) =>
    foyerTemoin
      ? [0, foyerTemoin.deltaEuros].map((d) => ({
          ...foyerTemoin.situation,
          revenuNetImposableEuros: foyerTemoin.situation.revenuNetImposableEuros + d,
        }))
      : [],
  )
  const types = FOYERS_TYPES.map((f) => f.situation)
  const seuils = types.flatMap((situation) =>
    [0, 0.01, 17_595.49, 17_595.5, 79_980, 79_980.01, 106_604, 106_605].map((revenuNetImposableEuros) => ({
      ...situation,
      revenuNetImposableEuros,
    })),
  )
  // Loyer proche du plafond de suppression : l'aide passe sous le forfait logement quand le RSA s'arrête.
  const sansEtatCoherent: SituationFoyer = {
    revenuNetImposableEuros: 6860,
    situationFamiliale: 'Célibataire',
    enfantsAChargeExclusiveOuPrincipale: 0,
    appreciationVitSeul: true,
    domicileFiscal: 'Métropole',
    logement: { zone: 2, loyerMensuelEuros: 850 },
    activite: {},
  }
  const alea = tirage(20261229)
  return [
    ...temoins,
    ...types,
    ...seuils,
    sansEtatCoherent,
    ...Array.from({ length: 1200 }, () => foyerAleatoire(alea)),
  ]
}
