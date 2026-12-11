/**
 * `prorogation-tardive` — CADUC, sous-type `prorogation_tardive`.
 *
 * Dans l'historique d'un article encore en vigueur, une version remplace « jusqu'au <D1> » par
 * « jusqu'au <D2> » (D2 > D1) alors qu'elle débute après le lendemain de D1. Une version qui débute le
 * lendemain de D1 ne laisse aucun jour sans échéance : elle est comptée à part, jamais signalée.
 *
 * Précision avant rappel : les deux échéances sont rapprochées seulement si les mots qui les précèdent
 * sont identiques d'une version à l'autre.
 */
import { legifranceArticleUrl, NEVER_IN_FORCE_ETATS, normalizeLegalText } from '@bugdeloi/core/legi'
import { legalArticle } from '@bugdeloi/db'
import { inArray } from 'drizzle-orm'
import { legalUnit, versionRef } from '../certificate.ts'
import { dbOf } from '../context.ts'
import {
  addDays,
  DATE,
  type Deadline,
  dateOf,
  daysBetween,
  deadlinesIn,
  END,
  lowerKeepingOffsets,
} from '../dates.ts'
import { excerptAround } from '../text.ts'
import type {
  Candidate,
  Detector,
  Lineage,
  ScanOptions,
  ScanResult,
  SweepContext,
  Version,
} from '../types.ts'

export const NAME = 'prorogation-tardive'
export const VERSION = '1.0.0'

const CONTEXT_WORDS = 6

export interface HistoryContent {
  contentText: string
  /** Nota de la version, normalisé ; `null` si la base n'en a pas. */
  nota: string | null
}

const RETROACTIVE = /r[ée]troacti/u
const FROM = new RegExp(`(?:[àa] compter du|[àa] partir du) ${DATE}${END}`, 'gu')

/** Indice d'application rétroactive dans le texte ou le nota de la nouvelle version, ou `null`. */
function retroactivity(next: HistoryContent, start: string, expiry: string): string | null {
  const nota = next.nota ? lowerKeepingOffsets(next.nota) : ''
  const text = lowerKeepingOffsets(next.contentText)
  if (RETROACTIVE.test(nota) || RETROACTIVE.test(text)) return 'mention de rétroactivité'
  // Un nota ou un texte qui fait remonter l'application au lendemain de l'ancienne échéance, ou avant.
  for (const [source, content] of [
    ['nota', nota],
    ['texte', text],
  ] as const) {
    for (const match of content.matchAll(FROM)) {
      const from = dateOf(match.groups ?? {})
      if (from && from < start && from <= addDays(expiry, 1))
        return `${source} : application à compter du ${from}`
    }
  }
  return null
}

const wordsBefore = (text: string, deadline: Deadline) =>
  lowerKeepingOffsets(text.slice(0, deadline.start))
    .split(/\s+/)
    .filter(Boolean)
    .slice(-CONTEXT_WORDS)
    .join(' ')

interface Extension {
  from: Deadline
  to: Deadline
}

/** Échéances repoussées entre deux textes, rapprochées par les mots qui les précèdent. */
export function extensionsBetween(previous: string, next: string): Extension[] {
  const read = (text: string) => deadlinesIn(text).map((d) => ({ d, context: wordsBefore(text, d) }))
  const before = read(previous)
  const after = read(next)
  const out = new Map<string, Extension>()
  for (const old of before) {
    const same = after.filter((a) => a.context === old.context)
    // L'ancienne date figure toujours au même endroit : elle n'a pas été remplacée.
    if (same.some((a) => a.d.date === old.d.date)) continue
    for (const a of same) {
      if (a.d.date <= old.d.date) continue
      if (before.some((b) => b.context === old.context && b.d.date === a.d.date)) continue
      out.set(`${old.d.date}|${a.d.date}`, { from: old.d, to: a.d })
    }
  }
  return [...out.values()]
}

/** Versions entrées en vigueur à la date de projection, de la plus ancienne à la plus récente. */
const history = (lineage: Lineage, asOf: string) =>
  lineage.versions.filter(
    (v): v is Version & { dateDebut: string } =>
      v.dateDebut !== null &&
      v.dateDebut <= asOf &&
      !(NEVER_IN_FORCE_ETATS as readonly string[]).includes(v.etat ?? ''),
  )

/** Lignées lues : au moins une version en vigueur et une version antérieure. */
function targets(ctx: SweepContext, options: ScanOptions) {
  const asOfByText = new Map(ctx.codes.map((c) => [c.textId, c.asOf]))
  return ctx.lineages.flatMap((lineage) => {
    const source = lineage.inForce[0]
    const asOf = asOfByText.get(lineage.textId)
    if (!source || !asOf) return []
    if (options.only && !options.only.has(source.id)) return []
    if (options.codes && !options.codes.has(source.code)) return []
    const versions = history(lineage, asOf)
    return versions.length > 1 ? [{ lineage, source, asOf, versions }] : []
  })
}

