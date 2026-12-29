import { normalizeLegalText, sha256Hex } from './legi.ts'
import { PASSAGE_MIN } from './observations.ts'

/**
 * Retrouve un passage dans le texte LEGI, avec les règles de normalisation du dépôt (espaces, apostrophes,
 * guillemets, tirets). Renvoie le texte de LEGI, pas la saisie. `cut` : trouvé, mais en coupant un mot.
 */
export function locatePassage(text: string, input: string): { passage: string } | 'cut' | 'short' | null {
  const wanted = normalizeLegalText(input)
  if (wanted.length < PASSAGE_MIN) return 'short'
  const word = /[\p{L}\p{N}]/u
  const splits = (a: string | undefined, b: string | undefined) => word.test(a ?? '') && word.test(b ?? '')
  let found = false
  for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) {
    found = true
    const end = at + wanted.length
    if (!splits(text[at - 1], text[at]) && !splits(text[end - 1], text[end]))
      return { passage: text.slice(at, end) }
  }
  return found ? 'cut' : null
}

/** JSON à clés triées : la même donnée a toujours la même empreinte. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  )

/** Empreintes du constat tel qu'il est au moment de la lecture : son énoncé et sa preuve. */
export const findingHashes = (claim: string, certificate: Record<string, unknown>) => ({
  claimSha256: sha256Hex(claim),
  proofSha256: sha256Hex(canonical(certificate.proof ?? null)),
})

/** Longueur au-delà de laquelle une phrase ne se publie pas. */
const SENTENCE_MAX = 1500

/**
 * Fins de phrase sûres : un point suivi d'une majuscule, après un mot d'au moins trois lettres, un nombre ou une
 * fermeture. « L. 123 », « art. R » ou « M. Le » ne coupent donc jamais : au doute, la phrase s'allonge.
 */
const SENTENCE_END = /(?:\p{L}{3}|\p{N}|[)"])[.!?]"?(?= (?:" ?)?\p{Lu})/gu
const ABBREVIATION = /(?:^|[^\p{L}])(?:art|arts|etc|réf|chap|sect|par|mme|cf)[.]$/iu

/**
 * Phrase entière qui contient un passage, prise dans le texte envoyé. `null` si elle n'est pas délimitable sûrement :
 * passage présent dans plusieurs phrases, phrase coupée au bord de l'envoi, ou trop longue.
 */
export function wholeSentence(
  text: string,
  passage: string,
  cut = { start: false, end: false },
): string | null {
  const ends = [...text.matchAll(SENTENCE_END)]
    .map((m) => m.index + m[0].length)
    .filter((end) => !ABBREVIATION.test(text.slice(Math.max(0, end - 8), end)))
  const found = new Set<string>()
  for (let at = text.indexOf(passage); at >= 0; at = text.indexOf(passage, at + 1)) {
    const start = ends.findLast((end) => end <= at) ?? 0
    const end = ends.find((e) => e >= at + passage.length) ?? text.length
    if ((cut.start && start === 0) || (cut.end && end === text.length)) return null
    found.add(text.slice(start, end).trim())
  }
  const [sentence] = found
  return found.size === 1 && sentence && sentence.length <= SENTENCE_MAX ? sentence : null
}
