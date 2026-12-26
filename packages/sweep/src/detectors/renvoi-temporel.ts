/** Renvois ordinaux dont le passage littéral a changé de rang depuis la version citante.
 *
 * C'est un constat de structure/version, jamais une décision de changer le renvoi. Le contrôle ne
 * rapproche pas deux textes différents, ni deux occurrences identiques ambiguës. Les historiques
 * sont chargés seulement pour les références qui peuvent donner un contrôle temporel.
 */
import { isInForce, NEVER_IN_FORCE_ETATS, normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import { legalArticle, legalLink, legiState } from '@bugdeloi/db'
import { and, eq, inArray, or, sql } from 'drizzle-orm'
import { canonicalJson, hashOf, hintsAround, legalUnit, versionRef } from '../certificate.ts'
import { normalizeNum } from '../citations.ts'
import { dbOf } from '../context.ts'
import { ordinalReferencesIn } from '../ordinal-refs.ts'
import { lineagesWithNum } from '../resolve.ts'
import {
  excerptAround,
  paragraphsOf,
  paragraphsOutsideQuotes,
  paragraphsWithQuoteState,
  sentenceParagraphsOf,
} from '../text.ts'
import type { Candidate, Detector, ScanOptions, ScanResult, SweepContext, Version } from '../types.ts'
import { isConcordanceTable, targetTextId } from './ref-morte-texte.ts'

export const NAME = 'renvoi-temporel'
export const VERSION = '1.1.0'
const NEVER = new Set<string>(NEVER_IN_FORCE_ETATS)
const TEMPORAL =
  /rétroacti|transitoire|antérieurement|en vigueur (?:avant|au \d|à la date)|(?:avant|jusqu'au) (?:le )?\d/iu
const PROVENANCE = ['CREATION', 'MODIFICATION', 'CODIFICATION', 'RECTIFICATION', 'CREE', 'MODIFIE'] as const

export interface Provenance {
  typeLien: string
  sens: string
  targetId: string | null
  targetNum: string | null
  targetTextNum: string | null
  targetDate: string | null
  label: string | null
}
export interface HistoricalText {
  contentText: string
  contentHtml: string
  notaHtml: string | null
  provenance: Provenance[]
}

interface Plan {
  source: Version
  sourceParagraph: number
  citation: ReturnType<typeof excerptAround>
  targetLineageId: string
  versions: Version[]
  ranks: number[]
  projectionDate: string
  citationsLEGI: string[]
}
export interface PlanResult {
  plans: Plan[]
  incomplete: Set<string>
  articles: number
  references: number
}
export interface Prepared {
  plan: PlanResult
  texts: Map<string, HistoricalText>
}

const versionEligible = (v: Version) => !NEVER.has(v.etat ?? '')
// Une version connue mais non datée pourrait recouvrir n’importe quelle partie de l’intervalle.
// Sans bornes exploitables, on ne peut pas prouver qu’elle est hors de la chaîne examinée.
const datedVersions = (versions: readonly Version[]) =>
  versions.every((v) => !versionEligible(v) || (v.dateDebut && v.dateFin && v.dateFin > v.dateDebut))
const sameNum = (v: Version, num: string) => v.num !== null && normalizeNum(v.num) === num
const allKnown = (ctx: SweepContext, versions: readonly Version[]) =>
  versions.every((v) => v.versionIds.length > 0 && v.versionIds.every((id) => ctx.versions.has(id)))
const hasTemporal = (text: string) => TEMPORAL.test(text) || hintsAround(text, 0, text.length).length > 0

/** Résolution à deux dates, sans substitution entre lignées. Les dates de version LEGI sont les
 * bornes de la comparaison, pas une interprétation de la volonté du législateur. */
function historyAt(ctx: SweepContext, textId: string, num: string, from: string, asOf: string) {
  // Un homonyme n'est écarté que si toute son histoire est connue et déjà close.
  const lineages = lineagesWithNum(ctx, textId, num).filter(
    ({ versions }) =>
      !allKnown(ctx, versions) ||
      !versions.every((v) => v.dateDebut && v.dateFin && v.dateDebut < v.dateFin && v.dateFin <= from),
  )
  if (lineages.length !== 1) return null
  const [lineage] = lineages
  if (
    !lineage ||
    !allKnown(ctx, lineage.versions) ||
    !datedVersions(lineage.versions) ||
    lineage.versions.some((v) => v.textId !== textId)
  )
    return null
  const atSource = lineage.versions.filter((v) => sameNum(v, num) && isInForce(v, from))
  const atProjection = lineage.versions.filter((v) => sameNum(v, num) && isInForce(v, asOf))
  if (atSource.length !== 1 || atProjection.length !== 1 || !atProjection[0]?.inForce) return null
  const first = atSource[0]
  const last = atProjection[0]
  if (!first || !last || !first.dateDebut || !last.dateDebut) return null
  const versions = lineage.versions.filter(
    (v) =>
      versionEligible(v) && v.dateDebut !== null && v.dateDebut >= first.dateDebut! && v.dateDebut <= asOf,
  )
  if (
    versions[0]?.id !== first.id ||
    versions.at(-1)?.id !== last.id ||
    versions.some((v) => !sameNum(v, num) || !v.dateDebut || !v.dateFin || v.dateFin <= v.dateDebut)
  )
    return null
  // Chaque transition est contiguë, sans trou ni chevauchement ; une version intermédiaire
  // non renseignée ou une liaison VERSIONS qui manque n'est jamais sautée.
  for (let i = 1; i < versions.length; i++) {
    if (versions[i - 1]?.dateFin !== versions[i]?.dateDebut) return null
  }
  return { lineage, versions }
}

// VERSIONS peut réunir sous un numéro un article abrogé puis un nouvel article après une lacune.
function premiereDepuisAbrogation(versions: Version[], source: Version, start: string, date: string) {
  const autres = versions.filter(
    (v) => v.id !== source.id && versionEligible(v) && v.dateDebut && v.dateDebut <= date,
  )
  return (
    !autres.length ||
    (autres.at(-1)?.etat === 'ABROGE' && autres.every((v) => v.dateFin && v.dateFin < start))
  )
}

/** Relevé pur des sources et des seules lignées utiles à la comparaison. */
export function planReferences(ctx: SweepContext, options: ScanOptions = {}): PlanResult {
  const incomplete = new Set<string>()
  const plans: Plan[] = []
  const dates = new Map(ctx.codes.map((c) => [c.textId, c.asOf]))
  let articles = 0
  let references = 0
  for (const source of ctx.inForce) {
    if (options.only && !options.only.has(source.id)) continue
    if (options.codes && !options.codes.has(source.code)) continue
    articles++
    if (!source.paragraphs.length || !source.contentText) {
      incomplete.add(source.id)
      continue
    }
    if (!/\balinéas?\b/iu.test(source.contentText) || isConcordanceTable(source.paragraphs)) continue
    for (const [index, { text, isQuoted }] of paragraphsWithQuoteState(
      source.sentenceParagraphs ?? source.paragraphsWithBreaks ?? source.paragraphs,
    ).entries()) {
      if (!/\balinéas?\b/iu.test(text)) continue
      const read = ordinalReferencesIn(text, isQuoted)
      if (read.incomplete) incomplete.add(source.id)
      for (const ref of read.references) {
        references += ref.ranks.length
        const date = dates.get(source.textId)
        const textId = targetTextId(ctx, source, ref.citation)
        const start = source.dateDebut
        const citation = excerptAround(text, ref.start, ref.end)
        if (
          !date ||
          !start ||
          !textId ||
          dates.get(textId) !== date ||
          !source.contentText.includes(citation.cited)
        ) {
          incomplete.add(source.id)
          continue
        }
        const target = historyAt(ctx, textId, ref.citation.num, start, date)
        if (!target) {
          incomplete.add(source.id)
          continue
        }
        // Un lien LEGI connu vers une autre identité est un doute, jamais une règle de substitution.
        const links = (ctx.citations.get(source.id) ?? []).filter(
          (l) => l.targetNum !== null && normalizeNum(l.targetNum) === ref.citation.num,
        )
        if (links.some((l) => !l.targetId || ctx.lineageOf.get(l.targetId)?.id !== target.lineage.id)) {
          incomplete.add(source.id)
          continue
        }
        if (target.versions.length < 2 || target.versions[0]?.id === source.id) continue
        const sourceLineage = ctx.lineageOf.get(source.id)
        // Une version citante remaniée peut avoir reconduit le rang en connaissance de cause,
        // ou modifié la portée. On n'en invente pas la date de rédaction originale.
        if (
          !sourceLineage ||
          !allKnown(ctx, sourceLineage.versions) ||
          !datedVersions(sourceLineage.versions) ||
          !premiereDepuisAbrogation(sourceLineage.versions, source, start, date) ||
          hasTemporal(source.contentText)
        ) {
          incomplete.add(source.id)
          continue
        }
        plans.push({
          source,
          sourceParagraph: index + 1,
          citation,
          targetLineageId: target.lineage.id,
          versions: target.versions,
          ranks: ref.ranks,
          projectionDate: date,
          citationsLEGI: [...new Set(links.flatMap((l) => (l.targetId ? [l.targetId] : [])))].sort(),
        })
      }
    }
  }
  return { plans, incomplete, articles, references }
}

const pin = (v: {
  textId: string
  asOf: string
  archive: string
  archiveSha256: string
  rowVersion?: string
}) => [v.textId, v.asOf, v.archive, v.archiveSha256, v.rowVersion ?? null]
const meta = (
  v: Pick<Version, 'id' | 'textId' | 'num' | 'etat' | 'dateDebut' | 'dateFin' | 'versionIds' | 'textSha256'>,
) => [v.id, v.textId, v.num, v.etat, v.dateDebut, v.dateFin, [...v.versionIds].sort(), v.textSha256]

/** Même vue des alinéas que buildContext. L'empreinte du texte normalisé ne suffit pas :
 * fusionner deux balises p peut déplacer le rang de la citation sans changer les mots. */
function sourceParagraphsMatch(source: Version, html: string) {
  const paragraphs = paragraphsOf(html)
  const sentences = /<p\b/i.test(html) && /<br\b/i.test(html) ? sentenceParagraphsOf(html) : undefined
  const breaks = /<br\s+[^\s/>]/i.test(html) ? paragraphsOf(html, true) : undefined
  return (
    canonicalJson(paragraphs) === canonicalJson(source.paragraphs) &&
    canonicalJson(sentences ?? null) === canonicalJson(source.sentenceParagraphs ?? null) &&
    canonicalJson(breaks ?? null) === canonicalJson(source.paragraphsWithBreaks ?? null)
  )
}

/** Le contexte ne stocke que les textes en vigueur. La lecture historique s'effectue en RR,
 * après vérification de chaque état d'ingestion (xmin compris), puis de chaque métadonnée lue.
 * Un changement depuis loadContext fait échouer le relevé : aucun ancien constat n'est retiré.
 * Aucun LLM, aucun chargement de tous les textes anciens.
 */
export async function prepare(ctx: SweepContext, options: ScanOptions = {}): Promise<Prepared> {
  const plan = planReferences(ctx, options)
  const ids = [...new Set(plan.plans.flatMap((p) => [p.source.id, ...p.versions.map((v) => v.id)]))].sort()
  const texts = new Map<string, HistoricalText>()
  const sourceIds = new Set(plan.plans.map((p) => p.source.id))
  if (!ids.length) return { plan, texts }
  const db = dbOf(ctx)
  if (!db) throw new Error(NAME + ' : historique LEGI indisponible hors contexte DB.')
  await db.transaction(
    async (tx) => {
      const [iso] = await tx.execute<{ level: string }>(
        sql`select current_setting('transaction_isolation') as level`,
      )
      if (iso?.level !== 'repeatable read' && iso?.level !== 'serializable')
        throw new Error(NAME + ' : lecture historique exige un instantané REPEATABLE READ.')
      const states = await tx
        .select({
          textId: legiState.textId,
          asOf: legiState.asOf,
          archive: legiState.archive,
          archiveSha256: legiState.archiveSha256,
          rowVersion: sql`${legiState}.xmin::text`.mapWith(String),
        })
        .from(legiState)
      if (
        ctx.codes.some((c) => !c.rowVersion) ||
        canonicalJson(states.map(pin).sort()) !== canonicalJson(ctx.codes.map(pin).sort())
      )
        throw new Error(NAME + ' : état LEGI modifié depuis le chargement du contexte.')
      for (let i = 0; i < ids.length; i += 400) {
        const batch = ids.slice(i, i + 400)
        const rows = await tx
          .select({
            id: legalArticle.id,
            textId: legalArticle.textId,
            num: legalArticle.num,
            etat: legalArticle.etat,
            dateDebut: legalArticle.dateDebut,
            dateFin: legalArticle.dateFin,
            versionIds: legalArticle.versionIds,
            textSha256: legalArticle.textSha256,
            contentText: legalArticle.contentText,
            contentHtml: legalArticle.contentHtml,
            notaHtml: legalArticle.notaHtml,
          })
          .from(legalArticle)
          .where(inArray(legalArticle.id, batch))
        for (const row of rows) {
          const previous = ctx.versions.get(row.id)
          if (!previous || canonicalJson(meta(row)) !== canonicalJson(meta(previous)))
            throw new Error(NAME + ' : version LEGI modifiée depuis le contexte : ' + row.id)
          if (sourceIds.has(row.id) && !sourceParagraphsMatch(previous, row.contentHtml))
            throw new Error(NAME + ' : alinéas de la source modifiés depuis le contexte : ' + row.id)
          texts.set(row.id, {
            contentText: row.contentText,
            contentHtml: row.contentHtml,
            notaHtml: row.notaHtml,
            provenance: [],
          })
        }
        const links = await tx
          .select({
            articleId: legalLink.articleId,
            typeLien: legalLink.typeLien,
            sens: legalLink.sens,
            targetId: legalLink.targetId,
            targetNum: legalLink.targetNum,
            targetTextNum: legalLink.targetTextNum,
            targetDate: legalLink.targetDate,
            label: legalLink.label,
          })
          .from(legalLink)
          .where(
            and(
              inArray(legalLink.articleId, batch),
              or(
                and(eq(legalLink.sens, 'source'), inArray(legalLink.typeLien, [...PROVENANCE])),
                // MODIFIE de sens cible nomme l'acte modificatif de cette version (LEGI).
                and(eq(legalLink.sens, 'cible'), inArray(legalLink.typeLien, ['MODIFIE', 'CREE'])),
              ),
            ),
          )
        for (const { articleId, ...link } of links) texts.get(articleId)?.provenance.push(link)
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
  return { plan, texts }
}

interface Segment {
  rank: number
  text: string
  sha256: string
}
const ABREVIATION = /(?<!\p{L})(?:art|al|chap|tit|sect|p|n|[LRDA]|cf|M|MM|etc)\.$/iu
const RANK_AMBIGUOUS = /^(?:[-–—•*]|o |[IVXLCDM]+\s*[.)-]|\d+\s*[°.)-]|[A-Za-z]\s*[.)-]|§)/u
const INLINE_MARKER = /[;:] *(?:[IVXLCDM]+[.)-]|\d+°|[a-z]\))(?= )/u
const COMPLETE = (line: string) => {
  const nude = line.replace(/[\s"»)\]]+$/, '')
  return /[.;]$/.test(nude) && !ABREVIATION.test(nude)
}

function sautIsole(html: string) {
  const between = html.replace(/^(?:\s|<br\b[^>]*>)+/iu, '').replace(/(?:\s|<br\b[^>]*>)+$/iu, '')
  return (between.match(/(?:<br\b[^>]*>\s*)+/giu) ?? []).some((s) => [...s.matchAll(/<br\b/giu)].length < 2)
}

// Le texte entier reste nécessaire pour contrôler l’unicité, même après le dernier rang utile.
function decouper(v: Version, content: HistoricalText | undefined): Segment[] | null {
  if (
    !content ||
    !content.contentHtml ||
    !content.contentText ||
    sha256Hex(content.contentText) !== v.textSha256
  )
    return null
  const html = content.contentHtml
  if (
    normalizeLegalText(html) !== content.contentText ||
    /<(?:table|tr|td|th|ul|ol|li|blockquote)\b/iu.test(html)
  )
    return null
  if (/<p\b/iu.test(html)) {
    const paragraphs = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/giu)]
    if (paragraphs.some((m) => sautIsole(m[1] ?? ''))) return null
    if (normalizeLegalText(html.replace(/<p\b[^>]*>[\s\S]*?<\/p>/giu, ''))) return null
    const openings = [...html.matchAll(/<p\b[^>]*>/giu)].length
    const closings = [...html.matchAll(/<\/p>/giu)].length
    if (openings !== closings) return null
  } else if (sautIsole(html)) return null
  const segments = paragraphsOf(html, true)
  if (
    !segments.length ||
    normalizeLegalText(segments.join(' ')) !== content.contentText ||
    paragraphsOutsideQuotes(segments).includes(null)
  )
    return null
  return segments.map((text, i) => ({ rank: i + 1, text, sha256: sha256Hex(text) }))
}

