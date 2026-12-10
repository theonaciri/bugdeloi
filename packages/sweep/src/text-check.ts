/**
 * Contrôle d'un texte collé (page `/controle`) : le texte devient un article fictif, lu par les mêmes
 * détecteurs que les articles en vigueur. Rien n'est écrit : ni base, ni journal, ni disque.
 *
 * - `checkDraft` est pure (tests sans base). `createDraftChecker` l'alimente depuis Postgres en lecture
 *   seule, avec un index des numéros d'articles gardé en mémoire tant que la projection LEGI ne change pas.
 * - Chaque détecteur reste dans `detectors/` : on lance son `scan` avec `only` sur l'article fictif.
 *   Seul le renvoi vers un numéro absent de la base est jugé ici (le registre ne le publie pas).
 */
import type { FindingSignal } from '@bugdeloi/core/findings'
import { CODES } from '@bugdeloi/core/legi'
import { articleInForce, type Db, legalArticle, legalText, legiState } from '@bugdeloi/db'
import { eq, inArray, sql } from 'drizzle-orm'
import { citationsOf, extractCitations, normalizeNum, type TextCitation } from './citations.ts'
import { type ArticleRow, buildContext, type ContentRow } from './context.ts'
import { detector as caduc } from './detectors/caduc.ts'
import { detector as decretAttendu } from './detectors/decret-attendu.ts'
import { detector as numerotation } from './detectors/numerotation.ts'
import { detector as refMorteTexte, targetTextId } from './detectors/ref-morte-texte.ts'
import { detector as renvoiSubdivision } from './detectors/renvoi-subdivision.ts'
import { detector as syntaxe } from './detectors/syntaxe.ts'
import { lineagesWithNum } from './resolve.ts'
import { excerptAround, paragraphsOf } from './text.ts'
import type { Candidate, CodeState, SweepContext, Version } from './types.ts'

/*
 * Bornes du texte collé. Le site exécute les détecteurs dans son unique processus : un texte fabriqué
 * ne doit pas l'arrêter. Aucune ne refuse un article de LEGI en vigueur au 09/12/2026 (alinéa le plus
 * long : 4 005 caractères ; chaîne de subdivisions la plus longue : 5 niveaux).
 * Voir docs/notes/controle-texte.md.
 */
export const MAX_TEXT_LENGTH = 50_000
/** Les motifs de négation et de parenthèses relisent le début de l'alinéa : coût au carré. */
export const MAX_PARAGRAPH_LENGTH = 5_000
/** La lecture des renvois relit le début de l'alinéa pour chacun d'eux. */
export const MAX_CITATIONS = 400
/** La lecture des délégations en fait autant pour chaque « décret » ou « arrêté ». */
export const MAX_DELEGATION_WORDS = 100
/**
 * Niveaux enchaînés (« au a du 1 du I »). Les motifs de `renvoi-subdivision` lisent « I » comme un
 * chiffre romain ou comme une lettre : une longue chaîne les rend exponentiels.
 */
export const MAX_CHAIN_LEVELS = 8
const MAX_FINDINGS = 100
const MAX_EXCERPTS = 5

export const DRAFT_CODES = ['CSS', 'CGI', 'CCH'] as const
export type DraftCode = (typeof DRAFT_CODES)[number]

export type DraftKind =
  | 'renvoi_abroge'
  | 'renvoi_inconnu'
  | 'subdivision_inexistante'
  | 'subdivision_dupliquee'
  | 'periode_echue'
  | 'montant_en_francs'
  | 'syntaxe'
  | 'decret'

export interface Excerpt {
  /** Alinéa du texte collé (à partir de 1), ou null. */
  paragraph: number | null
  before: string
  cited: string
  after: string
}

export interface DraftFinding {
  kind: DraftKind
  signal: FindingSignal
  explanation: string
  excerpts: Excerpt[]
  occurrences: number
  /** Article existant en cause (dernière version connue, ou version visée par le renvoi). */
  target: { legiarti: string; label: string } | null
}

