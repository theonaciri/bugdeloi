/**
 * Textes LEGI montrés sur la fiche. Le certificat désigne les versions, la base fournit leur texte :
 * ce texte n'est donc pas couvert par le certificat, sauf à comparer les empreintes.
 */
import { etatLabel, formatLegiDate } from './format.ts'

// `@bugdeloi/core/legi` calcule des empreintes avec `node:crypto` : ce module s'exécute aussi au navigateur.
const LEGIARTI_RE = /^LEGIARTI\d{12}$/
const legifranceArticleUrl = (id: string) => `https://www.legifrance.gouv.fr/codes/article_lc/${id}`

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
const string = (value: unknown): string | null => (typeof value === 'string' && value ? value : null)

interface Version {
  id: string
  dateDebut: string | null
  dateFin: string | null
  etat: string | null
  code: string | null
  num: string | null
  sha: string | null
}

function version(value: unknown): Version | null {
  const data = object(value)
  const id = string(data.id)
  if (!id || !LEGIARTI_RE.test(id)) return null
  return {
    id,
    dateDebut: string(data.date_debut),
    dateFin: string(data.date_fin),
    etat: string(data.etat),
    code: string(data.code),
    num: string(data.num),
    sha: string(data.text_sha256),
  }
}

function proofOf(certificate: string | undefined): Record<string, unknown> {
  return certificate ? object(object(JSON.parse(certificate)).proof) : {}
}

/** Numéro abrogé puis réemployé : trois articles distincts, lus dans le certificat. */
export function reusedNumber(certificate: string | undefined) {
  if (!certificate || object(JSON.parse(certificate)).subtype !== 'numero_reutilise') return null
  const proof = proofOf(certificate)
  const origin = version(proof.target)
  const current = version(proof.projected_target)
  if (!origin || !current) return null
  // La lignée de l'article d'origine a pu prendre fin après la version visée : ne pas prêter cette fin à celle-ci.
  const last = version(proof.target_last)
  const later =
    last && last.id !== origin.id && (last.etat === 'ABROGE' || last.etat === 'TRANSFERE') ? last : null
  return { origin, current, later, reemploi: string(proof.reemploi) }
}

/** Versions que le certificat déclare avoir utilisées pour un calcul. */
export function usedInComputation(certificate: string | undefined): string[] {
  const { versions } = proofOf(certificate)
  return Array.isArray(versions) ? versions.flatMap((v) => version(v)?.id ?? []) : []
}

export const REUSED_TITLE = 'Le numéro cité désigne maintenant un autre article'

type Unit = { id: string; dateDebut: string | null }
type Source = { id: string; dateDebut?: string | null; code?: string | null; num?: string | null }
export interface ReferencedItem {
  certificate?: string
  source: Source | null
  projectedTarget: Source | null
  target: Source | null
  articles: Unit[]
}

export interface TextRef extends Version {
  url: string
  role: string
  /** Fin d'une version plus tardive de la même lignée, qui n'est pas celle montrée. */
  note: string | null
}

/** Les versions à montrer, dans l'ordre de lecture et sans doublon. */
export function textRefs(item: ReferencedItem): TextRef[] {
  const proof = proofOf(item.certificate)
  const known = new Map<string, Version>()
  for (const value of [
    proof.source,
    proof.target,
    proof.projected_target,
    proof.target_last,
    object(proof.target_lineage).derniere_version,
    ...(Array.isArray(proof.versions) ? proof.versions : []),
  ]) {
    const v = version(value)
    if (v && !known.has(v.id)) known.set(v.id, v)
  }
  const reused = reusedNumber(item.certificate)
  const listed: [Partial<Version> & { id: string }, string][] = []
  const push = (v: (Partial<Version> & { id: string }) | null, role: string) => {
    if (v) listed.push([v, role])
  }
  if (reused) {
    push(item.source, 'Article qui cite')
    push(reused.origin, 'Article d’origine')
    push(reused.current, 'Article qui porte ce numéro aujourd’hui')
  } else {
    push(item.source, 'Article signalé')
    push(item.projectedTarget, 'Article cité')
    push(item.target, 'Article cité')
  }
  const computed = new Set(usedInComputation(item.certificate))
  for (const a of item.articles)
    push(a, computed.has(a.id) ? 'Article utilisé dans le calcul' : 'Autre version citée')

  const seen = new Set<string>()
  return listed.flatMap(([ref, role]) => {
    if (seen.has(ref.id)) return []
    seen.add(ref.id)
    const v = known.get(ref.id)
    return [
      {
        id: ref.id,
        url: legifranceArticleUrl(ref.id),
        role,
        note:
          reused?.later && ref.id === reused.origin.id
            ? `Une version plus tardive de cet article a été ${reused.later.etat === 'ABROGE' ? 'abrogée' : 'transférée'} (fin : ${formatLegiDate(reused.later.dateFin)}).`
            : null,
        dateDebut:
          v?.dateDebut ?? ref.dateDebut ?? item.articles.find((a) => a.id === ref.id)?.dateDebut ?? null,
        dateFin: v?.dateFin ?? ref.dateFin ?? null,
        etat: v?.etat ?? ref.etat ?? null,
        code: v?.code ?? ref.code ?? null,
        num: v?.num ?? ref.num ?? null,
        sha: v?.sha ?? null,
      },
    ]
  })
}

