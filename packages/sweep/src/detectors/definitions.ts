/**
 * `definitions` — NUMEROTATION, sous-type `renvoi_sans_definition`.
 *
 * Un article en vigueur emploie une notion « au sens de l'article N » (« une rémunération au sens de
 * l'article L. 242-1 »). On contrôle que la version de l'article N applicable à la même date emploie
 * cette notion. Son absence donne un candidat.
 *
 * Lecture :
 * - seule une citation isolée (« de l'article N », pas une liste ni une plage) est jugée, dans la même
 *   désignation que `ref-morte-texte` (même code, « du présent code » ou un des trois codes nommés) ;
 * - la notion est le groupe de mots qui précède « au sens [du 2° | de l'alinéa …] de l'article », jusqu'à
 *   la ponctuation précédente, au plus 7 mots ; on n'en garde que les mots d'au moins 5 lettres hors liste
 *   d'arrêt (pronoms, liaisons, mots trop généraux comme « titre » ou « qualité ») ;
 * - la notion est **présente** si le texte de la version cible contient le préfixe de 6 lettres (sans
 *   accents) d'un de ces mots : une seule forme suffit (« domiciliés » / « domicile »). La règle
 *   privilégie la précision : un candidat dit qu'aucun des mots n'apparaît, jamais qu'une notion diffère.
 *
 * Dates jugées : la date de projection (versions en vigueur des deux articles), puis le début de chaque
 * version à venir de l'article cité, tant que l'article citant est encore en vigueur. Si l'article
 * citant a lui-même une version à venir qui commence au plus tard à cette date, la date n'est pas jugée
 * (le renvoi peut y être corrigé) et elle est comptée à part.
 *
 * Force de l'indice : `moyen` si une autre version effectivement comparée contient la notion,
 * indépendamment de l'ordre des versions. L'indice est `faible` dans les autres cas.
 */
import { isInForce, legifranceArticleUrl } from '@bugdeloi/core/legi'
import { legalUnit, lineageRef, versionRef } from '../certificate.ts'
import { citationsOf, normalizeNum, type TextCitation } from '../citations.ts'
import { lineagesWithNum } from '../resolve.ts'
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
import { targetTextId } from './ref-morte-texte.ts'

export const NAME = 'definitions'
export const VERSION = '1.1.2'