export interface DraftReport {
  /** Date de projection LEGI à laquelle les renvois sont lus. */
  asOf: string
  findings: DraftFinding[]
  /** Constats au-delà de la limite d'affichage. */
  omitted: number
  stats: {
    paragraphs: number
    citations: number
    /** Renvois vers une norme que la page ne lit pas, ou dont le code n'est pas désigné. */
    unread: number
  }
}

export type DraftError =
  | 'empty'
  | 'too_long'
  | 'long_paragraph'
  | 'deep_chain'
  | 'too_many_citations'
  | 'too_many_delegations'
  | 'unavailable'

export type DraftResult = { ok: true; report: DraftReport } | { ok: false; error: DraftError }

const DRAFT_ID = 'PROJET'
const DRAFT_TEXT = 'PROJET'

const escapeHtml = (line: string) => line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Le texte collé sous la forme d'une version LEGI : un alinéa par ligne. */
function draftArticle(text: string, textId: string, code: string, asOf: string) {
  const html = text
    // Contrôles et zone privée : la normalisation protège les guillemets avec ces caractères.
    .replace(/[\p{Co}\p{Cc}]/gu, (c) => (c === '\n' ? '\n' : ' '))
    .split('\n')
    .map(escapeHtml)
    .join('<br/>')
  const paragraphs = paragraphsOf(html)
  // Même longueur que `paragraphs.join(' ')`, guillemets « » remplacés un à un.
  const contentText = paragraphs.join(' ').replace(/[«»]/g, '"')
  const row: ArticleRow = {
    id: DRAFT_ID,
    textId,
    // Numéro qu'aucun article ne porte ; la forme « L » ou chiffrée désigne un texte législatif.
    num: code === 'CGI' ? '0-0' : 'L0-0',
    cgiAnnex: false,
    etat: 'VIGUEUR',
    dateDebut: asOf,
    dateFin: '2999-01-01',
    versionIds: [DRAFT_ID],
    textSha256: '',
  }
  const content: ContentRow = { id: DRAFT_ID, contentText, contentHtml: html }
  return { row, content, paragraphs, contentText }
}

// Chaque segment entre deux liaisons est comparé en entier : le contrôle lui-même reste linéaire.
const CHAIN_LINK = / (?:du|de la) | de l'/u
const CHAIN_LEVEL =
  /^(?:[\p{L}-]+ alinéa|\d+(?:er|e|ème) alinéa|(?:[IVXLCDM]{2,}|[A-Za-z]|\d+°?)(?: (?:bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies))?)$/u

function chainTooDeep(paragraph: string): boolean {
  let inner = 0
  for (const segment of paragraph.split(CHAIN_LINK)) {
    inner = CHAIN_LEVEL.test(segment) ? inner + 1 : 0
    // Une chaîne compte un niveau de plus à chaque extrémité que ses segments intérieurs.
    if (inner > MAX_CHAIN_LEVELS - 2) return true
  }
  return false
}

/**
 * Contrôle les bornes et relève les numéros cités (normalisés) : seuls ces articles sont chargés.
 */
export function readDraft(text: string): { error: DraftError } | { numbers: string[] } {
  if (!text.trim()) return { error: 'empty' }
  if (text.length > MAX_TEXT_LENGTH) return { error: 'too_long' }
  const { contentText, paragraphs } = draftArticle(text, DRAFT_TEXT, DRAFT_TEXT, '2000-01-01')
  if (paragraphs.length === 0) return { error: 'empty' }
  if (paragraphs.some((p) => p.length > MAX_PARAGRAPH_LENGTH)) return { error: 'long_paragraph' }
  if (paragraphs.some(chainTooDeep)) return { error: 'deep_chain' }
  if ((contentText.match(/décret|arrêté/giu)?.length ?? 0) > MAX_DELEGATION_WORDS)
    return { error: 'too_many_delegations' }
  const citations = citationsOf({ contentText })
  if (citations.length > MAX_CITATIONS) return { error: 'too_many_citations' }
  return { numbers: [...new Set(citations.map((c) => c.num))] }
}

const dayFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const frenchDate = (iso: string) => dayFormat.format(new Date(`${iso}T00:00:00Z`)).replace(/^1 /, '1er ')

const ETAT_LABEL: Record<string, string> = {
  abrogé: 'est abrogée',
  transféré: 'est transférée',
  périmé: 'est périmée',
  disjoint: 'est disjointe',
  annulé: 'est annulée',
  déplacé: 'est déplacée',
}

function split(text: string, start: number, end: number, paragraph: number | null, radius = 100): Excerpt {
  const { offset, text: around } = excerptAround(text, start, end, radius)
  const from = start - offset
  const to = end - offset
  return {
    paragraph,
    before: `${offset > 0 ? '… ' : ''}${around.slice(0, from)}`,
    cited: around.slice(from, to),
    after: `${around.slice(to)}${offset + around.length < text.length ? ' …' : ''}`,
  }
}

/** Extrait d'un élément repéré par ses positions dans le texte joint, limité à son alinéa. */
function inParagraph(paragraphs: string[], start: number, end: number, radius?: number): Excerpt {
  let from = 0
  let index = 0
  while (index < paragraphs.length - 1 && start >= from + (paragraphs[index] as string).length + 1) {
    from += (paragraphs[index] as string).length + 1
    index++
  }
  return split(paragraphs[index] ?? '', start - from, end - from, index + 1, radius)
}

/** Découpe `excerpt` autour de la première occurrence de `cited`. */
function around(excerpt: string, cited: string, paragraph: number | null): Excerpt {
  const at = excerpt.indexOf(cited)
  if (at < 0) return { paragraph, before: excerpt, cited: '', after: '' }
  return { paragraph, before: excerpt.slice(0, at), cited, after: excerpt.slice(at + cited.length) }
}

const targetOf = (v: Pick<Version, 'id' | 'num' | 'code'>) => ({
  legiarti: v.id,
  label: `article ${v.num ?? '(sans numéro)'} du ${v.code}`,
})

type Proof = Record<string, never> & {
  citation: {
    raw: string
    paragraph: number
    text: string
    offset: number
    start: number
    end: number
    occurrence_count: number
    occurrences: Array<{ start: number; end: number }>
  }
  outcome: { subtype: string; last_version_end: string | null }
  target_lineage: { derniere_version: { id: string; num: string | null; code: string } }
  hints: { near_citation: unknown[] }
  target: { id: string; num: string | null; code: string }
  subdivision_cited: string[]
  marker: { value: string }
  duplicate: { paragraph: number; text: string }
  matches: Array<{ paragraph: number; expression: string; excerpt: string }>
  latest_expiry: string | null
  defect: { description: string; locations: Array<{ paragraph: number; offset: number }> }
  delegation: { paragraph: number; text: string; offset: number; start: number; end: number }
  occurrences: Array<{ paragraph: number; text: string; offset: number; start: number; end: number }>
}

const proofOf = (c: Candidate) => c.proof as unknown as Proof

interface Draft {
  /** Alinéas avec leurs guillemets « » ; joints par une espace, mêmes positions que le texte normalisé. */
  paragraphs: string[]
  /** Texte normalisé lu par les détecteurs. */
  contentText: string
  asOf: string
}

type Mapped = Omit<DraftFinding, 'occurrences'> & { occurrences?: number }

/** Une position relevée par un détecteur dans un alinéa (à partir de 1). */
const atParagraph = (e: { paragraph: number; start: number; end: number }, draft: Draft, radius?: number) =>
  split(draft.paragraphs[e.paragraph - 1] ?? '', e.start, e.end, e.paragraph, radius)

