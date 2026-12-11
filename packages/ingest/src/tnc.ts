/**
 * Ingestion ciblée des décrets et arrêtés non codifiés (TNC_en_vigueur) depuis les archives LEGI DILA.
 *
 * Ne charge pas les centaines de milliers d'actes réglementaires sans rapport avec les codes ingérés :
 * ne retient que les décrets et arrêtés en vigueur (`isInForce`) portant un lien structuré
 * (`CITATION`, `APPLICATION`, `VIST`, `TXT_SOURCE`, `SPEC_APPLI`) ou une mention textuelle vers les
 * codes ciblés (CGI, CSS, CCH, CT, CASF).
 *
 * Modèle de stockage sans migration de schéma :
 * - Une ligne sentinelle `legal_text` (`id = 'TNC_REGLEMENTAIRE'`, `short_title = 'TNC'`) et une seule
 *   ligne `legi_state` épinglant le lot DILA et la date de projection (évite d'ajouter des milliers
 *   d'entrées dans `legi_state` et dans chaque certificat de balayage).
 * - Les métadonnées de chaque décret/arrêté retenu (`id = 'JORFTEXT…'`, titre, nature, dates) sont
 *   enregistrées dans `legal_text` ; ses articles et visas retenus vivent dans `legal_article`
 *   (`text_id = 'TNC_REGLEMENTAIRE'`, `section_id = 'JORFTEXT…'`, `article_key = 'JORFTEXT…:<num>'`)
 *   avec leurs liens filtrés dans `legal_link`.
 */
import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, mkdtemp, open, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import { CODES, isInForce, LEGIARTI_RE, legalTextHash, normalizeLegalText } from '@bugdeloi/core'
import { createSql, type Db, schema } from '@bugdeloi/db'
import { and, eq, getTableColumns, inArray, sql } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { drizzle } from 'drizzle-orm/postgres-js'
import { SaxesParser } from 'saxes'
import { extract } from 'tar-stream'
import { type Archive, archiveFromName, type Code, stagedArticles } from './archive.ts'
import { describeError } from './database.ts'
import { type Article, type ArticleDocument, type Link, parseDate, type TextDocument } from './xml.ts'

const { articleStatus, event, ingestRun, legalArticle, legalLink, legalText, legiState } = schema

export const TNC_CORPUS_TEXT_ID = 'TNC_REGLEMENTAIRE'
export const TNC_CORPUS_TITLE = 'Décrets et arrêtés non codifiés (LEGI TNC)'
const ALL_CODES = Object.keys(CODES) as Code[]
export const TNC_REGULATORY_NATURES = new Set(['DECRET', 'ARRETE'] as const)
export const TNC_RELEVANT_LINK_TYPES = new Set([
  'CITATION',
  'APPLICATION',
  'VIST',
  'TXT_SOURCE',
  'SPEC_APPLI',
] as const)