export const versionDates = (v: Pick<Version, 'etat' | 'dateDebut' | 'dateFin'>) =>
  [
    etatLabel(v.etat),
    `Début de version : ${formatLegiDate(v.dateDebut, 'debut')}`,
    `Fin : ${formatLegiDate(v.dateFin)}`,
  ].join(' · ')

/** Ligne de `legal_article`, avec le titre du code. */
export interface ArticleRow {
  id: string
  num: string | null
  codeTitle: string | null
  dateDebut: string | null
  dateFin: string | null
  etat: string | null
  contentText: string
  textSha256: string
}

export type Segment = { text: string; marked: boolean }
type Range = [number, number]
type Excerpt = { before: string; marked: string; after: string }

const unique = (text: string, part: string) => {
  const at = part ? text.indexOf(part) : -1
  return at >= 0 && text.indexOf(part, at + 1) < 0 ? at : -1
}

/** Ne surligne que ce qui se retrouve à une seule place dans le texte : jamais au jugé. */
export function markedRanges(text: string, excerpts: Excerpt[]): Range[] {
  const found = excerpts.flatMap(({ before, marked, after }): Range[] => {
    const whole = unique(text, before + marked + after)
    const at = whole >= 0 ? whole + before.length : unique(text, marked)
    return at >= 0 && marked ? [[at, at + marked.length]] : []
  })
  const merged: Range[] = []
  for (const [from, to] of found.sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1)
    if (last && from <= last[1]) last[1] = Math.max(last[1], to)
    else merged.push([from, to])
  }
  return merged
}

function segments(text: string, ranges: Range[], from = 0, to = text.length): Segment[] {
  const out: Segment[] = []
  let at = from
  for (const [start, end] of ranges) {
    const [a, b] = [Math.max(start, from), Math.min(end, to)]
    if (a >= b) continue
    if (a > at) out.push({ text: text.slice(at, a), marked: false })
    out.push({ text: text.slice(a, b), marked: true })
    at = b
  }
  if (at < to) out.push({ text: text.slice(at, to), marked: false })
  return out
}

const LONG = 900
const HEAD = 500

function wordEnd(text: string, at: number) {
  const space = text.indexOf(' ', at)
  return space < 0 ? text.length : space
}

/** Début lisible d'un texte long ; un passage surligné plus loin reste visible après « […] ». */
export function preview(text: string, ranges: Range[]): Segment[] | null {
  if (text.length <= LONG) return null
  const cut = { text: ' […]', marked: false }
  const first = ranges[0]
  if (!first || first[1] <= HEAD) return [...segments(text, ranges, 0, wordEnd(text, HEAD)), cut]
  const from = Math.max(0, text.lastIndexOf(' ', Math.max(0, first[0] - 180)) + 1)
  const to = wordEnd(text, Math.min(text.length, first[1] + 180))
  const head = wordEnd(text, 220)
  const around = from <= head ? segments(text, ranges, 0, to) : null
  const parts = around ?? [
    ...segments(text, ranges, 0, head),
    { text: ' […] ', marked: false },
    ...segments(text, ranges, from, to),
  ]
  return to < text.length ? [...parts, cut] : parts
}

export interface TextView {
  id: string
  url: string
  role: string
  title: string
  code: string | null
  dates: string
  note: string | null
  /** Absente de la base : aucun texte n'est reconstitué. */
  missing: boolean
  /** L'empreinte en base ne correspond plus à celle du certificat. */
  changed: boolean
  preview: Segment[] | null
  full: Segment[]
}

export function textViews(refs: TextRef[], rows: ArticleRow[], excerpts: Excerpt[]): TextView[] {
  const byId = new Map(rows.map((row) => [row.id, row]))
  return refs.map((ref, index) => {
    const row = byId.get(ref.id)
    const text = row?.contentText ?? ''
    // Les extraits du certificat viennent de l'article signalé, le premier de la liste.
    const ranges = index === 0 ? markedRanges(text, excerpts) : []
    const num = ref.num ?? row?.num
    return {
      id: ref.id,
      url: ref.url,
      role: ref.role,
      title: num ? `Article ${num}` : ref.id,
      code: row?.codeTitle ?? ref.code,
      dates: versionDates({
        etat: ref.etat ?? row?.etat ?? null,
        dateDebut: ref.dateDebut ?? row?.dateDebut ?? null,
        dateFin: ref.dateFin ?? row?.dateFin ?? null,
      }),
      note: ref.note,
      missing: !text,
      changed: Boolean(row && ref.sha && ref.sha !== row.textSha256),
      preview: preview(text, ranges),
      full: segments(text, ranges),
    }
  })
}
