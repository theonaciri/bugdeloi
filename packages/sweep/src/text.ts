import { normalizeLegalText } from '@bugdeloi/core/legi'

const OPEN = ''
const CLOSE = ''

/**
 * Comme `normalizeLegalText`, mais « et » restent distincts (la normalisation canonique les
 * confond avec `"`). Les caractères privés servent de protection le temps de la normalisation.
 */
export function normalizeKeepingGuillemets(input: string): string {
  return normalizeLegalText(input.replaceAll('«', OPEN).replaceAll('»', CLOSE))
    .replaceAll(OPEN, '«')
    .replaceAll(CLOSE, '»')
}

/** Alinéas d'un bloc HTML LEGI : un par `<p>` ou segment séparé par `<br>`. Alinéas vides écartés. */
export function paragraphsOf(html: string, withAttributes = false): string[] {
  return html
    .split(withAttributes ? /<\/p>|<br\b[^>]*>/gi : /<\/p>|<br\s*\/?>/gi)
    .map((p) => normalizeKeepingGuillemets(p))
    .filter((p) => p.length > 0)
}

/** Alinéas pour la recherche de phrases : les br internes à un p valent une espace. */
export function sentenceParagraphsOf(html: string): string[] {
  return paragraphsOf(
    html.replace(/<p\b[^>]*>[\s\S]*?(?=<\/p>|<p\b|$)/gi, (p) => p.replace(/<br\b[^>]*>/gi, ' ')),
    true,
  )
}

/** Extrait de `text` autour de [start, end[ avec `radius` caractères de chaque côté, aligné sur des mots. */
export function excerptAround(text: string, start: number, end: number, radius = 160) {
  let from = Math.max(0, start - radius)
  let to = Math.min(text.length, end + radius)
  if (from > 0) {
    const sp = text.indexOf(' ', from)
    if (sp !== -1 && sp < start) from = sp + 1
  }
  if (to < text.length) {
    const sp = text.lastIndexOf(' ', to)
    if (sp > end) to = sp
  }
  return {
    /** Texte exact (sous-chaîne du texte normalisé de la version). */
    text: text.slice(from, to),
    /** Position du premier caractère de l'extrait dans le texte normalisé (UTF-16). */
    offset: from,
    /** Position de l'élément cité dans le texte normalisé. */
    start,
    end,
    cited: text.slice(start, end),
  }
}

type QuoteState = { frenchDepth: number; straightOpen: boolean }

function quoteStateAfter(text: string, initial: QuoteState): QuoteState {
  let { frenchDepth, straightOpen } = initial
  for (const { 0: quote, index } of text.matchAll(/[«»"]/g)) {
    // Un guillemet ouvrant repris en tête d'alinéa continue la citation.
    if (quote === '«' && (index !== 0 || frenchDepth === 0)) frenchDepth++
    if (quote === '»' && frenchDepth > 0) frenchDepth--
    if (quote === '"' && (index !== 0 || !straightOpen)) straightOpen = !straightOpen
  }
  return { frenchDepth, straightOpen }
}

function insideQuote(state: QuoteState): boolean {
  return state.frenchDepth > 0 || state.straightOpen
}

/** Position d'une occurrence à l'intérieur d'un alinéa, avec l'état hérité de l'alinéa précédent. */
export function quotedAt(
  text: string,
  position: number,
  initial = { frenchDepth: 0, straightOpen: false },
): boolean {
  return insideQuote(quoteStateAfter(text.slice(0, position), initial))
}

export function paragraphsWithQuoteState(paragraphs: readonly string[]) {
  let state = { frenchDepth: 0, straightOpen: false }
  return paragraphs.map((text) => {
    const initial = state
    state = quoteStateAfter(text, initial)
    return { text, initial }
  })
}

/** Conserve les positions des alinéas dont le début est hors citation. */
export function paragraphsOutsideQuotes(paragraphs: readonly string[]): Array<string | null> {
  return paragraphsWithQuoteState(paragraphs).map(({ text, initial }) => (insideQuote(initial) ? null : text))
}
