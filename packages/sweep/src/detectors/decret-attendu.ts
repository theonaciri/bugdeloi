import { isInForce } from '@bugdeloi/core/legi'
import { createSql, legalArticle, legalLink } from '@bugdeloi/db'
import { and, eq, inArray } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { hintsAround, legalUnit, versionRef } from '../certificate.ts'
import { citationsOf, extractCitations, normalizeNum } from '../citations.ts'
import { lineagesWithNum } from '../resolve.ts'
import { excerptAround, paragraphsWithQuoteState } from '../text.ts'
import type {
  Candidate,
  CodeState,
  Detector,
  LinkRow,
  ScanOptions,
  ScanResult,
  SweepContext,
  Version,
} from '../types.ts'
import { targetTextId } from './ref-morte-texte.ts'

const NAME = 'decret-attendu'
const VERSION = '1.1.0'
const TNC_CORPUS_TEXT_ID = 'TNC_REGLEMENTAIRE'
const EXTRA_REGULATORY_LINK_TYPES = ['APPLICATION', 'VIST', 'TXT_SOURCE', 'SPEC_APPLI'] as const
/** Âge minimal (en années calendaires) d'une version législative pour l'indice fort quand les TNC sont couverts. */
const STRONG_SIGNAL_MIN_AGE_YEARS = 3

const LEGISLATIVE = /^L[.* ]*\d/u
const REGULATORY = /^[RDA][.* ]*\d/u
const MINISTER_TITLE = '(?:(?! (?:en application de|en vertu de|conformément à) )[^,;.]){1,120}?'
const act = (qualification = '') =>
  `(?:décrets?(?: en Conseil d'[ÉE]tat)?|arrêtés?(?: conjoints?)?(?: (?:du|des) ministres?${qualification})?)`
const VERB =
  '(?:fixe(?:nt)?|détermine(?:nt)?|défini(?:t|ssent)|précise(?:nt)?|établi(?:t|ssent)|arrête(?:nt)?|prévoi(?:t|ent)|dresse(?:nt)?|désigne(?:nt)?|autorise(?:nt)?|peut|peuvent)'
