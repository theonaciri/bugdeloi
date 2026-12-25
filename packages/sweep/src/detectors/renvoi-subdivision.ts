import { hintsAround, legalUnit, versionRef } from '../certificate.ts'
import { designationAfter, extractCitations, normalizeNum } from '../citations.ts'
import { extractRelativeArticleRefs, resolveRelativeArticle } from '../implicit-refs.ts'
import { lineagesWithNum } from '../resolve.ts'
import { excerptAround, paragraphsOutsideQuotes, paragraphsWithQuoteState } from '../text.ts'
import type { Candidate, Detector, ScanOptions, ScanResult, SweepContext, Version } from '../types.ts'
import { targetTextId } from './ref-morte-texte.ts'
import { checkBalance } from './syntaxe.ts'

const NAME = 'renvoi-subdivision'
const VERSION = '1.0.9'
const ORDINALS = [
  'premier',
  'deuxième',
  'troisième',
  'quatrième',
  'cinquième',
  'sixième',
  'septième',
  'huitième',
  'neuvième',
  'dixième',
  'onzième',
  'douzième',
  'treizième',
  'quatorzième',
  'quinzième',
]
const PARAGRAPH = `(?:${ORDINALS.join('|')}|second|dernier|avant-dernier|\\d+(?:er|e|ème)) alinéa`
const SUFFIX = '(?:bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies)'
const LABEL = `(?:${PARAGRAPH}|(?:[IVXLCDM]+|[A-BE-HJKN-UWYZ]|\\d+°?|[a-z])(?: ${SUFFIX})?)(?![\\p{L}\\d°\\x27])`
const CONNECTOR = " (?:du |de la |de l')"
const INTRO = "(?:à la |à l'|au |du |de la |de l'|le |la |l'|son )"
const CHAIN = new RegExp(`(?<![\\p{L}\\d’\\x27])${INTRO}(?<path>${LABEL}(?:${CONNECTOR}${LABEL})*)`, 'gu')
const CONNECTOR_AT_END = new RegExp(`${CONNECTOR}$`, 'u')
const SELF_TAIL = /^(?: du présent article|(?![ \p{L}\d°-]|\s*[\x27"»]))/u

function matchExplicitPrefix(prefix: string): { index: number; path: string } | null {
  const trailing = CONNECTOR_AT_END.exec(prefix)
  if (!trailing) return null
  const body = prefix.slice(0, trailing.index)
  for (const match of body.matchAll(CHAIN)) {
    if (match.index + match[0].length === body.length && match.groups?.path) {
      return { index: match.index, path: match.groups.path }
    }
  }
  return null
}
const HISTORICAL = new Set([
  'redaction_anterieure',
  'en_vigueur_avant',
  'disposition_transitoire',
  'ancien_article',
])
const UNREAD_MARKER = new RegExp(`^(?:[IVXLCDM]+|[A-Za-z]|\\d+°?)(?: ${SUFFIX})?\\s*[.°):–—-]`, 'u')
const INLINE_MARKER = /(?:[;:]|\.(?!\d)) +(?:[IVXLCDM]+\.|\d+°|[a-z]\))(?=\s)/u

function pathOf(text: string): string[] {
  return text.split(new RegExp(CONNECTOR, 'u')).reverse()
}

const ROMAN = '(?:X{0,3}(?:IX|IV|V?I{1,3}|V)|X{1,3})'
const REMOVED = ' (?=\\((?:Abrogé|Supprimé|Sans objet)(?![\\p{L}]))'
const MARKERS = [
  new RegExp(`^(${ROMAN})(?:\\.?(?: ${SUFFIX}))?(?:[.)](?=[ \\t-]|$)|(?= *-)|${REMOVED})`, 'u'),
  new RegExp(`^([A-Z])(?: ${SUFFIX})?(?:[.)](?= |-|$)|${REMOVED})`, 'u'),
  new RegExp(`^(\\d+)(?: ${SUFFIX})?(?:[.)](?= |-|$|\\d+°)|${REMOVED})`, 'u'),
  new RegExp(`^(\\d+°)(?: ${SUFFIX})?\\)?(?= |-|$)`, 'u'),
  new RegExp(`^([a-z])(?: ${SUFFIX})?(?:[.)](?= |-|$)| (?=\\p{Lu})|${REMOVED})`, 'u'),
]
const SUFFIX_AT_END = new RegExp(` (${SUFFIX})[.)]?$`, 'u')

type Subdivision = { level: number; rank: number; paragraph: number; path: string[]; end: number }

function readMarkers(paragraph: string) {
  const values: Array<{ level: number; value: string }> = []
  let remainder = paragraph.replace(/^[-–—]\s*/, '')
  while (values.length < MARKERS.length) {
    const level = MARKERS.findIndex((re) => re.test(remainder))
    if (level < 0 || values.some((marker) => marker.level === level)) break
    const match = MARKERS[level]?.exec(remainder)
    if (!match?.[1]) break
    const suffix = SUFFIX_AT_END.exec(match[0].trimEnd())?.[1]
    values.push({ level, value: suffix ? `${match[1]} ${suffix}` : match[1] })
    remainder = remainder.slice(match[0].length).replace(/^[\s–—-]+/, '')
  }
  return { values, remainder }
}

function readStructure(segments: string[]) {
  const subdivisions: Subdivision[] = []
  const active: Subdivision[] = []
  let uncertain = false
  let quoted = false
  let previousEndsWithColon = false
  const paragraphs = paragraphsOutsideQuotes(segments)
  for (const [index, paragraph] of paragraphs.entries()) {
    if (paragraph === null || /^[«"]/.test(paragraph)) {
      quoted = true
      continue
    }
    const { values: markers, remainder } = readMarkers(paragraph)
    if (UNREAD_MARKER.test(remainder.trim()) || INLINE_MARKER.test(paragraph)) uncertain = true
    for (const [position, marker] of markers.entries()) {
      const current = active.at(-1)
      const sameLevel = active.findLast((s) => s.level === marker.level)
      // Les marqueurs composés indiquent une imbrication. Une liste introduite par un
      // deux-points peut aussi commencer à 1 ou 1° sous une lettre.
      const nested =
        current &&
        (position > 0 || (previousEndsWithColon && current.level === 4 && /^(?:1|1°)$/.test(marker.value)))
      const rank = nested ? Math.max(marker.level, current.rank + 1) : (sameLevel?.rank ?? marker.level)
      while (active.length && (active.at(-1)?.rank ?? -1) >= rank) {
        const previous = active.pop()
        if (previous) previous.end = index
      }
      const path = [...(active.at(-1)?.path ?? []), marker.value]
      const entry = { level: marker.level, rank, paragraph: index, path, end: paragraphs.length }
      subdivisions.push(entry)
      active.push(entry)
    }
    previousEndsWithColon = paragraph.endsWith(':')
  }
  return { subdivisions, uncertain, quoted, paragraphCount: paragraphs.length }
}

function containsPath(actual: string[], expected: string[]): boolean {
  let index = 0
  for (const label of actual) if (label === expected[index]) index++
  return index === expected.length && actual.at(-1) === expected.at(-1)
}

const ROMAN_LABEL = new RegExp(`^${ROMAN}(?: |$)`, 'u')

function labelLevel(label: string): number {
  if (label.includes('°')) return 3
  if (/^\d/.test(label)) return 2
  if (ROMAN_LABEL.test(label)) return 0
  return /^[A-Z]/.test(label) ? 1 : 4
}

function readPath(structure: ReturnType<typeof readStructure>, path: string[]) {
  const { subdivisions, paragraphCount } = structure
  const last = path.at(-1) ?? ''
  const ordinalIndex = path.findIndex((label) => label.endsWith(' alinéa'))
  if (ordinalIndex >= 0) {
    const ordinal = path[ordinalIndex]?.replace(/ alinéa$/, '') ?? ''
    const scope = path.slice(0, ordinalIndex)
    const parents = subdivisions.filter((s) => containsPath(s.path, scope))
    const bounds = scope.length
      ? parents.map((p) => [p.paragraph, p.end] as const)
      : [[0, paragraphCount] as const]
    const below = path.slice(ordinalIndex + 1)
    const present = bounds.some(([start, end]) => {
      const rank = /^\d/.test(ordinal)
        ? Number.parseInt(ordinal, 10)
        : ordinal === 'dernier'
          ? end - start
          : ordinal === 'avant-dernier'
            ? end - start - 1
            : ordinal === 'second'
              ? 2
              : ORDINALS.indexOf(ordinal) + 1
      const paragraph = start + rank - 1
      return (
        rank > 0 &&
        paragraph < end &&
        (!below.length || subdivisions.some((s) => s.paragraph === paragraph && containsPath(s.path, below)))
      )
    })
    return { present, signal: 'faible' as const }
  }
  const present = subdivisions.some((s) => containsPath(s.path, path))
  const parent = path.slice(0, -1)
  const siblings = subdivisions.filter(
    (s) => s.level === labelLevel(last) && (!parent.length || containsPath(s.path.slice(0, -1), parent)),
  )
  const seenElsewhere = subdivisions.some((s) => s.path.at(-1) === last)
  const first = subdivisions[0]
  const implicitFirst = last === 'I' && first?.path[0] === 'II' && first.paragraph > 0
  const signal =
    structure.uncertain || structure.quoted || seenElsewhere || implicitFirst
      ? 'faible'
      : new Set(siblings.map((s) => s.path.at(-1))).size >= 2
        ? 'fort'
        : 'moyen'
  return { present, signal } as const
}

type Reference = {
  path: string[]
  start: number
  end: number
  target: Version
  implicit?: boolean
  implicitRelative?: string
}

export function explicitReferencesIn(
  ctx: SweepContext,
  source: Version,
  paragraph: string,
  isQuoted: (position: number) => boolean,
  projectionDate: string,
  dates: ReadonlyMap<string, string>,
  incomplete: Set<string>,
) {
  const references: Reference[] = []
  const citations = extractCitations(paragraph).filter((citation) => !isQuoted(citation.matchStart))
  for (const [index, citation] of citations.entries()) {
    if (citation.listSize !== 1) continue
    const prefix = matchExplicitPrefix(paragraph.slice(0, citation.matchStart))
    const rawPath = prefix?.path
    const alineaRange =
      prefix &&
      /(?:premier|deuxième|troisième|\d+e) à dernier alinéas? ?$/u.test(
        paragraph.slice(Math.max(0, prefix.index - 50), prefix.index),
      )
    const path = rawPath && (alineaRange ? `deuxième alinéa du ${rawPath}` : rawPath)
    if (!prefix || !path || isQuoted(prefix.index)) continue
    const tail = paragraph.slice(citation.end)
    const coordinator = /^(?:,? et| ou|,) (?:à |de )?l'/u.exec(tail)
    const coordinated = citations[index + 1]
    if (
      citation.designation.kind === 'none' &&
      coordinator &&
      coordinated?.matchStart === citation.end + coordinator[0].length
    )
      citation.designation = coordinated.designation
    // Une rédaction antérieure est un indice temporel. Un code peut être nommé après l'incise.
    if (citation.designation.kind === 'none' || citation.designation.kind === 'other') {
      const historical =
        /^,? dans (?:sa|leur|la) rédaction(?:(?! du (?:code\b|présent code\b|(?![IVXLCDM]+\b)[A-Z]{2,}\b))(?:\bart\.(?= \d)|[^,;.]))*,?/u.exec(
          tail,
        )
      if (historical) citation.designation = designationAfter(tail, historical[0].length)
    }
    if (citation.designation.kind === 'other') {
      const code = /^du (CSS|CCH)\b/u.exec(citation.designation.via)?.[1]
      if (code === 'CSS' || code === 'CCH') {
        citation.designation = { kind: 'code', code, via: citation.designation.via }
      }
    }
    const textId = targetTextId(ctx, source, citation)
    if (!textId) {
      if (citation.designation.kind === 'code') incomplete.add(source.id)
      continue
    }
    const targets = lineagesWithNum(ctx, textId, citation.num)
      .flatMap((l) => l.inForce)
      .filter((v) => v.num && normalizeNum(v.num) === citation.num)
    const [target] = targets
    if (!target || targets.length !== 1 || dates.get(textId) !== projectionDate) {
      incomplete.add(source.id)
      continue
    }
    references.push({ path: pathOf(path), start: prefix.index, end: citation.end, target })
  }
  return { references, citations }
}

function referencesIn(
  ctx: SweepContext,
  source: Version,
  paragraph: string,
  isQuoted: (position: number) => boolean,
  projectionDate: string,
  dates: ReadonlyMap<string, string>,
  incomplete: Set<string>,
): Reference[] {
  const { references, citations } = explicitReferencesIn(
    ctx,
    source,
    paragraph,
    isQuoted,
    projectionDate,
    dates,
    incomplete,
  )
  for (const rel of extractRelativeArticleRefs(paragraph)) {
    if (isQuoted(rel.matchStart) || rel.count !== 1) continue
    const prefix = matchExplicitPrefix(paragraph.slice(0, rel.matchStart))
    const rawPath = prefix?.path
    const alineaRange =
      prefix &&
      /(?:premier|deuxième|troisième|\d+e) à dernier alinéas? ?$/u.test(
        paragraph.slice(Math.max(0, prefix.index - 50), prefix.index),
      )
    const path = rawPath && (alineaRange ? `deuxième alinéa du ${rawPath}` : rawPath)
    if (!prefix || !path || isQuoted(prefix.index)) continue
    const resolved = resolveRelativeArticle(ctx, source, rel)
    if (resolved.status !== 'resolu' || resolved.targets.length !== 1) {
      incomplete.add(source.id)
      continue
    }
    references.push({
      path: pathOf(path),
      start: prefix.index,
      end: rel.end,
      target: resolved.targets[0] as Version,
      implicitRelative: rel.raw,
    })
  }
  for (const match of paragraph.matchAll(CHAIN)) {
    const chainEnd = match.index + match[0].length
    const tailMatch = SELF_TAIL.exec(paragraph.slice(chainEnd))
    if (!tailMatch) continue
    if (isQuoted(match.index)) continue
    const path = pathOf(match.groups?.path ?? '')
    const explicit = tailMatch[0] === ' du présent article'
    const end = chainEnd + tailMatch[0].length
    // Sans désignation explicite, seule une chaîne imbriquée sans autre article cité est retenue.
    const tail = paragraph.slice(end)
    if (!explicit && (path.length < 2 || citations.length || /^ *(?:,? (?:de|du|des)|[°\d])/u.test(tail)))
      continue
    references.push({ path, start: match.index, end, target: source, implicit: !explicit })
  }
  return references
}

// Un tableau sans paragraphe final peut masquer le marqueur du paragraphe suivant.
// Cette lecture ne sert jamais à compter des alinéas ordinaux.
function inspectTarget(target: Version) {
  const segments = target.paragraphsWithBreaks ?? target.paragraphs
  const structure = readStructure(segments)
  const afterTables = target.paragraphsAfterTables ? readStructure(target.paragraphsAfterTables) : null
  // Une citation non fermée peut cacher une liste entière (CR R417-10).
  // N’utiliser l’hypothèse sans ce guillemet que pour déclarer le contrôle incomplet.
  const unpaired =
    structure.quoted &&
    checkBalance(segments).imbalances.find((i) => i.subtype === 'guillemet_droit_non_apparie')?.locations[0]
  let alternative = null
  if (unpaired) {
    const corrected = segments.slice()
    const index = unpaired.paragraph - 1
    const text = corrected[index]
    if (text?.[unpaired.offset] === '"') {
      corrected[index] = text.slice(0, unpaired.offset) + text.slice(unpaired.offset + 1)
      alternative = readStructure(corrected)
    }
  }
  return { structure, afterTables, alternative }
}

function scan(ctx: SweepContext, options: ScanOptions = {}): ScanResult {
  const candidates = new Map<string, Candidate>()
  const incomplete = new Set<string>()
  const dates = new Map(ctx.codes.map((code) => [code.textId, code.asOf]))
  const structures = new Map<string, ReturnType<typeof inspectTarget>>()
  const signals = { fort: 0, moyen: 0, faible: 0 }
  const signalRanks = ['faible', 'moyen', 'fort']
  let articles = 0
  for (const source of ctx.inForce) {
    if (options.only && !options.only.has(source.id)) continue
    if (options.codes && !options.codes.has(source.code)) continue
    articles++
    const date = dates.get(source.textId) ?? ''
    if (!source.paragraphs.length) incomplete.add(source.id)
    for (const [index, { text: paragraph, isQuoted }] of paragraphsWithQuoteState(
      source.sentenceParagraphs ?? source.paragraphsWithBreaks ?? source.paragraphs,
    ).entries()) {
      for (const ref of referencesIn(ctx, source, paragraph, isQuoted, date, dates, incomplete)) {
        const { target, path } = ref
        if (!target.paragraphs.length) {
          incomplete.add(source.id)
          continue
        }
        const inspected = structures.get(target.id) ?? inspectTarget(target)
        structures.set(target.id, inspected)
        const { structure, afterTables, alternative } = inspected
        const result = readPath(structure, path)
        if (result.present) continue
        if (
          afterTables &&
          !path.some((part) => part.endsWith(' alinéa')) &&
          readPath(afterTables, path).present
        )
          continue
        if (alternative && readPath(alternative, path).present) {
          incomplete.add(source.id)
          continue
        }
        const citation = excerptAround(paragraph, ref.start, ref.end)
        const hints = hintsAround(paragraph, ref.start, ref.end).filter((h) => HISTORICAL.has(h.id))
        const self = ref.implicit ? "Le rattachement à l'article citant est implicite." : ''
        const relative = ref.implicitRelative
          ? `La cible a été résolue par position dans la section (« ${ref.implicitRelative} »).`
          : ''
        const history = hints.length
          ? 'La rédaction citée peut être antérieure ou relever d’une disposition transitoire.'
          : ''
        const signal = self || history ? 'faible' : result.signal
        const parts = [source.id, target.id, ...path]
        const key = JSON.stringify(parts)
        const previous = candidates.get(key)
        if (previous?.signal && signalRanks.indexOf(previous.signal) >= signalRanks.indexOf(signal)) continue
        candidates.set(key, {
          type: 'NUMEROTATION',
          subtype: 'subdivision_inexistante',
          fingerprintParts: parts,
          claim:
            'Au ' +
            date +
            ', le renvoi « ' +
            citation.cited +
            ' » de l’article ' +
            source.num +
            ' du ' +
            source.code +
            ' vise une subdivision non retrouvée dans la version projetée de l’article ' +
            target.num +
            ' du ' +
            target.code +
            '.',
          legalUnits: source.id === target.id ? [legalUnit(source)] : [legalUnit(source), legalUnit(target)],
          signal,
          sourceId: source.id,
          proof: {
            method: `${NAME}@${VERSION}`,
            projection_date: date,
            source: { ...versionRef(source), text_sha256: source.textSha256 },
            target: { ...versionRef(target), text_sha256: target.textSha256 },
            citation: { paragraph: index + 1, ...citation },
            subdivision_cited: path,
            subdivisions_found: structure.subdivisions.map((s) => ({
              path: s.path,
              paragraph: s.paragraph + 1,
            })),
            paragraph_count: structure.paragraphCount,
            hints,
            reading: [
              'Les marqueurs ouvrent une portée en tête des alinéas LEGI (segments HTML p ou br), hors citations. Le chemin du renvoi est comparé aux portées trouvées.',
              'Indice fort si au moins deux subdivisions du même niveau sont lues dans la portée sans difficulté reconnue. Les renvois ordinaux, les marqueurs incertains et les subdivisions retrouvées sous un autre parent donnent un indice faible.',
              history,
              self,
              relative,
            ]
              .filter(Boolean)
              .join(' '),
          },
        })
      }
    }
  }
  for (const c of candidates.values()) if (c.signal) signals[c.signal]++
  return {
    candidates: [...candidates.values()],
    incomplete: [...incomplete],
    stats: {
      articles_controles: articles,
      articles_incomplets: incomplete.size,
      candidats_par_indice: signals,
    },
  }
}

export const detector: Detector = {
  name: NAME,
  version: VERSION,
  family: NAME,
  types: ['NUMEROTATION'],
  onDemand: true,
  describe: 'Renvois vers une subdivision non retrouvée dans un article en vigueur.',
  scan,
}
