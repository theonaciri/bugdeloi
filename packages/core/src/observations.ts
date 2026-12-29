/** Examen des observations : listes fermées, partagées par le programme d'examen, la base et le site. */
export const PASSAGE_MIN = 12

export const REVIEW_OUTCOMES = ['element_nouveau', 'rien_trouve', 'indetermine'] as const
export type ReviewOutcome = (typeof REVIEW_OUTCOMES)[number]

export const REVIEW_FAILURES = ['panne', 'format', 'passage', 'desaccord'] as const
export type ReviewFailure = (typeof REVIEW_FAILURES)[number]

/** Phrase publiée pour chaque avis. Jamais « rejetée » : une observation sans suite n'est pas une faute. */
export const REVIEW_SENTENCE: Record<ReviewOutcome, string> = {
  element_nouveau: 'Votre observation apporte un élément à réexaminer.',
  rien_trouve: 'Nous n’avons pas trouvé d’élément qui change le constat.',
  indetermine: 'L’examen ne permet pas de conclure.',
}

/** Motifs publiés. La clé est donnée par l'examinateur, la phrase est écrite ici. */
export const REVIEW_REASONS = {
  element_nouveau: {
    texte_oublie: 'Un texte cité n’a pas été pris en compte par le contrôle.',
    version_ou_renvoi: 'Une autre version ou un renvoi peut changer la lecture du texte.',
    exception: 'Une condition ou une exception du texte peut changer le résultat.',
    calcul: 'Le calcul peut donner un autre résultat.',
  },
  rien_trouve: {
    deja_essaye: 'Cette objection a déjà été essayée lors d’un contrôle précédent.',
    texte_confirme: 'Les textes cités vont dans le sens du constat.',
    hors_date: 'Le texte cité n’est pas en vigueur, selon LEGI, à la date du contrôle.',
    autre_sujet: 'L’observation porte sur un autre point que le constat.',
  },
  indetermine: {
    texte_manquant: 'Il manque un texte pour répondre.',
    explication_courte: 'L’explication ne suffit pas pour répondre. Une observation plus précise peut aider.',
    plusieurs_lectures: 'Les textes admettent plusieurs lectures.',
    rejeu_necessaire: 'Il faut relancer le calcul, ce que cet examen ne fait pas.',
  },
} as const satisfies Record<ReviewOutcome, Record<string, string>>

export function reviewReason(outcome: ReviewOutcome, reason: string): string | null {
  const reasons: Record<string, string> = REVIEW_REASONS[outcome]
  return Object.hasOwn(reasons, reason) ? (reasons[reason] ?? null) : null
}

export const REVIEW_ATTEMPTS = 3
