/**
 * Travail des IA au guichet, par modèle déclaré. Ces chiffres disent quels textes sont restés sans reprise et en
 * combien de temps. Ce ne sont jamais des marqueurs de preuve (AGENTS.md §4.2).
 */

/** Étapes regroupées pour la lecture : ce que fait l'agent, pas le nom interne du dépôt. */
export const STEP_GROUPS = {
  redaction: { label: 'Rédiger', steps: ['lecture', 'seconde_lecture', 'arbitrage', 'revision'] },
  correction: { label: 'Corriger', steps: ['correction', 'critique'] },
  traduction: { label: 'Traduire', steps: ['traduction', 'tests'] },
  validation: { label: 'Valider', steps: ['approbation'] },
} as const
export type StepGroup = keyof typeof STEP_GROUPS
export const STEP_GROUP_IDS = Object.keys(STEP_GROUPS) as StepGroup[]

/** Compte d'un modèle pour un groupe d'étapes. */
export interface ModelRow {
  family: string
  model: string
  group: StepGroup
  /** Dépôts acceptés par le guichet. */
  deposits: number
  /** Dépôts acceptés au premier envoi, sans point à corriger. */
  clean: number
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

export interface WorkStats {
  /** Date du calcul, en ISO. */
  at: string
  since: string | null
  deposits: number
  models: number
  articles: number
  integrated: number
  /** Articles intégrés dans les dernières 24 heures. */
  integratedDay: number
  /** Passages en relecture par article intégré, en moyenne. */
  passagesPerArticle: number | null
  /** Du premier dépôt à la dernière version intégrée, médiane en secondes. */
  medianArticleSeconds: number | null
  active: ActiveRow[]
  rows: ModelRow[]
  passages: PassageRow[]
  errors: ErrorRow[]
  directives: DirectiveRow[]
}

/** Au-dessous, un taux ne dit rien : il est affiché, mais jamais classé devant un taux mieux établi. */
export const MIN_JUDGED = 10

export interface ModelSummary {
  key: string
  family: string
  model: string
  deposits: number
  clean: number
  judged: number
  kept: number
  medianSeconds: number | null
  timed: number
  lastAt: string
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

/** Une ligne par modèle, du plus fiable au moins fiable, pour un groupe d'étapes ou tous sauf la validation. */
export function summarize(rows: readonly ModelRow[], group: StepGroup | 'all'): ModelSummary[] {
  const parModele = new Map<string, ModelRow[]>()
  for (const row of rows) {
    // Valider n'écrit rien : ce taux-là ne se mélange pas aux textes produits.
    if (group === 'all' ? row.group === 'validation' : row.group !== group) continue
    const key = `${row.family}/${row.model}`
    parModele.set(key, [...(parModele.get(key) ?? []), row])
  }
  const somme = (list: ModelRow[], k: 'deposits' | 'clean' | 'judged' | 'kept' | 'timed') =>
    list.reduce((n, r) => n + r[k], 0)
  return [...parModele]
    .flatMap(([key, list]) => {
      const premier = list[0]
      if (!premier) return []
      const [judged, kept, timed] = [somme(list, 'judged'), somme(list, 'kept'), somme(list, 'timed')]
      // Moyenne des médianes, pondérée par le nombre de dépôts chronométrés.
      const secondes = list.reduce((n, r) => n + (r.medianSeconds ?? 0) * r.timed, 0)
      return [
        {
          key,
          family: premier.family,
          model: premier.model,
          deposits: somme(list, 'deposits'),
          clean: somme(list, 'clean'),
          judged,
          kept,
          medianSeconds: timed > 0 ? secondes / timed : null,
          timed,
          lastAt: list.reduce((d, r) => (r.lastAt > d ? r.lastAt : d), premier.lastAt),
          floor: wilsonFloor(kept, judged),
          small: judged < MIN_JUDGED,
        },
      ]
    })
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
  RELECTURE: 'Défaut trouvé par la relecture avant fusion',
  CRITIQUE: 'Défaut trouvé par une autre IA',
  CI: 'Contrôle automatique du dépôt en échec',
  ABANDON: 'Tâche rendue par l’agent',
  BORNE_SANS_EXEMPLE: 'Seuil sans exemple à sa valeur exacte',
  BORNE_INEXACTE: 'Exemple qui ne donne pas la valeur exacte du seuil',
  LECTURE_SANS_EFFET: 'Double lecture du texte sans résultat pour chacune',
  LECTURE_SANS_NOM: 'Double lecture du texte sans nom',
  LECTURE_INCOMPLETE: 'Fiche validée sans avoir été reçue en entier',
  SEGMENT_INCONNU: 'Passage du texte cité par erreur',
  SEGMENT_OUBLIE: 'Passage du texte oublié',
  SEGMENT_SANS_REGLE: 'Passage qui pose une règle, sans règle écrite',
  ENTREE_INUTILE: 'Donnée demandée mais jamais utilisée',
  LISTE_SANS_ETAT: 'Liste incomplète non prévue',
  MODIFICATION_INVALIDE: 'Correction mal désignée',
  NOM_DOUBLE: 'Même nom donné deux fois',
  NOM_RESERVE: 'Nom réservé par le langage Catala',
  TYPE_INVALIDE: 'Type de donnée inconnu',
  FICHE_A_COMPLETER: 'Fiche validée malgré un défaut connu du serveur',
  FICHE_ANCIENNE: 'Ancienne fiche à reprendre en entier',
  DATE_TOUJOURS_CONNUE: 'Date d’application supposée inconnue',
  COMPILATION: 'Traduction qui ne compile pas',
  TEST_ECHOUE: 'Test qui échoue',
}
export const errorLabel = (code: string): string => ERROR_LABELS[code] ?? 'Autre point du formulaire'
