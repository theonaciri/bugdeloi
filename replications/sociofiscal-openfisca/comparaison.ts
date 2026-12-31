/** Comparaison pure : les montants du moteur face à ceux d'OpenFisca, poste par poste. Sans Python. */
import type { SituationFoyer } from '../../packages/sociofiscal/src/engine.ts'

export const POSTES = [
  'nombreDeParts',
  'impot',
  'allocationsFamiliales',
  'aideLogement',
  'primeActivite',
  'rsa',
] as const
export type Poste = (typeof POSTES)[number]

/** Montants annuels en euros. Un poste absent n'a pas été calculé par OpenFisca pour ce foyer. */
export type Valeurs = Partial<Record<Poste, number>> & {
  /** Le RSA d'OpenFisca selon que le foyer le touchait ou non les mois précédents. */
  rsaHistoriquePositif?: number
  rsaHistoriqueNul?: number
}

export const NON_EXPLIQUE = 'non expliqué'

export interface Ecart {
  foyer: number
  poste: Poste
  moteur: number
  openfisca: number
  cause: string
}

/** Un écart constaté, avec les deux montants exacts. Tout autre montant, même proche, reste non expliqué. */
export interface EcartConnu {
  situation: SituationFoyer
  poste: Poste
  moteur: number
  openfisca: number
  cause: string
  /** Ce qu'OpenFisca doit aussi montrer pour que la cause tienne. */
  verifie?: (openfisca: Valeurs) => boolean
}

const celibataire: Omit<SituationFoyer, 'revenuNetImposableEuros'> = {
  situationFamiliale: 'Célibataire',
  enfantsAChargeExclusiveOuPrincipale: 0,
  appreciationVitSeul: true,
  domicileFiscal: 'Métropole',
}
const REVENU_NON_ARRONDI =
  'OpenFisca n’arrondit pas le revenu à l’euro (CGI, art. 193) : à 17 595 €, il trouve aussi 0 €'
const COTISATION_NON_ARRONDIE =
  'OpenFisca n’arrondit pas la cotisation avant la réfaction d’outre-mer et la décote ; le moteur arrondit à chaque étape'

export const ECARTS_CONNUS: EcartConnu[] = [
  {
    situation: {
      ...celibataire,
      domicileFiscal: 'GuadeloupeMartiniqueRéunion',
      revenuNetImposableEuros: 20_168,
    },
    poste: 'impot',
    moteur: 0,
    openfisca: 62,
    cause: COTISATION_NON_ARRONDIE,
  },
  {
    situation: {
      ...celibataire,
      revenuNetImposableEuros: 17_595.49,
      logement: { zone: 2, loyerMensuelEuros: 500 },
      activite: {},
    },
    poste: 'impot',
    moteur: 0,
    openfisca: 62,
    cause: REVENU_NON_ARRONDI,
  },
  {
    situation: { ...celibataire, revenuNetImposableEuros: 17_595.49, activite: {} },
    poste: 'impot',
    moteur: 0,
    openfisca: 62,
    cause: REVENU_NON_ARRONDI,
  },
  {
    situation: {
      ...celibataire,
      revenuNetImposableEuros: 21_959.26,
      situationFamiliale: 'Divorcé',
      domicileFiscal: 'GuyaneMayotte',
      enfantsEnResidenceAlternee: 0,
      adultesInvalides: 0,
      ancienCombattantPlus74: false,
      enfantsOuvrantMajoration: 0,
    },
    poste: 'impot',
    moteur: 95,
    openfisca: 97,
    cause: COTISATION_NON_ARRONDIE,
  },
  {
    situation: {
      ...celibataire,
      revenuNetImposableEuros: 6860,
      logement: { zone: 2, loyerMensuelEuros: 850 },
      activite: {},
    },
    poste: 'rsa',
    moteur: 0,
    openfisca: 132.24,
    cause:
      'le RSA du mois dépend de celui du mois précédent : nul après un mois avec RSA, positif après un mois sans',
    verifie: (o) => o.rsaHistoriquePositif === 0 && o.rsaHistoriqueNul === 132.24,
  },
]

/** En euros par an : les deux calculs arrondissent au centime par mois, puis comptent douze mois. */
export const TOLERANCE = 1

/** Ce que le moteur déclare calculer pour ce foyer. */
export function compare(situation: SituationFoyer, poste: Poste): boolean {
  if (poste === 'nombreDeParts' || poste === 'impot') return true
  if (situation.domicileFiscal !== 'Métropole' || situation.enfantsEnResidenceAlternee) return false
  if (poste === 'allocationsFamiliales') return true
  if (poste === 'aideLogement') return situation.logement !== undefined
  return situation.activite !== undefined
}

/** Une écriture indépendante de l'ordre des champs. */
const empreinte = (valeur: unknown) =>
  JSON.stringify(valeur, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v,
  )

export function comparer(foyers: SituationFoyer[], moteur: Valeurs[], openfisca: Valeurs[]) {
  const comptes = Object.fromEntries(POSTES.map((p) => [p, { compares: 0, ecarts: 0 }])) as Record<
    Poste,
    { compares: number; ecarts: number }
  >
  const ecarts: Ecart[] = []
  for (const [i, situation] of foyers.entries()) {
    for (const poste of POSTES) {
      if (!compare(situation, poste)) continue
      const a = moteur[i]?.[poste]
      const b = openfisca[i]?.[poste]
      // Un montant manquant ne doit jamais passer pour un accord.
      if (a === undefined || b === undefined) throw new Error(`Foyer ${i} : ${poste} manquant.`)
      comptes[poste].compares += 1
      if (Math.abs(a - b) <= (poste === 'nombreDeParts' ? 0 : TOLERANCE)) continue
      comptes[poste].ecarts += 1
      const connu = ECARTS_CONNUS.find(
        (c) =>
          c.poste === poste &&
          c.moteur === a &&
          c.openfisca === b &&
          empreinte(c.situation) === empreinte(situation) &&
          (c.verifie?.(openfisca[i] as Valeurs) ?? true),
      )
      ecarts.push({ foyer: i, poste, moteur: a, openfisca: b, cause: connu?.cause ?? NON_EXPLIQUE })
    }
  }
  return { comptes, ecarts }
}
