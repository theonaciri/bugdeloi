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

/** Position d'une occurrence à l'intérieur d'un alinéa qui commence hors citation. */
export function quotedAt(text: string, position: number): boolean {
  let french = 0
  let straight = false
  for (const [quote] of text.slice(0, position).matchAll(/[«»"]/g)) {
    if (quote === '«') french++
    else if (quote === '»') french = Math.max(0, french - 1)
    else straight = !straight
  }
  return french > 0 || straight
}

/** Conserve les positions des alinéas dont le début est hors citation. */
export function paragraphsOutsideQuotes(paragraphs: readonly string[]): Array<string | null> {
  let frenchDepth = 0
  let straightOpen = false
  return paragraphs.map((p) => {
    const outsideQuote = frenchDepth === 0 && !straightOpen
    for (const { 0: quote, index } of p.matchAll(/[«»"]/g)) {
      // Un guillemet ouvrant repris en tête d'alinéa continue la citation.
      if (quote === '«' && (index !== 0 || frenchDepth === 0)) frenchDepth++
      if (quote === '»' && frenchDepth > 0) frenchDepth--
      if (quote === '"' && (index !== 0 || !straightOpen)) straightOpen = !straightOpen
    }
    return outsideQuote ? p : null
  })
}
