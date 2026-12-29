/**
 * Formats français, identiques côté serveur et navigateur (fuseau fixé à Europe/Paris pour que
 * l'hydratation ne diffère pas du rendu serveur).
 */
const TZ = 'Europe/Paris'
const intFmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })
const pctFmt = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 })
const dateFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: TZ })
const timeFmt = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'short', timeZone: TZ })
const dayFmt = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: TZ })
const dateTimeFmt = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: TZ,
})

export function formatInt(n: number): string {
  return intFmt.format(n)
}

/** Part en pourcentage ; `null` si le dénominateur est nul (on n'affiche pas « 0 % » d'un vide). */
export function formatShare(part: number, total: number): string | null {
  if (total <= 0) return null
  return pctFmt.format(part / total)
}

const DATE_NON_FIXEE = 'date non fixée'

/**
 * Date LEGI (AAAA-MM-JJ). Conventions de la DILA : 2222-02-22 = date non fixée ; 2999-01-01 = sans fin
 * connue, et début non fixé quand il ouvre une version.
 */
export function formatLegiDate(d: string | null | undefined, borne?: 'debut'): string {
  if (!d) return 'date inconnue'
  if (d === '2222-02-22' || (borne === 'debut' && d.startsWith('2999'))) return DATE_NON_FIXEE
  if (d.startsWith('2999')) return 'sans date de fin'
  const parsed = new Date(`${d}T12:00:00Z`)
  return Number.isNaN(parsed.getTime()) ? d : dateFmt.format(parsed).replace(/^1 /, '1er ')
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'date inconnue'
  const parsed = new Date(iso)
  return Number.isNaN(parsed.getTime()) ? iso : dateTimeFmt.format(parsed)
}

export function formatTime(iso: string): string {
  return timeFmt.format(new Date(iso))
}

/** Jour civil de Paris au format AAAA-MM-JJ pour un élément `time`. */
export function formatParisDay(iso: string): string {
  return dayFmt.format(new Date(iso))
}

/** Pluriel simple : `plural(2, 'article')` → « 2 articles ». */
export function plural(n: number, singular: string, pluralForm = `${singular}s`): string {
  return `${formatInt(n)} ${n >= -1 && n <= 1 ? singular : pluralForm}`
}

const ETAT_LABEL: Record<string, string> = {
  VIGUEUR: 'En vigueur',
  VIGUEUR_DIFF: 'En vigueur différée',
  ABROGE: 'Abrogé',
  ABROGE_DIFF: 'Abrogation différée',
  MODIFIE: 'Modifié (version antérieure)',
  MODIFIE_MORT_NE: 'Modification mort-née',
  PERIME: 'Périmé',
  ANNULE: 'Annulé',
  DISJOINT: 'Disjoint',
  TRANSFERE: 'Transféré',
}

export function etatLabel(etat: string | null | undefined): string {
  if (!etat) return 'État inconnu'
  return ETAT_LABEL[etat] ?? etat
}

const LINK_LABEL: Record<string, string> = {
  CITATION: 'Citation',
  MODIFIE: 'Modifié par',
  MODIFICATION: 'Modification',
  CREE: 'Créé par',
  CREATION: 'Création',
  ABROGE: 'Abrogé par',
  ABROGATION: 'Abrogation',
  CODIFIE: 'Codifié par',
  CODIFICATION: 'Codification',
  TRANSFERE: 'Transféré',
  DEPLACE: 'Déplacé',
  DISJOINT: 'Disjoint',
  RATIFIE: 'Ratifié',
  PERIME: 'Périmé',
  PILOTE_SUIVEUR: 'Article pilote / suiveur',
  SPEC_APPLI: 'Mesure d’application',
  TXT_ASSOCIE: 'Texte associé',
  TXT_SOURCE: 'Texte source',
  CONCORDANCE: 'Concordance',
  HISTO: 'Historique',
  CONCORDE: 'Concorde',
  ANNULE: 'Annulé',
}

export function linkTypeLabel(type: string): string {
  return LINK_LABEL[type] ?? type
}

/** « en vigueur depuis le 1 janvier 2026 » ou « du 1 janvier 2019 au 31 décembre 2025 ». */
export function formatPeriod(debut: string | null | undefined, fin: string | null | undefined): string {
  const open = !fin || fin.startsWith('2999')
  const unset = !open && formatLegiDate(fin) === DATE_NON_FIXEE
  if (debut && formatLegiDate(debut, 'debut') === DATE_NON_FIXEE)
    return 'entrée en vigueur à une date non fixée'
  if (!debut) {
    if (open) return 'dates inconnues'
    return unset ? 'fin à une date non fixée' : `jusqu’au ${formatLegiDate(fin)}`
  }
  if (open) return `depuis le ${formatLegiDate(debut)}, sans date de fin`
  return unset
    ? `depuis le ${formatLegiDate(debut)}, fin à une date non fixée`
    : `du ${formatLegiDate(debut)} au ${formatLegiDate(fin)}`
}

/** « il y a 5 min » : durée écoulée depuis une date ISO, arrondie à l'unité lisible. */
export function relativeTime(iso: string, now = Date.now()): string {
  const diffSec = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  if (diffSec < 60) return `il y a ${diffSec} s`
  const min = Math.round(diffSec / 60)
  if (min < 60) return `il y a ${min} min`
  const hrs = Math.round(min / 60)
  if (hrs < 24) return `il y a ${hrs} h`
  const days = Math.round(hrs / 24)
  return `il y a ${days} j`
}
