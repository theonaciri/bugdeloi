import { normalizeLegalText } from './legi.ts'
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
