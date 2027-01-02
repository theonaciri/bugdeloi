import { AF, APL, ASF, MINIMA, type Parametres, REFACTION } from './parametres.ts'

/**
 * Calcul exact, sans trace. Toutes les grandeurs sont des entiers dans une unité assez fine pour que rien ne
 * soit arrondi avant l'arrondi prévu ; `BigInt` ne sert qu'aux divisions finales qui dépasseraient 2^53.
 */

export const SITUATIONS = ['Célibataire', 'Divorcé', 'Veuf', 'ImpositionCommune'] as const
export const DOMICILES = ['Métropole', 'GuadeloupeMartiniqueRéunion', 'GuyaneMayotte'] as const
export type SituationFamiliale = (typeof SITUATIONS)[number]
export type DomicileFiscal = (typeof DOMICILES)[number]
export type ZoneLogement = 1 | 2 | 3
export type TrancheAF =
  | 'taux_plein'
  | 'taux_reduit_50'
  | 'taux_reduit_25'
  | 'non_eligible'
  /** Outre-mer : règles propres non modélisées. Ce n'est pas un droit nul. */
  | 'hors_perimetre'

export interface SituationFoyer {
  /** Revenu annuel en euros : sert à la fois de revenu net imposable, de revenu perçu et de ressources. */
  revenuNetImposableEuros: number
  situationFamiliale: SituationFamiliale
  enfantsAChargeExclusiveOuPrincipale: number
  /** Enfants mineurs à charge égale des deux parents. */
  enfantsEnResidenceAlternee?: number
  appreciationVitSeul: boolean
  domicileFiscal: DomicileFiscal
  /** Adultes remplissant une condition de l'article 195 (1, c, d ou d bis). */
  adultesInvalides?: number
  /** Un adulte de plus de 74 ans, titulaire de la carte du combattant ou d'une pension visée (195, 1 f et 6). */
  ancienCombattantPlus74?: boolean
  /** Enfants ayant atteint l'âge de la majoration des allocations familiales. */
  enfantsOuvrantMajoration?: number
  /** Si présent, calcule l'aide au logement d'un locataire. */
  logement?: { zone: ZoneLogement; loyerMensuelEuros: number }
  /** Si présent, le revenu est un revenu d'activité : calcule le RSA et la prime d'activité. */
  activite?: {
    /** Couple : le revenu est partagé à parts égales entre deux travailleurs. */
    deuxRevenus?: boolean
    /** Appréciation : parent isolé ouvrant droit à la majoration temporaire. */
    appreciationIsoleMajore?: boolean
    /** Appréciation : les enfants en alternance comptent dans ce foyer pour le RSA et la prime. */
    appreciationCompterEnfantsAlternes?: boolean
  }
  /**
   * Appréciation : enfants ouvrant droit à l'allocation de soutien familial (CSS L. 523-1, I, 1° à 3° : orphelins,
   * filiation non établie, parent qui ne fait pas face à son obligation d'entretien). Parent seul seulement.
   */
  appreciationSoutienFamilial?: {
    enfantsPrivesDUnParent?: number
    enfantsPrivesDesDeuxParents?: number
  }
}

const { floor, max, min } = Math
/** Division entière arrondie au plus proche, la moitié vers le haut (numérateur positif). */
const diviser = (n: number, d: number) => floor((2 * n + d) / (2 * d))
/** Au-delà, les produits du calcul ne tiendraient plus exactement dans un nombre flottant. */
const REVENU_MAXIMAL = 10_000_000

export interface Entree {
  /** Revenu en centimes. */
  revenu: number
  couple: boolean
  exclusifs: number
  alternes: number
  invalides: number
  majores: number
  /** Loyer mensuel en centimes. */
  loyer: number
  /** Enfants ouvrant droit à l'allocation de soutien familial. */
  soutienUnParent: number
  soutienDeuxParents: number
}

