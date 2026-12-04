import { REPRODUCED_FINDING_LABEL, VALIDATED_FINDING_LABEL } from '@bugdeloi/core/findings'

export const findingSteps = [
  {
    status: 'candidate',
    term: 'Candidat',
    definition: 'Un premier programme automatique repère une anomalie potentielle dans le texte de loi.',
  },
  {
    status: 'reproduced',
    term: REPRODUCED_FINDING_LABEL,
    definition:
      'Une chaîne indépendante retrouve le résultat. La fiche et le certificat entrent au registre public.',
  },
  {
    status: 'qualified',
    term: VALIDATED_FINDING_LABEL,
    definition:
      'Le mainteneur retient un défaut du texte ou une lacune et consigne son verdict dans un commit.',
  },
  {
    status: 'published',
    term: 'Mis en avant',
    definition: 'Le projet met en avant le constat validé. La mise en avant est inscrite au journal.',
  },
] as const
