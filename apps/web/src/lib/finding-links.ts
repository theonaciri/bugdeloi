import { type FindingCategory, type FindingStage, isRemovedFindingStage } from '@bugdeloi/core/findings'

export const FINDING_CATEGORY_LABEL: Record<FindingCategory, string> = {
  anomalies: 'Anomalies',
  renvois: 'Renvois vers des textes abrogés',
}

export function findingListHref(category?: FindingCategory, stage?: FindingStage, type?: string, page = 1) {
  const params = new URLSearchParams()
  if (category) params.set('category', category)
  if (stage && stage !== 'removed') params.set('stage', stage)
  if (type) params.set('type', type)
  if (page > 1) params.set('page', String(page))
  const path = isRemovedFindingStage(stage) ? '/anomalies/cimetiere' : '/anomalies'
  return params.size ? `${path}?${params}` : path
}
