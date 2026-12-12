/**
 * Contexte de balayage : tout ce que lisent les détecteurs, chargé une fois depuis Postgres.
 * `buildContext` est pure (testable sans base) ; `loadContext` l'alimente depuis `bugdeloi`.
 *
 * Règle « en vigueur » : `isInForce` de @bugdeloi/core, à la date de projection (`legi_state.as_of`)
 * du code de la version — jamais `etat = 'VIGUEUR'` seul. `loadContext` contrôle qu'elle retient
 * exactement les mêmes versions que `articleInForce()` (SQL) et s'arrête sinon.
 */
import { CODES, isInForce, NEVER_IN_FORCE_ETATS, normalizeLegalText } from '@bugdeloi/core/legi'
import {
  articleInForce,
  type Db,
  legalArticle,
  legalLink,
  legalSection,
  legalText,
  legiState,
} from '@bugdeloi/db'
import { and, inArray, isNull, notInArray, or, sql } from 'drizzle-orm'
import { normalizeNum } from './citations.ts'
import { paragraphsOf, sentenceParagraphsOf } from './text.ts'
import type { CodeState, Lineage, LinkRow, SweepContext, Version } from './types.ts'

export interface ArticleRow {
  id: string
  textId: string
  num: string | null
  sectionId?: string | null
  position?: number
  cgiAnnex?: boolean | null
  etat: string | null
  dateDebut: string | null
  dateFin: string | null
  versionIds: string[]
  textSha256: string
}

export interface SectionRow {
  id: string
  textId: string
  parentId: string | null
  path: string
  depth: number
  position: number
  title: string
  etat?: string | null
  dateDebut?: string | null
  dateFin?: string | null
}

export type SectionKind =
  | 'partie'
  | 'livre'
  | 'titre'
  | 'chapitre'
  | 'section'
  | 'sous-section'
  | 'paragraphe'
  | 'sous-paragraphe'

export interface SectionNode {
  id: string
  textId: string
  parentId: string | null
  path: string
  depth: number
  position: number
  title: string
  kind: SectionKind | null
  /** Articles en vigueur rattachés directement à cette section, triés par `position`. */
  articles: Version[]
  /** Sections filles directes en vigueur, triées par `position`. */
  children: SectionNode[]
  /** Vrai si deux articles en vigueur de cette section partagent la même `position`. */
  ambiguousOrder: boolean
}

export interface SectionIndex {
  sections: Map<string, SectionNode>
  articleSection: Map<string, { sectionId: string; position: number; index: number }>
  articlesInSubtree(sectionId: string): Version[]
}

const sectionIndexes = new WeakMap<SweepContext, SectionIndex>()
const contextDbs = new WeakMap<SweepContext, Db>()

/** Base dont le contexte a été chargé : pour les détecteurs qui lisent l'historique des versions. */
export function dbOf(ctx: SweepContext): Db | undefined {
  return contextDbs.get(ctx)
}

/** Index des sections LEGI associé au contexte, si les sections ont été chargées. */
export function sectionIndexOf(ctx: SweepContext): SectionIndex | undefined {
  return sectionIndexes.get(ctx)
}

export function classifySectionKind(title: string): SectionKind | null {
  const t = title.trim()
  if (/^sous-section(?![\p{L}])/iu.test(t)) return 'sous-section'
  if (/^section(?![\p{L}])/iu.test(t)) return 'section'
  if (/^chapitre(?![\p{L}])/iu.test(t)) return 'chapitre'
  if (/^titre(?![\p{L}])/iu.test(t)) return 'titre'
  if (/^livre(?![\p{L}])/iu.test(t)) return 'livre'
  if (/^sous-paragraphe(?![\p{L}])/iu.test(t)) return 'sous-paragraphe'
  if (/^paragraphe(?![\p{L}])/iu.test(t)) return 'paragraphe'
  if (
    /^(?:partie(?![\p{L}])|(?:première|deuxième|troisième|quatrième|cinquième|\d+(?:re|ère|e|ème))\s+partie(?![\p{L}]))/iu.test(
      t,
    )
  )
    return 'partie'
  return null
}

export interface ContentRow {
  id: string
  contentText: string
  contentHtml: string
}

export interface ContextInput {
  codes: CodeState[]
  articles: ArticleRow[]
  contents: ContentRow[]
  /**
   * Contenu des versions hors vigueur à la projection de leur code, mais à venir ou en vigueur à partir
   * d'une projection possible du code citant.
   */
  upcomingContents?: ContentRow[]
  sections?: SectionRow[]
  citations: LinkRow[]
  endOfLife: LinkRow[]
}

