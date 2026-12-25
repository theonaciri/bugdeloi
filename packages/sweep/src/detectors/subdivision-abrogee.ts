import { localiser } from '../../../noyau/src/subdivision.ts'
import { hintsAround, legalUnit, versionRef } from '../certificate.ts'
import { excerptAround, paragraphsOutsideQuotes, paragraphsWithQuoteState } from '../text.ts'
import type { Candidate, Detector, ScanOptions, ScanResult, SweepContext } from '../types.ts'
import { isConcordanceTable } from './ref-morte-texte.ts'
import { explicitReferencesIn } from './renvoi-subdivision.ts'

const NAME = 'subdivision-abrogee'
const VERSION = '1.0.0'
const TEMPORAL =
  /transitoire|en vigueur (?:au|à)|antérieurement|entre le [^.;]{1,50} et le [^.;]{1,30}\d{4}|(?:avant|jusqu'au) (?:le )?\d/iu
const MARKER = /^((?:[IVX]+(?:\. ?-?| -)|\d+°|[a-z]\)) ?)\(abrogée?s?\) ?[.;,]?$/iu

// Le noyau refuse aussi « sans objet » et les phrases courtes contenant « abrogé ».
// Il ne rend pas les lignes en cas de refus. Relire le même chemin avec les seules
// mentions explicites numérotées pour retrouver la ligne, sans changer les titres.
function passage(cited: string, lines: string[]) {
  // Un titre cité peut ouvrir ou fermer un bloc dont la dernière ligne est hors citation.
  if (paragraphsOutsideQuotes(lines).includes(null)) return null
  const ref = `prévu ${cited}`
  const result = localiser(ref, lines)
  if (result.ok || result.raison !== 'subdivision abrogée') return null
  const numbered = lines.map((line, i) => line.replace(MARKER, `$1Repère ${i}.`))
  const located = localiser(ref, numbered)
  if (!located.ok || located.lignes.length !== 1) return null
  const line = located.lignes[0] ?? ''
  const index = Number(/Repère (\d+)\.$/.exec(line)?.[1])
  if (numbered[index] !== line || lines[index] === line) return null
  const text = lines[index]
  return text ? { paragraph: index + 1, text } : null
}

export function scan(ctx: SweepContext, options: ScanOptions = {}): ScanResult {
  const dates = new Map(ctx.codes.map((c) => [c.textId, c.asOf]))
  const candidates = new Map<string, Candidate>()
  const incomplete = new Set<string>()
  let articles = 0
  for (const source of ctx.inForce) {
    if (options.only && !options.only.has(source.id)) continue
    if (options.codes && !options.codes.has(source.code)) continue
    articles++
    if (!source.paragraphs.length) {
      incomplete.add(source.id)
      continue
    }
    if (!source.contentText.includes("l'article") || isConcordanceTable(source.paragraphs)) continue
    const date = dates.get(source.textId) ?? ''
    for (const [index, { text, isQuoted }] of paragraphsWithQuoteState(
      source.sentenceParagraphs ?? source.paragraphsWithBreaks ?? source.paragraphs,
    ).entries()) {
      if (!text.includes("l'article")) continue
      const { references } = explicitReferencesIn(ctx, source, text, isQuoted, date, dates, incomplete)
      for (const { start, end, target, path } of references) {
        if (!target.paragraphs.length) {
          incomplete.add(source.id)
          continue
        }
        if (source.id === target.id || !/abrogé/i.test(target.contentText)) continue
        const citation = excerptAround(text, start, end)
        const removed = passage(citation.cited, target.paragraphs)
        if (
          !removed ||
          !source.contentText.includes(citation.cited) ||
          hintsAround(source.contentText, 0, source.contentText.length).length ||
          TEMPORAL.test(source.contentText)
        )
          continue
        const key = `${source.id}|${target.id}`
        if (candidates.has(key)) continue
        candidates.set(key, {
          type: 'REF_MORTE',
          subtype: 'subdivision_abrogee',
          sourceId: source.id,
          fingerprintParts: [source.id, target.id],
          legalUnits: [legalUnit(source), legalUnit(target)],
          claim: `Au ${date}, l’article ${source.num} du ${source.code} contient le renvoi « ${citation.cited} ». L’article ${target.num} du ${target.code} indique « ${removed.text} ».`,
          proof: {
            method: `${NAME}@${VERSION}`,
            projection_date: date,
            source: { ...versionRef(source), text_sha256: source.textSha256 },
            target: { ...versionRef(target), text_sha256: target.textSha256 },
            citation: { paragraph: index + 1, ...citation },
            subdivision_cited: path,
            passage: removed,
          },
        })
      }
    }
  }
  return {
    candidates: [...candidates.values()],
    stats: { articles_controles: articles },
    incomplete: [...incomplete],
  }
}
export const detector: Detector = {
  name: NAME,
  version: VERSION,
  family: NAME,
  types: ['REF_MORTE'],
  describe: 'Renvois à une subdivision portant la mention « Abrogé » dans un article en vigueur.',
  scan,
}