export function lireEntree(s: SituationFoyer): Entree {
  const refuser = (message: string): never => {
    throw new RangeError(message)
  }
  const entier = (n: number | undefined, nom: string) => {
    const valeur = n ?? 0
    return Number.isInteger(valeur) && valeur >= 0 && valeur <= 20
      ? valeur
      : refuser(`${nom} : un entier de 0 à 20 est attendu.`)
  }
  const montant = (n: number, nom: string) =>
    Number.isFinite(n) && n >= 0 && n <= REVENU_MAXIMAL
      ? Math.round(n * 100)
      : refuser(`${nom} : un montant de 0 à ${REVENU_MAXIMAL} € est attendu.`)

  if (!SITUATIONS.includes(s.situationFamiliale)) refuser('Situation familiale inconnue.')
  if (!DOMICILES.includes(s.domicileFiscal)) refuser('Domicile fiscal inconnu.')
  const couple = s.situationFamiliale === 'ImpositionCommune'
  const exclusifs = entier(s.enfantsAChargeExclusiveOuPrincipale, 'Enfants à charge')
  const alternes = entier(s.enfantsEnResidenceAlternee, 'Enfants en résidence alternée')
  const invalides = entier(s.adultesInvalides, 'Adultes invalides')
  const majores = entier(s.enfantsOuvrantMajoration, 'Enfants ouvrant droit à la majoration')
  if (invalides > (couple ? 2 : 1)) refuser('Plus d’adultes invalides que d’adultes dans le foyer.')
  if (majores > exclusifs + alternes) refuser('Plus d’enfants majorés que d’enfants.')
  if (alternes > 0 && s.situationFamiliale === 'Veuf') {
    refuser('Veuvage avec résidence alternée : cas non modélisé.')
  }
  if (alternes > 0 && majores > 0) refuser('Majoration pour âge avec résidence alternée : cas non modélisé.')
  const soutienUnParent = entier(s.appreciationSoutienFamilial?.enfantsPrivesDUnParent, 'Soutien familial')
  const soutienDeuxParents = entier(
    s.appreciationSoutienFamilial?.enfantsPrivesDesDeuxParents,
    'Soutien familial',
  )
  if (soutienUnParent + soutienDeuxParents > 0) {
    // CSS L. 523-2 : l'allocation cesse quand le parent vit en couple.
    if (couple || !s.appreciationVitSeul) refuser('Soutien familial en couple : cas non modélisé.')
    if (soutienUnParent + soutienDeuxParents > exclusifs) {
      refuser('Plus d’enfants avec soutien familial que d’enfants à charge exclusive ou principale.')
    }
    if (s.domicileFiscal !== 'Métropole') refuser('Soutien familial outre-mer : non modélisé.')
  }
  if (s.domicileFiscal !== 'Métropole' && (s.logement || s.activite)) {
    refuser('Outre-mer, seul l’impôt est modélisé : retirer le logement et l’activité.')
  }
  if (s.logement && ![1, 2, 3].includes(s.logement.zone)) refuser('Zone de logement inconnue.')
  return {
    revenu: montant(s.revenuNetImposableEuros, 'Revenu'),
    couple,
    exclusifs,
    alternes,
    invalides,
    majores,
    loyer: s.logement ? montant(s.logement.loyerMensuelEuros, 'Loyer') : 0,
    soutienUnParent,
    soutienDeuxParents,
  }
}

/** Parts en quarts : CGI 194 et 195. */
function quotient(s: SituationFoyer, e: Entree) {
  const reference = e.couple ? 8 : 4
  const enfants = e.exclusifs + e.alternes
  const parentIsole =
    (s.situationFamiliale === 'Célibataire' || s.situationFamiliale === 'Divorcé') &&
    s.appreciationVitSeul &&
    enfants > 0
  const veufAvecEnfants = s.situationFamiliale === 'Veuf' && e.exclusifs > 0
  const rangsAuQuart = max(0, min(e.alternes, 2 - e.exclusifs))
  const quartsAlternes = rangsAuQuart + (e.alternes - rangsAuQuart) * 2
  const quartsIsole = parentIsole ? (e.exclusifs > 0 || e.alternes >= 2 ? 2 : 1) : 0
  const quarts195 =
    e.invalides > 0 ? e.invalides * 2 : s.ancienCombattantPlus74 && (e.couple || enfants === 0) ? 2 : 0
  const quarts =
    reference +
    min(e.exclusifs, 2) * 2 +
    max(0, e.exclusifs - 2) * 4 +
    quartsAlternes +
    quartsIsole +
    (veufAvecEnfants ? 4 : 0) +
    quarts195
  return { quarts, reference, quartsAlternes, quarts195, parentIsole, veufAvecEnfants }
}

