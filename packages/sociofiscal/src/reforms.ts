import { chasserFalaises, type Falaise } from './chasseur.ts'
import {
  calculerSituation,
  calculerSousDroit,
  type ResultatSituation,
  type SituationFoyer,
} from './engine.ts'
import { DROIT_EN_VIGUEUR, type Parametres } from './parametres.ts'

export type CategorieReforme = 'parlement' | 'correction_falaise' | 'presidentielle_2027'

export interface Reforme {
  id: string
  categorie: CategorieReforme
  titre: string
  /** Ce que la réforme change, sans jugement. */
  description: string
  hypotheses: string[]
  articlesModifies: { code: 'CGI' | 'CCH'; article: string; legiarti: string }[]
}

const CGI_197 = { code: 'CGI', article: 'Art. 197', legiarti: 'LEGIARTI000053542636' } as const
const CGI_1657 = { code: 'CGI', article: 'Art. 1657, 1 bis', legiarti: 'LEGIARTI000051219510' } as const
const CCH_R822_17 = { code: 'CCH', article: 'Art. R. 822-17', legiarti: 'LEGIARTI000041419333' } as const

const SANS_COMPORTEMENT =
  'Effet mécanique sur un foyer : ni changement de comportement, ni coût pour les finances publiques.'
const VALEURS_ILLUSTRATIVES =
  'Valeurs choisies par BugDeLoi pour l’exemple. Elles ne reprennent le chiffrage d’aucun candidat ni d’aucun parti.'

const CATALOGUE: { reforme: Reforme; modifier: (droit: Parametres) => Parametres }[] = [
  {
    reforme: {
      id: 'indexation-bareme-2-pourcent',
      categorie: 'parlement',
      titre: 'Relever les seuils du barème de 2 %',
      description:
        'Les quatre seuils du barème augmentent de 2 %, arrondis à l’euro. Les taux ne changent pas.',
      hypotheses: [
        'Le taux de 2 % est illustratif : ce n’est pas celui d’un projet de loi de finances précis.',
        'La décote, les plafonds du quotient familial et le seuil de 61 € restent à leur niveau actuel.',
        SANS_COMPORTEMENT,
      ],
      articlesModifies: [CGI_197],
    },
    modifier: (d) => ({
      ...d,
      bareme: d.bareme.map((t) => ({ ...t, seuil: Math.round((t.seuil * 102) / 100) })),
    }),
  },
  {
    reforme: {
      id: 'plafond-quotient-familial-2500',
      categorie: 'parlement',
      titre: 'Porter le plafond du quotient familial à 2 500 €',
      description: 'L’avantage maximal passe de 1 807 € à 2 500 € par demi-part.',
      hypotheses: [
        'Les plafonds propres au parent isolé (4 262 €), au veuvage et à l’article 195 ne changent pas.',
        'La réforme ne joue que pour les foyers dont l’avantage est aujourd’hui plafonné.',
        SANS_COMPORTEMENT,
      ],
      articlesModifies: [CGI_197],
    },
    modifier: (d) => ({ ...d, plafondDemiPart: 2500 }),
  },
  {
    reforme: {
      id: 'suppression-decote',
      categorie: 'parlement',
      titre: 'Supprimer la décote',
      description: 'L’impôt du barème est dû en entier, sans réduction pour les petits montants.',
      hypotheses: ['Le barème et le seuil de 61 € ne changent pas.', SANS_COMPORTEMENT],
      articlesModifies: [CGI_197],
    },
    modifier: (d) => ({ ...d, decoteSeul: 0, decoteCouple: 0 }),
  },
  {
    reforme: {
      id: 'suppression-seuil-61',
      categorie: 'correction_falaise',
      titre: 'Recouvrer l’impôt dès le premier euro',
      description: 'Le seuil de 61 € disparaît : un impôt de 1 € à 60 € devient dû.',
      hypotheses: [
        'La décote et le barème ne changent pas.',
        'Le coût de recouvrement des petites sommes n’est pas compté.',
        SANS_COMPORTEMENT,
      ],
      articlesModifies: [CGI_1657],
    },
    modifier: (d) => ({ ...d, seuilRecouvrement: 0 }),
  },
  {
    reforme: {
      id: 'lissage-sortie-rsa-apl',
      categorie: 'correction_falaise',
      titre: 'Adoucir la sortie du RSA pour l’aide au logement',
      description:
        'À la sortie du RSA, l’aide au logement ne compte plus tous les revenus d’un coup, mais seulement ceux gagnés au-delà du point de sortie, comptés deux fois, jusqu’à rejoindre le calcul ordinaire.',
      hypotheses: [
        'Le coefficient de 2 est illustratif : plus il est élevé, plus l’aide rejoint vite son niveau ordinaire.',
        'Le RSA inférieur à 6 € par mois reste non versé : une petite marche demeure.',
        'L’arrondi des ressources à la centaine supérieure n’est pas modifié. Comme l’aide baisse deux fois plus vite, ses petites marches sont plus nombreuses à dépasser 10 € par an.',
        SANS_COMPORTEMENT,
      ],
      articlesModifies: [CCH_R822_17],
    },
    modifier: (d) => ({ ...d, sortieRsaProgressive: 2 }),
  },
  {
    reforme: {
      id: 'taux-unique-20-pourcent',
      categorie: 'presidentielle_2027',
      titre: 'Un seul taux de 20 % au-dessus de 11 600 €',
      description: 'Les quatre tranches et la décote sont remplacées par un taux unique de 20 % par part.',
      hypotheses: [
        VALEURS_ILLUSTRATIVES,
        'Le quotient familial, ses plafonds et le seuil de 61 € sont conservés.',
        SANS_COMPORTEMENT,
      ],
      articlesModifies: [CGI_197],
    },
    modifier: (d) => ({ ...d, bareme: [{ seuil: 11_600, taux: 20 }], decoteSeul: 0, decoteCouple: 0 }),
  },
  {
    reforme: {
      id: 'bareme-plus-progressif',
      categorie: 'presidentielle_2027',
      titre: 'Un barème plus progressif : 8 %, 32 %, 45 % et 50 %',
      description: 'Le premier taux baisse de 11 % à 8 %. Les trois autres montent à 32 %, 45 % et 50 %.',
      hypotheses: [
        VALEURS_ILLUSTRATIVES,
        'Les seuils, la décote et les plafonds ne changent pas.',
        SANS_COMPORTEMENT,
      ],
      articlesModifies: [CGI_197],
    },
    modifier: (d) => ({
      ...d,
      bareme: d.bareme.map((t, i) => ({ ...t, taux: [8, 32, 45, 50][i] ?? t.taux })),
    }),
  },
]