function fromRefMorte(c: Candidate, draft: Draft): Mapped {
  const p = proofOf(c)
  const last = p.target_lineage.derniere_version
  const history = p.hints.near_citation.length > 0
  const end = p.outcome.last_version_end
  const closed = end && end !== '2999-01-01' ? ` depuis le ${frenchDate(end)}` : ''
  return {
    kind: 'renvoi_abroge',
    signal: history ? 'faible' : 'fort',
    explanation:
      `Le texte cite l’article « ${p.citation.raw} » du ${last.code}. Au ${frenchDate(draft.asOf)}, aucune version ` +
      `de cet article n’est en vigueur : la dernière ${ETAT_LABEL[p.outcome.subtype] ?? 'n’est plus en vigueur'}${closed}.` +
      (history
        ? ' Des mots proches suggèrent un renvoi voulu à une rédaction antérieure ou à une disposition transitoire.'
        : ''),
    excerpts: p.citation.occurrences
      .slice(0, MAX_EXCERPTS)
      .map((o) => inParagraph(draft.paragraphs, o.start, o.end)),
    occurrences: p.citation.occurrence_count,
    target: targetOf(last),
  }
}

function fromSubdivision(c: Candidate, draft: Draft): Mapped {
  const p = proofOf(c)
  const self = p.target.id === DRAFT_ID
  const path = [...p.subdivision_cited].reverse().join(' du ')
  return {
    kind: 'subdivision_inexistante',
    signal: c.signal ?? 'moyen',
    explanation: self
      ? `Le texte renvoie à la subdivision « ${path} » de lui-même, que le programme n’y retrouve pas. Si vous avez collé un extrait, la subdivision peut se trouver ailleurs.`
      : `Le texte renvoie à la subdivision « ${path} » de l’article ${p.target.num} du ${p.target.code}, que le programme n’y retrouve pas dans la version en vigueur.`,
    excerpts: [atParagraph(p.citation, draft)],
    target: self ? null : targetOf(p.target),
  }
}

function fromDuplicate(c: Candidate): Mapped {
  const p = proofOf(c)
  return {
    kind: 'subdivision_dupliquee',
    signal: 'moyen',
    explanation: `Deux alinéas consécutifs de même niveau commencent par « ${p.marker.value} ».`,
    excerpts: [around(p.duplicate.text, p.marker.value, p.duplicate.paragraph + 1)],
    target: null,
  }
}

const CADUC_FRANCS =
  /(?<![\p{L}\p{N}-])(?:\d+(?:[ .]\d{3})*(?:[,.]\d+)? +(?<symbol>f)(?![\p{L}\p{N}-])|francs?(?![\p{L}\p{N}-]| de port))/gu
const CADUC_ADJECTIVE = /(?:^|[^\p{L}])(?:jours?|d[ée]lais?|mois|entrep[ôo]ts?|ports?) $/u
const CADUC_WORD_CITATION = /(?:^|[^\p{L}])articles? (?:[lrda]\.? ?)?$/u
const CADUC_ARTICLE_NUMBER = /^\d+ +f$/u
const CADUC_ABBREVIATED_CITATION = /\bart\. ?(?:[lrda]\. ?)?(?:\d+(?:-\d+)*(?: [a-z]+)* à )?$/u

function francMatchRanges(original: string): Array<{ start: number; end: number }> {
  const lower = original.toLowerCase()
  const text = lower.length === original.length ? lower : original.replaceAll('İ', 'i').toLowerCase()
  const mentions = [...text.matchAll(CADUC_FRANCS)]
  const citations = mentions.some((match) => match.groups?.symbol)
    ? extractCitations(original.replace(/(?<![\p{L}])articles?(?![\p{L}])/giu, (mot) => mot.toLowerCase()))
    : []
  return mentions
    .filter((match) => {
      const prefix = text.slice(Math.max(0, match.index - 80), match.index)
      if (!match.groups?.symbol) return !CADUC_ADJECTIVE.test(prefix)
      return (
        !CADUC_ABBREVIATED_CITATION.test(prefix) &&
        !(CADUC_WORD_CITATION.test(prefix) && CADUC_ARTICLE_NUMBER.test(match[0])) &&
        !citations.some(({ start, end }) => start <= match.index && end >= match.index + match[0].length)
      )
    })
    .map((match) => ({ start: match.index, end: match.index + match[0].length }))
}