/** Cotisation du barème, en quatre-centièmes d'euro (quart de part × centime). */
function cotisation(p: Parametres, revenu: number, quarts: number) {
  let somme = 0
  for (const [i, tranche] of p.bareme.entries()) {
    const basse = tranche.seuil * quarts
    if (4 * revenu <= basse) break
    const suivante = p.bareme[i + 1]
    somme += (suivante ? min(4 * revenu, suivante.seuil * quarts) - basse : 4 * revenu - basse) * tranche.taux
  }
  return somme
}

/** Taux du barème appliqué au prochain euro. */
const tauxDeTranche = (p: Parametres, revenu: number, quarts: number) =>
  p.bareme.findLast((t) => 4 * revenu >= t.seuil * quarts)?.taux ?? 0

export function impot(p: Parametres, s: SituationFoyer, e: Entree) {
  const q = quotient(s, e)
  // CGI 193 : revenu arrondi à l'euro, 0,50 compté pour 1.
  const revenu = floor((e.revenu + 50) / 100)
  const brut = cotisation(p, revenu, q.quarts)
  const reference = cotisation(p, revenu, q.reference)

  // CGI 197 I 2, en quatre-centièmes d'euro : 400 par euro, 200 par demi-euro.
  const supplementaires = q.quarts - q.reference
  let avantage = supplementaires * p.plafondDemiPart * 200
  if (q.parentIsole && e.exclusifs > 0) {
    avantage = p.plafondParentIsole * 400 + (supplementaires - 4) * p.plafondDemiPart * 200
  } else if (q.parentIsole) {
    const limites = min(e.alternes, 2)
    avantage =
      limites * p.plafondParentIsole * 200 + (supplementaires - 2 * limites) * p.plafondDemiPart * 200
  }
  const complement =
    q.quarts195 * p.reductionArticle195 * 200 + (q.veufAvecEnfants ? p.reductionVeuf * 400 : 0)
  const plafonne = reference - avantage - complement > brut
  const exact = plafonne ? reference - avantage - complement : brut

  // CGI 1657, 1 : la cotisation, la réfaction et la décote sont arrondies à l'euro.
  const apresPlafond = diviser(exact, 400)
  const regle = REFACTION[s.domicileFiscal]
  const refaction = diviser(min(apresPlafond * regle.taux, regle.limite * 100), 100)
  const apresRefaction = apresPlafond - refaction
  const forfait = e.couple ? p.decoteCouple : p.decoteSeul
  const decote = min(
    apresRefaction,
    diviser(max(0, forfait * 10_000 - apresRefaction * p.decoteTaux), 10_000),
  )
  const avantRecouvrement = apresRefaction - decote

  // Pente avant arrondis : c'est elle que décrit la loi, l'arrondi à l'euro la hache.
  const trancheBareme = tauxDeTranche(p, revenu, q.quarts)
  // Quotient familial plafonné : l'avantage est fixe, le prochain euro suit donc le barème des parts de référence.
  const tranche = plafonne ? tauxDeTranche(p, revenu, q.reference) : trancheBareme
  const exactEuros = exact / 400
  const limiteAtteinte = exactEuros * regle.taux >= regle.limite * 100
  const net = exactEuros - min((exactEuros * regle.taux) / 100, regle.limite)
  const decoteExacte = forfait - (net * p.decoteTaux) / 10_000
  const pente = tranche * (limiteAtteinte ? 1 : 1 - regle.taux / 100)
  const marginal =
    forfait === 0 || decoteExacte <= 0 ? pente : decoteExacte >= net ? 0 : pente * (1 + p.decoteTaux / 10_000)

  return {
    ...q,
    revenu,
    brut: brut / 400,
    reference400: reference,
    avantage: (avantage + complement) / 400,
    plafonne,
    apresPlafond,
    refaction,
    decote,
    avantRecouvrement,
    recouvre: avantRecouvrement < p.seuilRecouvrement ? 0 : avantRecouvrement,
    /** Tranche atteinte dans le barème appliqué à toutes les parts. */
    tauxTrancheBareme: trancheBareme,
    /** Tranche du prochain euro, après plafonnement du quotient familial. */
    tauxTrancheEffectif: tranche,
    tauxMarginal: Math.round(marginal * 100 + 1e-6) / 100,
  }
}

