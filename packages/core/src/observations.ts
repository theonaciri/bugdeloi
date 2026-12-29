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
    deja_essaye: 'Les deux modèles la rapprochent d’une objection déjà essayée lors d’un contrôle précédent.',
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

/**
 * Ce qui empêche encore d'examiner de vraies observations. Tant que la liste n'est pas vide, le programme refuse toute base
 * autre qu'une base d'essai et le site ne propose pas l'examen, même avec OBSERVATIONS_EXAMEN=1.
 */
export const RESERVES: readonly string[] = [
  'connexion : le jeton est celui du mainteneur, pas une identité réservée à l’examen',
]

export const REVIEW_ATTEMPTS = 3
/** Observations examinées par jour au plus. */
export const REVIEW_PER_DAY = 20
/** Au-delà, une observation sans réponse n'est plus examinée. */
export const REVIEW_DAYS = 30
/** Jours de file à partir desquels le délai est annoncé, puis l'examen n'est plus proposé. */
export const QUEUE_NOTICE_DAYS = 2
export const QUEUE_FULL_DAYS = 5
export const queueDays = (pending: number) => Math.ceil(pending / REVIEW_PER_DAY)

export const REVIEW_CLOSURES = [
  'constat_change',
  'texte_change',
  'preuve_changee',
  'preuve_incoherente',
] as const
export const CLOSURE_SENTENCE: Record<(typeof REVIEW_CLOSURES)[number], string> = {
  constat_change: 'Le constat a changé depuis votre envoi. L’examen n’a pas eu lieu.',
  texte_change: 'Le texte a changé depuis votre envoi. L’examen n’a pas eu lieu.',
  preuve_changee: 'Le texte a changé depuis le contrôle du constat. L’examen n’a pas eu lieu.',
  preuve_incoherente:
    'La preuve du constat donne deux empreintes pour un même texte. L’examen n’a pas eu lieu.',
}

/** Suite donnée à un accord, décidée à la réception. L'accord lui-même reste enregistré tel quel. */
export const REVIEW_SLOTS = ['programme', 'file_pleine', 'examen_ferme'] as const
export type ReviewSlot = (typeof REVIEW_SLOTS)[number]
export const SLOT_SENTENCE: Record<ReviewSlot, string> = {
  programme: 'La réponse paraîtra sur la page de suivi.',
  file_pleine: 'Aucun examen prévu : trop d’observations attendaient déjà au moment de votre envoi.',
  examen_ferme: 'Aucun examen prévu : l’examen par IA était fermé au moment de votre envoi.',
}

/** Ce que la page de suivi dit d'une observation sans avis. */
export function waitingSentence(
  o: {
    aiConsent: boolean
    slot: ReviewSlot | null
    attempts: number | null
    closed: (typeof REVIEW_CLOSURES)[number] | null
    date: string
    erased: boolean
  },
  now = Date.now(),
): string {
  if (!o.aiConsent) return 'Pas encore de réponse. L’examen par IA n’a pas été demandé.'
  if (o.slot !== 'programme') return SLOT_SENTENCE[o.slot ?? 'examen_ferme']
  if (o.closed) return CLOSURE_SENTENCE[o.closed]
  if (o.erased || now - Date.parse(o.date) > REVIEW_DAYS * 86_400_000) return 'Sans réponse : délai dépassé.'
  return (o.attempts ?? 0) >= REVIEW_ATTEMPTS
    ? 'Pas encore de réponse. Trois essais n’ont pas abouti. Aucun autre n’est prévu.'
    : 'Pas encore de réponse.'
}
