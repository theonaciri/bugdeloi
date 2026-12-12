import { expect, test } from 'bun:test'
import { createWriteStream } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import { CODES } from '@bugdeloi/core'
import { schema } from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import { and, eq, gt, inArray, sql } from 'drizzle-orm'
import { pack } from 'tar-stream'
import { archiveFromName, type Code } from './archive.ts'
import {
  applyTnc,
  filterRelevantLinks,
  isRegulatoryNature,
  journalTncArchive,
  mentionsTargetCode,
  parseTncArticle,
  parseTncText,
  readTncArchive,
  runTncPlan,
  TNC_CORPUS_TEXT_ID,
  withTncDatabase,
} from './tnc.ts'

const ALL_CODES = Object.keys(CODES) as Code[]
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
const ART_DECRET_2 = 'LEGIARTI999990000105'

const globalName = 'Freemium_legi_global_20261108-140000.tar.gz'
const incrementName = 'LEGI_20261109-210000.tar.gz'
const increment2Name = 'LEGI_20261110-210000.tar.gz'
const increment3Name = 'LEGI_20261111-210000.tar.gz'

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

test('la CLI TNC démarre depuis le dépôt et annonce les codes suivis', async () => {
  const cli = join(import.meta.dir, '../../../scripts/ingest-tnc.ts')
  const result = Bun.spawnSync([process.execPath, cli, '--help'])
  expect(result.exitCode).toBe(0)
  expect(result.stdout.toString()).toContain(ALL_CODES.join(','))
})

test('les titres de tous les codes ingérés sont reconnus dans les TNC', () => {
  for (const code of ALL_CODES) expect(mentionsTargetCode(CODES[code].title, [code])).toBe(true)
})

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

