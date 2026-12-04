import { FINDING_STATUS_LABEL, FINDING_STATUSES, type FindingStatus } from '@bugdeloi/core/findings'

const definitions: Record<FindingStatus, string> = {
  candidate: 'Un programme détecte un constat. Sa fiche et son certificat sont publics dès cette étape.',
  reproduced: 'Un second programme retrouve le résultat à partir de données traitées séparément.',
  qualified: 'Le mainteneur consigne un verdict motivé dont la fiche indique le commit.',
  published: 'Le projet consigne la mise en avant du constat.',
  withdrawn: 'Un programme retire le constat, par exemple après la correction d’un détecteur.',
  rejected: 'Le mainteneur écarte le constat et consigne son motif.',
}

export const findingSteps = FINDING_STATUSES.map((status) => ({
  status,
  term: FINDING_STATUS_LABEL[status],
  definition: definitions[status],
}))
