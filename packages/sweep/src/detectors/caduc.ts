import type { FindingSignal } from '@bugdeloi/core/findings'
import { legifranceArticleUrl } from '@bugdeloi/core/legi'
import { legalUnit, versionRef } from '../certificate.ts'
import { extractCitations } from '../citations.ts'
import { excerptAround } from '../text.ts'
import type { Candidate, Detector, ScanOptions, ScanResult, SweepContext, Version } from '../types.ts'

export const NAME = 'caduc'
export const VERSION = '1.0.0'

const MONTHS = [
  'janvier',
  'f[ée]vrier',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'ao[ûu]t',
  'septembre',
  'octobre',
  'novembre',
  'd[ée]cembre',
]
const YEAR = '[1-9]\\d{3}'
const DATE = `(?<day>1er|\\d{1,2}) (?<month>${MONTHS.join('|')}) (?<year>${YEAR})`
const END = '(?![\\p{L}\\p{N}])'
const EXPIRIES = new RegExp(
  `(?<![\\p{L}])(?:(?:jusqu'(?:au|à(?: la date du)?)|(?<before>avant le)) ${DATE}|(?:jusqu'en|jusqu'à l'imposition des revenus de|au titre des ann[ée]es ${YEAR} [àa]) (?<lastYear>${YEAR}))${END}`,
  'gu',
)
const OPEN_ENDED = new RegExp(`(?<![\\p{L}])(?:[àa] compter du|[àa] partir du|depuis le) ${DATE}${END}`, 'gu')
const YEARS = new RegExp(`(?<!\\d)${YEAR}(?!\\d)`, 'g')

const FRANCS =
  /(?<![\p{L}\p{N}-])(?:\d+(?:[ .]\d{3})*(?:[,.]\d+)? +(?<symbol>f)(?![\p{L}\p{N}-])|francs?(?![\p{L}\p{N}-]| de port))/gu
const ADJECTIVE = /(?:^|[^\p{L}])(?:jours?|d[ée]lais?|mois|entrep[ôo]ts?|ports?) $/u
// « article 223 F » : le mot entier introduit un renvoi, pas un montant (le texte est en minuscules).
const WORD_CITATION = /(?:^|[^\p{L}])articles? (?:[lrda]\.? ?)?$/u
// Un numéro d'article n'a pas de séparateur de milliers : « article 100 000 F » reste un montant.
const ARTICLE_NUMBER = /^\d+ +f$/u
const ABBREVIATED_CITATION = /\bart\. ?(?:[lrda]\. ?)?(?:\d+(?:-\d+)*(?: [a-z]+)* à )?$/u
const EUROS = /€|(?<!\p{L})euros?(?!\p{L})/u
const TRANSITIONAL =
  /(?:\ben vigueur[, ]+|\b(?:plans?|comptes?) d'[ée]pargne(?:[- ]logement)?(?: (?:mentionn[ée]s?|vis[ée]s?) [^;]{1,100})? ouverts? |\bemprunts? contract[ée]s? |\bavances? remboursables? [ée]mises? |\bprimes? vers[ée]es? )$/u
const MONTH_PATTERNS = MONTHS.map((month) => new RegExp(`^${month}$`, 'u'))

type Subtype = 'periode_echue' | 'montant_en_francs'

interface Match {
  paragraph: number
  expression: string
  excerpt: string
}

interface Expiry extends Match {
  expiry: string
  before: boolean
  transitional_context: boolean
}

function dateOf(groups: Record<string, string | undefined>): string | undefined {
  // Une année seule est échue une fois l'année civile terminée.
  if (groups.lastYear) return `${groups.lastYear}-12-31`
  if (!groups.year || !groups.month || !groups.day) return undefined

  const month = MONTH_PATTERNS.findIndex((pattern) => pattern.test(groups.month ?? '')) + 1
  const day = groups.day.replace('er', '').padStart(2, '0')
  const date = `${groups.year}-${String(month).padStart(2, '0')}-${day}`
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date)) return date
}

const READINGS: Record<Subtype, string> = {
  periode_echue:
    'Une borne antérieure à la projection est relevée dans le texte. Une année seule est comparée au 31 décembre. Indice faible si toutes les bornes relevées sont introduites par « avant le ». Sinon, indice moyen si le texte contient une année au moins égale à celle de la projection ou une date de début au moins égale à la dernière borne hors « avant le ». L’indice est aussi moyen si les autres bornes datent uniquement une rédaction, l’ouverture d’un produit d’épargne, un emprunt, une avance ou le versement d’une prime. Indice fort dans les autres cas.',
  montant_en_francs:
    'Le texte mentionne « franc », « francs » ou le symbole F après un nombre. Les emplois adjectivaux reconnus et les renvois à des articles sont écartés. Indice moyen pour une mention en francs et faible si le texte mentionne aussi des euros.',
}

