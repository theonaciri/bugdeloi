import { normalizeLegalText } from '@bugdeloi/core/legi'

const OPEN = ''
const CLOSE = ''
const INTERNAL_BREAK = ''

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

/** Regroupe les segments br d'un même p pour lire une phrase de part et d'autre du saut. */
export function sentenceParagraphsOf(html: string): Array<string | string[]> {
  const marked = html.replace(/<p\b[^>]*>[\s\S]*?(?=<\/p>|<p\b|$)/gi, (p) =>
    p.replace(/<br\b[^>]*>/gi, INTERNAL_BREAK),
  )
  return paragraphsOf(marked, true).flatMap((paragraph): Array<string | string[]> => {
    if (!paragraph.includes(INTERNAL_BREAK)) return [paragraph]
    const segments = paragraph
      .split(INTERNAL_BREAK)
      .map((segment) => segment.trim())
      .filter(Boolean)
    return segments.length ? [segments] : []
  })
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

function quoteStateAfter(text: string, initial: QuoteState, segmentStarts?: ReadonlySet<number>): QuoteState {
  let { frenchDepth, straightOpen } = initial
  for (const { 0: quote, index } of text.matchAll(/[«»"]/g)) {
    // Un guillemet ouvrant repris en tête de segment continue la citation.
    const atSegmentStart = index === 0 || segmentStarts?.has(index)
    if (quote === '«' && (!atSegmentStart || frenchDepth === 0)) frenchDepth++
    if (quote === '»' && frenchDepth > 0) frenchDepth--
    if (quote === '"' && (!atSegmentStart || !straightOpen)) straightOpen = !straightOpen
  }
  return { frenchDepth, straightOpen }
}

function insideQuote(state: QuoteState): boolean {
  return state.frenchDepth > 0 || state.straightOpen
}

// Le texte canonique et les vues qui reprennent ses positions gardent les entités telles quelles.
function decodeGuillemetEntities(text: string): string {
  return text.replace(/&(?:laquo|#0*171|#x0*ab);/gi, '«').replace(/&(?:raquo|#0*187|#x0*bb);/gi, '»')
}

export function paragraphsWithQuoteState(paragraphs: readonly (string | string[])[]) {
  let state = { frenchDepth: 0, straightOpen: false }
  return paragraphs.map((paragraph) => {
    const segmentStarts = new Set<number>()
    let text = ''
    if (typeof paragraph === 'string') text = decodeGuillemetEntities(paragraph)
    else {
      for (const segment of paragraph) {
        if (text) text += ' '
        segmentStarts.add(text.length)
        text += decodeGuillemetEntities(segment)
      }
    }
    const initial = state
    state = quoteStateAfter(text, initial, segmentStarts)
    return {
      text,
      initial,
      isQuoted: (position: number) =>
        insideQuote(quoteStateAfter(text.slice(0, position), initial, segmentStarts)),
    }
  })
}

/** Conserve les positions des alinéas dont le début est hors citation. */
export function paragraphsOutsideQuotes(paragraphs: readonly string[]): Array<string | null> {
  return paragraphsWithQuoteState(paragraphs).map(({ text, initial }) => (insideQuote(initial) ? null : text))
}
