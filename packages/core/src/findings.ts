/**
 * Types d'anomalies et cycle de vie — définitions normatives : AGENTS.md §4.4.
 */

export const FINDING_TYPES = [
  'REF_MORTE',
  'NUMEROTATION',
  'SYNTAXE',
  'CONFLIT',
  'VIDE',
  'FALAISE',
  'ARRONDI',
  'DIVERGENCE_DOCTRINE',
  'DIVERGENCE_SIMULATEUR',
  'AMBIGUITE',
  'CADUC',
  'DECRET_ATTENDU',
] as const
export type FindingType = (typeof FINDING_TYPES)[number]

export const PUBLIC_FINDING_STATUSES = ['candidate', 'reproduced', 'qualified', 'published'] as const
export const REMOVED_FINDING_STATUSES = ['withdrawn', 'rejected'] as const
export const FINDING_STATUSES = [...PUBLIC_FINDING_STATUSES, ...REMOVED_FINDING_STATUSES] as const
export type FindingStatus = (typeof FINDING_STATUSES)[number]

export const FINDING_STAGES = [...FINDING_STATUSES, 'removed'] as const
export type FindingStage = (typeof FINDING_STAGES)[number]

export function isFindingStatus(value: unknown): value is FindingStatus {
  return FINDING_STATUSES.some((status) => status === value)
}

export function isFindingStage(value: unknown): value is FindingStage {
  return value === 'removed' || isFindingStatus(value)
}

export function isRemovedFindingStage(value: unknown) {
  return value === 'removed' || REMOVED_FINDING_STATUSES.some((status) => status === value)
}

export const FINDING_CATEGORIES = ['anomalies', 'renvois'] as const
export type FindingCategory = (typeof FINDING_CATEGORIES)[number]
export const ABROGATED_REFERENCE_TYPE = 'REF_MORTE'

export function isFindingCategory(value: unknown): value is FindingCategory {
  return FINDING_CATEGORIES.some((category) => category === value)
}

export function findingCategory(type: string): FindingCategory {
  return type === ABROGATED_REFERENCE_TYPE ? 'renvois' : 'anomalies'
}

export const FINDING_STATUS_LABEL: Record<FindingStatus, string> = {
  candidate: 'Détectée',
  reproduced: 'Reproduite par un second programme',
  qualified: 'Verdict du mainteneur',
  published: 'Mise en avant',
  rejected: 'Écartée',
  withdrawn: 'Retirée',
}

export const FINDING_TYPE_LABEL: Record<FindingType, string> = {
  REF_MORTE: 'Renvoi vers un article abrogé',
  NUMEROTATION: 'Numérotation incohérente',
  SYNTAXE: 'Défaut typographique (parenthèse, guillemet)',
  CONFLIT: 'Exceptions en conflit',
  VIDE: 'Cas non couvert par le texte',
  FALAISE: 'Effet de falaise',
  ARRONDI: 'Arrondi non spécifié',
  DIVERGENCE_DOCTRINE: 'Écart loi / doctrine administrative',
  DIVERGENCE_SIMULATEUR: 'Écart loi / simulateur',
  AMBIGUITE: 'Ambiguïté (deux lectures divergent)',
  DECRET_ATTENDU: 'Décret ou arrêté attendu',
  CADUC: 'Disposition en vigueur dont la période est échue',
}

/**
 * Force de l'indice porté par un constat automatique (AGENTS.md §4.4). Aucun constat n'est écarté pour
 * sa faiblesse : il est publié avec ce libellé.
 */
export const FINDING_SIGNALS = ['fort', 'moyen', 'faible'] as const
export type FindingSignal = (typeof FINDING_SIGNALS)[number]

export const FINDING_SIGNAL_LABEL: Record<FindingSignal, string> = {
  fort: 'Indice fort',
  moyen: 'Indice moyen',
  faible: 'Indice faible',
}

export function isFindingSignal(value: unknown): value is FindingSignal {
  return FINDING_SIGNALS.some((signal) => signal === value)
}

export const FINDING_ID_RE = /^F-\d{4}-\d{4,}$/
export const GITHUB_HANDLE_RE = /^[a-z\d]+(?:-[a-z\d]+)*$/i
export const GIT_SHA_RE = /^[a-f\d]{40}$/

export const QUALIFIED_VERDICTS = ['bug_texte', 'lacune'] as const
export const REJECTED_VERDICTS = ['choix_assumé', 'erreur_nôtre', 'non_pertinent'] as const
export const QUALIFICATION_VERDICTS = [...QUALIFIED_VERDICTS, ...REJECTED_VERDICTS] as const
export type QualificationVerdict = (typeof QUALIFICATION_VERDICTS)[number]

export const VERDICT_LABEL: Record<QualificationVerdict, string> = {
  bug_texte: 'Défaut du texte',
  lacune: 'Lacune',
  choix_assumé: 'Choix assumé',
  erreur_nôtre: 'Erreur de notre part',
  non_pertinent: 'Non pertinent',
}

export interface VerdictEntry {
  id: string
  verdict: QualificationVerdict
  note: string
  reviewer: string
}

export interface FindingQualification extends Omit<VerdictEntry, 'id'> {
  file: string
  commit: string
  qualified_at: string
}

export const QUALIFICATION_FILE_RE = /^qualifications\/verdicts\/\d{4}-\d{2}-\d{2}-([A-Za-z\d-]+)\.yaml$/

export function isReviewer(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 39 && GITHUB_HANDLE_RE.test(value)
}

export function isQualificationVerdict(value: unknown): value is QualificationVerdict {
  return QUALIFICATION_VERDICTS.some((v) => v === value)
}

export function qualifiedStatus(verdict: QualificationVerdict): 'qualified' | 'rejected' {
  return QUALIFIED_VERDICTS.some((v) => v === verdict) ? 'qualified' : 'rejected'
}

export function findingQualification(certificate: Record<string, unknown>): FindingQualification | null {
  const value = certificate.qualification
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const { verdict, reviewer, note, file, commit, qualified_at } = value as Record<string, unknown>
  if (
    !isQualificationVerdict(verdict) ||
    !isReviewer(reviewer) ||
    typeof note !== 'string' ||
    !note.trim() ||
    typeof file !== 'string' ||
    QUALIFICATION_FILE_RE.exec(file)?.[1]?.toLowerCase() !== reviewer.toLowerCase() ||
    typeof commit !== 'string' ||
    !GIT_SHA_RE.test(commit) ||
    typeof qualified_at !== 'string' ||
    !Number.isFinite(Date.parse(qualified_at))
  )
    return null
  return { verdict, reviewer, note, file, commit, qualified_at }
}