/** Allocations familiales annuelles, en centimes. */
export function allocations(s: SituationFoyer, e: Entree) {
  const enfants = e.exclusifs + e.alternes
  const rien = { montant: 0, majoration: 0, complement: 0, majorations: 0, plafonds: [0, 0] as const }
  if (s.domicileFiscal !== 'Métropole') return { ...rien, tranche: 'hors_perimetre' as TrancheAF }
  if (enfants < 2) return { ...rien, tranche: 'non_eligible' as TrancheAF }

  // L'aîné n'ouvre droit à la majoration qu'à partir de trois enfants.
  const majorations = enfants >= 3 ? e.majores : max(0, e.majores - 1)
  const pourcentage =
    AF.deuxiemeEnfant + (enfants - 2) * AF.enfantSupplementaire + majorations * AF.majorationAge
  const plafonds = [AF.plafond1 + enfants * AF.parEnfant, AF.plafond2 + enfants * AF.parEnfant] as const
  const franchi =
    e.revenu > plafonds[1] * 100 ? plafonds[1] : e.revenu > plafonds[0] * 100 ? plafonds[0] : undefined
  const tranche: TrancheAF =
    franchi === undefined ? 'taux_plein' : franchi === plafonds[0] ? 'taux_reduit_50' : 'taux_reduit_25'
  const part = { taux_plein: 4, taux_reduit_50: 2, taux_reduit_25: 1 }[tranche]

  // En quatre-centièmes de centime.
  const reduit = AF.bmaf * pourcentage * 12 * part
  const complement = franchi === undefined ? 0 : max(0, franchi * 40_000 + reduit - e.revenu * 400)
  const numerateur = 2 * enfants - e.alternes
  const centimes = (x: number) => diviser(x * numerateur, 800 * enfants)
  return {
    montant: centimes(reduit + complement),
    majoration: centimes(AF.bmaf * majorations * AF.majorationAge * 12 * part),
    complement: centimes(complement),
    majorations,
    plafonds,
    tranche,
  }
}

/**
 * Allocation de soutien familial : montant mensuel versé, en centimes, et part comptée chaque mois dans les
 * ressources du RSA et de la prime, dans l'unité de ces deux calculs. Aucune condition de ressources.
 */
export function soutienFamilial(e: Entree) {
  const { soutienUnParent: un, soutienDeuxParents: deux } = e
  const compte =
    (un * min(ASF.unParent, ASF.compteUnParent) + deux * min(ASF.deuxParents, ASF.compteDeuxParents)) *
    AF.bmaf *
    (PAR_CENTIME / 10_000)
  return {
    mensuel: diviser((un * ASF.unParent + deux * ASF.deuxParents) * AF.bmaf, 10_000),
    compte,
    /** Part comptée, en euros par mois. */
    compteEuros: compte / UNITE,
  }
}

interface Fraction {
  n: number
  d: number
}

/** CCH D. 823-16 et D. 823-17, avant minoration, en cent-millièmes d'euro. */
function formuleAide(e: Entree, zone: ZoneLogement, personnes: number, ressources: number): Fraction {
  const composer = (g: { seul: number; couple: number; une: number; supplement: number }) =>
    personnes === 0 ? (e.couple ? g.couple : g.seul) : g.une + (personnes - 1) * g.supplement
  const plafond = composer(APL.plafondsLoyer[zone])
  const loyer = min(e.loyer, plafond)
  const base = loyer + APL.charges + personnes * APL.chargesParPersonne

  // Rapport en centièmes de %, puis TL en millièmes de %.
  const rapport = diviser(loyer * 10_000, composer(APL.reference))
  const { bas, haut, tauxMoyen, tauxHaut } = APL.tl
  const tl = diviser(max(0, min(rapport, haut) - bas) * tauxMoyen + max(0, rapport - haut) * tauxHaut, 1000)
  const tf =
    personnes === 0
      ? e.couple
        ? APL.tfCouple
        : APL.tfSeul
      : (APL.tf[personnes - 1] ?? APL.tf[5] + (personnes - 6) * APL.tfAuDela)
  const r0 =
    personnes === 0
      ? e.couple
        ? APL.r0Couple
        : APL.r0Seul
      : (APL.r0[personnes - 1] ?? APL.r0[5] + (personnes - 6) * APL.r0AuDela)
  // CCH D. 823-17, 4° : centaine d'euros supérieure.
  const retenues = Math.ceil(ressources / 10_000) * 100
  const participation = max(APL.p0Taux * base, APL.p0Minimum * 1000) + (tf + tl) * max(0, retenues - r0)
  const aide = max(0, base * 1000 - participation)

  const [debut, fin] = APL.degressivite[zone]
  if (e.loyer * 10 <= debut * plafond) return { n: aide, d: 1 }
  return { n: aide * max(0, fin * plafond - e.loyer * 10), d: (fin - debut) * plafond }
}

