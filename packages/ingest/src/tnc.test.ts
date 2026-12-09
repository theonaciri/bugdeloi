import { expect, test } from 'bun:test'
import { createWriteStream } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import { CODES } from '@bugdeloi/core'
import { schema } from '@bugdeloi/db'
import { eq, inArray } from 'drizzle-orm'
import { pack } from 'tar-stream'
import { archiveFromName } from './archive.ts'
import {
  applyTnc,
  filterRelevantLinks,
  isRegulatoryNature,
  mentionsTargetCode,
  parseTncArticle,
  parseTncText,
  readTncArchive,
  TNC_CORPUS_TEXT_ID,
  withTncDatabase,
} from './tnc.ts'

const CID_DECRET = 'JORFTEXT999990000001'
const CID_ARRETE = 'JORFTEXT999990000002'
const CID_LOI = 'JORFTEXT999990000003'
const CID_UNRELATED = 'JORFTEXT999990000004'
const LEGITEXT_DECRET_OLD = 'LEGITEXT999990000001'
const LEGITEXT_DECRET_NEW = 'LEGITEXT999990000002'
const LEGITEXT_ARRETE = 'LEGITEXT999990000003'
const LEGITEXT_LOI = 'LEGITEXT999990000004'
const LEGITEXT_UNRELATED = 'LEGITEXT999990000005'
const ART_DECRET_1 = 'LEGIARTI999990000101'
const ART_DECRET_OLD = 'LEGIARTI999990000102'
const ART_ARRETE_1 = 'LEGIARTI999990000103'
const ART_LOI_1 = 'LEGIARTI999990000104'

const globalName = 'Freemium_legi_global_20261108-140000.tar.gz'
const incrementName = 'LEGI_20261109-210000.tar.gz'

async function writeArchive(path: string, members: [string, string][]) {
  const tar = pack()
  const done = pipeline(tar, createGzip(), createWriteStream(path))
  for (const [name, data] of members) {
    await new Promise<void>((resolve, reject) => {
      tar.entry({ name }, data, (error) => (error ? reject(error) : resolve()))
    })
  }
  tar.finalize()
  await done
}

function makeTextXml(opts: {
  id: string
  cid: string
  nature: string
  num?: string
  title: string
  etat?: string
  debut?: string
  fin?: string
  visas?: string
  liens?: string
}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<TEXTE_VERSION>
<META>
<META_COMMUN>
<ID>${opts.id}</ID>
<NATURE>${opts.nature}</NATURE>
</META_COMMUN>
<META_SPEC>
<META_TEXTE_CHRONICLE>
<CID>${opts.cid}</CID>
<NUM>${opts.num ?? ''}</NUM>
</META_TEXTE_CHRONICLE>
<META_TEXTE_VERSION>
<TITRE>${opts.title}</TITRE>
<TITREFULL>${opts.title}</TITREFULL>
<ETAT>${opts.etat ?? 'VIGUEUR'}</ETAT>
<DATE_DEBUT>${opts.debut ?? '2020-01-01'}</DATE_DEBUT>
<DATE_FIN>${opts.fin ?? '2999-01-01'}</DATE_FIN>
<LIENS>${opts.liens ?? ''}</LIENS>
</META_TEXTE_VERSION>
</META_SPEC>
</META>
<VISAS><CONTENU>${opts.visas ?? ''}</CONTENU></VISAS>
</TEXTE_VERSION>`
}

function makeArticleXml(opts: {
  id: string
  cid: string
  nature: string
  num: string
  title?: string
  etat?: string
  debut?: string
  fin?: string
  html: string
  liens?: string
}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<ARTICLE>
<META>
<META_COMMUN>
<ID>${opts.id}</ID>
<NATURE>Article</NATURE>
</META_COMMUN>
<META_SPEC>
<META_ARTICLE>
<NUM>${opts.num}</NUM>
<ETAT>${opts.etat ?? 'VIGUEUR'}</ETAT>
<DATE_DEBUT>${opts.debut ?? '2020-01-01'}</DATE_DEBUT>
<DATE_FIN>${opts.fin ?? '2999-01-01'}</DATE_FIN>
<TYPE>AUTONOME</TYPE>
</META_ARTICLE>
</META_SPEC>
</META>
<CONTEXTE>
<TEXTE cid="${opts.cid}" nature="${opts.nature}" num="2020-42">
<TITRE_TXT c_titre_court="${opts.title ?? 'Décret test'}" id_txt="LEGITEXT000000000001">${opts.title ?? 'Décret test'}</TITRE_TXT>
</TEXTE>
</CONTEXTE>
<VERSIONS>
<VERSION etat="INITIALE"><LIEN_ART id="JORFARTI999990000001"/></VERSION>
<VERSION etat="${opts.etat ?? 'VIGUEUR'}"><LIEN_ART id="${opts.id}"/></VERSION>
</VERSIONS>
<NOTA><CONTENU/></NOTA>
<BLOC_TEXTUEL><CONTENU>${opts.html}</CONTENU></BLOC_TEXTUEL>
<LIENS>${opts.liens ?? ''}</LIENS>
</ARTICLE>`
}

