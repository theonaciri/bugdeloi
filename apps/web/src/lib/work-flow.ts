import type { ReasoningLevel } from '@bugdeloi/core/work-profile'

export const FLOW_STAGES = {
  critique: 'Critique ou validation de fiche',
  tests: 'Tests aveugles',
  arbitrage: 'Arbitrage après tests',
  retenue: 'Prêt pour un train',
  en_pr: 'En PR, avant admission',
  desaccord: 'Critiques en désaccord',
  attend_fiche: 'Traduction en attente de fiche',
  obstacle: 'Interface à revoir',
} as const
export type FlowStage = keyof typeof FLOW_STAGES
export const FLOW_STAGE_IDS = Object.keys(FLOW_STAGES) as FlowStage[]

export interface QueueRow {
  stage: FlowStage
  role: 'analyst' | 'translate'
  family: string
  model: string
  reasoning: ReasoningLevel
  /** Familles non exclues par la règle d'indépendance déclarative, pas des agents disponibles. null = non applicable/inconnu. */
  eligible: string[] | null
  count: number
  leased: number
  aged: number
  timed: number
  medianSeconds: number | null
  oldestSeconds: number | null
}

export interface ThroughputRow {
  stage: 'critique' | 'tests' | 'arbitrage' | 'admission'
  family: string
  model: string
  reasoning: ReasoningLevel
  day: number
  week: number
}

export interface CycleRow {
  role: 'analyst' | 'translate'
  family: string
  model: string
  reasoning: ReasoningLevel
  started: number
  sent: number
  clean: number
  /** Dernier état du dépôt observé, pas un état terminal de desk_task. */
  admitted: number
  /** Un refus peut laisser la tâche ouverte pour reprise. */
  refused: number
  other: number
}

export interface BlindRow {
  family: string
  model: string
  reasoning: ReasoningLevel
  passed: number
  failed: number
  /** Sous-cohorte avec arbitrage intégré observé. */
  arbitrated: number
  /** Échec suivi d'un arbitrage intégré modifiant le code ET conservant tous les cas aveugles à entrées/sorties identiques. */
  retainedCases: number
}

export const OBSTACLE_LABELS = {
  INTERFACE_INCOMPLETE: 'Interface incomplète',
  RENVOI_NON_RESOLU: 'Renvoi non résolu',
  DUREE_INFRAJOUR: 'Durée infrajournalière',
  ALGORITHME_NON_EXPRIMABLE: 'Algorithme non exprimable',
  PRORATA_DONNEES_ABSENTES: 'Prorata : données absentes',
  AUTRE: 'Autre obstacle déclaré',
  NON_CATEGORISE: 'Non catégorisé (historique ou préfixe absent)',
} as const
export type ObstacleCategory = keyof typeof OBSTACLE_LABELS

export const ALERT_LABELS = {
  cas_non_representable: 'Cas non représentable',
  conclusion_contraire: 'Conclusion contraire au texte',
  ambiguite_non_declaree: 'Ambiguïté non déclarée',
  NON_STRUCTUREE: 'Signalement non structuré',
} as const
export type AlertKind = keyof typeof ALERT_LABELS

export const ALERT_MOTIF_LABELS = {
  QUALITE_ABSENTE: 'Qualité absente',
  QUALITES_FUSIONNEES: 'Qualités fusionnées',
  SORTIE_INDETERMINEE_ABSENTE: 'Sortie indéterminée absente',
  DATE_CHARNIERE_ABSENTE: 'Date charnière absente',
  SEUIL_TERRITOIRE_ABSENT: 'Seuil ou territoire absent',
  RENVOI_VERSION: 'Version du renvoi',
  INCOHERENCE_TEXTE_FICHE: 'Incohérence texte / fiche',
  AUTRE: 'Autre motif déclaré',
  NON_RENSEIGNE: 'Motif non renseigné',
} as const
export type AlertMotif = keyof typeof ALERT_MOTIF_LABELS

export interface ObstacleRow {
  category: ObstacleCategory
  events: number
  tasks: number
}

export interface AlertKindRow {
  kind: AlertKind
  motif: AlertMotif
  events: number
  tasks: number
  /** Couples distincts tâche/empreinte déclarée ; null si la structure n'est pas reconnue. */
  fingerprints: number | null
}

export interface FlowStats {
  at: string
  families: string[]
  queues: QueueRow[]
  throughput: ThroughputRow[]
  cycles: CycleRow[]
  blind: BlindRow[]
  alerts: { model: string; count: number }[]
  obstacles: ObstacleRow[]
  alertKinds: AlertKindRow[]
  revisionAdmitted: number
  translationReworkAdmitted: number
  /** Retours de PR consignés sous RELECTURE, hors CRITIQUE interne. */
  reviewReturns: number
  ciReturns: number
}