const CODE_TEXT_PATTERNS: Record<Code, RegExp> = {
  CGI: /code\s+g[ée]n[ée]ral\s+des\s+imp[ôo]ts/iu,
  CSS: /code\s+de\s+la\s+s[ée]curit[ée]\s+sociale/iu,
  CCH: /code\s+de\s+la\s+construction\s+et\s+de\s+l['’]habitation/iu,
  CT: /(?<![\p{L}])code\s+du\s+travail(?![\p{L}])(?!\s+(?:maritime|d['’]outre-mer|de\s+Mayotte)\b)/iu,
  CASF: /code\s+de\s+l['’]action\s+sociale\s+et\s+des\s+familles/iu,
}

const MAX_ENTRY_BYTES = 64 * 1024 * 1024
const utf8 = new TextDecoder('utf-8', { fatal: true })

type XmlNode = {
  name: string
  attributes: Record<string, string>
  children: XmlNode[]
  text: string
}

function readXml(xml: string, rootName: string): XmlNode {
  const parser = new SaxesParser()
  const document: XmlNode = { name: '', attributes: {}, children: [], text: '' }
  const stack = [document]
  let raw: { node: XmlNode; start: number; depth: number } | undefined

  parser.on('error', (error) => {
    throw error
  })
  parser.on('doctype', () => {
    throw new Error('DOCTYPE inattendu dans un XML LEGI')
  })
  parser.on('opentag', (tag) => {
    if (raw) {
      raw.depth++
      return
    }
    const node: XmlNode = { name: tag.name, attributes: tag.attributes, children: [], text: '' }
    stack.at(-1)?.children.push(node)
    stack.push(node)
    if (tag.name === 'CONTENU' && !tag.isSelfClosing) {
      raw = { node, start: parser.position, depth: 0 }
    }
  })
  parser.on('closetag', () => {
    if (raw && raw.depth > 0) {
      raw.depth--
      return
    }
    if (raw) {
      raw.node.text = xml.slice(raw.start, xml.lastIndexOf('</', parser.position - 1))
      raw = undefined
    }
    stack.pop()
  })
  function appendText(value: string) {
    const node = stack.at(-1)
    if (node && !raw) node.text += value
  }
  parser.on('text', appendText)
  parser.on('cdata', appendText)
  parser.write(xml).close()

  const root = document.children[0]
  if (root?.name !== rootName) throw new Error(`Racine XML attendue : ${rootName}`)
  return root
}

function at(node: XmlNode | undefined, ...path: string[]): XmlNode | undefined {
  for (const name of path) node = node?.children.find((entry) => entry.name === name)
  return node
}

function safeParseDate(value: string | undefined): string | null {
  if (!value) return null
  try {
    return parseDate(value)
  } catch {
    return null
  }
}

function extractLinks(liensNode: XmlNode | undefined, articleId: string): Link[] {
  if (!liensNode) return []
  const links: Link[] = []
  for (const node of liensNode.children) {
    if (node.name !== 'LIEN') continue
    const attrs = node.attributes
    const typeLien = attrs.typelien?.trim()
    const sens = attrs.sens?.trim()
    if (!typeLien || !sens) continue
    links.push({
      articleId,
      typeLien,
      sens,
      targetId: attrs.id || null,
      targetCid: attrs.cidtexte || null,
      targetNum: attrs.num || null,
      targetTextNum: attrs.numtexte || null,
      targetNature: attrs.naturetexte || null,
      targetNor: attrs.nortexte || null,
      targetDate: safeParseDate(attrs.datesignatexte),
      label: node.text.trim() || null,
    })
  }
  return links
}

export type TncTextDocument = {
  legiTextId: string
  cid: string
  text: TextDocument
  visasHtml: string
  visasText: string
  links: Link[]
}

export function parseTncText(xml: string, legiTextId: string, fallbackCid?: string): TncTextDocument {
  const root = readXml(xml, 'TEXTE_VERSION')
  const common = at(root, 'META', 'META_COMMUN')
  const id = at(common, 'ID')?.text.trim()
  if (id !== legiTextId) throw new Error(`Le XML de ${legiTextId} porte l’identifiant ${id}`)
  const chronicle = at(root, 'META', 'META_SPEC', 'META_TEXTE_CHRONICLE')
  const meta = at(root, 'META', 'META_SPEC', 'META_TEXTE_VERSION')
  const cid = at(chronicle, 'CID')?.text.trim() || fallbackCid || legiTextId
  const title = at(meta, 'TITREFULL')?.text.trim() || at(meta, 'TITRE')?.text.trim() || cid
  const num = at(chronicle, 'NUM')?.text.trim() || null
  const nature = at(common, 'NATURE')?.text.trim() || null
  const etat = at(meta, 'ETAT')?.text.trim() || null
  const dateDebut = safeParseDate(at(meta, 'DATE_DEBUT')?.text.trim())
  const dateFin = safeParseDate(at(meta, 'DATE_FIN')?.text.trim())
  const visasHtml = at(root, 'VISAS', 'CONTENU')?.text ?? ''
  const visasText = normalizeLegalText(visasHtml)
  const visasArticleId = `${cid}:VISAS`
  const links = extractLinks(at(meta, 'LIENS'), visasArticleId)
  return {
    legiTextId,
    cid,
    text: {
      id: cid,
      title,
      shortTitle: num,
      nature,
      etat,
      dateDebut,
      dateFin,
    },
    visasHtml,
    visasText,
    links,
  }
}

export type TncArticleDocument = {
  cid: string
  nature: string | null
  fallbackText: TextDocument
  document: ArticleDocument & { sectionId: string }
}

export function parseTncArticle(xml: string, articleId: string, folderCid: string): TncArticleDocument {
  const root = readXml(xml, 'ARTICLE')
  const id = at(root, 'META', 'META_COMMUN', 'ID')?.text.trim()
  if (id !== articleId) throw new Error(`Le XML de ${articleId} porte l’identifiant ${id}`)
  const meta = at(root, 'META', 'META_SPEC', 'META_ARTICLE')
  if (!meta) throw new Error('META_ARTICLE manquant')

  const texteCtx = at(root, 'CONTEXTE', 'TEXTE')
  const cid = texteCtx?.attributes.cid?.trim() || folderCid
  const nature = texteCtx?.attributes.nature?.trim() || null
  const textNum = texteCtx?.attributes.num?.trim() || null
  const titreNode = texteCtx?.children.find((n) => n.name === 'TITRE_TXT')
  const title = titreNode?.text.trim() || titreNode?.attributes.c_titre_court?.trim() || cid

  const num = at(meta, 'NUM')?.text.trim() || null
  const contentHtml = at(root, 'BLOC_TEXTUEL', 'CONTENU')?.text ?? ''
  const versions = at(root, 'VERSIONS')?.children.filter((node) => node.name === 'VERSION') ?? []
  const versionIds = versions.flatMap((version) =>
    version.children
      .filter((entry) => entry.name === 'LIEN_ART')
      .flatMap((entry) => {
        const versionId = entry.attributes.id
        if (!versionId || !LEGIARTI_RE.test(versionId)) return []
        return [versionId]
      }),
  )

  const article: Article = {
    id: articleId,
    textId: TNC_CORPUS_TEXT_ID,
    num,
    articleKey: num === null ? `${cid}:` : `${cid}:${num}`,
    etat: at(meta, 'ETAT')?.text.trim() || null,
    type: nature || at(meta, 'TYPE')?.text.trim() || null,
    dateDebut: safeParseDate(at(meta, 'DATE_DEBUT')?.text.trim()),
    dateFin: safeParseDate(at(meta, 'DATE_FIN')?.text.trim()),
    contentHtml,
    contentText: normalizeLegalText(contentHtml),
    textSha256: legalTextHash(contentHtml),
    notaHtml: at(root, 'NOTA', 'CONTENU')?.text ?? null,
    versionIds: [...new Set(versionIds)],
  }
  const links = extractLinks(at(root, 'LIENS'), articleId)

  return {
    cid,
    nature,
    fallbackText: {
      id: cid,
      title,
      shortTitle: textNum,
      nature,
      etat: 'VIGUEUR',
      dateDebut: article.dateDebut,
      dateFin: article.dateFin,
    },
    document: { article, links, sectionId: cid },
  }
}

export function isRegulatoryNature(nature: string | null | undefined): boolean {
  return Boolean(nature && (TNC_REGULATORY_NATURES as ReadonlySet<string>).has(nature.toUpperCase()))
}

export function filterRelevantLinks(links: Link[], targetCodeIds: ReadonlySet<string>): Link[] {
  return links.filter(
    (link) =>
      (TNC_RELEVANT_LINK_TYPES as ReadonlySet<string>).has(link.typeLien) &&
      Boolean(link.targetCid && targetCodeIds.has(link.targetCid)),
  )
}

export function mentionsTargetCode(text: string, codes: Code[]): boolean {
  return codes.some((code) => CODE_TEXT_PATTERNS[code].test(text))
}

const TNC_ENTRY_RE =
  /(?:^|\/)TNC_en_vigueur\/JORF\/TEXT\/(?:\d{2}\/){5}(JORFTEXT\d{12})\/(?:texte\/version\/(LEGITEXT\d{12})|article\/LEGI\/ARTI\/(?:\d{2}\/){5}(LEGIARTI\d{12}))\.xml$/

const TNC_DELETION_PATH_RE =
  /(?:^|\/)TNC_en_vigueur\/JORF\/TEXT\/(?:\d{2}\/){5}(JORFTEXT\d{12})(?:\/([^\s]*))?$/

const FAST_TEXT_NATURE_RE = /<NATURE>(DECRET|ARRETE)<\/NATURE>/
const FAST_ARTICLE_NATURE_RE = /<TEXTE\b[^>]*\bnature\s*=\s*(?:"(DECRET|ARRETE)"|'(DECRET|ARRETE)')/i

export type TncStagedEntry = ArticleDocument & { sectionId: string }

function stageTncEntries(path: string) {
  const pending: string[] = []
  let length = 0
  async function flush() {
    const file = await open(path, 'a')
    try {
      await file.appendFile(pending.join(''))
    } finally {
      await file.close()
    }
    pending.length = 0
    length = 0
  }
  return {
    append(entry: TncStagedEntry) {
      const line = `${JSON.stringify(entry)}\n`
      pending.push(line)
      length += line.length
      if (length >= 1024 * 1024) return flush()
    },
    finish() {
      if (pending.length) return flush()
    },
  }
}

export type TncScanStats = {
  entriesScanned: number
  tncTextFiles: number
  tncArticleFiles: number
  textsMatched: number
  visasMatched: number
  articlesMatched: number
  linksMatched: number
  byNature: Record<string, number>
  byLinkType: Record<string, number>
  deletedArticles: number
  deletedTexts: number
  durationMs: number
}

export type TncArchiveData = {
  codes: Code[]
  texts: Map<string, TextDocument>
  /** CIDs dont les métadonnées proviennent d'un fichier texte/version (et non d'un repli article). */
  authoritativeTextIds?: Set<string>
  articleIds: Set<string>
  articleFile?: string
  inMemoryEntries?: TncStagedEntry[]
  deletedArticleIds: Set<string>
  deletedTextCids: Set<string>
  /** Versions `texte/version/LEGITEXT….xml` supprimées par CID dans un incrément. */
  deletedTextVersions?: Map<string, Set<string>>
  /** Documents présents dans un incrément mais ne satisfaisant plus les critères TNC (à retirer s'ils étaient stockés). */
  obsoleteArticleIds?: Set<string>
  stats: TncScanStats
}

export type ReadTncOptions = {
  codes: Code[]
  asOf: string
  stageDir?: string
  keepInMemory?: boolean
  trackUnmatched?: boolean
  progress?: (message: string) => void
}

function readTncDeletions(
  source: string,
  directory: boolean,
  deletedArticleIds: Set<string>,
  deletedTextCids: Set<string>,
  deletedTextVersions: Map<string, Set<string>>,
) {
  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim().replace(/\s+D$/, '').replace(/\/$/, '')
    const match = TNC_DELETION_PATH_RE.exec(trimmed)
    if (!match?.[1]) continue
    const cid = match[1]
    const rel = (match[2] ?? '').replace(/\.xml$/, '')
    if (directory && !rel) {
      deletedTextCids.add(cid)
    } else {
      const art = /^article\/LEGI\/ARTI\/(?:\d{2}\/){5}(LEGIARTI\d{12})$/.exec(rel)
      if (art?.[1]) {
        deletedArticleIds.add(art[1])
        continue
      }
      const ver = /^texte\/version\/(LEGITEXT\d{12})$/.exec(rel)
      if (ver?.[1]) {
        let versions = deletedTextVersions.get(cid)
        if (!versions) {
          versions = new Set()
          deletedTextVersions.set(cid, versions)
        }
        versions.add(ver[1])
      }
    }
  }
}

function buildVisaEntry(doc: TncTextDocument, links: Link[]): TncStagedEntry {
  const article: Article = {
    id: `${doc.cid}:VISAS`,
    textId: TNC_CORPUS_TEXT_ID,
    num: 'VISAS',
    articleKey: `${doc.cid}:VISAS`,
    etat: doc.text.etat,
    type: doc.text.nature ? `${doc.text.nature}_VISAS` : 'TNC_VISAS',
    dateDebut: doc.text.dateDebut,
    dateFin: doc.text.dateFin,
    contentHtml: doc.visasHtml,
    contentText: doc.visasText,
    textSha256: legalTextHash(doc.visasHtml),
    notaHtml: null,
    versionIds: [doc.legiTextId],
  }
  return { article, links, sectionId: doc.cid }
}

/**
 * Lit une archive LEGI (.tar.gz) en flux et extrait uniquement les décrets et arrêtés en vigueur
 * liés aux codes ciblés (par lien structuré ou mention textuelle).
 */
export async function readTncArchive(path: string, options: ReadTncOptions): Promise<TncArchiveData> {
  const t0 = performance.now()
  const targetCodeIds = new Set<string>(options.codes.map((c) => CODES[c].id))
  const targetCodeList = [...targetCodeIds]

  const texts = new Map<string, TextDocument>()
  const authoritativeTextIds = new Set<string>()
  // Pour un même JORFTEXT, plusieurs versions LEGITEXT peuvent coexister : on retient la plus récente en vigueur.
  const bestTextDoc = new Map<string, { doc: TncTextDocument; links: Link[] }>()
  const articleIds = new Set<string>()
  const deletedArticleIds = new Set<string>()
  const deletedTextCids = new Set<string>()
  const deletedTextVersions = new Map<string, Set<string>>()
  const trackUnmatched = options.trackUnmatched ?? !basename(path).startsWith('Freemium_legi_global_')
  const seenTextVersions = trackUnmatched ? new Map<string, Set<string>>() : undefined
  const seenArticleIds = trackUnmatched ? new Set<string>() : undefined
  const obsoleteArticleIds = new Set<string>()
  const inMemoryEntries: TncStagedEntry[] | undefined = options.keepInMemory ? [] : undefined

  const articleFile = options.stageDir
    ? join(options.stageDir, `${TNC_CORPUS_TEXT_ID}-${randomUUID()}.jsonl`)
    : undefined
  const stager = articleFile ? stageTncEntries(articleFile) : undefined

  const stats: TncScanStats = {
    entriesScanned: 0,
    tncTextFiles: 0,
    tncArticleFiles: 0,
    textsMatched: 0,
    visasMatched: 0,
    articlesMatched: 0,
    linksMatched: 0,
    byNature: Object.create(null),
    byLinkType: Object.create(null),
    deletedArticles: 0,
    deletedTexts: 0,
    durationMs: 0,
  }

  const tar = extract()
  const done = pipeline(createReadStream(path), createGunzip(), tar)
  void done.catch(() => {})
  let parsed = 0

  const hasFastTarget = (xml: string) => {
    if (targetCodeList.some((id) => xml.includes(id)) || mentionsTargetCode(xml, options.codes)) return true
    const start = xml.indexOf('<CONTENU')
    if (start === -1) return false
    let end = -1
    for (const closeMatch of xml.matchAll(/<\/CONTENU[\t\r\n ]*>/g)) {
      if (closeMatch.index > start) end = closeMatch.index
    }
    if (end <= start) return true
    return mentionsTargetCode(normalizeLegalText(xml.slice(start, end)), options.codes)
  }

  try {
    for await (const entry of tar) {
      stats.entriesScanned++
      if (entry.header.type !== 'file') {
        entry.resume()
        continue
      }
      const name = entry.header.name
      const deletion = /(?:^|\/)liste_suppression_legi(_dossier)?\.dat$/.exec(name)
      const match = deletion ? null : TNC_ENTRY_RE.exec(name)
      if (!match && !deletion) {
        entry.resume()
        continue
      }
      try {
        const size = entry.header.size
        if (size === undefined || !Number.isSafeInteger(size) || size < 0 || size > MAX_ENTRY_BYTES) {
          throw new Error(`Taille d’entrée tar invalide : ${size}`)
        }
        const data = Buffer.allocUnsafe(size)
        let offset = 0
        for await (const chunk of entry) {
          offset += Buffer.from(chunk as Uint8Array).copy(data, offset)
        }
        if (offset !== size) throw new Error('Entrée tar incomplète')
        const xml = utf8.decode(data)

        if (deletion) {
          readTncDeletions(xml, Boolean(deletion[1]), deletedArticleIds, deletedTextCids, deletedTextVersions)
          continue
        }
        if (!match) continue
        const [, cid, legiTextId, articleId] = match
        if (!cid) continue

        if (legiTextId) {
          stats.tncTextFiles++
          if (seenTextVersions) {
            let versions = seenTextVersions.get(cid)
            if (!versions) {
              versions = new Set()
              seenTextVersions.set(cid, versions)
            }
            versions.add(legiTextId)
          }
          if (!FAST_TEXT_NATURE_RE.test(xml) || !hasFastTarget(xml)) continue
          const doc = parseTncText(xml, legiTextId, cid)
          if (seenTextVersions && doc.cid !== cid) {
            let versions = seenTextVersions.get(doc.cid)
            if (!versions) {
              versions = new Set()
              seenTextVersions.set(doc.cid, versions)
            }
            versions.add(legiTextId)
          }
          if (!isRegulatoryNature(doc.text.nature) || !isInForce(doc.text, options.asOf)) continue
          const links = filterRelevantLinks(doc.links, targetCodeIds)
          const mentions = mentionsTargetCode(doc.visasText, options.codes)
          if (links.length === 0 && !mentions) continue

          const prev = bestTextDoc.get(doc.cid)
          const replace =
            !prev ||
            (doc.text.dateDebut ?? '').localeCompare(prev.doc.text.dateDebut ?? '') > 0 ||
            ((doc.text.dateDebut ?? '') === (prev.doc.text.dateDebut ?? '') &&
              doc.legiTextId.localeCompare(prev.doc.legiTextId) > 0)
          if (replace) {
            bestTextDoc.set(doc.cid, { doc, links })
            texts.set(doc.cid, doc.text)
            authoritativeTextIds.add(doc.cid)
          }
        } else if (articleId) {
          stats.tncArticleFiles++
          seenArticleIds?.add(articleId)
          if (!FAST_ARTICLE_NATURE_RE.test(xml) || !hasFastTarget(xml)) continue
          const parsedArt = parseTncArticle(xml, articleId, cid)
          if (!isRegulatoryNature(parsedArt.nature) || !isInForce(parsedArt.document.article, options.asOf)) {
            continue
          }
          const links = filterRelevantLinks(parsedArt.document.links, targetCodeIds)
          const mentions = mentionsTargetCode(parsedArt.document.article.contentText ?? '', options.codes)
          if (links.length === 0 && !mentions) continue
          if (articleIds.has(articleId)) continue

          articleIds.add(articleId)
          if (!texts.has(parsedArt.cid)) texts.set(parsedArt.cid, parsedArt.fallbackText)
          const staged: TncStagedEntry = {
            article: parsedArt.document.article,
            links,
            sectionId: parsedArt.cid,
          }
          stats.articlesMatched++
          stats.linksMatched += links.length
          for (const l of links) stats.byLinkType[l.typeLien] = (stats.byLinkType[l.typeLien] ?? 0) + 1
          const flushed = stager?.append(staged)
          if (flushed) await flushed
          inMemoryEntries?.push(staged)
        }

        if (++parsed % 2_000 === 0) {
          Bun.gc(true)
          if (parsed % 10_000 === 0) options.progress?.(`  ${parsed} documents TNC examinés`)
        }
      } catch (error) {
        throw new Error(`${name} : ${error instanceof Error ? error.message : error}`, { cause: error })
      }
    }
    await done

    // Écrire les entrées VISAS retenues (une par décret/arrêté en vigueur).
    for (const { doc, links } of bestTextDoc.values()) {
      const visaEntry = buildVisaEntry(doc, links)
      articleIds.add(visaEntry.article.id)
      stats.visasMatched++
      stats.linksMatched += links.length
      for (const l of links) stats.byLinkType[l.typeLien] = (stats.byLinkType[l.typeLien] ?? 0) + 1
      const flushed = stager?.append(visaEntry)
      if (flushed) await flushed
      inMemoryEntries?.push(visaEntry)
    }

    await stager?.finish()

    if (seenTextVersions) {
      for (const [cid, versions] of seenTextVersions) {
        if (bestTextDoc.has(cid)) continue
        let target = deletedTextVersions.get(cid)
        if (!target) {
          target = new Set()
          deletedTextVersions.set(cid, target)
        }
        for (const v of versions) target.add(v)
      }
    }
    if (seenArticleIds) {
      for (const id of seenArticleIds) {
        if (!articleIds.has(id)) obsoleteArticleIds.add(id)
      }
    }

    stats.textsMatched = texts.size
    for (const text of texts.values()) {
      const nat = text.nature ?? 'INCONNU'
      stats.byNature[nat] = (stats.byNature[nat] ?? 0) + 1
    }
    stats.deletedArticles = deletedArticleIds.size
    stats.deletedTexts = deletedTextCids.size
    stats.durationMs = Math.round(performance.now() - t0)

    return {
      codes: [...options.codes],
      texts,
      authoritativeTextIds,
      articleIds,
      articleFile: articleIds.size > 0 ? articleFile : undefined,
      inMemoryEntries,
      deletedArticleIds,
      deletedTextCids,
      deletedTextVersions,
      obsoleteArticleIds,
      stats,
    }
  } catch (error) {
    tar.destroy()
    await done.catch(() => {})
    throw error
  }
}

function* batches<T>(values: Iterable<T>, size = 250): Generator<T[]> {
  let batch: T[] = []
  for (const value of values) {
    batch.push(value)
    if (batch.length === size) {
      yield batch
      batch = []
    }
  }
  if (batch.length) yield batch
}

async function* stagedTncBatches(data: TncArchiveData): AsyncGenerator<TncStagedEntry[]> {
  if (data.articleFile) {
    let batch: TncStagedEntry[] = []
    for await (const doc of stagedArticles(data.articleFile)) {
      batch.push(doc as TncStagedEntry)
      if (batch.length === 250) {
        yield batch
        batch = []
      }
    }
    if (batch.length) yield batch
    return
  }
  if (data.inMemoryEntries) {
    yield* batches(data.inMemoryEntries, 250)
  }
}

function excluded<T extends Record<string, AnyPgColumn>>(columns: T, keys: (keyof T)[]) {
  return Object.fromEntries(
    keys.map((key) => [key, sql`excluded.${sql.identifier(columns[key]?.name ?? '')}`]),
  )
}

const articleColumns = getTableColumns(legalArticle)
const textColumns = getTableColumns(legalText)

export type TncApplyInput = { archive: Archive; sha256: string; asOf: string; rebuild?: boolean }
export type TncDbTransaction = Parameters<Parameters<Db['transaction']>[0]>[0]

export async function withTncDatabase<T>(run: (db: Db) => Promise<T>, url?: string): Promise<T> {
  const client = createSql(url, { max: 1, idle_timeout: 0, max_lifetime: 0 })
  const db = drizzle(client, { schema })
  try {
    await db.execute(sql`select pg_advisory_lock(hashtext('bugdeloi.ingest.tnc'))`)
    return await run(db)
  } finally {
    await client.end()
  }
}

export async function journalTncArchive<T>(
  db: Db,
  input: { archive: Archive; asOf: string; scope: string[] },
  run: (
    runId: number,
    recordHash: (sha256: string) => Promise<void>,
    finalizeSuccessInTx: (tx: TncDbTransaction, stats: Record<string, number>) => Promise<void>,
  ) => Promise<{ stats: Record<string, number>; result: T; finalizedInTx?: boolean }>,
): Promise<T> {
  const [row] = await db
    .insert(ingestRun)
    .values({
      source: 'LEGI_TNC',
      archive: input.archive.name,
      asOf: input.asOf,
      scope: input.scope,
    })
    .returning({ id: ingestRun.id })
  if (!row) throw new Error('Création du run LEGI_TNC impossible')
  const { id } = row
  let archiveSha256: string | null = null
  let stats: Record<string, number> = {}
  const writeCompletion = async (
    tx: TncDbTransaction,
    status: 'success' | 'failed',
    problem: string | null,
    runStats: Record<string, number>,
  ) => {
    await tx
      .update(ingestRun)
      .set({ status, error: problem, stats: runStats, finishedAt: new Date() })
      .where(eq(ingestRun.id, id))
    await tx.insert(event).values({
      type: status === 'success' ? 'ingest.finished' : 'ingest.failed',
      actor: 'system:ingest-tnc',
      subject: String(id),
      payload: {
        source: 'LEGI_TNC',
        archive: input.archive.name,
        archiveSha256,
        scope: input.scope,
        asOf: input.asOf,
        stats: runStats,
      },
    })
  }
  try {
    const outcome = await run(
      id,
      async (sha256) => {
        archiveSha256 = sha256
        await db.update(ingestRun).set({ archiveSha256 }).where(eq(ingestRun.id, id))
      },
      async (tx, runStats) => {
        stats = runStats
        await writeCompletion(tx, 'success', null, runStats)
      },
    )
    stats = outcome.stats
    if (!outcome.finalizedInTx) {
      await db.transaction((tx) => writeCompletion(tx, 'success', null, stats))
    }
    return outcome.result
  } catch (error) {
    const problem = describeError(error)
    try {
      await db.transaction((tx) => writeCompletion(tx, 'failed', problem, stats))
    } catch {
      // Conserver l'erreur initiale si la journalisation de l'échec échoue.
    }
    throw error
  }
}

export type TncApplySummary = {
  textsUpserted: number
  articlesUpserted: number
  linksInserted: number
  articlesRemoved: number
  asOf: string
  skipped: boolean
}

function validateTncArchiveData(data: TncArchiveData) {
  if (!Array.isArray(data.codes) || data.codes.length === 0) {
    throw new Error('Périmètre TNC absent (champ codes requis) : impossible de valider la complétude du lot.')
  }
  const missing = ALL_CODES.filter((c) => !data.codes.includes(c))
  if (missing.length > 0) {
    throw new Error(
      `Corpus TNC partiel refusé en écriture (codes manquants : ${missing.join(', ')}) ; utilisez --dry-run pour un sous-ensemble.`,
    )
  }
  if (data.articleIds.size > 0) {
    if (!data.articleFile && !data.inMemoryEntries) {
      throw new Error(
        `Lot TNC sans entrées à écrire (${data.articleIds.size} articles annoncés) : fournissez stageDir ou keepInMemory à readTncArchive.`,
      )
    }
    if (!data.articleFile && data.inMemoryEntries && data.inMemoryEntries.length < data.articleIds.size) {
      throw new Error(
        `Lot TNC incomplet (${data.inMemoryEntries.length} entrées fournies pour ${data.articleIds.size} articles annoncés).`,
      )
    }
  }
}

async function applyTncInTx(
  tx: TncDbTransaction,
  data: TncArchiveData,
  input: TncApplyInput,
  runId: number,
  finalizeInTx?: (tx: TncDbTransaction, summary: TncApplySummary) => Promise<void>,
): Promise<TncApplySummary> {
  const [state] = await tx.select().from(legiState).where(eq(legiState.textId, TNC_CORPUS_TEXT_ID))
  if (state && state.archive === input.archive.name && state.archiveSha256 !== input.sha256) {
    throw new Error(`Archive TNC déjà appliquée avec une autre empreinte : ${input.archive.name}`)
  }
  const isGlobal = input.archive.kind === 'global'
  const stateStamp = state ? archiveFromName(state.archive).stamp : null
  if (state && stateStamp !== null) {
    if (stateStamp > input.archive.stamp) {
      if (!input.rebuild || !isGlobal) {
        throw new Error(
          `Lot TNC antérieur au lot déjà appliqué (${input.archive.name} < ${state.archive}) : impossible de faire reculer l’état.`,
        )
      }
    } else if (stateStamp === input.archive.stamp && state.asOf === input.asOf) {
      const skippedSummary: TncApplySummary = {
        textsUpserted: 0,
        articlesUpserted: 0,
        linksInserted: 0,
        articlesRemoved: 0,
        asOf: input.asOf,
        skipped: true,
      }
      if (finalizeInTx) await finalizeInTx(tx, skippedSummary)
      return skippedSummary
    }
  }

  if (!isGlobal && state && state.asOf !== input.asOf) {
    throw new Error(
      `Pour changer la date de projection TNC (${state.asOf} -> ${input.asOf}), rejouez le stock global et les incréments nécessaires.`,
    )
  }

  if (!isGlobal && !state) {
    throw new Error('Aucun stock LEGI TNC initial : appliquez d’abord une archive globale.')
  }

  await tx
    .insert(legalText)
    .values({
      id: TNC_CORPUS_TEXT_ID,
      title: TNC_CORPUS_TITLE,
      shortTitle: 'TNC',
      nature: 'TNC',
      etat: 'VIGUEUR',
    })
    .onConflictDoUpdate({
      target: legalText.id,
      set: { title: TNC_CORPUS_TITLE, shortTitle: 'TNC', nature: 'TNC', updatedAt: new Date() },
    })

  let textsUpserted = 0
  const authoritativeTexts: TextDocument[] = []
  const fallbackTexts: TextDocument[] = []
  for (const text of data.texts.values()) {
    if (!data.authoritativeTextIds || data.authoritativeTextIds.has(text.id)) {
      authoritativeTexts.push(text)
    } else {
      fallbackTexts.push(text)
    }
  }
  for (const batch of batches(authoritativeTexts, 250)) {
    await tx
      .insert(legalText)
      .values(batch)
      .onConflictDoUpdate({
        target: legalText.id,
        set: {
          ...excluded(textColumns, ['title', 'shortTitle', 'nature', 'etat', 'dateDebut', 'dateFin']),
          updatedAt: new Date(),
        },
      })
    textsUpserted += batch.length
  }
  for (const batch of batches(fallbackTexts, 250)) {
    const inserted = await tx
      .insert(legalText)
      .values(batch)
      .onConflictDoNothing({ target: legalText.id })
      .returning({ id: legalText.id })
    textsUpserted += inserted.length
  }

  let articlesRemoved = 0
  if (isGlobal) {
    const existing = await tx
      .select({ id: legalArticle.id })
      .from(legalArticle)
      .where(eq(legalArticle.textId, TNC_CORPUS_TEXT_ID))
    const toRemove = existing.map((r) => r.id).filter((id) => !data.articleIds.has(id))
    for (const batch of batches(toRemove, 250)) {
      await tx
        .delete(legalArticle)
        .where(and(eq(legalArticle.textId, TNC_CORPUS_TEXT_ID), inArray(legalArticle.id, batch)))
      articlesRemoved += batch.length
    }
  } else {
    const removedIds = [...new Set([...data.deletedArticleIds, ...(data.obsoleteArticleIds ?? [])])].filter(
      (id) => !data.articleIds.has(id),
    )
    for (const batch of batches(removedIds, 250)) {
      const deleted = await tx
        .delete(legalArticle)
        .where(and(eq(legalArticle.textId, TNC_CORPUS_TEXT_ID), inArray(legalArticle.id, batch)))
        .returning({ id: legalArticle.id })
      articlesRemoved += deleted.length
    }
    if (data.deletedTextVersions && data.deletedTextVersions.size > 0) {
      const candidateVisaIds: string[] = []
      for (const cid of data.deletedTextVersions.keys()) {
        const visaId = `${cid}:VISAS`
        if (!data.articleIds.has(visaId)) candidateVisaIds.push(visaId)
      }
      for (const batch of batches(candidateVisaIds, 250)) {
        const storedVisas = await tx
          .select({
            id: legalArticle.id,
            sectionId: legalArticle.sectionId,
            versionIds: legalArticle.versionIds,
          })
          .from(legalArticle)
          .where(and(eq(legalArticle.textId, TNC_CORPUS_TEXT_ID), inArray(legalArticle.id, batch)))
        const toDelete = storedVisas
          .filter((row) => {
            const deletedForCid = row.sectionId ? data.deletedTextVersions?.get(row.sectionId) : undefined
            return Boolean(deletedForCid && row.versionIds.some((v) => deletedForCid.has(v)))
          })
          .map((row) => row.id)
        for (const delBatch of batches(toDelete, 250)) {
          const deleted = await tx
            .delete(legalArticle)
            .where(and(eq(legalArticle.textId, TNC_CORPUS_TEXT_ID), inArray(legalArticle.id, delBatch)))
            .returning({ id: legalArticle.id })
          articlesRemoved += deleted.length
        }
      }
    }
    if (data.deletedTextCids.size > 0) {
      const cids = [...data.deletedTextCids]
      for (const batch of batches(cids, 250)) {
        const existingInCids = await tx
          .select({ id: legalArticle.id })
          .from(legalArticle)
          .where(and(eq(legalArticle.textId, TNC_CORPUS_TEXT_ID), inArray(legalArticle.sectionId, batch)))
        const toDelete = existingInCids.map((r) => r.id).filter((id) => !data.articleIds.has(id))
        for (const delBatch of batches(toDelete, 250)) {
          const deleted = await tx
            .delete(legalArticle)
            .where(and(eq(legalArticle.textId, TNC_CORPUS_TEXT_ID), inArray(legalArticle.id, delBatch)))
            .returning({ id: legalArticle.id })
          articlesRemoved += deleted.length
        }
      }
    }
  }

  let articlesUpserted = 0
  let linksInserted = 0
  for await (const batch of stagedTncBatches(data)) {
    const ids = batch.map(({ article }) => article.id)
    await tx
      .insert(legalArticle)
      .values(
        batch.map(({ article, sectionId }) => ({
          ...article,
          textId: TNC_CORPUS_TEXT_ID,
          sectionId,
          lastRunId: runId,
        })),
      )
      .onConflictDoUpdate({
        target: legalArticle.id,
        set: {
          ...excluded(articleColumns, [
            'textId',
            'sectionId',
            'num',
            'articleKey',
            'etat',
            'type',
            'dateDebut',
            'dateFin',
            'contentHtml',
            'contentText',
            'textSha256',
            'notaHtml',
            'versionIds',
            'lastRunId',
          ]),
          updatedAt: new Date(),
        },
      })
    await tx
      .insert(articleStatus)
      .values(ids.map((articleId) => ({ articleId })))
      .onConflictDoNothing()
    await tx.delete(legalLink).where(inArray(legalLink.articleId, ids))
    const allLinks = batch.flatMap(({ links }) => links)
    for (const chunk of batches<Link>(allLinks, 750)) {
      await tx.insert(legalLink).values(chunk)
      linksInserted += chunk.length
    }
    articlesUpserted += batch.length
  }

  if (articlesUpserted !== data.articleIds.size) {
    throw new Error(
      `Lot TNC incohérent (${articlesUpserted} entrées écrites pour ${data.articleIds.size} articles annoncés).`,
    )
  }

  const next = { archive: input.archive.name, archiveSha256: input.sha256, asOf: input.asOf }
  await tx
    .insert(legiState)
    .values({ textId: TNC_CORPUS_TEXT_ID, ...next })
    .onConflictDoUpdate({ target: legiState.textId, set: next })

  const summary: TncApplySummary = {
    textsUpserted,
    articlesUpserted,
    linksInserted,
    articlesRemoved,
    asOf: input.asOf,
    skipped: false,
  }
  if (finalizeInTx) await finalizeInTx(tx, summary)
  return summary
}

/**
 * Écrit les décrets et arrêtés non codifiés retenus dans Postgres (tables existantes uniquement).
 * Sur un stock `global`, remplace l'ensemble des articles de `TNC_REGLEMENTAIRE` ; sur un `increment`,
 * met à jour les ajouts/modifications et retire les articles/textes listés en suppression.
 */
export async function applyTnc(
  db: Db,
  data: TncArchiveData,
  input: TncApplyInput,
  runId: number,
  finalizeInTx?: (tx: TncDbTransaction, summary: TncApplySummary) => Promise<void>,
): Promise<TncApplySummary> {
  validateTncArchiveData(data)
  return db.transaction((tx) => applyTncInTx(tx, data, input, runId, finalizeInTx))
}

export type TncPlanStep = {
  archive: Archive
  sha256: string
  data: TncArchiveData
  runId: number
  finalizeInTx?: (tx: TncDbTransaction, summary: TncApplySummary) => Promise<void>
}

/**
 * Applique plusieurs lots TNC préparés dans une unique transaction Postgres :
 * `legi_state` (et la nouvelle date `asOf`) n'est visible qu'à la validation finale du dernier lot.
 */
export async function applyTncPlan(
  db: Db,
  steps: TncPlanStep[],
  options: { asOf: string; rebuild?: boolean },
): Promise<TncApplySummary[]> {
  if (steps.length === 0) return []
  for (const step of steps) validateTncArchiveData(step.data)
  return db.transaction(async (tx) => {
    const [initialState] = await tx.select().from(legiState).where(eq(legiState.textId, TNC_CORPUS_TEXT_ID))
    if (initialState) {
      const initialStamp = archiveFromName(initialState.archive).stamp
      const lastStep = steps[steps.length - 1]
      if (lastStep && lastStep.archive.stamp < initialStamp) {
        throw new Error(
          `Plan TNC antérieur au lot déjà appliqué (${lastStep.archive.name} < ${initialState.archive}) : impossible de faire reculer l’état.`,
        )
      }
      const mismatchedStep = steps.find(
        (step) => step.archive.name === initialState.archive && step.sha256 !== initialState.archiveSha256,
      )
      if (mismatchedStep) {
        throw new Error(
          `Archive TNC déjà appliquée avec une autre empreinte : ${mismatchedStep.archive.name}`,
        )
      }
    }
    const summaries: TncApplySummary[] = []
    for (const [index, step] of steps.entries()) {
      summaries.push(
        await applyTncInTx(
          tx,
          step.data,
          {
            archive: step.archive,
            sha256: step.sha256,
            asOf: options.asOf,
            rebuild: Boolean(options.rebuild) && index === 0,
          },
          step.runId,
          step.finalizeInTx,
        ),
      )
    }
    return summaries
  })
}

export type TncPlanOptions = {
  codes: Code[]
  asOf: string
  scope: string[]
  rebuild?: boolean
  open: (archive: Archive) => Promise<{ path: string; sha256: string }>
  progress?: (message: string) => void
  onArchiveStart?: (archive: Archive) => void
}

export type TncPlanReport = {
  archive: Archive
  sha256: string
  scan: TncScanStats
  apply: TncApplySummary
}

async function writeTncRunCompletion(
  tx: TncDbTransaction,
  input: {
    runId: number
    archive: Archive
    archiveSha256: string | null
    asOf: string
    scope: string[]
    status: 'success' | 'failed'
    problem: string | null
    stats: Record<string, number>
  },
) {
  await tx
    .update(ingestRun)
    .set({ status: input.status, error: input.problem, stats: input.stats, finishedAt: new Date() })
    .where(eq(ingestRun.id, input.runId))
  await tx.insert(event).values({
    type: input.status === 'success' ? 'ingest.finished' : 'ingest.failed',
    actor: 'system:ingest-tnc',
    subject: String(input.runId),
    payload: {
      source: 'LEGI_TNC',
      archive: input.archive.name,
      archiveSha256: input.archiveSha256,
      scope: input.scope,
      asOf: input.asOf,
      stats: input.stats,
    },
  })
}

/**
 * Ouvre, prépare (staging) puis applique un plan multi-lots TNC dans une unique transaction.
 * Si l'ouverture ou la lecture d'un lot échoue (ex. I2 après G1), rien n'est écrit dans `legi_state`.
 */
export async function runTncPlan(db: Db, plan: Archive[], options: TncPlanOptions): Promise<TncPlanReport[]> {
  if (plan.length === 0) return []
  const stageRoot = await mkdtemp(join(tmpdir(), 'bugdeloi-tnc-stage-'))
  const prepared: Array<{ archive: Archive; sha256: string; data: TncArchiveData; runId: number }> = []
  try {
    for (const [index, archive] of plan.entries()) {
      const [row] = await db
        .insert(ingestRun)
        .values({ source: 'LEGI_TNC', archive: archive.name, asOf: options.asOf, scope: options.scope })
        .returning({ id: ingestRun.id })
      if (!row) throw new Error('Création du run LEGI_TNC impossible')
      const runId = row.id
      let sha256: string | null = null
      try {
        options.onArchiveStart?.(archive)
        const opened = await options.open(archive)
        sha256 = opened.sha256
        await db.update(ingestRun).set({ archiveSha256: sha256 }).where(eq(ingestRun.id, runId))
        const stageDir = join(stageRoot, String(index))
        await mkdir(stageDir, { recursive: true })
        const data = await readTncArchive(opened.path, {
          codes: options.codes,
          asOf: options.asOf,
          stageDir,
          progress: options.progress,
        })
        prepared.push({ archive, sha256, data, runId })
      } catch (error) {
        const problem = describeError(error)
        try {
          await db.transaction((tx) =>
            writeTncRunCompletion(tx, {
              runId,
              archive,
              archiveSha256: sha256,
              asOf: options.asOf,
              scope: options.scope,
              status: 'failed',
              problem,
              stats: {},
            }),
          )
        } catch {
          // Conserver l'erreur initiale si la journalisation de l'échec échoue.
        }
        throw error
      }
    }

    const summaries = await applyTncPlan(
      db,
      prepared.map((item) => ({
        archive: item.archive,
        sha256: item.sha256,
        data: item.data,
        runId: item.runId,
        finalizeInTx: async (tx, applied) => {
          const runStats = {
            textsMatched: item.data.stats.textsMatched,
            visasMatched: item.data.stats.visasMatched,
            articlesMatched: item.data.stats.articlesMatched,
            linksMatched: item.data.stats.linksMatched,
            articlesUpserted: applied.articlesUpserted,
            articlesRemoved: applied.articlesRemoved,
            durationMs: item.data.stats.durationMs,
          }
          await writeTncRunCompletion(tx, {
            runId: item.runId,
            archive: item.archive,
            archiveSha256: item.sha256,
            asOf: options.asOf,
            scope: options.scope,
            status: 'success',
            problem: null,
            stats: runStats,
          })
        },
      })),
      { asOf: options.asOf, rebuild: options.rebuild },
    )

    return prepared.map((item, i) => ({
      archive: item.archive,
      sha256: item.sha256,
      scan: item.data.stats,
      apply: summaries[i] as TncApplySummary,
    }))
  } catch (error) {
    const problem = describeError(error)
    for (const item of prepared) {
      try {
        await db.transaction((tx) =>
          writeTncRunCompletion(tx, {
            runId: item.runId,
            archive: item.archive,
            archiveSha256: item.sha256,
            asOf: options.asOf,
            scope: options.scope,
            status: 'failed',
            problem,
            stats: {},
          }),
        )
      } catch {
        // Conserver l'erreur initiale si la journalisation de l'échec échoue.
      }
    }
    throw error
  } finally {
    try {
      await rm(stageRoot, { recursive: true, force: true })
    } catch (cleanupError) {
      console.error(
        `Nettoyage impossible du répertoire temporaire TNC (${stageRoot}) : ${describeError(cleanupError)}`,
      )
    }
  }
}
