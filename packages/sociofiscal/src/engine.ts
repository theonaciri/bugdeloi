import { type Calcul, calculer, type SituationFoyer, type TrancheAF } from './calcul.ts'
import { DROIT_EN_VIGUEUR, type Parametres } from './parametres.ts'
import { construireTrace, type TraceStep } from './trace.ts'

export {
  DOMICILES,
  type DomicileFiscal,
  SITUATIONS,
  type SituationFamiliale,
  type SituationFoyer,
  type TrancheAF,
  type ZoneLogement,
} from './calcul.ts'
export type { Domaine, TraceStep } from './trace.ts'

export const HYPOTHESES = [
  'Revenu stable : la même année sert à l’impôt et à chaque aide. En réalité, chaque aide regarde une période différente.',
  'Le même montant sert de revenu net imposable et de revenu perçu, sans les abattements propres à chaque aide.',
  'Aides calculées en métropole seulement. Location d’un logement ordinaire, hors colocation, chambre, foyer et réduction de loyer de solidarité.',
  'Allocation de soutien familial : seulement pour les enfants désignés par l’appelant, sans allocation différentielle, avant CRDS.',
  'Toutes les aides sont demandées ; les conditions d’âge, de résidence et de patrimoine sont supposées remplies.',
  'Résidence alternée : allocations partagées, aide au logement au prorata de la moitié de l’année.',
  'Allocations familiales avant la contribution de 0,5 % (CRDS).',
  'Non modélisés : complément familial, allocation de rentrée scolaire, chèque énergie, prime de Noël, réductions et crédits d’impôt.',
] as const

/** Montants annuels en euros. */
export interface Montants {
  impot: number
  /** Impôt arrondi, avant le seuil de recouvrement de l'article 1657. */
  impotBrutAvant1657: number
  allocationsFamiliales: number
  aideLogement: number
  primeActivite: number
  rsa: number
  /** Allocation de soutien familial. */
  soutienFamilial: number
  revenuDisponible: number
}

/** `non_demande` : logement ou activité non renseigné. `hors_perimetre` : règles non modélisées, montant inconnu. */
export type StatutPoste = 'calcule' | 'non_demande' | 'hors_perimetre'
export type PosteCalcule =
  'impot' | 'allocationsFamiliales' | 'aideLogement' | 'primeActivite' | 'rsa' | 'soutienFamilial'

export interface ResultatSituation extends Montants {
  /** À lire avant un montant nul : 0 € ne vaut droit nul que pour un poste `calcule`. */
  statutsPostes: Record<PosteCalcule, StatutPoste>
  /** Au moins un poste est hors périmètre : le revenu disponible ne le compte pas. */
  revenuDisponiblePartiel: boolean
  nombreDeParts: number
  /** Impôt rapporté au revenu. */
  tauxMoyenPct: number
  /** Pente de l'impôt pour le prochain euro, décote comprise et avant arrondis. Sans les aides. */
  tauxMarginalPct: number
  trancheAF: TrancheAF
  /** Aucun état du RSA n'est cohérent avec l'aide au logement qu'il entraîne : il est mis à zéro. */
  rsaAplIndetermine: boolean
  trace: TraceStep[]
}

const montants = (c: Calcul): Montants => ({
  impot: c.ir.recouvre,
  impotBrutAvant1657: c.ir.avantRecouvrement,
  allocationsFamiliales: c.af.montant / 100,
  aideLogement: c.annuel.aide / 100,
  primeActivite: c.annuel.prime / 100,
  rsa: c.annuel.rsa / 100,
  soutienFamilial: c.annuel.soutien / 100,
  revenuDisponible: c.disponible / 100,
})

function statutsPostes(s: SituationFoyer): Record<PosteCalcule, StatutPoste> {
  const metropole = s.domicileFiscal === 'Métropole'
  const statut = (demande: boolean): StatutPoste =>
    metropole ? (demande ? 'calcule' : 'non_demande') : 'hors_perimetre'
  return {
    impot: 'calcule',
    allocationsFamiliales: statut(true),
    aideLogement: statut(s.logement !== undefined),
    primeActivite: statut(s.activite !== undefined),
    rsa: statut(s.activite !== undefined),
    soutienFamilial: statut(s.appreciationSoutienFamilial !== undefined),
  }
}