function paragraphBounds(paragraphs: string[], paragraph: number): { start: number; end: number } | null {
  if (paragraph < 1 || paragraph > paragraphs.length) return null
  let start = 0
  for (let i = 0; i < paragraph - 1; i++) start += (paragraphs[i] as string).length + 1
  return { start, end: start + (paragraphs[paragraph - 1] as string).length }
}

function findCaducExcerpt(
  draft: Draft,
  match: Proof['matches'][number],
  cursors: Map<number, number>,
  francRanges?: Array<{ start: number; end: number }>,
): Excerpt {
  const bounds = paragraphBounds(draft.paragraphs, match.paragraph)
  if (!bounds) return around(match.excerpt, match.expression, match.paragraph)
  let searchFrom = Math.max(bounds.start, cursors.get(match.paragraph) ?? bounds.start)
  if (francRanges) {
    const found = francRanges.find(
      ({ start, end }) =>
        start >= searchFrom && end <= bounds.end && draft.contentText.slice(start, end) === match.expression,
    )
    if (found) {
      cursors.set(match.paragraph, found.end)
      return inParagraph(draft.paragraphs, found.start, found.end)
    }
  }
  while (searchFrom + match.expression.length <= bounds.end) {
    const pos = draft.contentText.indexOf(match.expression, searchFrom)
    if (pos < 0 || pos + match.expression.length > bounds.end) break
    const minExcerptStart = Math.max(0, pos + match.expression.length - match.excerpt.length)
    const excerptAt = draft.contentText.indexOf(match.excerpt, minExcerptStart)
    if (excerptAt >= 0 && excerptAt <= pos) {
      cursors.set(match.paragraph, pos + match.expression.length)
      return inParagraph(draft.paragraphs, pos, pos + match.expression.length)
    }
    searchFrom = pos + 1
  }
  return around(match.excerpt, match.expression, match.paragraph)
}

function fromCaduc(c: Candidate, draft: Draft): Mapped {
  const p = proofOf(c)
  const cursors = new Map<number, number>()
  const francRanges = c.subtype === 'montant_en_francs' ? francMatchRanges(draft.contentText) : undefined
  return {
    kind: c.subtype === 'periode_echue' ? 'periode_echue' : 'montant_en_francs',
    signal: c.signal ?? 'moyen',
    explanation: p.latest_expiry
      ? `Le texte mentionne une période terminée le ${frenchDate(p.latest_expiry)}, avant la date de lecture (${frenchDate(draft.asOf)}). Une période close peut encore régir des situations en cours.`
      : 'Le texte mentionne le franc comme unité monétaire.',
    // Le détecteur consigne l'extrait sans position : on le retrouve dans son alinéa avec un curseur.
    excerpts: p.matches.slice(0, MAX_EXCERPTS).map((m) => findCaducExcerpt(draft, m, cursors, francRanges)),
    occurrences: p.matches.length,
    target: null,
  }
}

function fromSyntaxe(c: Candidate, draft: Draft): Mapped {
  const p = proofOf(c)
  // Un extrait collé peut couper une citation : les guillemets sont un indice plus faible.
  const signal: FindingSignal =
    c.subtype === 'guillemet_droit_non_apparie'
      ? 'faible'
      : c.subtype.startsWith('guillemet')
        ? 'moyen'
        : 'fort'
  return {
    kind: 'syntaxe',
    signal,
    explanation: `Dans ce texte, ${p.defect.description}.`,
    excerpts: p.defect.locations
      .slice(0, MAX_EXCERPTS)
      .map((l) => atParagraph({ ...l, start: l.offset, end: l.offset + 1 }, draft, 80)),
    occurrences: p.defect.locations.length,
    target: null,
  }
}