/** Charge le texte et le nota des anciennes versions, absents du contexte commun. */
export async function prepare(ctx: SweepContext, options: ScanOptions = {}) {
  const db = dbOf(ctx)
  if (!db) throw new Error(`${NAME} lit l'historique des versions : contexte chargé depuis la base requis.`)
  const ids = targets(ctx, options).flatMap((t) => t.versions.map((v) => v.id))
  const contents = new Map<string, HistoryContent>()
  for (let i = 0; i < ids.length; i += 1000) {
    const rows = await db
      .select({
        id: legalArticle.id,
        contentText: legalArticle.contentText,
        notaHtml: legalArticle.notaHtml,
      })
      .from(legalArticle)
      .where(inArray(legalArticle.id, ids.slice(i, i + 1000)))
    for (const row of rows)
      contents.set(row.id, {
        contentText: row.contentText,
        nota: row.notaHtml ? normalizeLegalText(row.notaHtml) : null,
      })
  }
  return contents
}

export function scan(ctx: SweepContext, options: ScanOptions = {}, prepared?: unknown): ScanResult {
  if (!(prepared instanceof Map)) throw new Error(`${NAME} : historique non chargé (étape préalable).`)
  const contents = prepared as Map<string, HistoryContent>
  const candidates: Candidate[] = []
  const stats = {
    lignees_controlees: 0,
    transitions_controlees: 0,
    prorogations_a_temps: 0,
    prorogations_au_lendemain: 0,
    prorogations_tardives: 0,
  }
  const bySignal = { moyen: 0, faible: 0 }

  for (const { lineage, source, asOf, versions } of targets(ctx, options)) {
    stats.lignees_controlees++
    for (let i = 1; i < versions.length; i++) {
      const previous = versions[i - 1] as Version & { dateDebut: string }
      const next = versions[i] as Version & { dateDebut: string }
      const old = contents.get(previous.id)
      const fresh = contents.get(next.id)
      if (!old || !fresh) continue
      stats.transitions_controlees++
      for (const { from, to } of extensionsBetween(old.contentText, fresh.contentText)) {
        const gap = daysBetween(from.date, next.dateDebut)
        if (gap <= 0) {
          stats.prorogations_a_temps++
          continue
        }
        if (gap === 1) {
          stats.prorogations_au_lendemain++
          continue
        }
        stats.prorogations_tardives++
        const retro = retroactivity(fresh, next.dateDebut, from.date)
        const signal = retro ? 'faible' : 'moyen'
        bySignal[signal]++
        const excerpt = (text: string, d: Deadline) => excerptAround(text, d.start, d.end, 80).text
        const proof = {
          method: `${NAME}@${VERSION}`,
          reading:
            "Deux versions successives d'un même article : l'échéance « jusqu'au » précédée des mêmes mots est repoussée, et la nouvelle version débute après le lendemain de l'ancienne échéance, d'après les dates de version LEGI. " +
            (fresh.nota
              ? 'Le texte et le nota de la nouvelle version ont été lus pour y chercher une application rétroactive.'
              : "La nouvelle version n'a pas de nota en base : seul son texte a été lu pour y chercher une application rétroactive.") +
            ' La date de début d’une version LEGI peut suivre de loin le texte qui a repoussé l’échéance (codification) : seul le Journal officiel permet de dater la prorogation et d’écarter une entrée en vigueur rétroactive.',
          projection_date: asOf,
          source: { ...versionRef(source), text_sha256: source.textSha256 },
          previous_version: {
            ...versionRef(previous),
            text_sha256: previous.textSha256,
            expiry: from.date,
            excerpt: excerpt(old.contentText, from),
          },
          next_version: {
            ...versionRef(next),
            text_sha256: next.textSha256,
            expiry: to.date,
            excerpt: excerpt(fresh.contentText, to),
          },
          gap_days: gap,
          retroactivity_hint: retro,
          urls: {
            previous: legifranceArticleUrl(previous.id),
            next: legifranceArticleUrl(next.id),
          },
        }
        candidates.push({
          type: 'CADUC',
          subtype: 'prorogation_tardive',
          signal,
          fingerprintParts: [NAME, lineage.id, next.id, from.date, to.date],
          claim:
            `Au ${asOf}, article ${source.num ?? '(sans numéro)'} du ${source.code} : la version ${previous.id} portait l'échéance ` +
            `« jusqu'au » ${from.date} ; la version ${next.id}, dont le début est le ${next.dateDebut} (${gap} jours après cette date), ` +
            `porte l'échéance ${to.date} au même endroit du texte.`,
          legalUnits: [...new Set([legalUnit(previous), legalUnit(next), legalUnit(source)])],
          sourceId: source.id,
          proof,
        })
      }
    }
  }
  return { candidates, stats: { ...stats, candidats_par_signal: bySignal } }
}

export const detector: Detector = {
  name: NAME,
  version: VERSION,
  family: NAME,
  types: ['CADUC'],
  describe:
    "Échéances « jusqu'au » repoussées par une version qui débute après l'ancienne échéance (articles en vigueur).",
  onDemand: true,
  prepare,
  scan,
}