/** Calcul complet sous un droit donné. Le simulateur de réformes change ces paramètres, jamais les formules. */
export function calculerSousDroit(droit: Parametres, entree: SituationFoyer): ResultatSituation {
  const c = calculer(droit, entree)
  const statuts = statutsPostes(entree)
  return {
    ...montants(c),
    statutsPostes: statuts,
    revenuDisponiblePartiel: Object.values(statuts).includes('hors_perimetre'),
    nombreDeParts: c.ir.quarts / 4,
    tauxMoyenPct: c.e.revenu === 0 ? 0 : Math.round((c.ir.recouvre * 1_000_000) / c.e.revenu) / 100,
    tauxMarginalPct: c.ir.tauxMarginal,
    trancheAF: c.af.tranche,
    rsaAplIndetermine: c.indetermine,
    trace: construireTrace(droit, entree, c),
  }
}

export const calculerSituation = (entree: SituationFoyer): ResultatSituation =>
  calculerSousDroit(DROIT_EN_VIGUEUR, entree)

/** Une hausse de revenu qui retire plus que ce montant est une falaise. */
export const SEUIL_FALAISE_EUROS = 10

export interface EtapeBasculee {
  id: string
  /** Absente quand la règle ne concerne le foyer que d'un côté. */
  avant?: TraceStep
  apres?: TraceStep
  changement: 'activation' | 'extinction' | 'montant'
  ecartEuros: number
}

export interface Transition {
  deltaRevenuEuros: number
  avant: ResultatSituation
  apres: ResultatSituation
  ecarts: Montants
  /** Part de la hausse de revenu que le foyer ne garde pas. Au-delà de 100 %, il perd de l'argent. */
  tauxMarginalEffectifPct: number
  estFalaise: boolean
  /** Étapes qui ont basculé ou changé de plus de 10 €, la plus forte d'abord. */
  etapesBasculees: EtapeBasculee[]
}

const enCentimes = (n: number) => Math.round(n * 100) / 100

export function comparerTransition(
  entree: SituationFoyer,
  deltaEuros = 1,
  droit: Parametres = DROIT_EN_VIGUEUR,
): Transition {
  if (!Number.isFinite(deltaEuros) || deltaEuros === 0) {
    throw new RangeError('La variation de revenu doit être non nulle.')
  }
  // Tolérance : bruit des nombres flottants jusqu'à dix millions d'euros, très en dessous du centime.
  if (Math.abs(deltaEuros * 100 - Math.round(deltaEuros * 100)) > 1e-6 || enCentimes(deltaEuros) === 0) {
    throw new RangeError('La variation de revenu doit être exprimée en centimes exacts.')
  }
  const avant = calculerSousDroit(droit, entree)
  // Le moteur lit les revenus au centime : la hausse retenue est l'écart entre les deux revenus qu'il lit.
  const revenuAvant = enCentimes(entree.revenuNetImposableEuros)
  const revenuApres = enCentimes(revenuAvant + deltaEuros)
  const deltaEffectif = enCentimes(revenuApres - revenuAvant)
  const apres = calculerSousDroit(droit, { ...entree, revenuNetImposableEuros: revenuApres })
  const ecart = (cle: keyof Montants) => enCentimes(apres[cle] - avant[cle])
  const ecarts: Montants = {
    impot: ecart('impot'),
    impotBrutAvant1657: ecart('impotBrutAvant1657'),
    allocationsFamiliales: ecart('allocationsFamiliales'),
    aideLogement: ecart('aideLogement'),
    primeActivite: ecart('primeActivite'),
    rsa: ecart('rsa'),
    soutienFamilial: ecart('soutienFamilial'),
    revenuDisponible: ecart('revenuDisponible'),
  }

  const depuis = new Map(avant.trace.map((e) => [e.id, e]))
  const vers = new Map(apres.trace.map((e) => [e.id, e]))
  const etapesBasculees = [...new Set([...depuis.keys(), ...vers.keys()])]
    .flatMap((id): EtapeBasculee[] => {
      const [a, b] = [depuis.get(id), vers.get(id)]
      const ecartEuros = enCentimes((b?.montantEuros ?? 0) - (a?.montantEuros ?? 0))
      const [etait, est] = [a?.actif ?? false, b?.actif ?? false]
      if (etait === est && Math.abs(ecartEuros) <= SEUIL_FALAISE_EUROS) return []
      const changement = etait === est ? 'montant' : est ? 'activation' : 'extinction'
      return [{ id, avant: a, apres: b, changement, ecartEuros }]
    })
    .sort((x, y) => Math.abs(y.ecartEuros) - Math.abs(x.ecartEuros))

  return {
    deltaRevenuEuros: deltaEffectif,
    avant,
    apres,
    ecarts,
    tauxMarginalEffectifPct: Math.round((1 - ecarts.revenuDisponible / deltaEffectif) * 10_000) / 100,
    estFalaise: deltaEffectif > 0 && ecarts.revenuDisponible < -SEUIL_FALAISE_EUROS,
    etapesBasculees,
  }
}
