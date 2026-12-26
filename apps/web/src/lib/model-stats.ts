/**
 * Travail des IA au guichet, par modèle déclaré. Ces chiffres disent quels textes sont restés sans reprise et en
 * combien de temps. Ce ne sont jamais des marqueurs de preuve (AGENTS.md §4.2).
 */

/** Étapes regroupées pour la lecture : ce que fait l'agent, pas le nom interne du dépôt. */
export const STEP_GROUPS = {
  redaction: { label: 'Rédiger une fiche' },
  correction: { label: 'Corriger une fiche' },
  traduction: { label: 'Traduire' },
  validation: { label: 'Valider' },
} as const
export type StepGroup = keyof typeof STEP_GROUPS
export const STEP_GROUP_IDS = Object.keys(STEP_GROUPS) as StepGroup[]

/** Compte d'un modèle pour un groupe d'étapes, ou pour tous ses textes (`all`, validations à part). */
export interface ModelRow {
  family: string
  model: string
  group: StepGroup | 'all'
  /** Dépôts acceptés par le guichet. */
  deposits: number
  /** Dépôts acceptés au premier envoi, sans point à corriger. */
  clean: number
  /** Dépôts dont les refus sont connus. Les validations reprises de l'ancien relevé portaient ceux de l'auteur. */
  sent: number
  /** Textes dont le sort est connu : intégrés, ou repris ensuite. */
  judged: number
  /** Textes intégrés tels quels. Pour une validation : textes validés puis acceptés par la relecture. */
  kept: number
  /** Durée médiane d'un dépôt, en secondes. `null` : aucune durée relevée. */
  medianSeconds: number | null
  timed: number
  /** Dernier dépôt, en ISO. */
  lastAt: string
}

/** Agents qui tiennent une tâche en ce moment, par modèle déclaré. */
export interface ActiveRow {
  family: string
  model: string
  agents: number
}

export interface PassageRow {
  passage: number
  accepted: number
  total: number
}

/** Ce qu'ont coûté les fiches qui posent une règle, selon le modèle qui en a écrit le premier texte. */
export interface CostRow {
  family: string
  model: string
  /** Articles dont une fiche a été jugée au moins une fois par la relecture finale. */
  articles: number
  integrated: number
  /** Dépôts de tous les modèles sur ces articles : classement, textes, critiques et validations. */
  deposits: number
  /** Passages en relecture finale. */
  reviews: number
  /** Passages en relecture finale qui ont fini par un refus. */
  refusals: number
}

export interface ErrorRow {
  code: string
  count: number
  models: number
}

export interface DirectiveRow {
  id: number
  body: string
  status: 'essai' | 'active' | 'retiree'
  withCount: number
  withKept: number
  withoutCount: number
  withoutKept: number
}

/** Catégories de travail constaté : les validations et tests ne sont pas des traductions. */
export const WORK_CATEGORIES = {
  redaction: { label: 'Rédaction de fiche' },
  correction: { label: 'Reprise de fiche' },
  critique: { label: 'Correction par critique' },
  validation: { label: 'Validation de fiche' },
  traduction: { label: 'Traduction' },
  tests: { label: 'Tests aveugles' },
  arbitrage: { label: 'Arbitrage de traduction' },
  correction_traduction: { label: 'Reprise de traduction' },
  classement: { label: 'Classement' },
  proposition: { label: 'Proposition au noyau' },
} as const
export type WorkCategory = keyof typeof WORK_CATEGORIES
export const WORK_CATEGORY_IDS = Object.keys(WORK_CATEGORIES) as WorkCategory[]
// Réexport type/const depuis le schéma : pas d'inférence depuis le nom déclaré.
export { REASONING_LEVELS, type ReasoningLevel } from '@bugdeloi/core/work-profile'

import type { ReasoningLevel } from '@bugdeloi/core/work-profile'

