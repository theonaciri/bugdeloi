/**
 * Lecture et calcul des dates, communs aux détecteurs et à la veille des échéances.
 */
import { LEGI_OPEN_END } from '@bugdeloi/core/legi'

export const MONTHS = [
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
export const YEAR = '[1-9]\\d{3}'
/** Date écrite en toutes lettres (texte en minuscules), avec les groupes `day`, `month`, `year`. */
export const DATE = `(?<day>1er|\\d{1,2}) (?<month>${MONTHS.join('|')}) (?<year>${YEAR})`
export const END = '(?![\\p{L}\\p{N}])'
const MONTH_PATTERNS = MONTHS.map((month) => new RegExp(`^${month}$`, 'u'))

/** Date ISO d'un groupe `DATE` (ou `lastYear`) ; `undefined` si la date n'existe pas. */
export function dateOf(groups: Record<string, string | undefined>): string | undefined {
  // Une année seule est échue une fois l'année civile terminée.
  if (groups.lastYear) return `${groups.lastYear}-12-31`
  if (!groups.year || !groups.month || !groups.day) return undefined

  const month = MONTH_PATTERNS.findIndex((pattern) => pattern.test(groups.month ?? '')) + 1
  const day = groups.day.replace('er', '').padStart(2, '0')
  const date = `${groups.year}-${String(month).padStart(2, '0')}-${day}`
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date)) return date
}

/** Texte en minuscules, aux mêmes positions que le texte d'origine (« İ » devient deux caractères). */
export function lowerKeepingOffsets(text: string): string {
  const lower = text.toLowerCase()
  return lower.length === text.length ? lower : text.replaceAll('İ', 'i').toLowerCase()
}

export interface Deadline {
  date: string
  start: number
  end: number
}

const UNTIL = new RegExp(`(?<![\\p{L}])jusqu'(?:au|à(?: la date du)?) ${DATE}${END}`, 'gu')

/** Échéances « jusqu'au <date> » d'un texte normalisé, dans l'ordre. */
export function deadlinesIn(text: string): Deadline[] {
  const out: Deadline[] = []
  for (const match of lowerKeepingOffsets(text).matchAll(UNTIL)) {
    const date = dateOf(match.groups ?? {})
    if (date) out.push({ date, start: match.index, end: match.index + match[0].length })
  }
  return out
}

const DAY_MS = 86_400_000

/** Nombre de jours de `from` à `to` (dates ISO), négatif si `to` précède `from`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS)
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

/**
 * Date depuis laquelle un renvoi vise un article sans version en vigueur : la plus tardive entre la fin de
 * la cible et le début de la version citante, ou la seule connue. Une fin « sans terme » ou postérieure à
 * la projection n'est pas une date de rupture connue. Pour plusieurs lignées portant le même numéro, la
 * dernière fin compte : le numéro n'est mort qu'après elle.
 */
export function brokenSince(
  targetEnds: ReadonlyArray<string | null>,
  sourceStart: string | null,
  asOf: string,
): { broken_since: string | null; broken_days: number | null } {
  const known = [...targetEnds, sourceStart].filter(
    (d): d is string => d !== null && d !== LEGI_OPEN_END && d <= asOf,
  )
  const since = known.sort().at(-1) ?? null
  return { broken_since: since, broken_days: since ? daysBetween(since, asOf) : null }
}
