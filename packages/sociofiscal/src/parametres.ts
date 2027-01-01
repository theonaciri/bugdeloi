/**
 * Paramètres du droit en vigueur au 1er juillet 2026, en nombres entiers : le moteur reste ainsi exact sans
 * arithmétique décimale. Chaque valeur cite la version du texte qui la fixe.
 */
export const DATE_DE_CALCUL = '2026-07-01'

export interface Parametres {
  /** CGI 197 I 1 : seuils en euros par part, taux en %. */
  bareme: { seuil: number; taux: number }[]
  plafondDemiPart: number
  plafondParentIsole: number
  reductionArticle195: number
  reductionVeuf: number
  /** CGI 197 I 4 a : forfaits en euros, taux en dix-millièmes. */
  decoteSeul: number
  decoteCouple: number
  decoteTaux: number
  /** CGI 1657 1 bis, en euros. */
  seuilRecouvrement: number
  /**
   * Absent dans le droit en vigueur. Sinon, à la sortie du RSA, l'aide au logement ne compte que cette fois
   * les revenus gagnés au-delà du point de sortie, jusqu'à rejoindre le calcul ordinaire.
   */
  sortieRsaProgressive?: number
}

export const DROIT_EN_VIGUEUR: Parametres = {
  // CGI art. 197, LEGIARTI000053542636.
  bareme: [
    { seuil: 11600, taux: 11 },
    { seuil: 29579, taux: 30 },
    { seuil: 84577, taux: 41 },
    { seuil: 181917, taux: 45 },
  ],
  plafondDemiPart: 1807,
  plafondParentIsole: 4262,
  reductionArticle195: 1801,
  reductionVeuf: 2011,
  decoteSeul: 897,
  decoteCouple: 1483,
  decoteTaux: 4525,
  // CGI art. 1657, 1 bis, LEGIARTI000051219510.
  seuilRecouvrement: 61,
}

/** CGI 197 I 3 : taux en %, limite en euros. */
export const REFACTION = {
  Métropole: { taux: 0, limite: 0 },
  GuadeloupeMartiniqueRéunion: { taux: 30, limite: 2450 },
  GuyaneMayotte: { taux: 40, limite: 4050 },
} as const

export const AF = {
  // BMAF au 1er avril 2026, en centimes. Source hors LEGI : ministère des Solidarités.
  bmaf: 47816,
  // TODO juridique : plafonds 2026 relevés au barème CAF ; CSS D. 521-3 porte les montants de 2022, revalorisés par son III.
  plafond1: 66652,
  plafond2: 93276,
  parEnfant: 6664,
  // CSS D. 521-1, LEGIARTI000030680318, en % de la BMAF.
  deuxiemeEnfant: 32,
  enfantSupplementaire: 41,
  majorationAge: 16,
} as const

/** Allocation de soutien familial, en dix-millièmes de la BMAF. */
export const ASF = {
  // CSS R. 523-7, LEGIARTI000046498993 : 42,2 % (privé d'un parent) et 56,25 % (privé des deux).
  unParent: 4220,
  deuxParents: 5625,
  // CASF R. 262-10-1, II, LEGIARTI000029006452, et CSS R. 844-4, III, LEGIARTI000038929265 : part comptée au plus.
  compteUnParent: 2250,
  compteDeuxParents: 3000,
} as const