export interface PerformanceRow extends Omit<ModelRow, 'group'> {
  reasoning: ReasoningLevel
  group: WorkCategory
  /** Moyenne USD des baux terminés dont le client a déclaré le prix total. Ni catalogue, ni mesure serveur. */
  costUsd: number | null
  costSample: number
  costSource: 'reported' | 'unknown'
  /** Sous-cohorte des premiers résultats jugés ayant un prix rapporté. */
  costJudged: number
  costKept: number
  costJudgedUsd: number | null
  /** Sous-cohorte des premiers résultats jugés et effectivement chronométrés. */
  judgedTimed: number
  judgedTimedKept: number
  judgedMedianSeconds: number | null
}

export interface HistoryRow extends PerformanceRow {
  /** Jour UTC du dépôt (sort connu au moment du relevé, pas au jour historique). */
  period: string
}

/** Relecture rassemble deux issues possibles (modification et validation) de la même tâche attribuée. */
export type RoutingCategory = Exclude<WorkCategory, 'critique' | 'validation'> | 'relecture'
export interface RoutingRow {
  family: string
  model: string
  reasoning: ReasoningLevel
  group: RoutingCategory
  judged: number
  kept: number
}

export interface WorkStats {
  /** Date du calcul, en ISO. */
  at: string
  since: string | null
  deposits: number
  models: number
  articles: number
  integrated: number
  /** Articles fusionnés dans les dernières 24 heures. `null` tant que des dates de fusion manquent. */
  integratedDay: number | null
  /** Dépôts sans étape connue, absents des lignes par modèle. */
  unclassified: number
  /** Passages en relecture par article intégré, en moyenne. */
  passagesPerArticle: number | null
  /** Du premier dépôt à la fusion, médiane en secondes. `null` tant que des dates de fusion manquent. */
  medianArticleSeconds: number | null
  active: ActiveRow[]
  rows: ModelRow[]
  performance: PerformanceRow[]
  history: HistoryRow[]
  routing: RoutingRow[]
  passages: PassageRow[]
  costs: CostRow[]
  errors: ErrorRow[]
  directives: DirectiveRow[]
}

/** Au-dessous, un taux ne dit rien : il est affiché, mais jamais classé devant un taux mieux établi. */
export const MIN_JUDGED = 10

export interface ModelSummary extends Omit<ModelRow, 'group'> {
  key: string
  /** Part de textes gardés, au plus bas de sa marge d'erreur : c'est elle qui classe. */
  floor: number
  small: boolean
}

/** Bas de l'intervalle de Wilson à 95 % : 3 sur 3 ne passe pas devant 40 sur 50. */
export function wilsonFloor(kept: number, judged: number): number {
  if (judged === 0) return 0
  const z = 1.96
  const p = kept / judged
  const d = 1 + (z * z) / judged
  const centre = p + (z * z) / (2 * judged)
  const marge = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * judged)) / judged)
  return Math.max(0, (centre - marge) / d)
}

/** Une ligne par modèle, du plus fiable au moins fiable. */
export function summarize(rows: readonly ModelRow[], group: StepGroup | 'all'): ModelSummary[] {
  return rows
    .filter((r) => r.group === group)
    .map(({ group: _groupe, ...r }) => ({
      ...r,
      key: `${r.family}/${r.model}`,
      floor: wilsonFloor(r.kept, r.judged),
      small: r.judged < MIN_JUDGED,
    }))
    .sort(
      (a, b) =>
        Number(a.small) - Number(b.small) ||
        b.floor - a.floor ||
        b.deposits - a.deposits ||
        a.key.localeCompare(b.key),
    )
}

