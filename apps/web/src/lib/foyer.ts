/** Affichage et saisie d'un foyer. Tous les montants viennent de `@bugdeloi/sociofiscal`. */
import {
  calculerSituation,
  DOMICILES,
  type DomicileFiscal,
  type EtapeBasculee,
  type Montants,
  SITUATIONS,
  type SituationFamiliale,
  type SituationFoyer,
  type TraceStep,
  type Transition,
} from '@bugdeloi/sociofiscal'

const libre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
const centimes = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const signe = (n: number, f: Intl.NumberFormat) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${f.format(Math.abs(n))}`

/** « 12 191 € », « 72,84 € ». */
export const euros = (n: number) => `${libre.format(n)} €`
/** Montant de tableau, toujours au centime pour l'alignement. */
export const eurosTable = (n: number) => `${n < 0 ? '−' : ''}${centimes.format(Math.abs(n))} €`
export const eurosSignes = (n: number) => `${signe(n, libre)} €`
export const eurosTableSignes = (n: number) => `${signe(n, centimes)} €`
export const pourcent = (n: number) => `${libre.format(n)} %`
export const nombre = (n: number) => libre.format(n)

/** Les six postes, avec leur effet sur le revenu disponible : l'impôt retire, les aides ajoutent. */
export const POSTES = [
  { cle: 'impot', domaine: 'ir', libelle: 'Impôt sur le revenu', sens: -1 },
  { cle: 'allocationsFamiliales', domaine: 'af', libelle: 'Allocations familiales', sens: 1 },
  { cle: 'soutienFamilial', domaine: 'asf', libelle: 'Soutien familial', sens: 1 },
  { cle: 'aideLogement', domaine: 'apl', libelle: 'Aide au logement (APL)', sens: 1 },
  { cle: 'rsa', domaine: 'rsa', libelle: 'RSA', sens: 1 },
  { cle: 'primeActivite', domaine: 'prime', libelle: 'Prime d’activité', sens: 1 },
] as const

export type Poste = (typeof POSTES)[number]
/** Effet du poste sur le revenu disponible. `|| 0` évite un « −0 ». */
export const effet = (poste: Poste, m: Montants) => poste.sens * m[poste.cle] || 0

export interface Bascule {
  etape: TraceStep
  /** La règle change d'état ou de montant entre les deux revenus comparés. */
  bascule: boolean
  etat: string
}

const ETATS: Record<EtapeBasculee['changement'], string> = {
  activation: 'Cette règle vient de s’appliquer',
  extinction: 'Cette règle vient de cesser de s’appliquer',
  montant: 'Le montant de cette règle vient de changer',
}

/** Règle à montrer à côté du résultat : celle qui bascule, sinon celle qui pèse sur le prochain euro. */
export function regleDecisive(t: Transition): Bascule {
  const [premiere] = t.etapesBasculees
  const basculee = premiere?.apres ?? premiere?.avant
  if (premiere && basculee) return { etape: basculee, bascule: true, etat: ETATS[premiere.changement] }
  const { trace } = t.apres
  const etape =
    trace.find((e) => e.declencheurFalaise) ??
    trace.find((e) => e.id === 'ir-decote' && e.actif) ??
    trace.findLast((e) => e.actif) ??
    (trace[0] as TraceStep)
  return { etape, bascule: false, etat: 'Aucune règle ne bascule ici. Règle à surveiller' }
}

export const LIBELLES_SITUATION: Record<SituationFamiliale, string> = {
  Célibataire: 'Célibataire',
  Divorcé: 'Divorcé ou séparé',
  Veuf: 'Veuf',
  ImpositionCommune: 'Marié ou pacsé, imposition commune',
}
export const LIBELLES_DOMICILE: Record<DomicileFiscal, string> = {
  Métropole: 'Métropole',
  GuadeloupeMartiniqueRéunion: 'Guadeloupe, Martinique ou La Réunion',
  GuyaneMayotte: 'Guyane ou Mayotte',
}

/** État du formulaire : à plat, sans champ facultatif. */
export interface Reponses {
  revenu: number
  situation: SituationFamiliale
  enfants: number
  alternes: number
  vitSeul: boolean
  domicile: DomicileFiscal
  invalides: number
  combattant: boolean
  majores: number
  /** `null` : question sans réponse. Zéro est une réponse. */
  soutienUnParent: number | null
  soutienDeuxParents: number | null
  locataire: boolean
  zone: 1 | 2 | 3
  loyer: number
  travaille: boolean
  deuxRevenus: boolean
  isoleMajore: boolean
  compterAlternes: boolean
}

export const REVENU_MAX = 200_000
export const ENFANTS_MAX = 10
export const LOYER_MAX = 5000

/** Un champ numérique vidé vaut `null` ou `undefined` : il est lu comme 0. */
const borner = (n: unknown, max: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0
const entier = (n: unknown, max: number) => Math.floor(borner(n, max))
const auCentime = (n: unknown, max: number) => Math.round(borner(n, max) * 100) / 100

/** Même domaine que le moteur : un entier de 0 à 20, ou pas de réponse. */
const admis = (n: number | null | undefined) => n == null || (Number.isInteger(n) && n >= 0 && n <= 20)

/** Réponse au soutien familial, jugée telle que saisie : ni arrondie, ni bornée, ni répartie. */
function soutien(r: Reponses) {
  const un = r.soutienUnParent ?? 0
  const deux = r.soutienDeuxParents ?? 0
  const seul = r.situation !== 'ImpositionCommune' && r.vitSeul && r.domicile === 'Métropole'
  const erreur: 'valeur' | 'somme' | 'foyer' | null =
    !admis(r.soutienUnParent) || !admis(r.soutienDeuxParents)
      ? 'valeur'
      : un + deux === 0
        ? null
        : !seul
          ? 'foyer'
          : un + deux > entier(r.enfants, ENFANTS_MAX)
            ? 'somme'
            : null
  return {
    repondu: r.soutienUnParent != null || r.soutienDeuxParents != null,
    un,
    deux,
    seul,
    erreur,
  }
}

/** Ce qu'un parent seul doit corriger avant que le soutien familial soit compté, ou `null`. */
export function erreurSoutien(r: Reponses): 'valeur' | 'somme' | null {
  const { seul, erreur } = soutien(r)
  return seul && erreur !== 'foyer' ? erreur : null
}

/** Foyer accepté par le moteur : les réponses sans objet pour ce foyer sont écartées. */
export function versSituation(r: Reponses): SituationFoyer {
  const couple = r.situation === 'ImpositionCommune'
  const metropole = r.domicile === 'Métropole'
  const enfants = entier(r.enfants, ENFANTS_MAX)
  const alternes = r.situation === 'Veuf' ? 0 : entier(r.alternes, ENFANTS_MAX)
  const asf = soutien(r)
  return {
    revenuNetImposableEuros: auCentime(r.revenu, REVENU_MAX),
    situationFamiliale: r.situation,
    enfantsAChargeExclusiveOuPrincipale: enfants,
    enfantsEnResidenceAlternee: alternes,
    appreciationVitSeul: !couple && r.vitSeul,
    domicileFiscal: r.domicile,
    adultesInvalides: entier(r.invalides, couple ? 2 : 1),
    ancienCombattantPlus74: r.combattant,
    enfantsOuvrantMajoration: alternes > 0 ? 0 : entier(r.majores, enfants),
    ...(asf.repondu && !asf.erreur
      ? {
          appreciationSoutienFamilial: {
            enfantsPrivesDUnParent: asf.un,
            enfantsPrivesDesDeuxParents: asf.deux,
          },
        }
      : {}),
    ...(metropole && r.locataire
      ? { logement: { zone: r.zone, loyerMensuelEuros: auCentime(r.loyer, LOYER_MAX) } }
      : {}),
    ...(metropole && r.travaille
      ? {
          activite: {
            deuxRevenus: couple && r.deuxRevenus,
            appreciationIsoleMajore: !couple && r.isoleMajore,
            appreciationCompterEnfantsAlternes: alternes > 0 && r.compterAlternes,
          },
        }
      : {}),
  }
}

export function versReponses(s: SituationFoyer): Reponses {
  return {
    revenu: s.revenuNetImposableEuros,
    situation: s.situationFamiliale,
    enfants: s.enfantsAChargeExclusiveOuPrincipale,
    alternes: s.enfantsEnResidenceAlternee ?? 0,
    vitSeul: s.appreciationVitSeul,
    domicile: s.domicileFiscal,
    invalides: s.adultesInvalides ?? 0,
    combattant: s.ancienCombattantPlus74 ?? false,
    majores: s.enfantsOuvrantMajoration ?? 0,
    soutienUnParent: s.appreciationSoutienFamilial
      ? (s.appreciationSoutienFamilial.enfantsPrivesDUnParent ?? 0)
      : null,
    soutienDeuxParents: s.appreciationSoutienFamilial
      ? (s.appreciationSoutienFamilial.enfantsPrivesDesDeuxParents ?? 0)
      : null,
    locataire: s.logement !== undefined,
    zone: s.logement?.zone ?? 2,
    loyer: s.logement?.loyerMensuelEuros ?? 600,
    travaille: s.activite !== undefined,
    deuxRevenus: s.activite?.deuxRevenus ?? false,
    isoleMajore: s.activite?.appreciationIsoleMajore ?? false,
    compterAlternes: s.activite?.appreciationCompterEnfantsAlternes ?? false,
  }
}

/** Lien qui rouvre ce foyer dans le simulateur. */
export function lienSimulateur(s: SituationFoyer): string {
  const q = new URLSearchParams()
  for (const [cle, valeur] of Object.entries(versReponses(s))) {
    // Pour le soutien familial, zéro est une réponse : seul le silence est omis.
    const muet = cle.startsWith('soutien') ? valeur === null : valeur === false || valeur === 0
    if (!muet) q.set(cle, valeur === true ? '1' : String(valeur))
  }
  return `/simuler?${q}`
}

/** Lit un lien de `lienSimulateur`. Toute valeur inattendue donne `null` : la page ouvre son foyer par défaut. */
export function lireLien(q: URLSearchParams): SituationFoyer | null {
  if (!q.has('revenu') && !q.has('situation')) return null
  const lire = (cle: string) => (q.has(cle) ? Number(q.get(cle)) : 0)
  const vrai = (cle: string) => q.get(cle) === '1'
  const situation = SITUATIONS.find((s) => s === q.get('situation'))
  const domicile = DOMICILES.find((d) => d === (q.get('domicile') ?? 'Métropole'))
  const zone = ([1, 2, 3] as const).find((z) => z === Number(q.get('zone') ?? 2))
  const nombres = [
    'revenu',
    'enfants',
    'alternes',
    'invalides',
    'majores',
    'loyer',
    'soutienUnParent',
    'soutienDeuxParents',
  ].map(lire)
  if (!situation || !domicile || !zone || nombres.some((n) => !Number.isFinite(n) || n < 0)) return null
  const reponses: Reponses = {
    revenu: lire('revenu'),
    situation,
    enfants: lire('enfants'),
    alternes: lire('alternes'),
    vitSeul: vrai('vitSeul'),
    domicile,
    invalides: lire('invalides'),
    combattant: vrai('combattant'),
    majores: lire('majores'),
    soutienUnParent: q.has('soutienUnParent') ? lire('soutienUnParent') : null,
    soutienDeuxParents: q.has('soutienDeuxParents') ? lire('soutienDeuxParents') : null,
    locataire: vrai('locataire'),
    zone,
    loyer: lire('loyer'),
    travaille: vrai('travaille'),
    deuxRevenus: vrai('deuxRevenus'),
    isoleMajore: vrai('isoleMajore'),
    compterAlternes: vrai('compterAlternes'),
  }
  if (soutien(reponses).erreur) return null
  const s = versSituation(reponses)
  try {
    calculerSituation(s)
    return s
  } catch {
    return null
  }
}

export const DEPOT = 'https://github.com/theonaciri/bugdeloi'
export const lienDepot = (chemin: string) => `${DEPOT}/blob/main/${chemin}`

/** Pourquoi un poste n'est pas calculé. Un poste absent n'est pas un droit nul. */
export function posteNonCalcule(poste: Poste, s: SituationFoyer): string | null {
  if (poste.domaine === 'ir') return null
  if (s.domicileFiscal !== 'Métropole') return 'non modélisé'
  if (poste.domaine === 'apl') return s.logement ? null : 'non compté'
  if (poste.domaine === 'af') return null
  if (poste.domaine === 'asf') return s.appreciationSoutienFamilial ? null : 'non compté'
  return s.activite ? null : 'non compté'
}
