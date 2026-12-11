#!/usr/bin/env bun
/**
 * Veille des échéances imminentes (lecture seule) : articles en vigueur dont le texte porte une échéance
 * « jusqu'au <date> » tombant d'aujourd'hui à N jours.
 *
 *   bun scripts/check-upcoming-deadlines.ts [--days 90] [--json]
 */
import { parseArgs } from 'node:util'
import { CODES } from '../packages/core/src/legi.ts'
import { and, sql as query } from '../packages/db/node_modules/drizzle-orm'
import { articleInForce, createDb, legalArticle } from '../packages/db/src/index.ts'
import { addDays, daysBetween, deadlinesIn } from '../packages/sweep/src/dates.ts'
import { excerptAround } from '../packages/sweep/src/text.ts'

export interface DeadlineArticle {
  id: string
  textId: string
  num: string | null
  contentText: string
}

export interface UpcomingDeadline {
  date: string
  days_left: number
  code: string
  num: string | null
  legiarti: string
  excerpt: string
}

/** Une ligne par article et par date, bornes `from` et `from + days` incluses. */
export function upcomingDeadlines(
  articles: DeadlineArticle[],
  from: string,
  days: number,
): UpcomingDeadline[] {
  const to = addDays(from, days)
  const codeOf = (textId: string) => Object.values(CODES).find((c) => c.id === textId)?.short ?? textId
  const out: UpcomingDeadline[] = []
  for (const article of articles) {
    const seen = new Set<string>()
    for (const { date, start, end } of deadlinesIn(article.contentText)) {
      if (date < from || date > to || seen.has(date)) continue
      seen.add(date)
      out.push({
        date,
        days_left: daysBetween(from, date),
        code: codeOf(article.textId),
        num: article.num,
        legiarti: article.id,
        excerpt: excerptAround(article.contentText, start, end, 80).text,
      })
    }
  }
  return out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.code.localeCompare(b.code) ||
      (a.num ?? '').localeCompare(b.num ?? '', 'fr', { numeric: true }),
  )
}

async function main() {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: { days: { type: 'string', default: '90' }, json: { type: 'boolean', default: false } },
  })
  const days = Number(values.days)
  if (!Number.isInteger(days) || days < 0)
    throw new Error('--days attend un nombre entier de jours, positif ou nul.')
  const from = new Date().toISOString().slice(0, 10)

  const { db, sql } = createDb()
  try {
    const articles = await db.transaction(
      (tx) =>
        tx
          .select({
            id: legalArticle.id,
            textId: legalArticle.textId,
            num: legalArticle.num,
            contentText: legalArticle.contentText,
          })
          .from(legalArticle)
          .where(and(articleInForce(from), query`${legalArticle.contentText} ilike '%jusqu%'`)),
      { accessMode: 'read only' },
    )
    const deadlines = upcomingDeadlines(articles, from, days)
    const count = new Set(deadlines.map((d) => d.legiarti)).size
    if (values.json) {
      console.log(JSON.stringify({ from, to: addDays(from, days), articles: count, deadlines }, null, 2))
      return
    }
    console.log(
      `${count} articles en vigueur avec une échéance « jusqu'au » du ${from} au ${addDays(from, days)} (${days} jours).`,
    )
    for (const d of deadlines)
      console.log(
        `${d.date}  J-${d.days_left}  ${d.code} ${d.num ?? '(sans numéro)'}  ${d.legiarti}\n    ${d.excerpt}`,
      )
  } finally {
    await sql.end()
  }
}

if (import.meta.main) await main()
