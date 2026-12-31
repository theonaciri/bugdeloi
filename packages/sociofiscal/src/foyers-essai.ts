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

/**
 * Foyers placés sur une borne : chacun distingue une constante des programmes que les autres ne voient pas.
 * Trouvés par la campagne de mutation (replications/sociofiscal-mutation).
 * Revenu, couple, enfants, puis zone et loyer mensuel.
 */
const BORNES: [number, 0 | 1, number, (1 | 2 | 3)?, number?][] = [
  [20737, 1, 8, 1, 703.53],
  [9366, 0, 0, 1, 1146.74],
  [10557, 1, 0, 1, 1405.1],
  [2220, 1, 0, 2, 917.83],
  [7856, 0, 0, 3, 768.08],
  [9002, 1, 0, 1, 377.58],
  [14445, 0, 0, 1, 302.09],
  [20778, 0, 1, 1, 440.18],
  [34386, 0, 4, 1, 1400.46],
  [16100, 0, 3, 1, 703.06],
  [8500, 0, 0, 2, 348.41],
  [9100, 1, 0, 3, 395.86],
  [6000, 0, 0, 1, 80],
  [22000, 0, 1, 3, 443.86],
  [9600, 0, 1, 1, 544.92],
  [12500, 0, 2, 1, 623.99],
  [16000, 0, 5, 1, 861.19],
  [32575, 1, 0],
  [24000, 0, 4, 1, 288.55],
  [14722, 0, 0, 1, 1175.54],
  [3409, 1, 0, 1, 1496.57],
  [10592, 0, 1, 1, 100.28],
  [23166, 0, 3, 1, 584.52],
  [14081, 0, 4, 1, 322.3],
  [24836, 0, 5, 3, 355.16],
  [5632, 0, 2, 2, 156.48],
  [10745, 0, 1, 3, 270.39],
]

const foyersBornes = (): SituationFoyer[] =>
  BORNES.map(([revenuNetImposableEuros, couple, enfants, zone, loyerMensuelEuros]) => ({
    revenuNetImposableEuros,
    situationFamiliale: couple ? 'ImpositionCommune' : 'Célibataire',
    enfantsAChargeExclusiveOuPrincipale: enfants,
    appreciationVitSeul: false,
    domicileFiscal: 'Métropole',
    logement: zone ? { zone, loyerMensuelEuros: loyerMensuelEuros as number } : undefined,
  }))

/** Entrées que le moteur et Catala doivent refuser, l'une après l'autre. */
export function foyersRefuses(): SituationFoyer[] {
  const seul = (FOYERS_TYPES[0] as (typeof FOYERS_TYPES)[number]).situation
  const famille = (FOYERS_TYPES[3] as (typeof FOYERS_TYPES)[number]).situation
  return [
    { ...famille, revenuNetImposableEuros: -1 },
    { ...famille, enfantsAChargeExclusiveOuPrincipale: -1 },
    { ...famille, enfantsEnResidenceAlternee: -1 },
    // Plus d'adultes invalides que d'adultes.
    { ...seul, situationFamiliale: 'Célibataire', adultesInvalides: 2 },
    { ...famille, situationFamiliale: 'ImpositionCommune', adultesInvalides: 3 },
  ]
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
    ...foyersBornes(),
    ...Array.from({ length: 1200 }, () => foyerAleatoire(alea)),
  ]
}