const DEBUT_I = /^I\.\s*-\s+(?=\p{Lu})/u
function rangsLisibles(segments: Segment[], fin: number) {
  return segments.slice(0, fin).every(({ text, rank }) => {
    const s = rank === 1 ? text.replace(DEBUT_I, '') : text
    return COMPLETE(s) && !RANK_AMBIGUOUS.test(s) && !INLINE_MARKER.test(s) && !/^[«"]/u.test(s)
  })
}

export function readOrdinalSegments(v: Version, content: HistoricalText | undefined) {
  const xs = decouper(v, content)
  return xs && rangsLisibles(xs, xs.length) ? xs : null
}

const provenanceOf = (t: HistoricalText) =>
  [...t.provenance].sort((a, b) => canonicalJson(a).localeCompare(canonicalJson(b)))
const refWithHash = (v: Version, content: HistoricalText) => ({
  ...versionRef(v),
  text_id: v.textId,
  text_sha256: v.textSha256,
  html_sha256: sha256Hex(content.contentHtml),
  nota_sha256: content.notaHtml ? sha256Hex(content.notaHtml) : null,
  provenance: provenanceOf(content),
})

/** Rejoue la chaîne complète à partir du contenu et de ses empreintes, sans rapprochement flou. */
export function scan(ctx: SweepContext, options: ScanOptions = {}, prepared?: unknown): ScanResult {
  const ready = prepared as Prepared | undefined
  if (!ready || !(ready.texts instanceof Map)) throw new Error(NAME + ' : historique non chargé.')
  const { plan, texts } = ready
  const incomplete = new Set(plan.incomplete)
  const candidates = new Map<string, Candidate>()
  const segments = new Map<string, Segment[] | null>()
  const counts = { stables: 0, deplacements: 0, abstentions: 0 }
  const readSegments = (v: Version) => {
    if (!segments.has(v.id)) segments.set(v.id, decouper(v, texts.get(v.id)))
    return segments.get(v.id) ?? null
  }
  for (const p of plan.plans) {
    const source = texts.get(p.source.id)
    if (
      !source ||
      source.contentText !== p.source.contentText ||
      sha256Hex(source.contentText) !== p.source.textSha256 ||
      normalizeLegalText(source.contentHtml) !== source.contentText ||
      !sourceParagraphsMatch(p.source, source.contentHtml) ||
      hasTemporal(normalizeLegalText(source.notaHtml ?? ''))
    ) {
      incomplete.add(p.source.id)
      counts.abstentions += p.ranks.length
      continue
    }
    const versions = p.versions.map((v) => ({
      v,
      content: texts.get(v.id),
      segments: readSegments(v),
    }))
    if (
      versions.some(
        (v) => !v.content || !v.segments || TEMPORAL.test(normalizeLegalText(v.content.notaHtml ?? '')),
      )
    ) {
      incomplete.add(p.source.id)
      counts.abstentions += p.ranks.length
      continue
    }
    const first = versions[0]
    const last = versions.at(-1)
    if (!first?.segments || !first.content || !last?.segments || !last.content) continue
    for (const rank of p.ranks) {
      const anchor = first.segments[rank - 1]
      const literal = last.segments[rank - 1]
      const positions = anchor
        ? versions.map(({ segments: xs }) => xs?.filter((s) => s.text === anchor.text) ?? [])
        : []
      if (
        !anchor ||
        !literal ||
        positions.length !== versions.length ||
        positions.some(
          (ps, i) => ps.length !== 1 || !rangsLisibles(versions[i]!.segments!, Math.max(rank, ps[0]!.rank)),
        )
      ) {
        incomplete.add(p.source.id)
        counts.abstentions++
        continue
      }
      const moved = positions.at(-1)?.[0]
      if (!moved) continue
      if (moved.rank === rank) {
        counts.stables++
        continue
      }
      // La même suite de mots est unique à chaque date. Mais une autre suite occupe le rang
      // littéralement cité aujourd'hui. Ce constat ne tranche pas entre renvoi statique/dynamique.
      if (literal.text === anchor.text) {
        incomplete.add(p.source.id)
        counts.abstentions++
        continue
      }
      const parts = [p.source.id, p.targetLineageId, String(rank), anchor.sha256]
      const key = JSON.stringify(parts)
      if (candidates.has(key)) continue
      counts.deplacements++
      candidates.set(key, {
        type: 'NUMEROTATION',
        subtype: 'subdivision_deplacee',
        fingerprintParts: parts,
        sourceId: p.source.id,
        signal: 'moyen',
        legalUnits: [legalUnit(p.source), ...p.versions.map(legalUnit)],
        claim:
          'Au ' +
          p.projectionDate +
          ', l’article ' +
          p.source.num +
          ' du ' +
          p.source.code +
          ' cite le rang ' +
          rank +
          ' de l’article ' +
          last.v.num +
          ' du ' +
          last.v.code +
          '. Le passage situé à ce rang lors de l’entrée en vigueur de la version citante se retrouve, à texte identique et unique, au rang ' +
          moved.rank +
          ' ; un autre passage occupe désormais le rang littéralement cité.',
        proof: {
          method: NAME + '@' + VERSION,
          projection_date: p.projectionDate,
          source: refWithHash(p.source, source),
          target_initial: refWithHash(first.v, first.content),
          target: refWithHash(last.v, last.content),
          target_lineage_id: p.targetLineageId,
          citation: { paragraph: p.sourceParagraph, ...p.citation },
          source_citation_links: p.citationsLEGI,
          rank_cited: rank,
          rank_observed: moved.rank,
          ordinal_anchor: anchor,
          current_ordinal: literal,
          history: versions.map(({ v, content, segments: xs }, i) => ({
            ...refWithHash(v, content!),
            paragraph_count: xs?.length,
            paragraphs_sha256: hashOf(xs),
            ordinal: positions[i]?.[0],
          })),
          reading:
            'Rang absolu de l’alinéa dans l’article, sans recommencer le compte aux divisions I, II, etc., versions LEGI contiguës, identité textuelle exacte et unique à chaque étape, sans décision sur la portée juridique. Ni correction automatique, ni certitude sur le caractère statique ou dynamique du renvoi. Les actes modificatifs LEGI et dispositions transitoires externes restent à confronter.',
        },
      })
    }
  }
  return {
    candidates: [...candidates.values()],
    incomplete: [...incomplete],
    stats: {
      articles_controles: plan.articles,
      references_ordinales: plan.references,
      articles_incomplets: incomplete.size,
      histoires_chargees: texts.size,
      ...counts,
    },
  }
}

export const detector: Detector = {
  name: NAME,
  version: VERSION,
  family: NAME,
  types: ['NUMEROTATION'],
  describe: 'Renvois ordinaux dont le passage exact et unique a changé de rang entre versions contiguës.',
  onDemand: true,
  prepare,
  scan,
}
