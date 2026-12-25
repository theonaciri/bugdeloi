import { CODES, legifranceArticleUrl, sha256Hex } from '@bugdeloi/core/legi'
import { articleInForce, articleStatus, deskTask, legalArticle, legalText } from '@bugdeloi/db'
import { and, eq, inArray, isNotNull, ne, notInArray, type SQL, sql } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { translations } from './desk-translations.ts'
import { compiledCorpusArticles, frozenInterfaces, translationTaskId } from './interfaces.ts'

/**
 * Article ★ que BugDeLoi a aussi traduit. `promote-corpus` lui laisse le marqueur externe et consigne le fichier
 * fusionné dans `evidence.corpus` : le niveau seul ne montre pas que la traduction est faite.
 */
export const translatedReference = sql`(${articleStatus.level} = 'REF' and coalesce(${articleStatus.evidence} ? 'corpus', false))`

/** Article dont la traduction est déjà intégrée au corpus, d'après son identifiant LEGI. */
function translationIntegrated(legiarti: SQL | AnyPgColumn) {
  return sql`exists (select 1 from ${articleStatus} where ${articleStatus.articleId} = ${legiarti}
    and (${articleStatus.level} in ('N2', 'N3', 'N4') or ${translatedReference}))`
}

/**
 * Tâche de traduction dont l'article est déjà traduit, par exemple par une PR faite hors du guichet. Une reprise
 * demandée (`retraduction`) remplace la traduction publiée : elle reste à faire.
 */
export const alreadyTranslatedTask = sql`(${deskTask.role} = 'translate' and ${deskTask.payload}->'retraduction' is null
  and ${translationIntegrated(sql`${deskTask.payload}->>'node'`)})`

/**
 * Écarte une analyse ou une traduction rendue dont l'étape a été franchie entre-temps par une autre voie, et une
 * traduction qui attend une nouvelle fiche (priorité négative) : le guichet ne la donnerait pas.
 */
export const neededDeskTask = sql`(${deskTask.priority} >= 0 and not ${alreadyTranslatedTask}
  and not (${deskTask.role} = 'analyst' and not ${deskTask.payload} ? 'revision' and exists (select 1 from ${articleStatus}
    where ${articleStatus.articleId} = ${deskTask.payload}->>'node' and ${articleStatus.level} <> 'N0')))`

/**
 * Articles pour lesquels le guichet créerait une tâche au prochain appel.
 * Traduction : interface figée (fiche d'analyse fusionnée ou liste manuelle), texte inchangé depuis
 * l'analyse, aucune tâche de traduction déjà inscrite, article pas encore traduit (niveau N2, ou ★ traduit).
 * Oracle : article au niveau N2 dans le corpus compilé, pas encore N3, sans tâche oracle inscrite.
 */
export function newDeskTaskFilter(role: 'analyst' | 'translate' | 'oracle') {
  if (role === 'oracle') {
    const compiled = [...compiledCorpusArticles().keys()]
    if (compiled.length === 0) return sql`false`
    return and(
      articleInForce(),
      inArray(legalArticle.id, compiled),
      sql`exists (select 1 from ${articleStatus} where ${articleStatus.articleId} = ${legalArticle.id}
        and (${articleStatus.level} = 'N2'
          or (${articleStatus.level} = 'N4' and not coalesce(${articleStatus.evidence} ? 'oracles', false))))`,
      sql`not exists (select 1 from ${deskTask}
        where ${deskTask.role} = 'oracle' and ${deskTask.payload}->>'node' = ${legalArticle.id})`,
    )
  }
  if (role === 'translate') {
    const specs = [...frozenInterfaces().values()]
    if (specs.length === 0) return sql`false`
    // Une seule donnée JSON {LEGIARTI: empreinte} au lieu d'une liste de milliers de paires : la
    // requête paramétrée garde un plan stable quand le corpus grandit (la liste en `values`
    // dépassait le statement_timeout de 10 s au-delà de ~5 000 interfaces).
    const hashes = JSON.stringify(Object.fromEntries(specs.map((s) => [s.legiarti, s.hash])))
    return and(
      sql`${legalArticle.id} in (select jsonb_object_keys(${hashes}::jsonb))`,
      articleInForce(),
      sql`${legalArticle.textSha256} = (${hashes}::jsonb ->> ${legalArticle.id})`,
      sql`not exists (select 1 from ${deskTask}
        where ${deskTask.role} = 'translate' and ${deskTask.payload}->>'node' = ${legalArticle.id})`,
      sql`not ${translationIntegrated(legalArticle.id)}`,
    )
  }
  return and(
    articleInForce(),
    isNotNull(legalArticle.sectionId),
    isNotNull(legalArticle.num),
    eq(legalArticle.type, 'AUTONOME'),
    ne(legalArticle.contentText, ''),
    sql`case when octet_length(${legalArticle.contentText}) <= 32
      then ${legalArticle.contentText} !~* '^(article )?réservé[. ]*$' else true end`,
    notInArray(
      legalArticle.id,
      translations.map((spec) => spec.legiarti),
    ),
    sql`not exists (select 1 from ${deskTask} where ${deskTask.id} = 'analyst-' || ${legalArticle.id})`,
    sql`not exists (select 1 from ${articleStatus}
      where ${articleStatus.articleId} = ${legalArticle.id} and ${articleStatus.level} <> 'N0')`,
  )
}