/** Types de liens qui décrivent la fin de vie d'une version (cible = texte ou article de remplacement). */
export const END_OF_LIFE_LINKS = [
  'ABROGE',
  'ABROGATION',
  'TRANSFERE',
  'TRANSFERT',
  'DEPLACE',
  'DEPLACEMENT',
  'PERIME',
  'PEREMPTION',
  'DISJOINT',
  'DISJONCTION',
  'ANNULATION',
] as const

class UnionFind {
  private parent = new Map<string, string>()
  find(x: string): string {
    let p = this.parent.get(x)
    if (p === undefined) {
      this.parent.set(x, x)
      return x
    }
    let root = x
    while (p !== undefined && p !== root) {
      root = p
      p = this.parent.get(root)
    }
    // compression de chemin
    let cur = x
    while (cur !== root) {
      const next = this.parent.get(cur) as string
      this.parent.set(cur, root)
      cur = next
    }
    return root
  }
  union(a: string, b: string) {
    const ra = this.find(a)
    const rb = this.find(b)
    if (ra === rb) return
    const [lo, hi] = ra < rb ? [ra, rb] : [rb, ra] // la racine est le plus petit identifiant
    this.parent.set(hi as string, lo as string)
  }
}

const byStart = (a: Version, b: Version) =>
  (a.dateDebut ?? '').localeCompare(b.dateDebut ?? '') ||
  (a.dateFin ?? '').localeCompare(b.dateFin ?? '') ||
  a.id.localeCompare(b.id)

export function buildContext(input: ContextInput): SweepContext {
  const asOfByText = new Map(input.codes.map((c) => [c.textId, c.asOf]))
  const codeByText = new Map(input.codes.map((c) => [c.textId, c.code]))
  const contents = new Map(input.contents.map((c) => [c.id, c]))
  const upcomingContents = new Map((input.upcomingContents ?? []).map((c) => [c.id, c]))
  const projections = [...new Set(asOfByText.values())]

  const versions = new Map<string, Version>()
  for (const a of input.articles) {
    const asOf = asOfByText.get(a.textId)
    const inForce = asOf ? isInForce(a, asOf) : false
    const content = inForce ? contents.get(a.id) : undefined
    const hasAttributedBreak = content && /<br\s+[^\s/>]/i.test(content.contentHtml)
    const upcoming =
      !inForce &&
      asOf &&
      projections.some((date) => (a.dateDebut && a.dateDebut > date) || isInForce(a, date))
        ? upcomingContents.get(a.id)
        : undefined
    versions.set(a.id, {
      id: a.id,
      textId: a.textId,
      code: codeByText.get(a.textId) ?? a.textId,
      num: a.num,
      cgiAnnex: a.cgiAnnex,
      etat: a.etat,
      dateDebut: a.dateDebut,
      dateFin: a.dateFin,
      versionIds: a.versionIds,
      textSha256: a.textSha256,
      inForce,
      contentText: content?.contentText ?? upcoming?.contentText ?? '',
      paragraphs: content ? paragraphsOf(content.contentHtml) : [],
      sentenceParagraphs:
        content && /<p\b/i.test(content.contentHtml) && /<br\b/i.test(content.contentHtml)
          ? sentenceParagraphsOf(content.contentHtml)
          : undefined,
      citationText: hasAttributedBreak
        ? normalizeLegalText(content.contentHtml.replace(/<br\b[^>]*>/gi, ' '))
        : undefined,
      paragraphsAfterTables:
        content && /<\/table>/i.test(content.contentHtml)
          ? paragraphsOf(
              content.contentHtml.replace(/<\/table>(?=\s*(?:<\/?div\b[^>]*>\s*)*<p\b)/gi, '</table></p>'),
              true,
            )
          : undefined,
      paragraphsWithBreaks: hasAttributedBreak ? paragraphsOf(content.contentHtml, true) : undefined,
    })
  }

  // Lignées : composantes connexes des blocs VERSIONS. Les blocs des anciennes versions sont
  // incomplets, d'où l'union de tous (voir docs/notes/sweep.md).
  const uf = new UnionFind()
  for (const v of versions.values()) {
    uf.find(v.id)
    for (const other of v.versionIds) uf.union(v.id, other)
  }
  const groups = new Map<string, Version[]>()
  for (const v of versions.values()) {
    const root = uf.find(v.id)
    const list = groups.get(root)
    if (list) list.push(v)
    else groups.set(root, [v])
  }

  const lineageOf = new Map<string, Lineage>()
  const lineages: Lineage[] = []
  const lineagesByNum = new Map<string, Lineage[]>()
  for (const members of groups.values()) {
    members.sort(byStart)
    const first = members[0] as Version
    const asOf = asOfByText.get(first.textId) ?? ''
    const nums = [...new Set(members.map((m) => (m.num ? normalizeNum(m.num) : '')).filter(Boolean))].sort()
    const lineage: Lineage = {
      id: members.map((m) => m.id).sort()[0] as string,
      textId: first.textId,
      code: first.code,
      versions: members,
      nums,
      inForce: members.filter((m) => m.inForce),
      upcoming: members.some(
        (m) =>
          Boolean(m.dateDebut && m.dateDebut > asOf) &&
          !(NEVER_IN_FORCE_ETATS as readonly string[]).includes(m.etat ?? ''),
      ),
      // Une version « mort-née » (jamais entrée en vigueur) ne dit rien de la fin de vie de l'article.
      last: (members.filter((m) => m.etat !== 'MODIFIE_MORT_NE').at(-1) ??
        members[members.length - 1]) as Version,
    }
    lineages.push(lineage)
    for (const m of members) lineageOf.set(m.id, lineage)
    // Identifiants cités par un bloc VERSIONS mais absents de la base : rattachés à la lignée.
    for (const m of members)
      for (const other of m.versionIds) if (!versions.has(other)) lineageOf.set(other, lineage)
    for (const n of nums) {
      const key = `${lineage.textId}|${n}`
      const list = lineagesByNum.get(key)
      if (list) list.push(lineage)
      else lineagesByNum.set(key, [lineage])
    }
  }
  lineages.sort((a, b) => a.id.localeCompare(b.id))

  const group = (rows: LinkRow[]) => {
    const m = new Map<string, LinkRow[]>()
    for (const r of rows) {
      const list = m.get(r.articleId)
      if (list) list.push(r)
      else m.set(r.articleId, [r])
    }
    return m
  }

  const ctx: SweepContext = {
    codes: input.codes,
    versions,
    lineageOf,
    lineages,
    lineagesByNum,
    inForce: [...versions.values()].filter((v) => v.inForce).sort((a, b) => a.id.localeCompare(b.id)),
    citations: group(input.citations),
    endOfLife: group(input.endOfLife),
  }
  if (input.sections?.length) {
    sectionIndexes.set(ctx, buildSectionIndex(input.sections, input.articles, versions, asOfByText))
  }
  return ctx
}