/** Aide au logement mensuelle en euros, pour des ressources annuelles en centimes. */
export function aideMensuelle(s: SituationFoyer, e: Entree, ressources: number): number {
  if (!s.logement || e.loyer === 0) return 0
  const { zone } = s.logement
  const sans = formuleAide(e, zone, e.exclusifs, ressources)
  // CE n° 398563 : moitié de la part liée aux enfants en alternance.
  const avec = e.alternes > 0 ? formuleAide(e, zone, e.exclusifs + e.alternes, ressources) : sans
  const minoration = APL.minoration * 100_000
  if (sans.d === 1 && avec.d === 1) {
    return floor((max(0, sans.n + avec.n - 2 * minoration) * APL.apresCrds) / 200_000_000)
  }
  const [n1, d1, n2, d2] = [BigInt(sans.n), BigInt(sans.d), BigInt(avec.n), BigInt(avec.d)]
  const net = n1 * d2 + n2 * d1 - 2n * BigInt(minoration) * d1 * d2
  return net <= 0n ? 0 : Number((net * BigInt(APL.apresCrds)) / (200_000_000n * d1 * d2))
}

/** Unité du RSA et de la prime : 1 / 240 000 000 d'euro, qui rend exacts le douzième et les coefficients. */
const UNITE = 240_000_000
const PAR_CENTIME = UNITE / 100
/** Un centime annuel réparti sur douze mois. */
const PAR_CENTIME_ANNUEL = PAR_CENTIME / 12

function composition(s: SituationFoyer, e: Entree) {
  const enfants = e.exclusifs + (s.activite?.appreciationCompterEnfantsAlternes ? e.alternes : 0)
  const isoleMajore =
    !e.couple &&
    s.appreciationVitSeul &&
    e.exclusifs + e.alternes > 0 &&
    (s.activite?.appreciationIsoleMajore ?? false)
  const personnes = (e.couple ? 2 : 1) + enfants
  const coefficient = isoleMajore
    ? MINIMA.isole + enfants * MINIMA.isoleParEnfant
    : 100_000 +
      (personnes >= 2 ? MINIMA.deuxiemePersonne : 0) +
      max(0, personnes - 2) * MINIMA.personneSupplementaire +
      max(0, enfants - 2) * MINIMA.supplementTroisiemeEnfant
  return { coefficient, logement: MINIMA.forfaitLogement[min(personnes, 3) - 1] ?? 0 }
}

type Composition = ReturnType<typeof composition>

function ressourcesHorsLogement(e: Entree, af: ReturnType<typeof allocations>) {
  return (e.revenu + af.montant - af.majoration) * PAR_CENTIME_ANNUEL + soutienFamilial(e).compte
}

/** RSA mensuel en centimes, avant et après le minimum versé. */
function rsa(c: Composition, autres: number, aide: number) {
  const forfait = MINIMA.rsa * c.coefficient * 24
  const logement = min(aide * UNITE, MINIMA.rsa * c.logement * 2400)
  const calcule = diviser(max(0, forfait - autres - logement), PAR_CENTIME)
  return {
    forfait: forfait / PAR_CENTIME,
    calcule,
    logement: logement / PAR_CENTIME,
    verse: calcule < MINIMA.rsaMinimum ? 0 : calcule,
  }
}