const tncPath = (cid: string, rel: string) => {
  const folders = cid.slice(8, -2).match(/../g)?.join('/')
  return `20261108-140000/legi/global/code_et_TNC_en_vigueur/TNC_en_vigueur/JORF/TEXT/${folders}/${cid}/${rel}`
}

const artRel = (id: string) => {
  const folders = id.slice(8, -2).match(/../g)?.join('/')
  return `article/LEGI/ARTI/${folders}/${id}.xml`
}

test('parseTncText et parseTncArticle : extraction visas, liens et métadonnées', () => {
  const textXml = makeTextXml({
    id: LEGITEXT_DECRET_NEW,
    cid: CID_DECRET,
    nature: 'DECRET',
    num: '2020-42',
    title: 'Décret n° 2020-42 du 1er janvier 2020 relatif aux allocations',
    visas: '<p>Vu le code de la sécurité sociale, notamment son article L. 521-1 ;</p>',
    liens: `<LIEN cidtexte="${CODES.CSS.id}" datesignatexte="2999-01-01" id="LEGIARTI000029963006" naturetexte="CODE" num="L521-1" sens="source" typelien="APPLICATION">CSS L521-1</LIEN>
<LIEN cidtexte="JORFTEXT000000000001" datesignatexte="0000-00-00" id="JORFTEXT000000000001" naturetexte="LOI" num="" sens="source" typelien="CITATION">Loi externe</LIEN>`,
  })

  const parsedText = parseTncText(textXml, LEGITEXT_DECRET_NEW)
  expect(parsedText.cid).toBe(CID_DECRET)
  expect(parsedText.text.nature).toBe('DECRET')
  expect(parsedText.visasText).toContain('article L. 521-1')
  expect(parsedText.links).toHaveLength(2)
  expect(parsedText.links[1]?.targetDate).toBeNull()

  const relevant = filterRelevantLinks(parsedText.links, new Set([CODES.CSS.id]))
  expect(relevant).toHaveLength(1)
  expect(relevant[0]?.typeLien).toBe('APPLICATION')
  expect(relevant[0]?.articleId).toBe(`${CID_DECRET}:VISAS`)

  const artXml = makeArticleXml({
    id: ART_DECRET_1,
    cid: CID_DECRET,
    nature: 'DECRET',
    num: '1',
    html: '<p>Pour l’application de l’article 197 du code général des impôts.</p>',
    liens: `<LIEN cidtexte="${CODES.CGI.id}" id="LEGIARTI000053542636" naturetexte="CODE" num="197" sens="source" typelien="CITATION">CGI 197</LIEN>`,
  })
  const parsedArt = parseTncArticle(artXml, ART_DECRET_1, CID_DECRET)
  expect(parsedArt.nature).toBe('DECRET')
  expect(parsedArt.document.article.textId).toBe(TNC_CORPUS_TEXT_ID)
  expect(parsedArt.document.article.articleKey).toBe(`${CID_DECRET}:1`)
  expect(parsedArt.document.article.versionIds).toEqual([ART_DECRET_1])
  expect(isRegulatoryNature(parsedArt.nature)).toBe(true)
  expect(isRegulatoryNature('LOI')).toBe(false)
  expect(mentionsTargetCode(parsedArt.document.article.contentText ?? '', ['CGI'])).toBe(true)
  expect(mentionsTargetCode(parsedArt.document.article.contentText ?? '', ['CCH'])).toBe(false)
})