export const REFORMES_CATALOGUE: Reforme[] = CATALOGUE.map((c) => c.reforme)

export interface FoyerType {
  id: string
  libelle: string
  situation: SituationFoyer
}

const couple = {
  situationFamiliale: 'ImpositionCommune',
  enfantsAChargeExclusiveOuPrincipale: 2,
  appreciationVitSeul: false,
  domicileFiscal: 'Métropole',
} as const
const seul = { ...couple, situationFamiliale: 'Célibataire', enfantsAChargeExclusiveOuPrincipale: 0 } as const

/** Foyers synthétiques. Les revenus sont des repères, pas des moyennes statistiques. */
export const FOYERS_TYPES: FoyerType[] = [
  {
    id: 'celibataire-smic',
    // Ordre de grandeur d'un SMIC à temps plein : le modèle ne convertit pas le brut en net imposable.
    libelle: 'Célibataire, revenu proche du SMIC (17 600 €)',
    situation: {
      ...seul,
      appreciationVitSeul: true,
      revenuNetImposableEuros: 17_600,
      logement: { zone: 2, loyerMensuelEuros: 500 },
      activite: {},
    },
  },
  {
    id: 'parent-isole-1-enfant',
    libelle: 'Parent isolé, un enfant (20 000 €)',
    situation: {
      ...seul,
      enfantsAChargeExclusiveOuPrincipale: 1,
      appreciationVitSeul: true,
      revenuNetImposableEuros: 20_000,
      logement: { zone: 2, loyerMensuelEuros: 600 },
      activite: {},
    },
  },
  {
    id: 'couple-2-enfants-modeste',
    libelle: 'Couple, deux enfants, juste après la sortie du RSA (12 192 €)',
    situation: {
      ...couple,
      revenuNetImposableEuros: 12_192,
      logement: { zone: 2, loyerMensuelEuros: 750 },
      activite: {},
    },
  },
  {
    id: 'couple-2-enfants-classe-moyenne',
    libelle: 'Couple, deux enfants (55 000 €)',
    situation: { ...couple, revenuNetImposableEuros: 55_000, activite: { deuxRevenus: true } },
  },
  {
    id: 'cadre-95000',
    libelle: 'Cadre célibataire (95 000 €)',
    situation: { ...seul, appreciationVitSeul: true, revenuNetImposableEuros: 95_000, activite: {} },
  },
]

export interface ComparaisonReforme {
  avant: ResultatSituation
  apres: ResultatSituation
  /** Variation du revenu disponible, en euros par an. Positive : le foyer gagne. */
  ecartNetEuros: number
}

export interface BilanFalaises {
  nombre: number
  plusForte?: Falaise
}

export interface ResultatReforme extends ComparaisonReforme {
  reforme: Reforme
  impactFalaises: {
    /** Plage de revenus balayée au pas de 1 €, pour ce foyer. */
    min: number
    max: number
    avant: BilanFalaises
    apres: BilanFalaises
  }
  foyersTypes: (FoyerType & ComparaisonReforme)[]
}

const centimes = (n: number) => Math.round(n * 100) / 100

function comparer(droit: Parametres, situation: SituationFoyer): ComparaisonReforme {
  const avant = calculerSituation(situation)
  const apres = calculerSousDroit(droit, situation)
  return { avant, apres, ecartNetEuros: centimes(apres.revenuDisponible - avant.revenuDisponible) }
}

/** Paramètres du droit modifiés par une réforme du catalogue. */
export function droitReforme(reformeId: string): Parametres {
  const trouvee = CATALOGUE.find((c) => c.reforme.id === reformeId)
  if (!trouvee) throw new RangeError(`Réforme inconnue : ${reformeId}`)
  return trouvee.modifier(DROIT_EN_VIGUEUR)
}

export function simulerReforme(entree: SituationFoyer, reformeId: string): ResultatReforme {
  const droit = droitReforme(reformeId)
  const reforme = REFORMES_CATALOGUE.find((r) => r.id === reformeId) as Reforme
  // La plage contient toujours le revenu du foyer et les seuils usuels de sortie des aides et d'entrée dans l'impôt.
  const plage = {
    min: 0,
    max: Math.min(200_000, Math.max(50_000, Math.ceil(entree.revenuNetImposableEuros) + 5000)),
  }
  const bilan = (d: Parametres): BilanFalaises => {
    const { falaises, plusForteFalaise } = chasserFalaises(entree, plage, d)
    return { nombre: falaises.length, plusForte: plusForteFalaise }
  }
  return {
    reforme,
    ...comparer(droit, entree),
    impactFalaises: { ...plage, avant: bilan(DROIT_EN_VIGUEUR), apres: bilan(droit) },
    foyersTypes: FOYERS_TYPES.map((f) => ({ ...f, ...comparer(droit, f.situation) })),
  }
}