/** Prime d'activité mensuelle en centimes. */
function prime(c: Composition, e: Entree, travailleurs: number, autres: number, aide: number) {
  const forfait = MINIMA.prime * c.coefficient * 24
  const logement = min(aide * UNITE, MINIMA.prime * c.logement * 2400)
  const ressources = max(forfait, autres + logement)
  const fraction = e.revenu * (PAR_CENTIME_ANNUEL / 10_000) * MINIMA.fraction

  // Bonification : chaque travailleur gagne `revenu / (12 × travailleurs)` par mois.
  const seuil = MINIMA.bonificationDebut * MINIMA.smicHoraire
  const etendue = (MINIMA.bonificationPlein - MINIMA.bonificationDebut) * MINIMA.smicHoraire
  const maximum = MINIMA.prime * MINIMA.bonificationTaux * 2400
  const auDela = min(max(0, e.revenu - seuil * 12 * travailleurs), etendue * 12 * travailleurs)
  const entiere = forfait + fraction - ressources
  const total = BigInt(entiere) * BigInt(etendue) + (BigInt(auDela) * BigInt(maximum)) / 12n
  const diviseur = BigInt(etendue) * BigInt(PAR_CENTIME)
  const calcule = e.revenu === 0 || total <= 0n ? 0 : Number((2n * total + diviseur) / (2n * diviseur))
  return {
    forfait: forfait / PAR_CENTIME,
    fraction: fraction / PAR_CENTIME,
    bonification: (auDela * maximum) / (12 * etendue) / PAR_CENTIME,
    ressources: ressources / PAR_CENTIME,
    calcule,
    verse: calcule < MINIMA.primeMinimum ? 0 : calcule,
  }
}

export function calculer(p: Parametres, s: SituationFoyer) {
  const e = lireEntree(s)
  const ir = impot(p, s, e)
  const af = allocations(s, e)
  const asf = soutienFamilial(e)
  const autres = ressourcesHorsLogement(e, af)
  const c = composition(s, e)
  const travailleurs = e.couple && s.activite?.deuxRevenus ? 2 : 1

  const aideSousRsa = s.activite ? aideMensuelle(s, e, 0) : 0
  const rsaSousRsa = s.activite ? rsa(c, autres, aideSousRsa) : undefined
  const beneficiaireRsa = (rsaSousRsa?.verse ?? 0) > 0
  // CCH R. 822-17 : les revenus d'activité d'un bénéficiaire du RSA ne comptent pas.
  let ressourcesAide = beneficiaireRsa ? 0 : e.revenu
  if (p.sortieRsaProgressive && s.activite && !beneficiaireRsa) {
    const sortie = pointDeSortieRsa(s, e, c, aideSousRsa)
    ressourcesAide = min(e.revenu, (e.revenu - sortie) * p.sortieRsaProgressive)
  }
  const aide = aideMensuelle(s, e, ressourcesAide)
  const rsaRetenu = beneficiaireRsa ? rsaSousRsa : undefined
  const pa = s.activite ? prime(c, e, travailleurs, autres, aide) : undefined
  const annuel = {
    aide: aide * 1200,
    rsa: (rsaRetenu?.verse ?? 0) * 12,
    prime: (pa?.verse ?? 0) * 12,
    soutien: asf.mensuel * 12,
  }
  return {
    e,
    ir,
    af,
    soutien: asf,
    aideMensuelle: aide,
    ressourcesAide,
    rsa: rsaSousRsa,
    prime: pa,
    beneficiaireRsa,
    // Le RSA est nul avec l'aide qu'il entraîne, mais ne le serait pas sans elle.
    indetermine: Boolean(s.activite) && !beneficiaireRsa && rsa(c, autres, aide).verse > 0,
    annuel,
    /** En centimes. */
    disponible:
      e.revenu - ir.recouvre * 100 + af.montant + annuel.aide + annuel.prime + annuel.rsa + annuel.soutien,
  }
}

export type Calcul = ReturnType<typeof calculer>

/** Plus grand revenu, en centimes, pour lequel le RSA est encore versé ; 0 si le foyer n'y a jamais droit. */
function pointDeSortieRsa(s: SituationFoyer, e: Entree, c: Composition, aideSousRsa: number) {
  const percu = (revenu: number) => {
    const autre = { ...e, revenu }
    return rsa(c, ressourcesHorsLogement(autre, allocations(s, autre)), aideSousRsa).verse > 0
  }
  let bas = 0
  let haut = e.revenu
  if (!percu(0)) return 0
  while (haut - bas > 1) {
    const milieu = floor((bas + haut) / 2)
    if (percu(milieu)) bas = milieu
    else haut = milieu
  }
  return bas
}