test('readTncArchive : un visa ou article balisé (<em>) produit la même entrée normalisée que sans balise', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bugdeloi-tnc-tags-'))
  try {
    const taggedPath = join(dir, 'tagged.tar.gz')
    const plainPath = join(dir, 'plain.tar.gz')
    await writeArchive(taggedPath, [
      [
        tncPath(CID_DECRET, `texte/version/${LEGITEXT_DECRET_NEW}.xml`),
        makeTextXml({
          id: LEGITEXT_DECRET_NEW,
          cid: CID_DECRET,
          nature: 'DECRET',
          title: 'Décret balisé',
          visas: '<p>Vu le code <em>de la sécurité sociale</em>, notamment son article L. 521-1 ;</p>',
        }),
      ],
    ])
    await writeArchive(plainPath, [
      [
        tncPath(CID_DECRET, `texte/version/${LEGITEXT_DECRET_NEW}.xml`),
        makeTextXml({
          id: LEGITEXT_DECRET_NEW,
          cid: CID_DECRET,
          nature: 'DECRET',
          title: 'Décret balisé',
          visas: '<p>Vu le code de la sécurité sociale, notamment son article L. 521-1 ;</p>',
        }),
      ],
    ])
    const tagged = await readTncArchive(taggedPath, {
      codes: ['CGI', 'CSS', 'CCH'],
      asOf: '2026-11-25',
      keepInMemory: true,
    })
    const plain = await readTncArchive(plainPath, {
      codes: ['CGI', 'CSS', 'CCH'],
      asOf: '2026-11-25',
      keepInMemory: true,
    })
    expect(tagged.stats.visasMatched).toBe(1)
    expect(plain.stats.visasMatched).toBe(1)
    expect(tagged.inMemoryEntries?.[0]?.article.id).toBe(plain.inMemoryEntries?.[0]?.article.id)
    expect(tagged.inMemoryEntries?.[0]?.article.contentText).toBe(
      plain.inMemoryEntries?.[0]?.article.contentText,
    )
    expect(tagged.inMemoryEntries?.[0]?.article.textSha256).toBe(
      plain.inMemoryEntries?.[0]?.article.textSha256,
    )

    // Régression : la balise fermante XML </CONTENU ...> avec espaces blancs reste reconnue par le préfiltre.
    const spacedClosePath = join(dir, 'spaced-close.tar.gz')
    const spacedXml = makeTextXml({
      id: LEGITEXT_DECRET_NEW,
      cid: CID_DECRET,
      nature: 'DECRET',
      title: 'Décret balisé fermeture espacée',
      visas: '<p>Vu le code <em>de la sécurité sociale</em>, notamment son article L. 521-1 ;</p>',
    }).replace('</CONTENU>', '</CONTENU \n\t >')
    await writeArchive(spacedClosePath, [
      [tncPath(CID_DECRET, `texte/version/${LEGITEXT_DECRET_NEW}.xml`), spacedXml],
    ])
    const spaced = await readTncArchive(spacedClosePath, {
      codes: ['CGI', 'CSS', 'CCH'],
      asOf: '2026-11-25',
      keepInMemory: true,
    })
    expect(spaced.stats.visasMatched).toBe(1)
    expect(spaced.inMemoryEntries?.[0]?.article.contentText).toBe(
      plain.inMemoryEntries?.[0]?.article.contentText,
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

const reachable = await testDatabaseReachable()
const applyTitle =
  'applyTnc (bugdeloi_test) : garde-fous, reprise idempotente, incréments, dossiers remplacés et journalisation atomique'
test.skipIf(!reachable)(applyTitle, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bugdeloi-tnc-db-'))
  const url = TEST_DATABASE_URL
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
      [
        tncPath(CID_DECRET, artRel(ART_DECRET_2)),
        makeArticleXml({
          id: ART_DECRET_2,
          cid: CID_DECRET,
          nature: 'DECRET',
          num: '2',
          html: '<p>Article 2 lié au code de la sécurité sociale.</p>',
          liens: `<LIEN cidtexte="${CODES.CSS.id}" id="LEGIARTI000029963006" naturetexte="CODE" num="L521-1" sens="source" typelien="CITATION">CSS L521-1</LIEN>`,
        }),
      ],
    ])

    // Incrément 1 : suppression explicite du dossier CID_DECRET avec remplacement du seul ART_DECRET_1 (ART_DECRET_2 et VISAS doivent disparaître).
    const incPath = join(dir, incrementName)
    await writeArchive(incPath, [
      [
        '20261109-210000/liste_suppression_legi_dossier.dat',
        `${tncPath(CID_DECRET, '').replace(/\/$/, '')}\n`,
      ],
      [
        tncPath(CID_DECRET, artRel(ART_DECRET_1)),
        makeArticleXml({
          id: ART_DECRET_1,
          cid: CID_DECRET,
          nature: 'DECRET',
          num: '1',
          html: '<p>Version remplacée citant le code de la sécurité sociale.</p>',
          liens: `<LIEN cidtexte="${CODES.CSS.id}" id="LEGIARTI000029963006" naturetexte="CODE" num="L521-1" sens="source" typelien="APPLICATION">CSS L521-1</LIEN>`,
        }),
      ],
    ])

    // Incrément 2 : ART_DECRET_1 est fourni mais perd son dernier renvoi vers les codes ciblés -> doit être retiré.
    const inc2Path = join(dir, increment2Name)
    await writeArchive(inc2Path, [
      [
        tncPath(CID_DECRET, artRel(ART_DECRET_1)),
        makeArticleXml({
          id: ART_DECRET_1,
          cid: CID_DECRET,
          nature: 'DECRET',
          num: '1',
          html: '<p>Article désormais relatif au seul code forestier.</p>',
        }),
      ],
    ])

    // Incrément 3 : ré-ajoute VISAS puis un test vérifie le refus d'un corpus partiel.
    const inc3Path = join(dir, increment3Name)
    await writeArchive(inc3Path, [
      [
        tncPath(CID_DECRET, `texte/version/${LEGITEXT_DECRET_NEW}.xml`),
        makeTextXml({
          id: LEGITEXT_DECRET_NEW,
          cid: CID_DECRET,
          nature: 'DECRET',
          title: 'Décret sans lien',
          visas: '<p>Vu le code forestier ;</p>',
        }),
      ],
    ])

    const globalData = await readTncArchive(globalPath, {
      codes: ALL_CODES,
      asOf: '2026-11-25',
      stageDir: dir,
    })

    await withTncDatabase(async (db) => {
      const dbCheck = await db.execute<{ name: string }>(sql`select current_database() as name`)
      if (dbCheck[0]?.name !== 'bugdeloi_test') {
        throw new Error(`Base de test bugdeloi_test attendue, reçu : ${dbCheck[0]?.name ?? 'inconnue'}`)
      }

      const [maxRunRow] = await db.execute<{ maxId: string | null }>(
        sql`select max(id) as "maxId" from ingest_run`,
      )
      const [maxEventRow] = await db.execute<{ maxId: string | null }>(
        sql`select max(id) as "maxId" from event`,
      )
      const maxRunId = Number(maxRunRow?.maxId ?? 0)
      const maxEventId = Number(maxEventRow?.maxId ?? 0)

      // Nettoyage préalable éventuel
      await db.delete(schema.legalArticle).where(eq(schema.legalArticle.textId, TNC_CORPUS_TEXT_ID))
      await db.delete(schema.legiState).where(eq(schema.legiState.textId, TNC_CORPUS_TEXT_ID))
      await db.delete(schema.legalText).where(inArray(schema.legalText.id, [TNC_CORPUS_TEXT_ID, CID_DECRET]))

      try {
        // Corpus sans périmètre codes refusé en écriture
        await expect(
          applyTnc(
            db,
            { ...globalData, codes: [] },
            { archive: archiveFromName(globalName), sha256: 'a'.repeat(64), asOf: '2026-11-25' },
            1,
          ),
        ).rejects.toThrow(/Périmètre TNC absent/)

        // Corpus partiel refusé en écriture
        const partialData = await readTncArchive(globalPath, {
          codes: ['CGI'],
          asOf: '2026-11-25',
        })
        await expect(
          applyTnc(
            db,
            partialData,
            { archive: archiveFromName(globalName), sha256: 'a'.repeat(64), asOf: '2026-11-25' },
            1,
          ),
        ).rejects.toThrow(/Corpus TNC partiel/)

        // Lot lu en mode simulation (sans stageDir ni keepInMemory) refusé s'il annonce des articleIds
        const dryRunData = await readTncArchive(globalPath, {
          codes: ALL_CODES,
          asOf: '2026-11-25',
        })
        expect(dryRunData.articleIds.size).toBe(3)
        await expect(
          applyTnc(
            db,
            dryRunData,
            { archive: archiveFromName(globalName), sha256: 'a'.repeat(64), asOf: '2026-11-25' },
            1,
          ),
        ).rejects.toThrow(/Lot TNC sans entrées à écrire/)

        // Lot avec inMemoryEntries incomplet refusé
        await expect(
          applyTnc(
            db,
            { ...dryRunData, inMemoryEntries: [] },
            { archive: archiveFromName(globalName), sha256: 'a'.repeat(64), asOf: '2026-11-25' },
            1,
          ),
        ).rejects.toThrow(/Lot TNC incomplet/)

        // Stock global journalisé atomiquement
        const first = await journalTncArchive(
          db,
          { archive: archiveFromName(globalName), asOf: '2026-11-25', scope: [TNC_CORPUS_TEXT_ID] },
          async (runId, recordHash, finalizeSuccessInTx) => {
            await recordHash('a'.repeat(64))
            const summary = await applyTnc(
              db,
              globalData,
              { archive: archiveFromName(globalName), sha256: 'a'.repeat(64), asOf: '2026-11-25' },
              runId,
              async (tx, applied) => {
                await finalizeSuccessInTx(tx, { articlesUpserted: applied.articlesUpserted })
              },
            )
            return {
              stats: { articlesUpserted: summary.articlesUpserted },
              result: summary,
              finalizedInTx: true,
            }
          },
        )
        expect(first.skipped).toBe(false)
        expect(first.articlesUpserted).toBe(3)
        expect(first.linksInserted).toBe(3)

        // Reprise idempotente
        const replay = await applyTnc(
          db,
          globalData,
          { archive: archiveFromName(globalName), sha256: 'a'.repeat(64), asOf: '2026-11-25' },
          2,
        )
        expect(replay.skipped).toBe(true)

        // Deux lectures successives dans le même stageDir utilisent des fichiers de staging distincts.
        const secondRead = await readTncArchive(globalPath, {
          codes: ALL_CODES,
          asOf: '2026-11-25',
          stageDir: dir,
        })
        expect(secondRead.articleFile).toBeDefined()
        expect(secondRead.articleFile).not.toBe(globalData.articleFile)

        // Un incrément contenant uniquement une version historique hors vigueur du CID
        // ne doit PAS retirer le visa en vigueur déjà stocké.
        const histOnlyPath = join(dir, 'LEGI_20261109-110000.tar.gz')
        await writeArchive(histOnlyPath, [
          [
            tncPath(CID_DECRET, `texte/version/${LEGITEXT_DECRET_OLD}.xml`),
            makeTextXml({
              id: LEGITEXT_DECRET_OLD,
              cid: CID_DECRET,
              nature: 'DECRET',
              title: 'Décret historique',
              etat: 'MODIFIE',
              debut: '2015-01-01',
              fin: '2019-12-31',
              visas: '<p>Vu le code de la sécurité sociale ;</p>',
            }),
          ],
        ])
        const histOnlyData = await readTncArchive(histOnlyPath, {
          codes: ALL_CODES,
          asOf: '2026-11-25',
        })
        const appliedHistOnly = await applyTnc(
          db,
          histOnlyData,
          {
            archive: archiveFromName('LEGI_20261109-110000.tar.gz'),
            sha256: '0'.repeat(64),
            asOf: '2026-11-25',
          },
          20,
        )
        expect(appliedHistOnly.articlesRemoved).toBe(0)

        // Suppression d'une ancienne version texte/version ne retire pas le visa d'une version plus récente,
        // tandis que la suppression de la version active retire le visa.
        const delOldVerPath = join(dir, 'LEGI_20261109-120000.tar.gz')
        await writeArchive(delOldVerPath, [
          [
            'liste_suppression_legi.dat',
            `${tncPath(CID_DECRET, `texte/version/${LEGITEXT_DECRET_OLD}.xml`)}\n`,
          ],
        ])
        const delOldVerData = await readTncArchive(delOldVerPath, {
          codes: ALL_CODES,
          asOf: '2026-11-25',
        })
        expect(delOldVerData.deletedTextVersions?.get(CID_DECRET)?.has(LEGITEXT_DECRET_OLD)).toBe(true)
        const appliedDelOld = await applyTnc(
          db,
          delOldVerData,
          {
            archive: archiveFromName('LEGI_20261109-120000.tar.gz'),
            sha256: '1'.repeat(64),
            asOf: '2026-11-25',
          },
          21,
        )
        expect(appliedDelOld.articlesRemoved).toBe(0)

        const delActiveVerPath = join(dir, 'LEGI_20261109-130000.tar.gz')
        await writeArchive(delActiveVerPath, [
          [
            'liste_suppression_legi.dat',
            `${tncPath(CID_DECRET, `texte/version/${LEGITEXT_DECRET_NEW}.xml`)}\n`,
          ],
        ])
        const delActiveVerData = await readTncArchive(delActiveVerPath, {
          codes: ALL_CODES,
          asOf: '2026-11-25',
        })
        const appliedDelActive = await applyTnc(
          db,
          delActiveVerData,
          {
            archive: archiveFromName('LEGI_20261109-130000.tar.gz'),
            sha256: '2'.repeat(64),
            asOf: '2026-11-25',
          },
          22,
        )
        expect(appliedDelActive.articlesRemoved).toBe(1)

        // Un incrément ne contenant qu'un article (y compris avec nature='DECRET' en apostrophes)
        // préserve les métadonnées existantes du décret dans legal_text.
        const artOnlyPath = join(dir, 'LEGI_20261109-140000.tar.gz')
        await writeArchive(artOnlyPath, [
          [
            tncPath(CID_DECRET, artRel(ART_DECRET_1)),
            makeArticleXml({
              id: ART_DECRET_1,
              cid: CID_DECRET,
              nature: 'DECRET',
              num: '1',
              debut: '2025-06-01',
              html: '<p>Article mis à jour visant le code de la sécurité sociale.</p>',
            }).replace('nature="DECRET"', "nature = 'DECRET'"),
          ],
        ])
        const artOnlyData = await readTncArchive(artOnlyPath, {
          codes: ALL_CODES,
          asOf: '2026-11-25',
          keepInMemory: true,
        })
        expect(artOnlyData.articleIds.has(ART_DECRET_1)).toBe(true)
        const appliedArtOnly = await applyTnc(
          db,
          artOnlyData,
          {
            archive: archiveFromName('LEGI_20261109-140000.tar.gz'),
            sha256: '3'.repeat(64),
            asOf: '2026-11-25',
          },
          23,
        )
        expect(appliedArtOnly.textsUpserted).toBe(0)
        const [preservedText] = await db
          .select({ title: schema.legalText.title, dateDebut: schema.legalText.dateDebut })
          .from(schema.legalText)
          .where(eq(schema.legalText.id, CID_DECRET))
        expect(preservedText?.title).toBe('Décret test global')
        expect(preservedText?.dateDebut).toBe('2020-01-01')

        // Incrément 1 : suppression du dossier CID_DECRET avec remplacement du seul ART_DECRET_1
        const incData = await readTncArchive(incPath, {
          codes: ALL_CODES,
          asOf: '2026-11-25',
          keepInMemory: true,
        })
        expect(incData.deletedTextCids.has(CID_DECRET)).toBe(true)

        const appliedInc = await applyTnc(
          db,
          incData,
          { archive: archiveFromName(incrementName), sha256: 'b'.repeat(64), asOf: '2026-11-25' },
          3,
        )
        // ART_DECRET_2 supprimé (CID_DECRET:VISAS déjà retiré par la suppression de sa version active), ART_DECRET_1 conservé et mis à jour
        expect(appliedInc.articlesRemoved).toBe(1)

        const afterInc1 = await db
          .select({ id: schema.legalArticle.id, contentText: schema.legalArticle.contentText })
          .from(schema.legalArticle)
          .where(eq(schema.legalArticle.textId, TNC_CORPUS_TEXT_ID))
        expect(afterInc1.map((r) => r.id)).toEqual([ART_DECRET_1])
        expect(afterInc1[0]?.contentText).toContain('Version remplacée')

        // Garde contre le recul de lot malgré un changement de date de projection
        await expect(
          applyTnc(
            db,
            globalData,
            { archive: archiveFromName(globalName), sha256: 'a'.repeat(64), asOf: '2026-11-26' },
            4,
          ),
        ).rejects.toThrow(/antérieur au lot déjà appliqué/)

        // Incrément 2 : ART_DECRET_1 perd son dernier renvoi -> retiré ainsi que ses liens
        const inc2Data = await readTncArchive(inc2Path, {
          codes: ALL_CODES,
          asOf: '2026-11-25',
        })
        expect(inc2Data.obsoleteArticleIds?.has(ART_DECRET_1)).toBe(true)
        const appliedInc2 = await applyTnc(
          db,
          inc2Data,
          { archive: archiveFromName(increment2Name), sha256: 'c'.repeat(64), asOf: '2026-11-25' },
          5,
        )
        expect(appliedInc2.articlesRemoved).toBe(1)

        const afterInc2 = await db
          .select({ id: schema.legalArticle.id })
          .from(schema.legalArticle)
          .where(eq(schema.legalArticle.textId, TNC_CORPUS_TEXT_ID))
        expect(afterInc2).toEqual([])

        // Incrément 3 : VISAS fourni sans lien est marqué dans deletedTextVersions sans planter s'il n'est plus en base
        const inc3Data = await readTncArchive(inc3Path, {
          codes: ALL_CODES,
          asOf: '2026-11-25',
        })
        expect(inc3Data.deletedTextVersions?.get(CID_DECRET)?.has(LEGITEXT_DECRET_NEW)).toBe(true)
        const appliedInc3 = await applyTnc(
          db,
          inc3Data,
          { archive: archiveFromName(increment3Name), sha256: 'd'.repeat(64), asOf: '2026-11-25' },
          6,
        )
        expect(appliedInc3.articlesRemoved).toBe(0)

        // Un incrément plus récent ne peut pas non plus changer la date de projection asOf sans rejouer le global.
        const inc4Archive = archiveFromName('LEGI_20261112-210000.tar.gz')
        await expect(
          applyTnc(db, inc3Data, { archive: inc4Archive, sha256: 'e'.repeat(64), asOf: '2026-11-26' }, 7),
        ).rejects.toThrow(/Pour changer la date de projection TNC/)

        // Reconstruction multi-lots : si l'ouverture d'un incrément échoue après G1,
        // legi_state ne doit jamais publier G1 à la nouvelle date asOf.
        const globalArchive = archiveFromName(globalName)
        const incArchive = archiveFromName(incrementName)
        const inc2Archive = archiveFromName(increment2Name)
        const inc3Archive = archiveFromName(increment3Name)
        const openKnown = async (archive: { name: string }, shaOverride?: Record<string, string>) => {
          const map: Record<string, { path: string; sha256: string }> = {
            [globalName]: { path: globalPath, sha256: 'a'.repeat(64) },
            [incrementName]: { path: incPath, sha256: 'b'.repeat(64) },
            [increment2Name]: { path: inc2Path, sha256: 'c'.repeat(64) },
            [increment3Name]: { path: inc3Path, sha256: 'd'.repeat(64) },
          }
          const entry = map[archive.name]
          if (!entry) throw new Error(`Archive inattendue : ${archive.name}`)
          return { path: entry.path, sha256: shaOverride?.[archive.name] ?? entry.sha256 }
        }
        await expect(
          runTncPlan(db, [globalArchive, incArchive, inc2Archive, inc3Archive], {
            codes: ALL_CODES,
            asOf: '2026-12-09',
            scope: [TNC_CORPUS_TEXT_ID],
            rebuild: true,
            open: async (archive) => {
              if (archive.name === globalName) return { path: globalPath, sha256: 'a'.repeat(64) }
              throw new Error('Échec réseau simulé sur I2')
            },
          }),
        ).rejects.toThrow(/Échec réseau simulé sur I2/)

        const [stateAfterFailedRebuild] = await db
          .select()
          .from(schema.legiState)
          .where(eq(schema.legiState.textId, TNC_CORPUS_TEXT_ID))
        expect(stateAfterFailedRebuild?.archive).toBe(increment3Name)
        expect(stateAfterFailedRebuild?.asOf).toBe('2026-11-25')

        // Un plan de reconstruction [G1, I2] qui s'arrête avant le dernier lot publié (I3) est refusé.
        await expect(
          runTncPlan(db, [globalArchive, inc2Archive], {
            codes: ALL_CODES,
            asOf: '2026-12-09',
            scope: [TNC_CORPUS_TEXT_ID],
            rebuild: true,
            open: (archive) => openKnown(archive),
          }),
        ).rejects.toThrow(/Plan TNC antérieur au lot déjà appliqué/)

        // Un plan qui rejoue le lot déjà publié (I3) avec une empreinte différente est refusé avant toute écriture.
        await expect(
          runTncPlan(db, [globalArchive, incArchive, inc2Archive, inc3Archive], {
            codes: ALL_CODES,
            asOf: '2026-12-09',
            scope: [TNC_CORPUS_TEXT_ID],
            rebuild: true,
            open: (archive) => openKnown(archive, { [increment3Name]: 'f'.repeat(64) }),
          }),
        ).rejects.toThrow(/autre empreinte/)

        const [stateAfterRejectedPlans] = await db
          .select()
          .from(schema.legiState)
          .where(eq(schema.legiState.textId, TNC_CORPUS_TEXT_ID))
        expect(stateAfterRejectedPlans?.archive).toBe(increment3Name)
        expect(stateAfterRejectedPlans?.asOf).toBe('2026-11-25')

        // Lorsque tous les lots [G1, I1, I2, I3] réussissent avec l'empreinte attendue,
        // legi_state est publié atomiquement à I3 @ 2026-12-09.
        const rebuilt = await runTncPlan(db, [globalArchive, incArchive, inc2Archive, inc3Archive], {
          codes: ALL_CODES,
          asOf: '2026-12-09',
          scope: [TNC_CORPUS_TEXT_ID],
          rebuild: true,
          open: (archive) => openKnown(archive),
        })
        expect(rebuilt).toHaveLength(4)
        const [stateAfterRebuild] = await db
          .select()
          .from(schema.legiState)
          .where(eq(schema.legiState.textId, TNC_CORPUS_TEXT_ID))
        expect(stateAfterRebuild?.archive).toBe(increment3Name)
        expect(stateAfterRebuild?.asOf).toBe('2026-12-09')
        const articlesAfterRebuild = await db
          .select({ id: schema.legalArticle.id })
          .from(schema.legalArticle)
          .where(eq(schema.legalArticle.textId, TNC_CORPUS_TEXT_ID))
        expect(articlesAfterRebuild).toEqual([])
      } finally {
        await db.delete(schema.legalArticle).where(eq(schema.legalArticle.textId, TNC_CORPUS_TEXT_ID))
        await db.delete(schema.legiState).where(eq(schema.legiState.textId, TNC_CORPUS_TEXT_ID))
        await db
          .delete(schema.legalText)
          .where(inArray(schema.legalText.id, [TNC_CORPUS_TEXT_ID, CID_DECRET]))
        const insertedRuns = await db
          .select({ id: schema.ingestRun.id })
          .from(schema.ingestRun)
          .where(
            and(
              gt(schema.ingestRun.id, maxRunId),
              sql`${schema.ingestRun.scope} @> ARRAY[${TNC_CORPUS_TEXT_ID}]::text[]`,
            ),
          )
        const runIds = insertedRuns.map((r) => r.id)
        if (runIds.length > 0) {
          await db
            .delete(schema.event)
            .where(and(gt(schema.event.id, maxEventId), inArray(schema.event.subject, runIds.map(String))))
          await db.delete(schema.ingestRun).where(inArray(schema.ingestRun.id, runIds))
        }
      }
    }, url)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
