import { isInForce } from '@bugdeloi/core/legi'
import { hintsAround, legalUnit, versionRef } from '../certificate.ts'
import { citationsOf, extractCitations, normalizeNum } from '../citations.ts'
import { lineagesWithNum } from '../resolve.ts'
import { excerptAround, paragraphsWithQuoteState } from '../text.ts'
import type { Candidate, Detector, ScanOptions, ScanResult, SweepContext, Version } from '../types.ts'
import { targetTextId } from './ref-morte-texte.ts'

const NAME = 'decret-attendu'
const VERSION = '1.0.6'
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

function isRegulatory(v: Version) {
  const num = v.num ?? ''
  return v.cgiAnnex || REGULATORY.test(num) || (v.code === 'CGI' && /^annexe\b/iu.test(num))
}

function hasUnknownCgiPlacement(v: Version) {
  return v.code === 'CGI' && v.cgiAnnex === null && /^\d/u.test(v.num ?? '')
}

function isLegislative(v: Version) {
  const num = v.num ?? ''
  return v.code === 'CGI' ? !isRegulatory(v) && /^\d/u.test(num) : LEGISLATIVE.test(num)
}

function uniqueLineageAt(ctx: SweepContext, textId: string, num: string, date: string) {
  const normalized = normalizeNum(num)
  const lineages = lineagesWithNum(ctx, textId, normalized).filter((lineage) =>
    lineage.versions.some((v) => v.num && normalizeNum(v.num) === normalized && isInForce(v, date)),
  )
  return lineages.length === 1 ? lineages[0] : undefined
}

/** Examine les versions disponibles à la date du candidat, avant tout filtre de code ou de rejeu. */
function regulatoryScanAt(ctx: SweepContext, regulatory: Version[], date: string) {
  const byText = new Map(
    ctx.codes.map((code) => [
      code.textId,
      {
        code: code.code,
        date: code.asOf,
        articles_reglementaires: 0,
        versions_non_examinees: 0,
      },
    ]),
  )
  const cited = new Set<string>()
  for (const article of regulatory) {
    if (!isInForce(article, date)) continue
    const coverage = byText.get(article.textId)
    if (!coverage) continue
    if (!article.inForce || hasUnknownCgiPlacement(article)) {
      coverage.versions_non_examinees++
      continue
    }
    for (const link of ctx.citations.get(article.id) ?? []) {
      const byId = link.targetId ? ctx.lineageOf.get(link.targetId) : undefined
      const lineage =
        byId ??
        (link.targetCid && link.targetNum
          ? uniqueLineageAt(ctx, link.targetCid, link.targetNum, date)
          : undefined)
      if (lineage) cited.add(lineage.id)
    }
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
  const partial = coverage.some((code) => code.date !== date || code.versions_non_examinees > 0)
  return { cited, coverage, partial }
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
    const occurrences: Array<ReturnType<typeof excerptAround> & { paragraph: number; explicit: boolean }> = []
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
        const explicit = re !== GENERAL && !historical && !optional
        occurrences.push({ ...excerptAround(p, start, end), paragraph: index + 1, explicit })
      }
    }
    return occurrences.sort((a, b) => a.start - b.start)
  })
}

function scan(ctx: SweepContext, options: ScanOptions = {}): ScanResult {
  const candidates: Candidate[] = []
  const incomplete = new Set<string>()
  const regulatory = [...ctx.versions.values()].filter((v) => isRegulatory(v) || hasUnknownCgiPlacement(v))
  const dates = new Map(ctx.codes.map((code) => [code.textId, code.asOf]))
  const byDate = new Map(
    [...new Set(dates.values())].map((date) => [date, regulatoryScanAt(ctx, regulatory, date)]),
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
    if (!isLegislative(source)) continue
    articles++
    if (!source.contentText) incomplete.add(source.id)
    const occurrences = delegations(source)
    const first = occurrences.find((o) => o.explicit) ?? occurrences[0]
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
    const signal = first.explicit && !partial ? 'moyen' : 'faible'
    signals[signal]++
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
        ' mentionne une mesure à prendre par décret ou arrêté et aucun renvoi réglementaire vers cet article n’a été retrouvé dans les codes balayés.',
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
        regulatory_references_found: 0,
        reading: [
          'Formule de délégation lue dans un article législatif. Recherche inverse dans les textes et liens CITATION LEGI des articles réglementaires R., D., A. et des annexes du CGI présentes.',
          'La projection couvre des codes. Le texte d’application peut exister hors des codes ingérés ou être en cours. L’indice est plafonné à moyen.',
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
        ctx.codes.map(({ code, asOf }) => [
          code,
          byDate.get(asOf)?.coverage.find((c) => c.code === code)?.articles_reglementaires ?? 0,
        ]),
      ),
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
  describe: 'Délégations législatives sans renvoi réglementaire retrouvé dans les codes ingérés.',
  scan,
}