function buildSectionIndex(
  sectionRows: SectionRow[],
  articleRows: ArticleRow[],
  versions: Map<string, Version>,
  asOfByText: Map<string, string>,
): SectionIndex {
  const sections = new Map<string, SectionNode>()
  for (const row of sectionRows) {
    const asOf = asOfByText.get(row.textId)
    if (
      asOf &&
      (row.etat !== undefined || row.dateDebut !== undefined || row.dateFin !== undefined) &&
      !isInForce(
        { etat: row.etat ?? null, dateDebut: row.dateDebut ?? null, dateFin: row.dateFin ?? null },
        asOf,
      )
    ) {
      continue
    }
    sections.set(row.id, {
      id: row.id,
      textId: row.textId,
      parentId: row.parentId,
      path: row.path,
      depth: row.depth,
      position: row.position,
      title: row.title,
      kind: classifySectionKind(row.title),
      articles: [],
      children: [],
      ambiguousOrder: false,
    })
  }

  for (const node of sections.values()) {
    if (node.parentId) sections.get(node.parentId)?.children.push(node)
  }
  for (const node of sections.values()) {
    node.children.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
  }

  const posByArticle = new Map<string, { sectionId: string; position: number }>()
  for (const row of articleRows) {
    if (!row.sectionId || row.position === undefined) continue
    const v = versions.get(row.id)
    if (!v?.inForce) continue
    const sec = sections.get(row.sectionId)
    if (!sec) continue
    sec.articles.push(v)
    posByArticle.set(v.id, { sectionId: row.sectionId, position: row.position })
  }

  const articleSection = new Map<string, { sectionId: string; position: number; index: number }>()
  for (const sec of sections.values()) {
    sec.articles.sort((a, b) => {
      const pa = posByArticle.get(a.id)?.position ?? 0
      const pb = posByArticle.get(b.id)?.position ?? 0
      return pa - pb || a.id.localeCompare(b.id)
    })
    const seenPositions = new Set<number>()
    for (const [index, v] of sec.articles.entries()) {
      const pos = posByArticle.get(v.id)?.position ?? 0
      if (seenPositions.has(pos)) sec.ambiguousOrder = true
      seenPositions.add(pos)
      articleSection.set(v.id, { sectionId: sec.id, position: pos, index })
    }
  }

  const subtreeCache = new Map<string, Version[]>()
  const articlesInSubtree = (sectionId: string): Version[] => {
    const cached = subtreeCache.get(sectionId)
    if (cached) return cached
    const node = sections.get(sectionId)
    if (!node) return []
    const out: Version[] = [...node.articles]
    for (const child of node.children) {
      out.push(...articlesInSubtree(child.id))
    }
    subtreeCache.set(sectionId, out)
    return out
  }

  return { sections, articleSection, articlesInSubtree }
}