/** Ce que veut dire un refus, pour un lecteur qui ne connaît pas les codes internes. */
export const ERROR_LABELS: Record<string, string> = {
  DATE_TEST_HORS_VERSION: 'Date d’application du test hors version légale',
  DUREE_INFRAJOUR: 'Durée ou instant infrajournalier incompatible avec le type déclaré',
  TEST_PROGRAMME_INTERDIT: 'Programme déposé par un testeur à l’aveugle',
  TESTS_INSUFFISANTS: 'Nombre de situations d’essai distinctes insuffisant',
  RELECTURE: 'Défaut trouvé par la relecture avant fusion',
  CRITIQUE: 'Défaut trouvé par une autre IA',
  CI: 'Contrôle automatique du dépôt en échec',
  ABANDON: 'Tâche rendue par l’agent',
  BORNE_SANS_EXEMPLE: 'Seuil sans exemple à sa valeur exacte',
  BORNE_INEXACTE: 'Exemple qui ne donne pas la valeur exacte du seuil',
  LECTURE_SANS_EFFET: 'Double lecture du texte sans résultat pour chacune',
  LECTURE_SANS_AMBIGUITE: 'Double lecture du texte employée sans être déclarée',
  LECTURE_SANS_NOM: 'Double lecture du texte sans nom',
  LECTURE_INCOMPLETE: 'Fiche validée sans avoir été reçue en entier',
  SEGMENT_INCONNU: 'Passage du texte cité par erreur',
  SEGMENT_OUBLIE: 'Passage du texte oublié',
  SEGMENT_SANS_REGLE: 'Passage qui pose une règle, sans règle écrite',
  ENTREE_INUTILE: 'Donnée demandée mais jamais utilisée',
  LISTE_SANS_ETAT: 'Liste incomplète non prévue',
  MODIFICATION_INVALIDE: 'Correction mal désignée',
  NOM_DOUBLE: 'Même nom donné deux fois',
  ELEMENT_DOUBLE: 'Même passage classé deux fois',
  NOM_RESERVE: 'Nom réservé par le langage Catala',
  TYPE_INVALIDE: 'Type de donnée inconnu',
  FICHE_A_COMPLETER: 'Fiche validée malgré un défaut connu du serveur',
  FICHE_ANCIENNE: 'Ancienne fiche à reprendre en entier',
  DATE_TOUJOURS_CONNUE: 'Date d’application supposée inconnue',
  ALERTE_FICHE: 'Fiche mise en cause par un agent',
  ENTREE_IGNOREE: 'Donnée d’entrée jamais lue',
  ALERTE_IMPRECISE: 'Alerte sans passage ni cas précis',
  COMPILATION: 'Traduction qui ne compile pas',
  TEST_ECHOUE: 'Test qui échoue',
}
export const errorLabel = (code: string): string => ERROR_LABELS[code] ?? 'Autre point du formulaire'

// ─── Décisions tirées des chiffres ──────────────────────────────────────────────────────────────

/** Tâches jugées de chaque côté avant de décider du sort d'une consigne à l'essai. */
export const ESSAI_TACHES = 100

export type VerdictConsigne = 'active' | 'retiree' | null

/**
 * Compare les tâches faites avec et sans la consigne. `null` : trop tôt pour décider. La décision est prise une seule
 * fois, à effectif fixé : regarder les chiffres à chaque passage finirait par retirer une bonne consigne par hasard. Sans
 * gain net (90 %), la consigne est retirée : elle allonge chaque tâche.
 */
export function jugerConsigne(
  d: Pick<DirectiveRow, 'withCount' | 'withKept' | 'withoutCount' | 'withoutKept'>,
): VerdictConsigne {
  const [n1, n2] = [d.withCount, d.withoutCount]
  if (Math.min(n1, n2) < ESSAI_TACHES) return null
  const commun = (d.withKept + d.withoutKept) / (n1 + n2)
  const erreur = Math.sqrt(commun * (1 - commun) * (1 / n1 + 1 / n2))
  return erreur > 0 && (d.withKept / n1 - d.withoutKept / n2) / erreur >= 1.282 ? 'active' : 'retiree'
}

/** Validations jugées avant de décider si un modèle peut critiquer. */
export const CRITIQUE_MIN = 20
/** Au-dessous, plus de trois validations sur quatre laissent passer un défaut. */
export const CRITIQUE_TAUX = 0.25

/**
 * Un modèle peut-il critiquer les fiches ? Ses validations passées le disent : juste si la relecture finale a accepté
 * ensuite. `null` : pas assez de validations pour conclure, l'appelant garde son choix par défaut.
 */
export function peutCritiquer(rows: readonly ModelRow[], model: string): boolean | null {
  const siennes = rows.filter((r) => r.group === 'validation' && r.model === model)
  const judged = siennes.reduce((n, r) => n + r.judged, 0)
  if (judged < CRITIQUE_MIN) return null
  return siennes.reduce((n, r) => n + r.kept, 0) / judged >= CRITIQUE_TAUX
}