function fromDecret(c: Candidate, draft: Draft): Mapped {
  const p = proofOf(c)
  const signal = c.signal ?? 'faible'
  return {
    kind: 'decret',
    signal,
    explanation:
      'Le texte confie une mesure à un décret ou à un arrêté. La page ne cherche pas si ce texte d’application ' +
      'existe : pour un projet, il reste à écrire.' +
      (signal === 'faible' ? ' La formule est indirecte, facultative ou transitoire.' : ''),
    excerpts: p.occurrences.slice(0, MAX_EXCERPTS).map((o) => atParagraph(o, draft)),
    occurrences: p.occurrences.length,
    target: null,
  }
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Le projet crée-t-il lui-même cet article (« Art. L. 1-1. – », « il est inséré un article … ») ? */
function createdByDraft(draft: Draft, raw: string): boolean {
  const num = `${escapeRegExp(raw)}(?![\\p{L}\\d-])`
  const heading = new RegExp(`^[«"]?\\s*Art\\.\\s*${num}`, 'u')
  const insertion = new RegExp(`(?:insérée?s?|créée?s?|rétablie?s?)[^.;]{0,60}articles? ${num}`, 'u')
  return insertion.test(draft.contentText) || draft.paragraphs.some((p) => heading.test(p))
}

/** Renvois vers un numéro que la base LEGI ne contient pas, dans les codes qu'elle couvre. */
function unknownReferences(ctx: SweepContext, source: Version, draft: Draft): Mapped[] {
  const groups = new Map<string, { textId: string; citations: TextCitation[] }>()
  for (const citation of citationsOf(source)) {
    const textId = targetTextId(ctx, source, citation)
    // Sans code choisi, un renvoi qui ne nomme pas le sien n'est pas jugé.
    if (!textId || textId === DRAFT_TEXT) continue
    if (lineagesWithNum(ctx, textId, citation.num).length > 0) continue
    const key = `${textId}|${citation.num}`
    const group = groups.get(key) ?? { textId, citations: [] }
    group.citations.push(citation)
    groups.set(key, group)
  }
  return [...groups.values()].map(({ textId, citations }) => {
    const first = citations[0] as TextCitation
    const code = ctx.codes.find((c) => c.textId === textId)?.code ?? ''
    const created = createdByDraft(draft, first.raw)
    return {
      kind: 'renvoi_inconnu',
      signal: created ? 'faible' : 'moyen',
      explanation: created
        ? `Le texte cite l’article « ${first.raw} » du ${code}, absent de la base LEGI, et semble le créer.`
        : `Le texte cite l’article « ${first.raw} » du ${code}, que la base LEGI ne contient pas sous ce numéro. Il peut s’agir d’un numéro erroné, d’un article à créer ou d’une version antérieure à la base.`,
      excerpts: citations.slice(0, MAX_EXCERPTS).map((c) => inParagraph(draft.paragraphs, c.start, c.end)),
      occurrences: citations.length,
      target: null,
    }
  })
}

export interface DraftData {
  codes: CodeState[]
  /** Toutes les versions des articles qui portent un numéro cité. */
  articles: ArticleRow[]
  /** Contenu des versions en vigueur de ces articles. */
  contents: ContentRow[]
}

const RANK: Record<FindingSignal, number> = { fort: 0, moyen: 1, faible: 2 }

export function checkDraft(text: string, code: DraftCode | null, data: DraftData): DraftReport {
  const state = code === null ? undefined : data.codes.find((c) => c.code === code)
  if (code !== null && !state) {
    throw new Error(`Code non chargé : ${code}`)
  }
  const asOf =
    state?.asOf ??
    data.codes
      .map((c) => c.asOf)
      .sort()
      .at(-1) ??
    ''
  const draftState: CodeState = state ?? {
    textId: DRAFT_TEXT,
    code: DRAFT_TEXT,
    title: 'Texte collé',
    asOf,
    archive: '',
    archiveSha256: '',
  }
  const article = draftArticle(text, draftState.textId, draftState.code, asOf)
  const context = (codes: CodeState[], articles: ArticleRow[], contents: ContentRow[]) =>
    buildContext({
      codes,
      articles: [...articles, article.row],
      contents: [...contents, article.content],
      citations: [],
      endOfLife: [],
    })
  const ctx = context(state ? data.codes : [...data.codes, draftState], data.articles, data.contents)
  const source = ctx.versions.get(DRAFT_ID) as Version
  const draft: Draft = { paragraphs: article.paragraphs, contentText: article.contentText, asOf }
  const options = { only: new Set([DRAFT_ID]) }

  const references = refMorteTexte.scan(ctx, options)
  const findings: Mapped[] = [
    ...references.candidates.map((c) => fromRefMorte(c, draft)),
    ...unknownReferences(ctx, source, draft),
    ...renvoiSubdivision.scan(ctx, options).candidates.map((c) => fromSubdivision(c, draft)),
    ...numerotation
      .scan(ctx, options)
      .candidates.filter((c) => c.subtype === 'subdivision_dupliquee')
      .map(fromDuplicate),
    ...caduc.scan(ctx, options).candidates.map((c) => fromCaduc(c, draft)),
    ...syntaxe.scan(ctx, options).candidates.map((c) => fromSyntaxe(c, draft)),
    // Le texte collé n'a pas de texte d'application : on lit ses délégations sans les articles chargés.
    ...decretAttendu.scan(context([draftState], [], []), options).candidates.map((c) => fromDecret(c, draft)),
  ]
  findings.sort((a, b) => RANK[a.signal] - RANK[b.signal])

  const stats = references.stats as Record<string, number>
  return {
    asOf,
    findings: findings.slice(0, MAX_FINDINGS).map((f) => ({ ...f, occurrences: f.occurrences ?? 1 })),
    omitted: Math.max(0, findings.length - MAX_FINDINGS),
    stats: {
      paragraphs: article.paragraphs.length,
      citations: stats.citations_extraites ?? 0,
      unread: (stats.ecartees_autre_norme ?? 0) + (stats.ecartees_prefixe ?? 0),
    },
  }
}

interface NumberIndex {
  key: string
  codes: CodeState[]
  /** Clé `<LEGITEXT>|<numéro normalisé>` → toutes les versions des articles qui portent ce numéro. */
  idsByNum: Map<string, string[]>
}

async function codeStates(db: Db): Promise<{ key: string; codes: CodeState[] }> {
  const rows = await db
    .select({
      textId: legiState.textId,
      title: legalText.title,
      asOf: legiState.asOf,
      archive: legiState.archive,
      archiveSha256: legiState.archiveSha256,
      rowVersion: sql<string>`${legiState}.xmin::text`,
    })
    .from(legiState)
    .innerJoin(legalText, eq(legalText.id, legiState.textId))
    .orderBy(legiState.textId)
  const short = new Map<string, string>(Object.values(CODES).map((c) => [c.id, c.short]))
  return {
    key: rows.map((r) => `${r.textId}:${r.asOf}:${r.rowVersion}`).join('|'),
    codes: rows.map((r) => ({ ...r, code: short.get(r.textId) ?? r.textId })),
  }
}

const articleColumns = {
  id: legalArticle.id,
  textId: legalArticle.textId,
  num: legalArticle.num,
  etat: legalArticle.etat,
  dateDebut: legalArticle.dateDebut,
  dateFin: legalArticle.dateFin,
  versionIds: legalArticle.versionIds,
}

/** Même regroupement en articles que le balayage : celui de `buildContext`, sans dates ni contenu. */
async function loadNumberIndex(db: Db, key: string, codes: CodeState[]): Promise<NumberIndex> {
  const rows = await db
    .select({
      id: legalArticle.id,
      textId: legalArticle.textId,
      num: legalArticle.num,
      versionIds: legalArticle.versionIds,
    })
    .from(legalArticle)
  const ctx = buildContext({
    codes: [],
    articles: rows.map((r) => ({ ...r, etat: null, dateDebut: null, dateFin: null, textSha256: '' })),
    contents: [],
    citations: [],
    endOfLife: [],
  })
  const lineageIds = new Map<string, string[]>()
  const idsByNum = new Map<string, string[]>()
  for (const [num, lineages] of ctx.lineagesByNum) {
    idsByNum.set(
      num,
      lineages.flatMap((lineage) => {
        const ids = lineageIds.get(lineage.id) ?? lineage.versions.map((v) => v.id)
        lineageIds.set(lineage.id, ids)
        return ids
      }),
    )
  }
  return { key, codes, idsByNum }
}

/** Une seule requête, quel que soit le nombre de renvois. */
async function loadDraftData(db: Db, index: NumberIndex, numbers: string[]): Promise<DraftData> {
  const ids = new Set<string>()
  for (const number of numbers)
    for (const { textId } of index.codes)
      for (const id of index.idsByNum.get(`${textId}|${normalizeNum(number)}`) ?? []) ids.add(id)
  if (ids.size === 0) return { codes: index.codes, articles: [], contents: [] }
  const inForce = articleInForce()
  const rows = await db
    .select({
      ...articleColumns,
      textSha256: legalArticle.textSha256,
      contentText: sql<string>`case when ${inForce} then ${legalArticle.contentText} else '' end`,
      contentHtml: sql<string>`case when ${inForce} then ${legalArticle.contentHtml} else '' end`,
    })
    .from(legalArticle)
    .where(inArray(legalArticle.id, [...ids]))
  return {
    codes: index.codes,
    articles: rows.map(({ contentText: _text, contentHtml: _html, ...article }) => article),
    contents: rows.map(({ id, contentText, contentHtml }) => ({ id, contentText, contentHtml })),
  }
}

const MAX_PROJECTION_ATTEMPTS = 3

/**
 * Contrôle adossé à la base (lecture seule). L'index des numéros est construit au premier appel et
 * reconstruit après une mise à jour LEGI ; les appels simultanés attendent la même construction.
 */
export function createDraftChecker(db: () => Db) {
  let cached: { key: string; index: Promise<NumberIndex> } | undefined

  async function numberIndex() {
    const { key, codes } = await codeStates(db())
    if (codes.length === 0) return null
    if (cached?.key !== key) {
      const index = loadNumberIndex(db(), key, codes)
      cached = { key, index }
      index.catch(() => {
        if (cached?.index === index) cached = undefined
      })
    }
    return cached.index
  }

  return async function check(text: string, code: DraftCode | null): Promise<DraftResult> {
    const read = readDraft(text)
    if ('error' in read) return { ok: false, error: read.error }
    for (let attempt = 0; attempt < MAX_PROJECTION_ATTEMPTS; attempt++) {
      const index = await numberIndex()
      if (!index) return { ok: false, error: 'unavailable' }
      if (code !== null && !index.codes.some((c) => c.code === code)) {
        return { ok: false, error: 'unavailable' }
      }
      const data = await loadDraftData(db(), index, read.numbers)
      const after = await codeStates(db())
      if (after.key === index.key) {
        return { ok: true, report: checkDraft(text, code, data) }
      }
      if (cached?.key === index.key) cached = undefined
    }
    return { ok: false, error: 'unavailable' }
  }
}