const AU_SENS =
  /(?:^|[\s(])([^\s,;:().«»]+(?:\s+[^\s,;:().«»]+){0,6})\s+au sens (?:du [^\s,;]+ |de l'alinéa [^\s,;]+ |des? [^\s,;]+ (?:alinéas? )?)?de l'$/u
const STOP =
  /^(?:lorsqu|lorsque|alors|dont|elles?|ils?|leurs?|entre|autres?|toutes?|tous|ainsi|cette|celles?|celui|ceux|dans|pour|avec|sans|sont|etait|etant|ayant|est|qui|que|non|pas|plus|moins|titre|caractere|qualite|situation|membres?|meme|memes|notamment|compte|conditions?|application|present|presente|mentionnes?|mentionnees?|prevus?|prevues?|definis?|definies?|vises?|visees?)$/u

export const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

/** Notion employée « au sens de l'article » juste avant la citation, ou null. */
export function notionBefore(text: string, c: TextCitation): { phrase: string; words: string[] } | null {
  const m = AU_SENS.exec(text.slice(Math.max(0, c.matchStart - 160), c.matchStart))
  if (!m?.[1]) return null
  const phrase = m[1].replace(/^[IVX]+\.-|^\d+[°.]-?|^-\s*/u, '').trim()
  const words = [
    ...new Set(
      phrase
        .split(/\s+/)
        .map((w) =>
          fold(w)
            .replace(/^[a-z]'/, '')
            .replace(/[^a-z-]/g, ''),
        )
        .filter((w) => w.length >= 5 && !STOP.test(w)),
    ),
  ]
  return words.length > 0 ? { phrase, words } : null
}

export function mentions(text: string, words: string[]): boolean {
  const folded = fold(text)
  return words.some((w) => folded.includes(w.slice(0, 6)))
}

const OPEN_END = (d: string | null) => !d || d === '2999-01-01'

const bearsNumber = (version: Version, num: string) =>
  version.num !== null && normalizeNum(version.num) === num

/** Versions portant le numéro cité à juger, tant que la source est en vigueur. */
function datedTargets(
  lineage: Lineage,
  source: Version,
  asOf: string,
  num: string,
): Array<{ date: string; version: Version }> {
  const out: Array<{ date: string; version: Version }> = []
  // Version applicable à la date de projection de la source (les codes peuvent être projetés à des
  // dates différentes) ; sans texte chargé, la date n'est pas jugée.
  const current = lineage.versions.find(
    (v) => bearsNumber(v, num) && isInForce(v, asOf) && v.contentText !== '',
  )
  if (current) out.push({ date: asOf, version: current })
  for (const v of lineage.versions) {
    if (!bearsNumber(v, num) || !v.dateDebut || v.dateDebut <= asOf || v.contentText === '') continue
    // Seule une version qui peut entrer en vigueur est une cible (pas un `MODIFIE` à fin ouverte…).
    if (!isInForce(v, v.dateDebut)) continue
    if (!OPEN_END(source.dateFin) && v.dateDebut >= (source.dateFin as string)) continue
    out.push({ date: v.dateDebut, version: v })
  }
  return out
}

export function scan(ctx: SweepContext, options: ScanOptions = {}): ScanResult {
  const candidates: Candidate[] = []
  const asOfByText = new Map(ctx.codes.map((c) => [c.textId, c.asOf]))
  const stats = {
    articles_controles: 0,
    renvois_au_sens: 0,
    renvois_resolus: 0,
    dates_jugees: 0,
    dates_source_modifiee: 0,
    notions_presentes: 0,
    notions_absentes: 0,
  }
  const signals: Record<string, number> = {}
  const seen = new Set<string>()

  for (const source of ctx.inForce) {
    if (options.only && !options.only.has(source.id)) continue
    if (options.codes && !options.codes.has(source.code)) continue
    stats.articles_controles++
    const asOf = asOfByText.get(source.textId) ?? ''
    const sourceLineage = ctx.lineageOf.get(source.id)
    for (const c of citationsOf(source)) {
      if (c.listSize !== 1 || c.rangeRole !== null) continue
      const notion = notionBefore(source.contentText, c)
      if (!notion) continue
      stats.renvois_au_sens++
      const textId = targetTextId(ctx, source, c)
      if (!textId) continue
      const lineages = lineagesWithNum(ctx, textId, c.num)
      const lineage =
        lineages.find((l) => l.versions.some((v) => bearsNumber(v, c.num) && isInForce(v, asOf))) ??
        lineages.find((l) =>
          l.versions.some(
            (v) => bearsNumber(v, c.num) && v.dateDebut && v.dateDebut > asOf && isInForce(v, v.dateDebut),
          ),
        )
      if (!lineage) continue
      stats.renvois_resolus++
      const judged = datedTargets(lineage, source, asOf, c.num).filter(({ date }) => {
        const sourceChanges =
          date > asOf &&
          (sourceLineage?.versions ?? []).some(
            (v) =>
              v.id !== source.id &&
              v.dateDebut !== null &&
              v.dateDebut > asOf &&
              v.dateDebut <= date &&
              // Une version mort-née, annulée ou non entrée en vigueur ne remplace pas la source.
              isInForce(v, v.dateDebut),
          )
        if (sourceChanges) stats.dates_source_modifiee++
        return !sourceChanges
      })
      for (const { date, version } of judged) {
        stats.dates_jugees++
        if (mentions(version.contentText, notion.words)) {
          stats.notions_presentes++
          continue
        }
        const key = `${source.id}|${lineage.id}|${date}|${notion.words.join(' ')}`
        if (seen.has(key)) continue
        seen.add(key)
        stats.notions_absentes++
        const elsewhere = judged.find(
          (o) => o.version !== version && mentions(o.version.contentText, notion.words),
        )
        const signal = elsewhere ? 'moyen' : 'faible'
        signals[signal] = (signals[signal] ?? 0) + 1
        candidates.push(buildCandidate(source, c, notion, lineage, version, date, asOf, elsewhere?.version))
      }
    }
  }
  return { candidates, stats: { ...stats, candidats_par_signal: signals } }
}

function buildCandidate(
  source: Version,
  c: TextCitation,
  notion: { phrase: string; words: string[] },
  lineage: Lineage,
  target: Version,
  date: string,
  asOf: string,
  elsewhere: Version | undefined,
): Candidate {
  const excerpt = excerptAround(source.contentText, c.start, c.end)
  const future = date > asOf
  const proof = {
    method: `${NAME}@${VERSION}`,
    reading:
      "Notion lue avant « au sens de l'article » (mots d'au moins 5 lettres hors liste d'arrêt) ; présente si le texte de la version citée contient le préfixe de 6 lettres sans accents d'un de ses mots.",
    projection_date: asOf,
    judged_date: date,
    source: { ...versionRef(source), text_sha256: source.textSha256 },
    citation: {
      raw: c.raw,
      normalized_num: c.num,
      designation: c.designation,
      excerpt: excerpt.text,
      excerpt_offset: excerpt.offset,
    },
    notion: { phrase: notion.phrase, words: notion.words, prefixes: notion.words.map((w) => w.slice(0, 6)) },
    target_lineage: lineageRef(lineage),
    target_version: { ...versionRef(target), text_sha256: target.textSha256 },
    other_version_with_notion: elsewhere ? versionRef(elsewhere) : null,
    urls: { source: legifranceArticleUrl(source.id), target: legifranceArticleUrl(target.id) },
  }
  const when = future ? `À compter du ${date}` : `Au ${date}`
  const before = elsewhere
    ? ` La version ${elsewhere.id} (début ${elsewhere.dateDebut ?? 'inconnu'}) en contient un.`
    : ''
  return {
    type: 'NUMEROTATION',
    subtype: 'renvoi_sans_definition',
    signal: elsewhere ? 'moyen' : 'faible',
    fingerprintParts: ['definition', source.id, target.id, notion.words.join(' ')],
    claim:
      `${when}, l'article ${source.num ?? '(sans numéro)'} du ${source.code} (${source.id}) emploie « ${notion.phrase} » au sens de l'article ${c.raw} du ${lineage.code} ; ` +
      `la version de cet article applicable à cette date (${target.id}) ne contient aucun des préfixes ${notion.words.map((w) => `« ${w.slice(0, 6)} »`).join(', ')} (sans accents).${before}`,
    legalUnits: [legalUnit(source), legalUnit(target)],
    sourceId: source.id,
    proof,
  }
}

export const detector: Detector = {
  name: NAME,
  version: VERSION,
  family: 'texte',
  types: ['NUMEROTATION'],
  describe:
    "Notions employées « au sens de l'article N » alors que la version de l'article N applicable à la même date n'emploie aucun de leurs mots.",
  scan,
}