const ACTIVE = new RegExp(
  `(?<![\\p{L}])(?:un|le|des|les) ${act(`(?: chargés? ${MINISTER_TITLE})?`)} ${VERB}(?![\\p{L}])`,
  'giu',
)
const PASSIVE = new RegExp(
  '(?<![\\p{L}])(?:fix[ée]|détermin[ée]|défini|précis[ée]|établi|arrêt[ée]|pr[ée]vu|autoris[ée])(?:e?s?) par (?:un |le |l\\x27)?' +
    act() +
    '(?![\\p{L}-])',
  'giu',
)
const GENERAL = new RegExp(
  '(?<![\\p{L}])(?:par|dans les conditions prévues par|selon les modalités prévues par) (?:un )?' +
    act() +
    '(?![\\p{L}-])',
  'giu',
)
const ACT_IDENTIFIER = / +(?:n[°ºo] *\d|du \d{1,2}(?:er)? [\p{L}]+ \d{4}|précité|susvisé|mentionné\b)/u
const DATED_ACT = new RegExp(`^(?:-loi\\b|${ACT_IDENTIFIER.source})`, 'iu')
const DATED_QUALIFIED_ACT = new RegExp(
  `^ (?:chargés? |de |des |du |de l')${MINISTER_TITLE}${ACT_IDENTIFIER.source}`,
  'iu',
)
const TRANSITION = /(?:transitoire|redaction_anterieure|en_vigueur_avant)/u
const CONDITIONAL_PHRASE =
  /(?<![\p{L}])(?:en tant que de besoin|le cas échéant|s['’]il y a lieu|si nécessaire|au besoin)(?![\p{L}])/iu

type VisaCode = 'CGI' | 'CSS' | 'CCH' | 'CT' | 'CASF'

const VISA_CODE_PATTERNS: Array<{ code: VisaCode; re: RegExp }> = [
  { code: 'CGI', re: /code\s+g[ée]n[ée]ral\s+des\s+imp[ôo]ts/giu },
  { code: 'CSS', re: /code\s+de\s+la\s+s[ée]curit[ée]\s+sociale/giu },
  { code: 'CCH', re: /code\s+de\s+la\s+construction\s+et\s+de\s+l['’]habitation/giu },
  {
    code: 'CT',
    re: /(?<![\p{L}])code\s+du\s+travail(?![\p{L}])(?!\s+(?:maritime|d['’]outre-mer|de\s+Mayotte)\b)/giu,
  },
  { code: 'CASF', re: /code\s+de\s+l['’]action\s+sociale\s+et\s+des\s+familles/giu },
]
const OTHER_CODE_MENTION_RE =
  /\b(?:le|du|au)\s+code\s+(?:de\b|du\b|des\b|d['’]|g[ée]n[ée]ral\b|civil\b|p[ée]nal\b|rural\b|mon[ée]taire\b|forestier\b|minier\b|électoral\b)/giu
const IMMEDIATE_CODE_DESIGNATION_RE =
  /^(?:[ ]?\([^)]{0,30}\))?(?:[ ]+et[ ]+suivante?s?)?(?:,?[ ](?:[\p{L}]+[ ])?alinéas?,?|[ ]modifiée?s?)?[ ,]*du[ ]+code\b/iu
const PREFIXED_NUM = /^[ldra]\d/u

export type DecretAttenduPrepared = {
  /** Liens réglementaires hors CITATION (APPLICATION, VIST, TXT_SOURCE, SPEC_APPLI) par articleId TNC. */
  extraLinks: Map<string, LinkRow[]>
}

export function isTncRegulatoryCode(code: CodeState): boolean {
  return (
    code.textId === TNC_CORPUS_TEXT_ID ||
    code.textId.startsWith('JORFTEXT') ||
    code.code === 'TNC' ||
    /^(?:décret|arrêté)\b/iu.test(code.title)
  )
}

function isRegulatory(v: Version, tncTextIds: ReadonlySet<string>) {
  if (tncTextIds.has(v.textId)) return true
  const num = v.num ?? ''
  return v.cgiAnnex || REGULATORY.test(num) || (v.code === 'CGI' && /^annexe\b/iu.test(num))
}

function hasUnknownCgiPlacement(v: Version) {
  return v.code === 'CGI' && v.cgiAnnex === null && /^\d/u.test(v.num ?? '')
}

function isLegislative(v: Version, tncTextIds: ReadonlySet<string>) {
  if (tncTextIds.has(v.textId)) return false
  const num = v.num ?? ''
  return v.code === 'CGI' ? !isRegulatory(v, tncTextIds) && /^\d/u.test(num) : LEGISLATIVE.test(num)
}

function uniqueLineageAt(ctx: SweepContext, textId: string, num: string, date: string) {
  const normalized = normalizeNum(num)
  const lineages = lineagesWithNum(ctx, textId, normalized).filter((lineage) =>
    lineage.versions.some((v) => v.num && normalizeNum(v.num) === normalized && isInForce(v, date)),
  )
  return lineages.length === 1 ? lineages[0] : undefined
}

/**
 * Extrait les citations propres aux visas des décrets et arrêtés où le nom du code précède
 * la mention d'article (« Vu le code de la sécurité sociale, notamment son article L. 242-1 ; »).
 */
export function extractVisaCitations(
  ctx: SweepContext,
  text: string,
): Array<{ textId: string; num: string }> {
  const found: Array<{ textId: string; num: string }> = []
  const codeTextIds = new Map(ctx.codes.map((c) => [c.code, c.textId]))
  for (const clause of text.split(/[;\n]+/)) {
    const mentions: Array<{ code: VisaCode | null; start: number; end: number }> = []
    for (const pattern of VISA_CODE_PATTERNS) {
      for (const m of clause.matchAll(pattern.re)) {
        if (m.index !== undefined) {
          mentions.push({ code: pattern.code, start: m.index, end: m.index + m[0].length })
        }
      }
    }
    if (mentions.length === 0) continue
    for (const m of clause.matchAll(OTHER_CODE_MENTION_RE)) {
      if (m.index === undefined) continue
      const start = m.index
      const end = start + m[0].length
      if (mentions.some((known) => start < known.end && end > known.start)) continue
      mentions.push({ code: null, start, end })
    }
    mentions.sort((a, b) => a.start - b.start)
    for (let i = 0; i < mentions.length; i++) {
      const mention = mentions[i]
      if (!mention?.code) continue
      const targetId = codeTextIds.get(mention.code)
      if (!targetId) continue
      const nextMention = mentions[i + 1]
      const segmentEnd = nextMention?.start ?? clause.length
      // Borner extractCitations au segment de ce code afin qu'une mention d'autre code plus loin
      // dans la clause (« ..., ainsi que les dispositions du code du travail ») ne déclenche pas
      // laterDesignation ; vérifier séparément si la liste est immédiatement suivie par « du code … ».
      const citations = extractCitations(clause.slice(mention.end, segmentEnd))
      const listEndByMatch = new Map<number, number>()
      for (const citation of citations) {
        const prev = listEndByMatch.get(citation.matchStart) ?? 0
        if (citation.end > prev) listEndByMatch.set(citation.matchStart, citation.end)
      }
      for (const citation of citations) {
        if (citation.designation.kind !== 'none') continue
        if (nextMention && nextMention.code !== mention.code) {
          const listEnd = listEndByMatch.get(citation.matchStart) ?? citation.end
          const afterList = clause.slice(mention.end + listEnd, nextMention.end)
          if (IMMEDIATE_CODE_DESIGNATION_RE.test(afterList)) continue
        }
        if (citation.num === '1') continue
        const prefixed = PREFIXED_NUM.test(citation.num)
        if (mention.code === 'CGI' ? prefixed : !prefixed) continue
        found.push({ textId: targetId, num: citation.num })
      }
    }
  }
  return found
}

function isAtLeastYearsOld(dateDebut: string | null, asOf: string, minYears: number): boolean {
  if (!dateDebut || !/^\d{4}-\d{2}-\d{2}$/.test(dateDebut) || !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
    return false
  }
  const [sy, sm, sd] = dateDebut.split('-').map(Number) as [number, number, number]
  const [ay, am, ad] = asOf.split('-').map(Number) as [number, number, number]
  const yearDiff = ay - sy
  if (yearDiff > minYears) return true
  if (yearDiff < minYears) return false
  if (am > sm) return true
  if (am < sm) return false
  return ad >= sd
}

function recordLinks(ctx: SweepContext, links: LinkRow[] | undefined, date: string, cited: Set<string>) {
  if (!links) return
  for (const link of links) {
    const byId = link.targetId ? ctx.lineageOf.get(link.targetId) : undefined
    const lineage =
      byId ??
      (link.targetCid && link.targetNum
        ? uniqueLineageAt(ctx, link.targetCid, link.targetNum, date)
        : undefined)
    if (lineage) cited.add(lineage.id)
  }
}

/** Examine les versions disponibles à la date du candidat, avant tout filtre de code ou de rejeu. */
function regulatoryScanAt(
  ctx: SweepContext,
  regulatory: Version[],
  tncTextIds: ReadonlySet<string>,
  date: string,
  extraLinks?: Map<string, LinkRow[]>,
) {
  const codeEntries = ctx.codes.filter((c) => !tncTextIds.has(c.textId))
  const tncEntries = ctx.codes.filter((c) => tncTextIds.has(c.textId))
  const byText = new Map(
    codeEntries.map((code) => [
      code.textId,
      {
        code: code.code,
        date: code.asOf,
        articles_reglementaires: 0,
        versions_non_examinees: 0,
      },
    ]),
  )
  const tncStats = {
    present: tncEntries.length > 0,
    dates: [...new Set(tncEntries.map((c) => c.asOf))].sort(),
    articles_tnc: 0,
    versions_non_examinees: 0,
  }
  const cited = new Set<string>()

  for (const article of regulatory) {
    if (!isInForce(article, date)) continue
    const isTnc = tncTextIds.has(article.textId)
    if (isTnc) {
      if (!article.inForce) {
        tncStats.versions_non_examinees++
        continue
      }
      recordLinks(ctx, ctx.citations.get(article.id), date, cited)
      recordLinks(ctx, extraLinks?.get(article.id), date, cited)
      tncStats.articles_tnc++
      if (!article.contentText) continue
      const text = article.citationText ?? article.contentText
      const citations = article.citationText ? extractCitations(article.citationText) : citationsOf(article)
      for (const citation of citations) {
        const textId = targetTextId(ctx, article, citation)
        if (!textId) continue
        const lineage = uniqueLineageAt(ctx, textId, citation.num, date)
        if (lineage) cited.add(lineage.id)
      }
      for (const visaCitation of extractVisaCitations(ctx, text)) {
        const lineage = uniqueLineageAt(ctx, visaCitation.textId, visaCitation.num, date)
        if (lineage) cited.add(lineage.id)
      }
      continue
    }

    const coverage = byText.get(article.textId)
    if (!coverage) continue
    if (!article.inForce || hasUnknownCgiPlacement(article)) {
      coverage.versions_non_examinees++
      continue
    }
    recordLinks(ctx, ctx.citations.get(article.id), date, cited)
    if (!article.contentText) {
      coverage.versions_non_examinees++
      continue
    }
    coverage.articles_reglementaires++
    const citations = article.citationText ? extractCitations(article.citationText) : citationsOf(article)
    for (const citation of citations) {
      const textId = targetTextId(ctx, article, citation)
      if (!textId) continue
      const lineage = uniqueLineageAt(ctx, textId, citation.num, date)
      if (lineage) cited.add(lineage.id)
    }
  }

  const coverage = [...byText.values()]
  const codePartial = coverage.some((code) => code.date !== date || code.versions_non_examinees > 0)
  const tncCompleteAtDate =
    tncStats.present && tncStats.dates.every((d) => d === date) && tncStats.versions_non_examinees === 0
  const partial = codePartial || (tncStats.present && !tncCompleteAtDate)
  return { cited, coverage, tncStats, codePartial, tncCompleteAtDate, partial }
}

const NE = "(?<![\\p{L}])(?:ne |n')"
const NEGATION = '(?:pas|plus|jamais|nullement|point|en aucun cas)'
const FRONTED_NEGATION = '(?<![\\p{L}])en aucun cas,? [^,;:.!?]*?'
const ETRE = '(?:est|sont|était|étaient|sera|seront|serait|seraient|soit|soient|fut|furent)'
const AUXILIARY = '(?:a|ont|avait|avaient|ait|aient|peut|peuvent|pourrait|pourraient|doit|doivent)'
const PASSIVE_AUXILIARY = `(?:${ETRE}|${AUXILIARY} (?:été|être))`
const NEGATED_PASSIVE = new RegExp(
  `(?:${FRONTED_NEGATION}${NE}${PASSIVE_AUXILIARY}|${NE}(?:${PASSIVE_AUXILIARY} ${NEGATION}|${AUXILIARY} ${NEGATION} (?:été|être))) $`,
  'iu',
)
const NEGATED_PREDICATE = new RegExp(
  `(?:${FRONTED_NEGATION}${NE}[\\p{L}']+|${NE}[\\p{L}']+ ${NEGATION}),? $`,
  'iu',
)

function delegations(source: Version) {
  const paragraphs = source.sentenceParagraphs ?? source.paragraphsWithBreaks ?? source.paragraphs
  return paragraphsWithQuoteState(paragraphs).flatMap(({ text: p, isQuoted }, index) => {
    const occurrences: Array<
      ReturnType<typeof excerptAround> & { paragraph: number; explicit: boolean; imperative: boolean }
    > = []
    // Le motif général « par décret » peut faire partie d'un passif nié.
    const negatedPassiveEnds = new Set<number>()
    for (const re of [ACTIVE, PASSIVE, GENERAL]) {
      for (const match of p.matchAll(re)) {
        const start = match.index
        const end = start + match[0].length
        const prefix = p.slice(0, start)
        const suffix = p.slice(end)
        if (re === PASSIVE && NEGATED_PASSIVE.test(prefix)) {
          negatedPassiveEnds.add(end)
          continue
        }
        // Une référence à un acte identifié ne constitue pas un appel à un acte indéterminé.
        if (
          isQuoted(start) ||
          (re === GENERAL && (negatedPassiveEnds.has(end) || NEGATED_PREDICATE.test(prefix))) ||
          DATED_ACT.test(suffix) ||
          (/ ministres?$/iu.test(match[0]) && DATED_QUALIFIED_ACT.test(suffix)) ||
          occurrences.some((o) => start < o.end && end > o.start)
        )
          continue
        if (/\b(?:notifi[ée]e?s?|nomm[ée]e?s?|prononc[ée]e?s?|notifie(?:nt)?),?$/iu.test(prefix.trimEnd()))
          continue
        const historical =
          hintsAround(p, start, end).some((h) => TRANSITION.test(h.id)) ||
          /^(?:,? en tant que de besoin|,? le cas échéant)/iu.test(suffix)
        const optional =
          /\b(?:peut|peuvent)$/iu.test(match[0]) ||
          (re === PASSIVE && /\b(?:peut|peuvent) être $/iu.test(prefix))
        const prefixTail = prefix.length <= 40 ? prefix : prefix.slice(-40).replace(/^\p{L}+/u, '')
        const conditional =
          CONDITIONAL_PHRASE.test(prefixTail) || CONDITIONAL_PHRASE.test(suffix.slice(0, 40))
        const explicit = re !== GENERAL && !historical && !optional
        const imperative = explicit && !conditional
        occurrences.push({ ...excerptAround(p, start, end), paragraph: index + 1, explicit, imperative })
      }
    }
    return occurrences.sort((a, b) => a.start - b.start)
  })
}

async function prepare(ctx: SweepContext): Promise<DecretAttenduPrepared | undefined> {
  const tncTextIds = ctx.codes.filter(isTncRegulatoryCode).map((c) => c.textId)
  if (tncTextIds.length === 0) return undefined
  const extraLinks = new Map<string, LinkRow[]>()
  const client = createSql(undefined, { max: 1, connect_timeout: 5, idle_timeout: 5 })
  try {
    const db = drizzle(client)
    const rows = await db
      .select({
        articleId: legalLink.articleId,
        typeLien: legalLink.typeLien,
        sens: legalLink.sens,
        targetId: legalLink.targetId,
        targetCid: legalLink.targetCid,
        targetNum: legalLink.targetNum,
        targetNature: legalLink.targetNature,
        label: legalLink.label,
      })
      .from(legalLink)
      .innerJoin(legalArticle, eq(legalArticle.id, legalLink.articleId))
      .where(
        and(
          inArray(legalArticle.textId, tncTextIds),
          inArray(legalLink.typeLien, [...EXTRA_REGULATORY_LINK_TYPES]),
        ),
      )
    for (const row of rows) {
      if (row.typeLien === 'TXT_SOURCE' && row.sens !== 'source') continue
      const list = extraLinks.get(row.articleId)
      if (list) list.push(row)
      else extraLinks.set(row.articleId, [row])
    }
  } finally {
    await client.end().catch(() => {})
  }
  return { extraLinks }
}

function scan(ctx: SweepContext, options: ScanOptions = {}, prepared?: unknown): ScanResult {
  const prep = prepared as DecretAttenduPrepared | undefined
  const tncTextIds = new Set(ctx.codes.filter(isTncRegulatoryCode).map((c) => c.textId))
  const hasTnc = tncTextIds.size > 0
  const candidates: Candidate[] = []
  const incomplete = new Set<string>()
  const regulatory = [...ctx.versions.values()].filter(
    (v) => isRegulatory(v, tncTextIds) || hasUnknownCgiPlacement(v),
  )
  const codeStates = ctx.codes.filter((c) => !tncTextIds.has(c.textId))
  const dates = new Map(codeStates.map((code) => [code.textId, code.asOf]))
  const byDate = new Map(
    [...new Set(dates.values())].map((date) => [
      date,
      regulatoryScanAt(ctx, regulatory, tncTextIds, date, prep?.extraLinks),
    ]),
  )
  const signals = { fort: 0, moyen: 0, faible: 0 }
  let articles = 0
  let withDelegation = 0
  let citedByRegulatory = 0

  for (const source of ctx.inForce) {
    if (options.only && !options.only.has(source.id)) continue
    if (options.codes && !options.codes.has(source.code)) continue
    if (hasUnknownCgiPlacement(source)) {
      incomplete.add(source.id)
      continue
    }
    if (!isLegislative(source, tncTextIds)) continue
    articles++
    if (!source.contentText) incomplete.add(source.id)
    const occurrences = delegations(source)
    const first =
      occurrences.find((o) => o.imperative) ?? occurrences.find((o) => o.explicit) ?? occurrences[0]
    if (!first) continue
    withDelegation++
    const lineage = ctx.lineageOf.get(source.id)
    const date = dates.get(source.textId) ?? ''
    const regulation = byDate.get(date)
    if (lineage && regulation?.cited.has(lineage.id)) {
      citedByRegulatory++
      continue
    }
    const partial = !regulation || regulation.partial || !lineage
    if (partial) incomplete.add(source.id)

    let signal: 'fort' | 'moyen' | 'faible'
    if (!hasTnc) {
      signal = first.explicit && !partial ? 'moyen' : 'faible'
    } else if (!first.explicit || !regulation?.tncCompleteAtDate || !lineage) {
      signal = 'faible'
    } else if (
      !regulation.codePartial &&
      first.imperative &&
      isAtLeastYearsOld(source.dateDebut, date, STRONG_SIGNAL_MIN_AGE_YEARS)
    ) {
      signal = 'fort'
    } else {
      signal = 'moyen'
    }
    signals[signal]++

    const scopeLabel = hasTnc
      ? 'dans les codes et textes réglementaires non codifiés balayés'
      : 'dans les codes balayés'
    candidates.push({
      type: 'DECRET_ATTENDU',
      subtype: 'sans_renvoi_reglementaire',
      fingerprintParts: [source.id],
      claim:
        'Au ' +
        date +
        ', l’article ' +
        source.num +
        ' du ' +
        source.code +
        ' mentionne une mesure à prendre par décret ou arrêté et aucun renvoi réglementaire vers cet article n’a été retrouvé ' +
        scopeLabel +
        '.',
      legalUnits: [legalUnit(source)],
      sourceId: source.id,
      signal,
      proof: {
        method: `${NAME}@${VERSION}`,
        projection_date: date,
        source: { ...versionRef(source), text_sha256: source.textSha256 },
        delegation: first,
        occurrences,
        codes_scanned: regulation?.coverage ?? [],
        ...(hasTnc && regulation ? { tnc_scanned: regulation.tncStats } : {}),
        regulatory_references_found: 0,
        reading: [
          hasTnc
            ? 'Formule de délégation lue dans un article législatif. Recherche inverse dans les textes et liens LEGI (CITATION, APPLICATION, VIST, TXT_SOURCE, SPEC_APPLI) des articles réglementaires R., D., A., annexes du CGI et décrets/arrêtés non codifiés (TNC) en vigueur.'
            : 'Formule de délégation lue dans un article législatif. Recherche inverse dans les textes et liens CITATION LEGI des articles réglementaires R., D., A. et des annexes du CGI présentes.',
          hasTnc
            ? `Les décrets et arrêtés non codifiés (TNC) sont inclus dans la recherche. Une habilitation impérative sans condition facultative donne un indice fort si la version législative date d’au moins ${STRONG_SIGNAL_MIN_AGE_YEARS} ans et la couverture est complète, moyen sinon.`
            : 'La projection couvre des codes. Le texte d’application peut exister hors des codes ingérés ou être en cours. L’indice est plafonné à moyen.',
          'Une formule indirecte, facultative ou transitoire donne un indice faible.',
          partial ? 'La couverture des articles réglementaires à la date retenue est incomplète.' : '',
        ]
          .filter(Boolean)
          .join(' '),
      },
    })
  }

  return {
    candidates,
    incomplete: [...incomplete],
    stats: {
      articles_controles: articles,
      articles_avec_delegation: withDelegation,
      articles_cites_par_reglement: citedByRegulatory,
      articles_incomplets: incomplete.size,
      articles_reglementaires_par_code: Object.fromEntries(
        codeStates.map(({ code, asOf }) => [
          code,
          byDate.get(asOf)?.coverage.find((c) => c.code === code)?.articles_reglementaires ?? 0,
        ]),
      ),
      ...(hasTnc
        ? {
            articles_reglementaires_tnc: Math.max(
              0,
              ...[...byDate.values()].map((r) => r.tncStats.articles_tnc),
            ),
          }
        : {}),
      candidats_par_indice: signals,
    },
  }
}

export const detector: Detector = {
  name: NAME,
  version: VERSION,
  family: NAME,
  types: ['DECRET_ATTENDU'],
  onDemand: true,
  prepare,
  describe:
    'Délégations législatives sans renvoi réglementaire retrouvé dans les codes et textes non codifiés (TNC) ingérés.',
  scan,
}
