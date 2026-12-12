/**
 * Résolution des renvois structurels implicites dans les articles en vigueur :
 * - Renvois relatifs : « l'article précédent », « l'article suivant », « les deux articles précédents », …
 * - Renvois au contenant : « la présente section », « le présent chapitre », « le présent titre », …
 *
 * Fonctions pures s'appuyant sur l'index des sections LEGI (`sectionIndexOf(ctx)`).
 */
import { type SectionKind, type SectionNode, sectionIndexOf } from './context.ts'
import { paragraphsWithQuoteState } from './text.ts'
import type { SweepContext, Version } from './types.ts'

const COUNT_WORDS: Record<string, number> = {
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
}

const COUNT_TOKEN = `(?:${Object.keys(COUNT_WORDS).join('|')}|\\d+)`

const RELATIVE_ARTICLE_RE = new RegExp(
  `(?<![\\p{L}\\d\\-\\u2010-\\u2015])(?:(?:(${COUNT_TOKEN})[ ]+)?(articles?)[ ](précédents?|suivants?))(?![\\p{L}\\d])`,
  'giu',
)

// Numéraux composés ou au-delà de dix immédiatement avant « articles précédents/suivants »
// (ex. « les vingt-deux articles précédents ») : limité aux composants numériques pour ne pas
// écarter un pluriel sans nombre après une expression contenant un nombre (« pendant les vingt
// jours mentionnés dans les articles précédents »).
const NUMERAL_PART =
  '(?:un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|milles?)'
const PRECEDING_COMPOUND_NUMERAL_RE = new RegExp(
  `(?:(?:\\b(?:vingt|trente|quarante|cinquante|soixante|quatre-vingts?|cent|mille|onze|douze|treize|quatorze|quinze|seize)(?:[\\s\\-\\u2010-\\u2015]+(?:et[\\s\\-\\u2010-\\u2015]+)?${NUMERAL_PART})*)|\\d+)[ ]+$`,
  'iu',
)

const SECTION_SCOPE_RE =
  /(?<![\p{L}\d])(?:présente?)[ ]+(sous-section|section|chapitre|titre|livre|sous-paragraphe|paragraphe|partie)(?![\p{L}\d])/giu