const shortOf = (textId: string) => Object.values(CODES).find((c) => c.id === textId)?.short ?? textId

const TNC_EXTRA_REGULATORY_LINK_TYPES = ['APPLICATION', 'VIST', 'TXT_SOURCE', 'SPEC_APPLI'] as const
const TNC_CORPUS_TEXT_ID = 'TNC_REGLEMENTAIRE'

export function isTncRegulatoryCode(code: CodeState): boolean {
  return (
    code.textId === TNC_CORPUS_TEXT_ID ||
    code.textId.startsWith('JORFTEXT') ||
    code.code === 'TNC' ||
    /^(?:décret|arrêté)(?![\p{L}])/iu.test(code.title)
  )
}

/** Charge le contexte depuis Postgres dans un seul instantané REPEATABLE READ. */
export async function loadContext(db: Db): Promise<SweepContext> {
  return db.transaction(
    async (tx) => {
      const [iso] = await tx.execute<{ level: string }>(
        sql`select current_setting('transaction_isolation') as level`,
      )
      if (iso?.level !== 'repeatable read' && iso?.level !== 'serializable') {
        throw new Error(
          `loadContext exige un instantané REPEATABLE READ (isolation active : ${iso?.level ?? 'inconnue'}).`,
        )
      }
      const stateRows = await tx
        .select({
          textId: legiState.textId,
          title: legalText.title,
          asOf: legiState.asOf,
          archive: legiState.archive,
          archiveSha256: legiState.archiveSha256,
          rowVersion: sql<string>`${legiState}.xmin::text`,
        })
        .from(legiState)
        .innerJoin(legalText, sql`${legalText.id} = ${legiState.textId}`)
      const codes: CodeState[] = stateRows
        .map((r) => ({
          textId: r.textId,
          code: shortOf(r.textId),
          title: r.title,
          asOf: r.asOf,
          archive: r.archive,
          archiveSha256: r.archiveSha256,
          rowVersion: r.rowVersion,
        }))
        .sort((a, b) => a.code.localeCompare(b.code))
      if (codes.length === 0) throw new Error('Aucun code ingéré (table legi_state vide).')

      const cgiAnnexSections = tx
        .select({ path: legalSection.path })
        .from(legalSection)
        .where(
          and(
            sql`${legalSection.textId} = ${CODES.CGI.id}`,
            sql`${legalSection.title} ~* '^annexe (i{1,3}|iv)([^[:alpha:]]|$)'`,
          ),
        )
        .as('cgi_annex')
      const articles: ArticleRow[] = await tx
        .select({
          id: legalArticle.id,
          textId: legalArticle.textId,
          num: legalArticle.num,
          sectionId: legalArticle.sectionId,
          position: legalArticle.position,
          // Le placement de la projection ne renseigne pas les anciennes versions sans section.
          cgiAnnex: sql<boolean | null>`case
        when legal_article.text_id = ${CODES.CGI.id} and legal_article.section_id is null then null
        else exists (
          select 1 from ${legalSection} join ${cgiAnnexSections}
            on legal_section.path <@ cgi_annex.path
          where legal_section.id = legal_article.section_id
        )
      end`,
          etat: legalArticle.etat,
          dateDebut: legalArticle.dateDebut,
          dateFin: legalArticle.dateFin,
          versionIds: legalArticle.versionIds,
          textSha256: legalArticle.textSha256,
        })
        .from(legalArticle)

      const sections: SectionRow[] = await tx
        .select({
          id: legalSection.id,
          textId: legalSection.textId,
          parentId: legalSection.parentId,
          path: sql<string>`${legalSection.path}::text`,
          depth: legalSection.depth,
          position: legalSection.position,
          title: legalSection.title,
          etat: legalSection.etat,
          dateDebut: legalSection.dateDebut,
          dateFin: legalSection.dateFin,
        })
        .from(legalSection)

      // Contenu : uniquement les versions en vigueur selon le prédicat SQL commun.
      const contents: ContentRow[] = await tx
        .select({
          id: legalArticle.id,
          contentText: legalArticle.contentText,
          contentHtml: legalArticle.contentHtml,
        })
        .from(legalArticle)
        .where(articleInForce())
      // Versions à venir, et versions closes en vigueur à la date de projection d'un autre code (elles finissent
      // entre la première et la dernière date de projection) : filtrées ensuite par `buildContext`.
      const dates = codes.map((c) => c.asOf).sort()
      const earliest = dates[0] as string
      const latest = dates.at(-1) as string
      const upcomingContents: ContentRow[] = await tx
        .select({
          id: legalArticle.id,
          contentText: legalArticle.contentText,
          contentHtml: legalArticle.contentHtml,
        })
        .from(legalArticle)
        .where(
          and(
            or(
              sql`${legalArticle.dateDebut} > ${earliest}`,
              and(sql`${legalArticle.dateFin} > ${earliest}`, sql`${legalArticle.dateFin} <= ${latest}`),
            ),
            // Un état absent (NULL) est gardé, comme dans `isInForce` : `NULL NOT IN (…)` ne vaut pas vrai.
            or(isNull(legalArticle.etat), notInArray(legalArticle.etat, [...NEVER_IN_FORCE_ETATS])),
          ),
        )

      const citationRows = await tx
        .select({
          articleId: legalLink.articleId,
          typeLien: legalLink.typeLien,
          sens: legalLink.sens,
          targetId: legalLink.targetId,
          targetCid: legalLink.targetCid,
          targetNum: legalLink.targetNum,
          targetNature: legalLink.targetNature,
          label: legalLink.label,
          id: legalLink.id,
        })
        .from(legalLink)
        .innerJoin(legalArticle, sql`${legalArticle.id} = ${legalLink.articleId}`)
        .where(
          and(sql`${legalLink.typeLien} = 'CITATION'`, sql`${legalLink.sens} = 'source'`, articleInForce()),
        )
        .orderBy(legalLink.id)
      const endRows = await tx
        .select({
          articleId: legalLink.articleId,
          typeLien: legalLink.typeLien,
          sens: legalLink.sens,
          targetId: legalLink.targetId,
          targetCid: legalLink.targetCid,
          targetNum: legalLink.targetNum,
          targetNature: legalLink.targetNature,
          label: legalLink.label,
          id: legalLink.id,
        })
        .from(legalLink)
        .where(or(inArray(legalLink.typeLien, [...END_OF_LIFE_LINKS])))
        .orderBy(legalLink.id)

      const tncTextIds = codes.filter(isTncRegulatoryCode).map((c) => c.textId)
      const tncRegulatoryLinks = new Map<string, LinkRow[]>()
      if (tncTextIds.length > 0) {
        const extraRows = await tx
          .select({
            articleId: legalLink.articleId,
            typeLien: legalLink.typeLien,
            sens: legalLink.sens,
            targetId: legalLink.targetId,
            targetCid: legalLink.targetCid,
            targetNum: legalLink.targetNum,
            targetNature: legalLink.targetNature,
            label: legalLink.label,
          })
          .from(legalLink)
          .innerJoin(legalArticle, sql`${legalArticle.id} = ${legalLink.articleId}`)
          .where(
            and(
              inArray(legalArticle.textId, tncTextIds),
              sql`${legalLink.sens} = 'source'`,
              inArray(legalLink.typeLien, [...TNC_EXTRA_REGULATORY_LINK_TYPES]),
            ),
          )
          .orderBy(legalLink.id)
        for (const row of extraRows) {
          const list = tncRegulatoryLinks.get(row.articleId)
          if (list) list.push(row)
          else tncRegulatoryLinks.set(row.articleId, [row])
        }
      }

      const strip = ({ id: _id, ...row }: (typeof citationRows)[number]): LinkRow => row
      const ctx = buildContext({
        codes,
        articles,
        contents,
        upcomingContents,
        sections,
        citations: citationRows.map(strip),
        endOfLife: endRows.map(strip),
      })
      if (tncTextIds.length > 0) ctx.tncRegulatoryLinks = tncRegulatoryLinks
      contextDbs.set(ctx, db)

      const sqlInForce = new Set(contents.map((c) => c.id))
      const jsInForce = new Set(ctx.inForce.map((v) => v.id))
      const diff =
        [...sqlInForce].filter((id) => !jsInForce.has(id)).length +
        [...jsInForce].filter((id) => !sqlInForce.has(id)).length
      if (diff !== 0) {
        throw new Error(
          `La règle « en vigueur » diverge : SQL ${sqlInForce.size} versions, JS ${jsInForce.size} (${diff} différences). Balayage interrompu.`,
        )
      }
      return ctx
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}