export function scan(ctx: SweepContext, options: ScanOptions = {}): ScanResult {
  const candidates: Candidate[] = []
  const bySubtype = { periode_echue: 0, montant_en_francs: 0 }
  const bySignal = { fort: new Set<string>(), moyen: new Set<string>(), faible: new Set<string>() }
  const periods = { fort: 0, moyen: 0, faible: 0 }
  const francs = { fort: 0, moyen: 0, faible: 0 }
  const asOfByText = new Map(ctx.codes.map((code) => [code.textId, code.asOf]))
  let checked = 0

  for (const source of ctx.inForce) {
    if (options.only && !options.only.has(source.id)) continue
    if (options.codes && !options.codes.has(source.code)) continue
    checked++
    const asOf = asOfByText.get(source.textId)
    if (!asOf) continue

    // Chaque segment normalisé est suivi d'une espace dans contentText.
    let offset = 0
    const paragraphStarts = source.paragraphs.map((paragraph) => {
      const start = offset
      offset += paragraph.length + 1
      return start
    })
    const original = source.contentText
    // « İ » devient deux caractères en minuscules. Garder les offsets du texte d'origine.
    const lower = original.toLowerCase()
    const text = lower.length === original.length ? lower : original.replaceAll('İ', 'i').toLowerCase()
    const locate = (match: RegExpExecArray): Match => {
      const start = match.index
      const end = start + match[0].length
      const next = paragraphStarts.findIndex((offset) => offset > start)
      return {
        paragraph: next === -1 ? paragraphStarts.length || 1 : next,
        expression: original.slice(start, end),
        excerpt: excerptAround(original, start, end, 30).text,
      }
    }

    const year = Number(asOf.slice(0, 4))
    const laterYears = [...new Set(Array.from(text.matchAll(YEARS), ([value]) => Number(value)))]
      .filter((value) => value >= year)
      .sort((a, b) => a - b)
    const add = (subtype: Subtype, signal: FindingSignal, matches: Match[], latest?: Expiry) => {
      bySubtype[subtype]++
      bySignal[signal].add(source.id)
      const counts = subtype === 'periode_echue' ? periods : francs
      counts[signal]++
      candidates.push(buildCandidate(source, subtype, signal, asOf, matches, laterYears, latest))
    }

    const expiries: Expiry[] = []
    let latest: Expiry | undefined
    let latestMain: Expiry | undefined
    for (const match of text.matchAll(EXPIRIES)) {
      const expiry = dateOf(match.groups ?? {})
      if (!expiry || expiry >= asOf) continue
      const entry = {
        ...locate(match),
        expiry,
        before: match.groups?.before !== undefined,
        transitional_context: TRANSITIONAL.test(text.slice(Math.max(0, match.index - 145), match.index)),
      }
      expiries.push(entry)
      if (!latest || expiry > latest.expiry) latest = entry
      if (!entry.before && (!latestMain || expiry > latestMain.expiry)) latestMain = entry
    }
    if (latest) {
      let signal: FindingSignal = 'faible'
      if (latestMain) {
        const bound = latestMain.expiry
        const hasOpenEnd = [...text.matchAll(OPEN_ENDED)].some((m) => (dateOf(m.groups ?? {}) ?? '') >= bound)
        const transitional = expiries.every((entry) => entry.before || entry.transitional_context)
        signal = laterYears.length > 0 || hasOpenEnd || transitional ? 'moyen' : 'fort'
      }
      add('periode_echue', signal, expiries, latest)
    }

    const mentions = [...text.matchAll(FRANCS)]
    const citations = mentions.some((match) => match.groups?.symbol)
      ? extractCitations(original.replace(/(?<![\p{L}])articles?(?![\p{L}])/giu, (mot) => mot.toLowerCase()))
      : []
    const currency = mentions
      .filter((match) => {
        const prefix = text.slice(Math.max(0, match.index - 80), match.index)
        if (!match.groups?.symbol) return !ADJECTIVE.test(prefix)
        return (
          !ABBREVIATED_CITATION.test(prefix) &&
          !(WORD_CITATION.test(prefix) && ARTICLE_NUMBER.test(match[0])) &&
          !citations.some(({ start, end }) => start <= match.index && end >= match.index + match[0].length)
        )
      })
      .map(locate)
    if (currency.length > 0) add('montant_en_francs', EUROS.test(text) ? 'faible' : 'moyen', currency)
  }

  return {
    candidates,
    stats: {
      articles_controles: checked,
      articles_par_sous_type: bySubtype,
      articles_par_signal: {
        fort: bySignal.fort.size,
        moyen: bySignal.moyen.size,
        faible: bySignal.faible.size,
      },
      periode_echue_par_signal: periods,
      montant_en_francs_par_signal: francs,
    },
  }
}

function buildCandidate(
  source: Version,
  subtype: Subtype,
  signal: FindingSignal,
  asOf: string,
  matches: Match[],
  laterYears: number[],
  latest?: Expiry,
): Candidate {
  const example = latest ?? matches[0]
  if (!example) throw new Error('Un constat CADUC doit citer une expression.')
  const statement = latest
    ? `mentionne une borne antérieure à cette date, le ${latest.expiry} (« ${example.expression} », alinéa ${example.paragraph})`
    : `mentionne le franc comme unité monétaire (« ${example.excerpt} », alinéa ${example.paragraph})`
  return {
    type: 'CADUC',
    subtype,
    signal,
    fingerprintParts: [NAME, source.id, subtype],
    claim: `Au ${asOf}, l'article ${source.num ?? '(sans numéro)'} du ${source.code} (${source.id}), en vigueur, ${statement}.`,
    legalUnits: [legalUnit(source)],
    sourceId: source.id,
    proof: {
      method: `${NAME}@${VERSION}`,
      reading: READINGS[subtype],
      projection_date: asOf,
      source: { ...versionRef(source), text_sha256: source.textSha256 },
      matches,
      latest_expiry: latest?.expiry ?? null,
      later_years: laterYears,
      urls: { source: legifranceArticleUrl(source.id) },
    },
  }
}

export const detector: Detector = {
  name: NAME,
  version: VERSION,
  family: NAME,
  types: ['CADUC'],
  describe: 'Bornes échues et montants en francs dans le texte des articles en vigueur.',
  scan,
}