/** Arrêté du 27 septembre 2019. Montants en centimes. */
export const APL = {
  // Art. 7, LEGIARTI000052233874.
  plafondsLoyer: {
    1: { seul: 33314, couple: 40178, une: 45410, supplement: 6589 },
    2: { seul: 29034, couple: 35538, une: 39989, supplement: 5821 },
    3: { seul: 27212, couple: 32988, une: 36988, supplement: 5301 },
  },
  // Art. 9, LEGIARTI000052233864.
  charges: 6059,
  chargesParPersonne: 1374,
  // Art. 10, LEGIARTI000039160745, en dixièmes.
  degressivite: { 1: [34, 40], 2: [25, 31], 3: [25, 31] },
  // Art. 11, LEGIARTI000039160747, en euros.
  minoration: 5,
  // Art. 13, LEGIARTI000052233857 : 8,5 % (en millièmes) et 39,56 €.
  p0Taux: 85,
  p0Minimum: 3956,
  // Art. 14, LEGIARTI000052233852 : TF en millièmes de %, TL par bornes et taux en centièmes de %.
  tfSeul: 2830,
  tfCouple: 3150,
  tf: [2700, 2380, 2010, 1850, 1790, 1730],
  tfAuDela: -60,
  tl: { bas: 4500, haut: 7500, tauxMoyen: 45, tauxHaut: 68 },
  reference: { seul: 29034, couple: 35538, une: 39989, supplement: 5821 },
  // Art. 15, LEGIARTI000050931814, en euros.
  r0Seul: 5235,
  r0Couple: 7501,
  r0: [8947, 9148, 9498, 9851, 10202, 10554],
  r0AuDela: 346,
  // Ordonnance n° 96-50, art. 19, LEGIARTI000041466982 : 0,5 % de CRDS, soit 995 millièmes conservés.
  apresCrds: 995,
} as const

export const MINIMA = {
  // Décret n° 2026-220 du 30 mars 2026, LEGIARTI000053739360, en centimes.
  rsa: 65169,
  // Décret n° 2026-222 du 30 mars 2026, art. 2, LEGIARTI000053739626, en centimes.
  prime: 63828,
  // CASF R. 262-1 et CSS D. 843-1, en cent-millièmes de la base.
  deuxiemePersonne: 50000,
  personneSupplementaire: 30000,
  supplementTroisiemeEnfant: 10000,
  isole: 128412,
  isoleParEnfant: 42804,
  // CASF R. 262-9 et CSS R. 844-3, en millièmes de la base : 12 %, 16 % de 1,5 et 16,5 % de 1,8.
  forfaitLogement: [120, 240, 297],
  // CASF R. 262-39 et CSS D. 846-2, en centimes.
  rsaMinimum: 600,
  primeMinimum: 1500,
  // CSS D. 843-3, LEGIARTI000051396704, en dix-millièmes.
  fraction: 5985,
  // CSS D. 843-2, LEGIARTI000053741714, et arrêté du 22 mai 2026, LEGIARTI000054128446 (SMIC en centimes).
  smicHoraire: 1231,
  bonificationDebut: 59,
  bonificationPlein: 138,
  bonificationTaux: 377,
} as const

/** Sources des paramètres absents des codes cités dans la trace. */
export const SOURCES_PARAMETRES = [
  {
    sujet: 'Base mensuelle des allocations familiales au 1er avril 2026',
    reference: 'Ministère des Solidarités (hors base LEGI)',
    url: 'https://solidarites.gouv.fr/revalorisation-annuelle-des-prestations-sociales-au-1er-avril-2026',
  },
  {
    sujet: 'Plafonds 2026 des allocations familiales, texte officiel à relire',
    reference: 'Barème CAF des allocations familiales 2026',
    url: 'https://www.caf.fr/professionnels/offres-et-services/accompagnement-des-allocataires/bareme-allocations-familiales',
  },
  {
    sujet: 'Barème chiffré de l’aide au logement',
    reference: 'Arrêté du 27 septembre 2019, art. 7 à 15',
    url: 'https://www.legifrance.gouv.fr/loda/id/JORFTEXT000039160329/',
  },
  {
    sujet: 'Montant forfaitaire du RSA 2026',
    reference: 'Décret n° 2026-220 du 30 mars 2026, LEGIARTI000053739360',
    url: 'https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000053739360',
  },
  {
    sujet: 'Montant forfaitaire de la prime d’activité 2026',
    reference: 'Décret n° 2026-222 du 30 mars 2026, art. 2, LEGIARTI000053739626',
    url: 'https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000053739626',
  },
  {
    sujet: 'SMIC horaire au 1er juin 2026',
    reference: 'Arrêté du 22 mai 2026, LEGIARTI000054128446',
    url: 'https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000054128446',
  },
  {
    sujet: 'Aide au logement en résidence alternée',
    reference: 'Conseil d’État, 21 juillet 2017, n° 398563',
    url: 'https://www.legifrance.gouv.fr/ceta/id/CETATEXT000035260342',
  },
] as const
