/**
 * Renvoi vers un article abrogé dont le numéro a servi, plus tard, à un autre article (#1603). Le numéro existe : le renvoi paraît vivant,
 * mais le texte visé quand la version citante est entrée en vigueur a disparu.
 *
 * Trois faits sont exigés, tous lus dans LEGI : la version visée à l'origine ; sa fin sans suite, puis une interruption datée ; un texte
 * actuel, sous le même numéro, qui n'en reprend pas les mots. Le dernier est une mesure de mots communs, donc un indice, jamais une
 * preuve de sens : un texte proche est tenu pour une reprise, et le détecteur s'abstient.
 */
import { NEVER_IN_FORCE_ETATS, normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import { legalArticle } from '@bugdeloi/db'
import { inArray } from 'drizzle-orm'
import { hintsAround, legalUnit, versionRef } from '../certificate.ts'
import { extractCitations, normalizeNum } from '../citations.ts'
import { dbOf } from '../context.ts'
import { lineagesWithNum } from '../resolve.ts'
import { excerptAround, paragraphsWithQuoteState } from '../text.ts'
import type { Candidate, Detector, ScanOptions, ScanResult, SweepContext, Version } from '../types.ts'
import { isConcordanceTable, targetTextId } from './ref-morte-texte.ts'

const NAME = 'numero-reutilise'
const VERSION = '1.1.2'
const NEVER = new Set<string>(NEVER_IN_FORCE_ETATS)
const FINIE = new Set(['ABROGE', 'TRANSFERE', 'PERIME'])
const TEMPORAL =
  /transitoire|antérieurement|en vigueur (?:au|à|avant)|(?:avant|jusqu'au) (?:le )?\d|dans sa rédaction|dans leur rédaction/iu
/** Au-delà, le texte actuel reprend une part notable des mots de l'ancien : reprise possible, abstention. */
export const REPRISE = 0.4

interface Plan {
  source: Version
  alinea: number
  citation: ReturnType<typeof excerptAround>
  vise: Version
  fin: Version
  reprise: string
  actuel: Version
  date: string
  liens: Liens
}

/** Part des mots de cinq lettres ou plus du texte le plus court qui figurent dans l'autre. */
export function motsCommuns(a: string, b: string): number {
  const mots = (t: string) => new Set(t.toLowerCase().match(/\p{L}{5,}/gu) ?? [])
  const [x, y] = [mots(a), mots(b)]
  const petit = Math.min(x.size, y.size)
  return petit === 0 ? 1 : [...x].filter((m) => y.has(m)).length / petit
}

type Histoire =
  | { etat: 'incomplet' }
  | { etat: 'sans' }
  | { etat: 'reemploi'; vise: Version; fin: Version; reprise: string; suite: Version[] }

/**
 * Histoire d'un numéro : version visée à `debut`, sa dernière suite sans interruption, et le premier jour de réemploi.
 * « incomplet » : une donnée manque ou se contredit, on ne peut rien conclure, pas même l'absence de réemploi.
 * « sans » : l'histoire est entière et ne montre pas de réemploi stable.
 */
export function histoire(
  versions: readonly Version[],
  num: string,
  debut: string,
  textId: string,
  connue: (id: string) => boolean = () => true,
): Histoire {
  const [incomplet, sans] = [{ etat: 'incomplet' }, { etat: 'sans' }] as const
  const reelles = versions.filter((v) => !NEVER.has(v.etat ?? ''))
  // Une version liée mais non chargée, sans numéro, sans dates, à l'envers ou d'un autre code laisse un trou dont on ignore le contenu.
  if (
    reelles.some(
      (v) =>
        v.textId !== textId ||
        !v.num ||
        !v.etat ||
        !v.dateDebut ||
        !v.dateFin ||
        v.dateFin <= v.dateDebut ||
        !v.versionIds.every(connue),
    )
  )
    return incomplet
  const datees = reelles
    .filter((v) => normalizeNum(v.num ?? '') === num)
    .sort((a, b) => (a.dateDebut ?? '').localeCompare(b.dateDebut ?? ''))
  // Deux versions du même numéro ne coexistent jamais.
  if (datees.some((v, i) => i > 0 && (v.dateDebut ?? '') < (datees[i - 1]?.dateFin ?? ''))) return incomplet
  const rang = datees.findIndex((v) => (v.dateDebut ?? '') <= debut && debut < (v.dateFin ?? ''))
  const vise = datees[rang]
  if (!vise) return sans
  let k = rang
  while (datees[k + 1]?.dateDebut === datees[k]?.dateFin) k++
  const [derniere, apres] = [datees[k], datees[k + 1]]
  if (!derniere || !apres?.dateDebut) return sans
  // Seule la dernière version de l'ancien article porte sa fin ; une version close au milieu de la suite contredit LEGI.
  if (datees.slice(rang, k).some((v) => FINIE.has(v.etat ?? ''))) return incomplet
  if (!FINIE.has(derniere.etat ?? '')) return incomplet
  // Depuis le réemploi, le numéro ne doit plus s'interrompre ni finir avant sa dernière version : sinon le texte actuel n'est pas celui
  // du réemploi.
  const suite = datees.slice(k + 1)
  if (
    suite.some((v, i) => i > 0 && v.dateDebut !== suite[i - 1]?.dateFin) ||
    suite.slice(0, -1).some((v) => FINIE.has(v.etat ?? ''))
  )
    return sans
  return { etat: 'reemploi', vise, fin: derniere, reprise: apres.dateDebut, suite }
}

/** Où mènent les liens CITATION que LEGI attache à ce numéro. Ils ne disent pas quel article le texte visait à l'origine. */
export type Liens = {
  ancien: string[]
  nouveau: string[]
  autre: string[]
  divergents: string[]
  non_resolus: number
}
function liensDe(
  ctx: SweepContext,
  source: Version,
  num: string,
  h: { vise: Version; fin: Version; suite: Version[] },
) {
  const liens: Liens = { ancien: [], nouveau: [], autre: [], divergents: [], non_resolus: 0 }
  const suite = new Set(h.suite.map((v) => v.id))
  for (const l of ctx.citations.get(source.id) ?? []) {
    // LEGI peut taire le numéro du lien : la cible le donne. Si les deux existent et diffèrent, on ne choisit pas.
    const cible = l.targetId ? ctx.versions.get(l.targetId) : undefined
    const nums = [l.targetNum, cible?.num].flatMap((n) => (n ? [normalizeNum(n)] : []))
    if (!nums.includes(num)) continue
    if (cible && nums.some((n) => n !== num)) liens.divergents.push(cible.id)
    else if (!cible) liens.non_resolus++
    else if (suite.has(cible.id)) liens.nouveau.push(cible.id)
    else if (
      cible.textId === h.vise.textId &&
      normalizeNum(cible.num ?? '') === num &&
      (cible.dateDebut ?? '') <= (h.fin.dateDebut ?? '')
    )
      liens.ancien.push(cible.id)
    else liens.autre.push(cible.id)
  }
  const tri = (ids: string[]) => [...new Set(ids)].sort()
  return {
    ...liens,
    ancien: tri(liens.ancien),
    nouveau: tri(liens.nouveau),
    autre: tri(liens.autre),
    divergents: tri(liens.divergents),
  }
}

/** Le texte est celui de son empreinte, et les alinéas lus sont ceux de ce texte. */
const intact = (v: Version) =>
  sha256Hex(v.contentText) === v.textSha256 && normalizeLegalText(v.paragraphs.join(' ')) === v.contentText

export function planifier(ctx: SweepContext, options: ScanOptions = {}) {
  const dates = new Map(ctx.codes.map((c) => [c.textId, c.asOf]))
  const plans = new Map<string, Plan>()
  const incomplets = new Set<string>()
  let articles = 0
  for (const source of ctx.inForce) {
    if (options.only && !options.only.has(source.id)) continue
    if (options.codes && !options.codes.has(source.code)) continue
    articles++
    // Avant toute lecture : un texte altéré peut avoir perdu la citation, et son silence ne prouverait rien.
    if (!source.paragraphs.length || !intact(source)) {
      incomplets.add(source.id)
      continue
    }
    const date = dates.get(source.textId)
    if (!source.dateDebut || !date || isConcordanceTable(source.paragraphs)) continue
    for (const [i, { text, isQuoted }] of paragraphsWithQuoteState(
      source.sentenceParagraphs ?? source.paragraphsWithBreaks ?? source.paragraphs,
    ).entries()) {
      for (const c of extractCitations(text)) {
        if (isQuoted(c.matchStart) || c.rangeRole) continue
        const textId = targetTextId(ctx, source, c)
        if (!textId) continue
        // Deux codes lus à deux dates : aucune comparaison n'est possible, et ce silence ne prouve rien.
        if (dates.get(textId) !== date) {
          incomplets.add(source.id)
          continue
        }
        const citation = excerptAround(text, c.start, c.end)
        const autour = text.slice(Math.max(0, c.start - 160), c.end + 160)
        if (hintsAround(text, c.start, c.end).length || TEMPORAL.test(autour)) continue
        const versions = [...new Set(lineagesWithNum(ctx, textId, c.num).flatMap((l) => l.versions))]
        const actuels = versions.filter((v) => v.inForce && v.num && normalizeNum(v.num) === c.num)
        const actuel = actuels[0]
        if (actuel?.id === source.id) continue
        const h = histoire(versions, c.num, source.dateDebut, textId, (id) => ctx.versions.has(id))
        // Ne rien conclure : un constat enregistré auparavant ne doit pas être retiré sur une histoire incomplète.
        if (h.etat === 'incomplet' || actuels.length > 1) {
          incomplets.add(source.id)
          continue
        }
        // Le texte en vigueur doit venir de ce réemploi. Une version future déjà annoncée ne change rien.
        if (!actuel || h.etat === 'sans' || !h.suite.some((v) => v.id === actuel.id)) continue
        const cle = `${source.id}|${h.vise.textId}|${c.num}`
        if (!plans.has(cle))
          plans.set(cle, {
            source,
            alinea: i + 1,
            citation,
            vise: h.vise,
            fin: h.fin,
            reprise: h.reprise,
            actuel,
            date,
            liens: liensDe(ctx, source, c.num, h),
          })
      }
    }
  }
  return { plans: [...plans.values()], incomplets, articles }
}

type Prepare = ReturnType<typeof planifier> & { textes: Map<string, string> }

async function prepare(ctx: SweepContext, options: ScanOptions = {}): Promise<Prepare> {
  const p = planifier(ctx, options)
  const textes = new Map<string, string>()
  const ids = [...new Set(p.plans.map((x) => x.vise.id))]
  const db = dbOf(ctx)
  if (ids.length && !db) throw new Error(`${NAME} : textes anciens indisponibles hors contexte DB.`)
  if (ids.length && db)
    for (const r of await db
      .select({ id: legalArticle.id, texte: legalArticle.contentText })
      .from(legalArticle)
      .where(inArray(legalArticle.id, ids)))
      textes.set(r.id, r.texte)
  return { ...p, textes }
}

const debutDe = (t: string) => (t.length > 240 ? `${t.slice(0, 240).replace(/\s+\S*$/, '')} […]` : t)

export function scan(_ctx: SweepContext, _options: ScanOptions = {}, pret?: unknown): ScanResult {
  const p = pret as Prepare | undefined
  if (!p || !(p.textes instanceof Map)) throw new Error(`${NAME} : textes anciens non chargés.`)
  const candidates: Candidate[] = []
  const incomplets = new Set(p.incomplets)
  let reprises = 0
  for (const { source, alinea, citation, vise, fin, reprise, actuel, date, liens } of p.plans) {
    const ancien = p.textes.get(vise.id)
    // Sans les trois textes intacts, aucune comparaison. La citation doit aussi se lire dans le HTML dont vient le texte normalisé.
    if (
      !ancien ||
      sha256Hex(ancien) !== vise.textSha256 ||
      sha256Hex(actuel.contentText) !== actuel.textSha256 ||
      !intact(source) ||
      !source.contentText.includes(citation.cited)
    ) {
      incomplets.add(source.id)
      continue
    }
    const communs = motsCommuns(ancien, actuel.contentText)
    if (communs >= REPRISE) {
      reprises++
      continue
    }
    const mort =
      fin.etat === 'TRANSFERE' ? 'a été transféré' : fin.etat === 'PERIME' ? 'est périmé' : 'a été abrogé'
    candidates.push({
      type: 'REF_MORTE',
      subtype: 'numero_reutilise',
      sourceId: source.id,
      // LEGI rattache le renvoi au nouvel article, ou à un autre : l'indice contraire est montré et le signal baisse.
      signal:
        liens.nouveau.length + liens.autre.length + liens.divergents.length > 0
          ? 'faible'
          : fin.etat === 'ABROGE' && communs < 0.3 && liens.non_resolus === 0
            ? 'fort'
            : 'moyen',
      fingerprintParts: [source.id, vise.id],
      legalUnits: [legalUnit(source), legalUnit(vise), legalUnit(actuel)],
      claim: `Au ${date}, l’article ${source.num} du ${source.code} renvoie à l’article ${vise.num} du ${vise.code}. L’article visé à l’entrée en vigueur de ce texte (${source.dateDebut}) ${mort} le ${fin.dateFin}. Le même numéro désigne depuis le ${reprise} un autre texte.`,
      proof: {
        method: `${NAME}@${VERSION}`,
        projection_date: date,
        source: { ...versionRef(source), text_sha256: source.textSha256 },
        target: { ...versionRef(vise), text_sha256: vise.textSha256 },
        target_last: { ...versionRef(fin), text_sha256: fin.textSha256 },
        projected_target: { ...versionRef(actuel), text_sha256: actuel.textSha256 },
        citation: { paragraph: alinea, ...citation },
        texte_vise: debutDe(ancien),
        texte_actuel: debutDe(actuel.contentText),
        reemploi: reprise,
        liens_citation_legi: liens,
        mots_communs: Math.round(communs * 100) / 100,
        reading:
          'Le numéro a été interrompu puis réemployé. La différence de sujet est mesurée par les mots communs aux deux textes, sans lecture juridique. Les liens CITATION de LEGI suivent le numéro et non l’intention d’origine : ceux qui mènent au nouveau texte sont montrés et abaissent le signal. Une disposition de coordination, dans un texte que nous n’ingérons pas, peut dire à quel article le renvoi correspond désormais.',
      },
    })
  }
  return {
    candidates,
    incomplete: [...incomplets],
    stats: {
      articles_controles: p.articles,
      numeros_reemployes: p.plans.length,
      reprises_probables: reprises,
    },
  }
}

export const detector: Detector = {
  name: NAME,
  version: VERSION,
  family: NAME,
  types: ['REF_MORTE'],
  describe: 'Renvois vers un article abrogé dont le numéro désigne aujourd’hui un autre texte.',
  prepare,
  scan,
}