test('readTncArchive : filtre les décrets/arrêtés en vigueur liés aux codes et ignore le reste', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bugdeloi-tnc-'))
  try {
    const archivePath = join(dir, globalName)
    await writeArchive(archivePath, [
      // Décret en vigueur : deux versions LEGITEXT (ancienne expirée + nouvelle en vigueur)
      [
        tncPath(CID_DECRET, `texte/version/${LEGITEXT_DECRET_OLD}.xml`),
        makeTextXml({
          id: LEGITEXT_DECRET_OLD,
          cid: CID_DECRET,
          nature: 'DECRET',
          title: 'Décret ancien',
          etat: 'MODIFIE',
          debut: '2015-01-01',
          fin: '2020-01-01',
          visas: '<p>Vu le code de la sécurité sociale ;</p>',
        }),
      ],
      [
        tncPath(CID_DECRET, `texte/version/${LEGITEXT_DECRET_NEW}.xml`),
        makeTextXml({
          id: LEGITEXT_DECRET_NEW,
          cid: CID_DECRET,
          nature: 'DECRET',
          num: '2020-42',
          title: 'Décret n° 2020-42 relatif aux prestations',
          visas: '<p>Vu le code de la sécurité sociale, notamment son article L. 521-1 ;</p>',
          liens: `<LIEN cidtexte="${CODES.CSS.id}" id="LEGIARTI000029963006" naturetexte="CODE" num="L521-1" sens="source" typelien="CITATION">CSS L521-1</LIEN>`,
        }),
      ],
      [
        tncPath(CID_DECRET, artRel(ART_DECRET_1)),
        makeArticleXml({
          id: ART_DECRET_1,
          cid: CID_DECRET,
          nature: 'DECRET',
          num: '1',
          html: '<p>Modalités prévues à l’article L. 521-1 du code de la sécurité sociale.</p>',
          liens: `<LIEN cidtexte="${CODES.CSS.id}" id="LEGIARTI000029963006" naturetexte="CODE" num="L521-1" sens="source" typelien="TXT_SOURCE">CSS L521-1</LIEN>`,
        }),
      ],
      // Ancienne version abrogée d'article du même décret -> écartée
      [
        tncPath(CID_DECRET, artRel(ART_DECRET_OLD)),
        makeArticleXml({
          id: ART_DECRET_OLD,
          cid: CID_DECRET,
          nature: 'DECRET',
          num: '1',
          etat: 'ABROGE',
          debut: '2015-01-01',
          fin: '2019-12-31',
          html: '<p>Ancienne version visant le code de la sécurité sociale.</p>',
        }),
      ],
      // Arrêté en vigueur mentionnant le CGI par texte uniquement (sans lien structuré)
      [
        tncPath(CID_ARRETE, `texte/version/${LEGITEXT_ARRETE}.xml`),
        makeTextXml({
          id: LEGITEXT_ARRETE,
          cid: CID_ARRETE,
          nature: 'ARRETE',
          title: 'Arrêté du 5 mai 2021 pris pour le CGI',
          visas: '<p>Vu le code général des impôts, notamment son article 197 ;</p>',
        }),
      ],
      [
        tncPath(CID_ARRETE, artRel(ART_ARRETE_1)),
        makeArticleXml({
          id: ART_ARRETE_1,
          cid: CID_ARRETE,
          nature: 'ARRETE',
          num: '1',
          title: 'Arrêté du 5 mai 2021',
          html: '<p>Application de l’article 197 du code général des impôts.</p>',
        }),
      ],
      // Loi non codifiée citant le CSS -> écartée (pas réglementaire)
      [
        tncPath(CID_LOI, `texte/version/${LEGITEXT_LOI}.xml`),
        makeTextXml({
          id: LEGITEXT_LOI,
          cid: CID_LOI,
          nature: 'LOI',
          title: 'Loi fictive',
          visas: '<p>Vu le code de la sécurité sociale ;</p>',
        }),
      ],
      [
        tncPath(CID_LOI, artRel(ART_LOI_1)),
        makeArticleXml({
          id: ART_LOI_1,
          cid: CID_LOI,
          nature: 'LOI',
          num: '1',
          html: '<p>Article L. 521-1 du code de la sécurité sociale.</p>',
        }),
      ],
      // Décret sans rapport avec les codes ingérés -> écarté
      [
        tncPath(CID_UNRELATED, `texte/version/${LEGITEXT_UNRELATED}.xml`),
        makeTextXml({
          id: LEGITEXT_UNRELATED,
          cid: CID_UNRELATED,
          nature: 'DECRET',
          title: 'Décret relatif au code de la route',
          visas: '<p>Vu le code de la route ;</p>',
        }),
      ],
    ])

    const result = await readTncArchive(archivePath, {
      codes: ['CGI', 'CSS', 'CCH'],
      asOf: '2026-11-25',
      stageDir: dir,
      keepInMemory: true,
    })

    expect(result.stats.textsMatched).toBe(2)
    expect(result.stats.visasMatched).toBe(2)
    expect(result.stats.articlesMatched).toBe(2)
    expect(result.stats.linksMatched).toBe(2)
    expect(result.stats.byNature).toEqual({ DECRET: 1, ARRETE: 1 })
    expect(result.stats.byLinkType).toEqual({ CITATION: 1, TXT_SOURCE: 1 })
    expect(result.articleIds.has(ART_DECRET_1)).toBe(true)
    expect(result.articleIds.has(ART_ARRETE_1)).toBe(true)
    expect(result.articleIds.has(`${CID_DECRET}:VISAS`)).toBe(true)
    expect(result.articleIds.has(`${CID_ARRETE}:VISAS`)).toBe(true)
    expect(result.articleIds.has(ART_DECRET_OLD)).toBe(false)
    expect(result.articleIds.has(ART_LOI_1)).toBe(false)
    expect(result.texts.has(CID_UNRELATED)).toBe(false)
    expect(result.articleFile).toBeDefined()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('applyTnc (bugdeloi_test) : stock global, reprise idempotente et incrément avec suppression', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bugdeloi-tnc-db-'))
  const url =
    process.env.TEST_DATABASE_URL ?? 'postgres://ubuntu@localhost:5432/bugdeloi_test?host=/var/run/postgresql'
  try {
    const globalPath = join(dir, globalName)
    await writeArchive(globalPath, [
      [
        tncPath(CID_DECRET, `texte/version/${LEGITEXT_DECRET_NEW}.xml`),
        makeTextXml({
          id: LEGITEXT_DECRET_NEW,
          cid: CID_DECRET,
          nature: 'DECRET',
          num: '2020-42',
          title: 'Décret test global',
          visas: '<p>Vu le code de la sécurité sociale ;</p>',
          liens: `<LIEN cidtexte="${CODES.CSS.id}" id="LEGIARTI000029963006" naturetexte="CODE" num="L521-1" sens="source" typelien="CITATION">CSS L521-1</LIEN>`,
        }),
      ],
      [
        tncPath(CID_DECRET, artRel(ART_DECRET_1)),
        makeArticleXml({
          id: ART_DECRET_1,
          cid: CID_DECRET,
          nature: 'DECRET',
          num: '1',
          html: '<p>Application de l’article L. 521-1 du code de la sécurité sociale.</p>',
          liens: `<LIEN cidtexte="${CODES.CSS.id}" id="LEGIARTI000029963006" naturetexte="CODE" num="L521-1" sens="source" typelien="APPLICATION">CSS L521-1</LIEN>`,
        }),
      ],
    ])

    const incPath = join(dir, incrementName)
    await writeArchive(incPath, [
      [
        '20261109-210000/liste_suppression_legi.dat',
        `${tncPath(CID_DECRET, artRel(ART_DECRET_1)).replace(/\.xml$/, '')}\n`,
      ],
    ])

    const globalData = await readTncArchive(globalPath, {
      codes: ['CGI', 'CSS', 'CCH'],
      asOf: '2026-11-25',
      stageDir: dir,
    })

    await withTncDatabase(async (db) => {
      // Nettoyage préalable éventuel
      await db.delete(schema.legalArticle).where(eq(schema.legalArticle.textId, TNC_CORPUS_TEXT_ID))
      await db.delete(schema.legiState).where(eq(schema.legiState.textId, TNC_CORPUS_TEXT_ID))
      await db.delete(schema.legalText).where(inArray(schema.legalText.id, [TNC_CORPUS_TEXT_ID, CID_DECRET]))

      try {
        const first = await applyTnc(
          db,
          globalData,
          { archive: archiveFromName(globalName), sha256: 'a'.repeat(64), asOf: '2026-11-25' },
          1,
        )
        expect(first.skipped).toBe(false)
        expect(first.articlesUpserted).toBe(2)
        expect(first.linksInserted).toBe(2)

        // Reprise idempotente
        const replay = await applyTnc(
          db,
          globalData,
          { archive: archiveFromName(globalName), sha256: 'a'.repeat(64), asOf: '2026-11-25' },
          2,
        )
        expect(replay.skipped).toBe(true)

        // Incrément avec suppression d'un article TNC
        const incData = await readTncArchive(incPath, {
          codes: ['CGI', 'CSS', 'CCH'],
          asOf: '2026-11-25',
        })
        expect(incData.deletedArticleIds.has(ART_DECRET_1)).toBe(true)

        const appliedInc = await applyTnc(
          db,
          incData,
          { archive: archiveFromName(incrementName), sha256: 'b'.repeat(64), asOf: '2026-11-25' },
          3,
        )
        expect(appliedInc.articlesRemoved).toBe(1)

        const remaining = await db
          .select({ id: schema.legalArticle.id })
          .from(schema.legalArticle)
          .where(eq(schema.legalArticle.textId, TNC_CORPUS_TEXT_ID))
        expect(remaining.map((r) => r.id)).toEqual([`${CID_DECRET}:VISAS`])
      } finally {
        await db.delete(schema.legalArticle).where(eq(schema.legalArticle.textId, TNC_CORPUS_TEXT_ID))
        await db.delete(schema.legiState).where(eq(schema.legiState.textId, TNC_CORPUS_TEXT_ID))
        await db
          .delete(schema.legalText)
          .where(inArray(schema.legalText.id, [TNC_CORPUS_TEXT_ID, CID_DECRET]))
      }
    }, url)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