/** Ordre des tâches inscrites, partagé par le guichet et la page /taches : une tâche rendue ou abandonnée attend son tour. */
export const returnedTaskOrder = [sql`${deskTask.touchedAt} asc nulls first`, sql`${deskTask.id} asc`]

/** Écarte les tâches dont une version ou une empreinte LEGI n'est plus courante. */
export const currentDeskTask = sql`not exists (
  select 1 from jsonb_array_elements(${deskTask.payload}->'legal_units') as units(unit)
  where not exists (
    select 1 from ${legalArticle}
    where ${legalArticle.id} = unit->>'legiarti'
      and ${legalArticle.textSha256} = unit->>'text_sha256'
      and ${legalArticle.dateDebut}::text = unit->>'date_debut'
      and ${articleInForce()}
  )
)`

export const taskArticle = {
  id: legalArticle.id,
  sectionId: legalArticle.sectionId,
  textId: legalArticle.textId,
  dateDebut: legalArticle.dateDebut,
  dateFin: legalArticle.dateFin,
  text: legalArticle.contentText,
  hash: legalArticle.textSha256,
  articleNumber: legalArticle.num,
  codeTitle: legalText.title,
  versionIds: legalArticle.versionIds,
  notaHtml: legalArticle.notaHtml,
}

/** Autre version LEGI du même article : la comparer lève souvent un doute de ponctuation ou de mise en forme. */
export interface OtherVersion {
  legiarti: string
  date_debut: string | null
  date_fin: string | null
  source_url: string
}

type TaskArticle = Pick<typeof legalArticle.$inferSelect, 'id' | 'dateDebut' | 'dateFin'> & {
  text: string
  hash: string
  articleNumber: string | null
  codeTitle: string
  notaHtml?: string | null
}

const NOTA_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  euro: '€',
  deg: '°',
  sect: '§',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  ndash: '–',
  mdash: '\u2014',
  hellip: '…',
  oelig: 'œ',
  OElig: 'Œ',
  le: '≤',
  ge: '≥',
}

/** Note officielle LEGI en texte simple : entrée en vigueur, abrogation différée, champ d'application. */
export function notaText(html: string | null | undefined): { nota?: string } {
  if (!html) return {}
  const decoded = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-zA-Z]+));/gi, (raw, dec, hex, name) => {
      if (dec !== undefined || hex !== undefined) {
        const cp = Number.parseInt(dec ?? hex, dec !== undefined ? 10 : 16)
        if (cp >= 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)) return String.fromCodePoint(cp)
        return raw
      }
      return NOTA_ENTITIES[name] ?? raw
    })
  const nota = decoded
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/[\u00a0\u202f\u2007\u2009]/g, ' ')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
  return nota ? { nota } : {}
}

/** Chemin hiérarchique des sections Légifrance, omis quand la liste est vide. */
export function sectionPathField(sections: string[]): { section_path?: string[] } {
  const cleaned = sections.map((s) => s.trim()).filter(Boolean)
  return cleaned.length > 0 ? { section_path: cleaned } : {}
}

/** `path` : chemin Catala calculé depuis l'arbre Légifrance quand l'interface n'en impose pas. */
/** Consigne et signature publique d'une tâche oracle, dérivées d'un même instantané compilé. */
export function oracleObjective(compiled: { interface: string; signature: string }): string {
  return `Rédiger des cas d’oracle YAML pour ${compiled.interface} sans lire le code du nœud (AGENTS.md §4.3). Au moins un cas doit provenir d’une source non-LLM (BOFiP, brochure officielle, OpenFisca, Inria, code M DGFiP). Interface publique :\n${compiled.signature}`
}