const NAMED_CODE_AFTER_RE =
  /^(?:[ ]?\([^)]{0,30}\))?[ ,]*(?:du|dudit|de ce)[ ]+code[ ]+(général des impôts|de la sécurité sociale|de la construction(?: et de l['’]habitation)?|du travail|de l['’]action sociale et des familles|de la route|de la consommation|monétaire et financier)(?![\p{L}\d])/iu

const OTHER_NORM_AFTER_RE =
  /^(?:[ ]?\([^)]{0,30}\))?[ ,]*(?:(?:du|de la|de l'|des|dudit|de ce|de cette)[ ]+(?:loi|ordonnance|décret|règlement|directive|traité|convention|statut|tarif|code)|précitée?s?|susvisée?s?|susmentionnée?s?|ci-dessus|ci-après)/iu

export type RelativeArticleRef = {
  kind: 'relative_article'
  raw: string
  direction: 'prev' | 'next'
  count: number | null
  namedCode?: string | null
  start: number
  end: number
  matchStart: number
}

export type SectionScopeRef = {
  kind: 'section_scope'
  raw: string
  targetKind: SectionKind
  namedCode?: string | null
  start: number
  end: number
  matchStart: number
}

export type ImplicitRef = RelativeArticleRef | SectionScopeRef

export type UnresolvedReason =
  | 'autre_code'
  | 'hors_section'
  | 'ordre_ambigu'
  | 'premier_article_section'
  | 'dernier_article_section'
  | 'aucun_article_precedent'
  | 'aucun_article_suivant'
  | 'ancetre_introuvable'

export type ResolvedRelativeArticle =
  | {
      status: 'resolu'
      ref: RelativeArticleRef
      sectionId: string
      targets: Version[]
    }
  | {
      status: 'non_resolu'
      ref: RelativeArticleRef
      reason: UnresolvedReason
      sectionId: string | null
    }

export type ResolvedSectionScope =
  | {
      status: 'resolu'
      ref: SectionScopeRef
      section: SectionNode
      articles: Version[]
    }
  | {
      status: 'non_resolu'
      ref: SectionScopeRef
      reason: UnresolvedReason
      sectionId: string | null
    }

export type ResolvedImplicitRef = ResolvedRelativeArticle | ResolvedSectionScope

function parseCount(token: string | undefined, word: string): number | null {
  if (token) {
    const lower = token.toLowerCase()
    if (lower in COUNT_WORDS) return COUNT_WORDS[lower] as number
    const n = Number.parseInt(lower, 10)
    return Number.isFinite(n) && n > 0 ? n : null
  }
  return word.toLowerCase() === 'article' ? 1 : null
}

function parseNamedCode(raw: string): string | null {
  const lower = raw.toLowerCase().replace(/’/g, "'")
  if (lower.startsWith('général des impôts')) return 'CGI'
  if (lower.startsWith('de la sécurité sociale')) return 'CSS'
  if (lower.startsWith('de la construction')) return 'CCH'
  if (lower.startsWith('du travail')) return 'CT'
  if (lower.startsWith("de l'action sociale et des familles")) return 'CASF'
  if (lower.startsWith('de la route')) return 'CR'
  if (lower.startsWith('de la consommation')) return 'CCONS'
  if (lower.startsWith('monétaire et financier')) return 'CMF'
  return null
}

function classifyNormAfter(
  text: string,
  end: number,
): { kind: 'none' } | { kind: 'other' } | { kind: 'code'; code: string } {
  const window = text.slice(end, end + 90)
  const codeMatch = NAMED_CODE_AFTER_RE.exec(window)
  if (codeMatch?.[1]) {
    const code = parseNamedCode(codeMatch[1])
    if (code) return { kind: 'code', code }
  }
  if (OTHER_NORM_AFTER_RE.test(window)) return { kind: 'other' }
  return { kind: 'none' }
}

/**
 * Extrait les renvois relatifs (« l'article précédent », « les deux articles suivants », …) d'un
 * paragraphe ou texte normalisé. Ignore les introductions de citation (« l'article suivant : »),
 * les numéraux composés non reconnus (« vingt-deux articles précédents ») et les renvois explicites
 * à une autre norme. Si un code connu est nommé après le renvoi, il est consigné dans `namedCode`
 * (et confronté au code source lors de la résolution).
 */
export function extractRelativeArticleRefs(text: string): RelativeArticleRef[] {
  const out: RelativeArticleRef[] = []
  for (const m of text.matchAll(RELATIVE_ARTICLE_RE)) {
    if (m.index === undefined) continue
    const raw = m[0]
    const countToken = m[1]
    const word = m[2] ?? 'article'
    const dirWord = (m[3] ?? '').toLowerCase()
    const end = m.index + raw.length
    // « remplacé par l'article suivant : "..." » introduit un texte cité, pas l'article voisin.
    if (/^\s*:/.test(text.slice(end, end + 8))) continue
    // Écarte la capture du suffixe ou du pluriel nu après un numéral composé (« vingt-deux articles précédents »).
    if (!countToken && word.toLowerCase() === 'articles') {
      const before = text.slice(Math.max(0, m.index - 40), m.index)
      if (PRECEDING_COMPOUND_NUMERAL_RE.test(before)) continue
    }
    const normAfter = classifyNormAfter(text, end)
    if (normAfter.kind === 'other') continue
    const direction: 'prev' | 'next' = dirWord.startsWith('précédent') ? 'prev' : 'next'
    const count = parseCount(countToken, word)
    // Singulier avec « précédents » ou pluriel sans adjectif numéral : cohérence minimale.
    if (word.toLowerCase() === 'article' && dirWord.endsWith('s')) continue
    out.push({
      kind: 'relative_article',
      raw,
      direction,
      count,
      ...(normAfter.kind === 'code' ? { namedCode: normAfter.code } : {}),
      start: m.index,
      end,
      matchStart: m.index,
    })
  }
  return out
}

/**
 * Extrait les renvois au contenant (« la présente section », « le présent chapitre », …) d'un
 * paragraphe ou texte normalisé.
 */
export function extractSectionScopeRefs(text: string): SectionScopeRef[] {
  const out: SectionScopeRef[] = []
  for (const m of text.matchAll(SECTION_SCOPE_RE)) {
    if (m.index === undefined) continue
    const raw = m[0]
    const targetKind = (m[1] ?? '').toLowerCase() as SectionKind
    const end = m.index + raw.length
    const normAfter = classifyNormAfter(text, end)
    if (normAfter.kind === 'other') continue
    out.push({
      kind: 'section_scope',
      raw,
      targetKind,
      ...(normAfter.kind === 'code' ? { namedCode: normAfter.code } : {}),
      start: m.index,
      end,
      matchStart: m.index,
    })
  }
  return out
}

/** Résout un renvoi relatif dans l'ordre exact de la section courante à la date de projection. */
export function resolveRelativeArticle(
  ctx: SweepContext,
  source: Version,
  ref: RelativeArticleRef,
): ResolvedRelativeArticle {
  if (ref.namedCode && ref.namedCode !== source.code) {
    return { status: 'non_resolu', ref, reason: 'autre_code', sectionId: null }
  }
  const index = sectionIndexOf(ctx)
  if (!index) return { status: 'non_resolu', ref, reason: 'hors_section', sectionId: null }
  const loc = index.articleSection.get(source.id)
  if (!loc) return { status: 'non_resolu', ref, reason: 'hors_section', sectionId: null }
  const sec = index.sections.get(loc.sectionId)
  if (!sec) return { status: 'non_resolu', ref, reason: 'hors_section', sectionId: null }
  if (sec.ambiguousOrder) {
    return { status: 'non_resolu', ref, reason: 'ordre_ambigu', sectionId: sec.id }
  }

  if (ref.direction === 'prev') {
    if (ref.count === null) {
      if (loc.index === 0) {
        return { status: 'non_resolu', ref, reason: 'aucun_article_precedent', sectionId: sec.id }
      }
      return {
        status: 'resolu',
        ref,
        sectionId: sec.id,
        targets: sec.articles.slice(0, loc.index),
      }
    }
    if (loc.index < ref.count) {
      return { status: 'non_resolu', ref, reason: 'premier_article_section', sectionId: sec.id }
    }
    return {
      status: 'resolu',
      ref,
      sectionId: sec.id,
      targets: sec.articles.slice(loc.index - ref.count, loc.index),
    }
  }

  if (ref.count === null) {
    if (loc.index >= sec.articles.length - 1) {
      return { status: 'non_resolu', ref, reason: 'aucun_article_suivant', sectionId: sec.id }
    }
    return {
      status: 'resolu',
      ref,
      sectionId: sec.id,
      targets: sec.articles.slice(loc.index + 1),
    }
  }
  if (loc.index + ref.count >= sec.articles.length) {
    return { status: 'non_resolu', ref, reason: 'dernier_article_section', sectionId: sec.id }
  }
  return {
    status: 'resolu',
    ref,
    sectionId: sec.id,
    targets: sec.articles.slice(loc.index + 1, loc.index + 1 + ref.count),
  }
}

/** Résout un renvoi au contenant (« le présent chapitre », …) vers le nœud ancêtre correspondant. */
export function resolveSectionScope(
  ctx: SweepContext,
  source: Version,
  ref: SectionScopeRef,
): ResolvedSectionScope {
  if (ref.namedCode && ref.namedCode !== source.code) {
    return { status: 'non_resolu', ref, reason: 'autre_code', sectionId: null }
  }
  const index = sectionIndexOf(ctx)
  if (!index) return { status: 'non_resolu', ref, reason: 'hors_section', sectionId: null }
  const loc = index.articleSection.get(source.id)
  if (!loc) return { status: 'non_resolu', ref, reason: 'hors_section', sectionId: null }

  let cur: SectionNode | undefined = index.sections.get(loc.sectionId)
  while (cur) {
    if (cur.kind === ref.targetKind) {
      return {
        status: 'resolu',
        ref,
        section: cur,
        articles: index.articlesInSubtree(cur.id),
      }
    }
    cur = cur.parentId ? index.sections.get(cur.parentId) : undefined
  }
  return { status: 'non_resolu', ref, reason: 'ancetre_introuvable', sectionId: loc.sectionId }
}

/**
 * Extrait et résout tous les renvois implicites (hors citations entre guillemets) d'une version en
 * vigueur.
 */
export function resolveImplicitRefs(
  ctx: SweepContext,
  source: Version,
): {
  relativeArticles: ResolvedRelativeArticle[]
  sectionScopes: ResolvedSectionScope[]
} {
  const relativeArticles: ResolvedRelativeArticle[] = []
  const sectionScopes: ResolvedSectionScope[] = []
  const paragraphs = source.sentenceParagraphs ?? source.paragraphsWithBreaks ?? source.paragraphs
  if (paragraphs.length === 0 && source.contentText) {
    for (const ref of extractRelativeArticleRefs(source.contentText)) {
      relativeArticles.push(resolveRelativeArticle(ctx, source, ref))
    }
    for (const ref of extractSectionScopeRefs(source.contentText)) {
      sectionScopes.push(resolveSectionScope(ctx, source, ref))
    }
    return { relativeArticles, sectionScopes }
  }
  for (const { text, isQuoted } of paragraphsWithQuoteState(paragraphs)) {
    for (const ref of extractRelativeArticleRefs(text)) {
      if (isQuoted(ref.matchStart)) continue
      relativeArticles.push(resolveRelativeArticle(ctx, source, ref))
    }
    for (const ref of extractSectionScopeRefs(text)) {
      if (isQuoted(ref.matchStart)) continue
      sectionScopes.push(resolveSectionScope(ctx, source, ref))
    }
  }
  return { relativeArticles, sectionScopes }
}