export function newDeskTask(
  row: TaskArticle,
  role: 'analyst' | 'translate' | 'oracle',
  path?: string,
  otherVersions: OtherVersion[] = [],
  sectionPath: string[] = [],
) {
  const spec = role === 'translate' ? frozenInterfaces().get(row.id) : undefined
  const compiled = role === 'oracle' ? compiledCorpusArticles().get(row.id) : undefined
  if (role === 'translate' && !spec) throw new Error(`Aucune interface figée pour ${row.id}`)
  if (role === 'oracle' && !compiled) throw new Error(`Aucun fichier Catala compilé pour ${row.id}`)
  if (!row.dateDebut || sha256Hex(row.text) !== row.hash) {
    throw new Error(`Version ou empreinte incohérente pour ${row.id}`)
  }
  if (role === 'oracle' && compiled) {
    const code = (codeShort(row.codeTitle) ?? 'autres').toLowerCase()
    return {
      id: `oracle-${row.id}`,
      role: 'oracle',
      payload: {
        node: row.id,
        legal_units: [
          {
            legiarti: row.id,
            date_debut: row.dateDebut,
            date_fin: row.dateFin,
            text: row.text,
            text_sha256: row.hash,
            source_url: legifranceArticleUrl(row.id),
          },
        ],
        interface: compiled.interface,
        module: compiled.moduleName,
        context_pack: {
          objective: oracleObjective(compiled),
          code_title: row.codeTitle,
          article_number: row.articleNumber,
          other_versions: otherVersions,
          ...notaText(row.notaHtml),
          ...sectionPathField(sectionPath),
        },
        blind_to: [compiled.file],
        allowed_paths: [`oracles/${code}/${row.id.toLowerCase()}.yaml`],
      },
    } satisfies typeof deskTask.$inferInsert
  }
  return {
    id: spec ? translationTaskId(spec) : `analyst-${row.id}`,
    role,
    payload: {
      node: row.id,
      legal_units: [
        {
          legiarti: row.id,
          date_debut: row.dateDebut,
          date_fin: row.dateFin,
          text: row.text,
          text_sha256: row.hash,
          source_url: legifranceArticleUrl(row.id),
        },
      ],
      interface: spec?.interface ?? null,
      context_pack: {
        objective: spec
          ? `Traduire l’article en Catala selon l’interface figée ${spec.interface}. ${spec.signature}${
              spec.analysisFile ? ` Fiche d’analyse : ${spec.analysisFile}.` : ''
            }`
          : 'Proposer une interface typée et classer chaque alinéa : calculable, entrée d’appréciation ou hors périmètre motivé.',
        code_title: row.codeTitle,
        article_number: row.articleNumber,
        other_versions: otherVersions,
        ...notaText(row.notaHtml),
        ...sectionPathField(sectionPath),
      },
      blind_to: [],
      allowed_paths: [spec ? (spec.path ?? path ?? `${row.id}.catala_fr`) : `analyses/${row.id}.md`],
    },
  } satisfies typeof deskTask.$inferInsert
}

const SHORT_BY_TITLE = new Map<string, string>(Object.values(CODES).map((c) => [c.title, c.short]))
const SHORT_BY_ID = new Map<string, string>(Object.values(CODES).map((c) => [c.id, c.short]))

/** Sigle d'un code (« CGI ») à partir de son titre ou de son identifiant LEGITEXT. */
export function codeShort(titleOrId: string | null | undefined): string | null {
  if (!titleOrId) return null
  return SHORT_BY_ID.get(titleOrId) ?? SHORT_BY_TITLE.get(titleOrId.replace(/'/g, '’')) ?? null
}

/** Libellé court et lisible d'un article : « CGI art. 1657 ». */
export function articleLabel(code: string | null, num: string | null, legiarti: string | null): string {
  if (num) return `${code ? `${code} ` : ''}art. ${num}`
  return legiarti ?? 'article inconnu'
}

/** Libellé d'une tâche à partir de son contenu, sans requête. */
export function taskLabel(payload: {
  node?: string
  context_pack?: { code_title?: string; article_number?: string | null }
}): string {
  return articleLabel(
    codeShort(payload.context_pack?.code_title),
    payload.context_pack?.article_number ?? null,
    payload.node ?? null,
  )
}
