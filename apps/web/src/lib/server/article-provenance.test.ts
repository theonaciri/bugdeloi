import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import {
  articleStatus,
  createSql,
  deskTask,
  legalArticle,
  legalText,
  schema,
  workSubmission,
} from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import {
  articleContributors,
  primaryTranslator,
  programmePublie,
  traductionVersion,
} from './article-provenance.ts'
import { resolveCorpusRoot } from './interfaces.ts'

const id = 'LEGIARTI000018529500'
const textId = 'TEST-PROVENANCE-ARTICLE'
const file =
  'corpus/ct/partie-reglementaire/partie4/livre5/titre3/chapitre2/section3/sous-section3/article_r4532-41.catala_fr'
const taskId = `translate-${id}-v2`
const root = resolveCorpusRoot()
if (!root) throw new Error('Corpus introuvable')
const published = readFileSync(join(root, file.slice('corpus/'.length)), 'utf8')
const law = normalizeLegalText(published.split('\n\n')[1] ?? '')
const hash = sha256Hex(law)
const version = { id, textSha256: hash, dateDebut: '2008-05-01', dateFin: null }

const programChanged = published.replace(/^(\s*définition )/m, '$1AUTRE_')
const testsChanged = published.replace(/(#\[test\]\n)/, '$1# Autres tests\n')

test('Version de la loi et programme de la release, séparés des tests', () => {
  expect(traductionVersion(published, version)?.taskIds).toEqual([taskId])
  expect(traductionVersion(published, { ...version, dateDebut: '2020-05-01' })).toBeNull()
  expect(traductionVersion(published, { ...version, dateFin: '2027-01-01' })).toBeNull()
  expect(traductionVersion(published, { ...version, textSha256: 'x' })).toBeNull()
  expect(programmePublie(published)).toBeTruthy()
  expect(programmePublie(testsChanged)).toEqual(programmePublie(published))
  expect(programmePublie(programChanged)).not.toEqual(programmePublie(published))
  expect(programmePublie(`${published}\n\n\`\`\`catala\ndéclaration entier: entier\n\`\`\``)).toBeNull()
  // Une déclaration de programme cachée après un scope annoté ne devient pas un essai.
  expect(programmePublie(published.replace(/\x60\x60\x60\s*$/, 'déclaration entier: entier\n```'))).toBeNull()
  expect(programmePublie(`${published}\n\n\`\`\`catala\ndéclaration entier: entier`)).toBeNull()
})

const reachable = await testDatabaseReachable()
describe.skipIf(!reachable)('Attribution publique sur Postgres, fichier réel R4532-41', () => {
  const sql = createSql(TEST_DATABASE_URL)
  const database = drizzle(sql, { schema })
  const first = new Date('2026-12-25T18:01:00Z')
  const second = new Date('2026-12-25T18:02:00Z')
  const third = new Date('2026-12-25T18:03:00Z')
  const mergedAt = new Date('2026-12-25T18:04:00Z')
  const handle = 'auteur-test'
  const b = 'testeur-test'
  const auteur = {
    taskId,
    node: id,
    role: 'translate' as const,
    textSha256: hash,
    session: 'session-auteur',
    handle,
    family: 'anthropic' as const,
    model: 'claude-haiku-5-5',
    step: 'traduction' as const,
    status: 'ecartee' as const,
    form: {},
    path: file,
    content: testsChanged,
    startedAt: new Date(first.getTime() - 30_000),
    createdAt: first,
  }
  const approbation = {
    ...auteur,
    session: 'session-testeur',
    step: 'approbation' as const,
    status: 'integree' as const,
    content: published,
    reviewerFamily: 'openai' as const,
    reviewerModel: 'gpt-6-luna',
    startedAt: new Date(second.getTime() - 15_000),
    createdAt: second,
    integratedAt: mergedAt,
    prNumber: 7777,
  }
  const tests = {
    ...auteur,
    session: 'session-testeur',
    handle: b,
    family: 'openai' as const,
    model: 'gpt-6-luna',
    step: 'tests' as const,
    content: testsChanged,
    startedAt: new Date(second.getTime() - 15_000),
    createdAt: second,
  }
  const arbitrage = {
    ...auteur,
    session: 'session-arbitre',
    handle: 'arbitre-test',
    family: 'google' as const,
    model: 'gemini-4-neon',
    step: 'arbitrage' as const,
    status: 'integree' as const,
    content: published,
    startedAt: new Date(third.getTime() - 10_000),
    createdAt: third,
    integratedAt: mergedAt,
    prNumber: 7777,
  }
  const clean = async () => {
    await database.delete(workSubmission).where(eq(workSubmission.node, id))
    await database.delete(deskTask).where(eq(deskTask.id, taskId))
    await database.delete(articleStatus).where(eq(articleStatus.articleId, id))
    await database.delete(legalArticle).where(eq(legalArticle.id, id))
    await database.delete(legalText).where(eq(legalText.id, textId))
  }
  const replace = async (...rows: (typeof workSubmission.$inferInsert)[]) => {
    await database.delete(workSubmission).where(eq(workSubmission.node, id))
    if (rows.length) await database.insert(workSubmission).values(rows)
  }
  const principal = async () => primaryTranslator(await articleContributors(id, database))
  beforeAll(async () => {
    await clean()
    await database.insert(legalText).values({ id: textId, title: 'Corpus fixture' })
    await database.insert(legalArticle).values({
      id,
      textId,
      num: 'R4532-41',
      etat: 'VIGUEUR',
      dateDebut: version.dateDebut,
      contentText: law,
      contentHtml: `<p>${law}</p>`,
      textSha256: hash,
    })
    await database
      .insert(articleStatus)
      .values({ articleId: id, level: 'N2', evidence: { corpus: { file } } })
    await database.insert(deskTask).values({
      id: taskId,
      role: 'translate',
      payload: {
        node: id,
        legal_units: [],
        interface: 'TravR4532_41@v2',
        context_pack: { objective: '', code_title: '', article_number: 'R4532-41' },
        blind_to: [],
        allowed_paths: [file],
      },
      leaseHandle: b,
      leaseFamily: 'openai',
      leaseStartedAt: second,
      completedAt: mergedAt,
    })
  })
  afterAll(async () => {
    await clean()
    await sql.end()
  })
  test('A écrit le programme, B remet les tests ; B au dernier bail ne devient jamais auteur', async () => {
    await replace(auteur, approbation)
    expect(await principal()).toMatchObject({
      taskId,
      handle,
      family: 'anthropic',
      model: 'claude-haiku-5-5',
      startedAt: auteur.startedAt.toISOString(),
      submittedAt: first.toISOString(),
      integratedAt: mergedAt.toISOString(),
      role: 'translate',
      source: 'guichet',
      linked: true,
    })
    expect((await articleContributors(id, database)).filter((c) => c.role === 'translate')).toHaveLength(1)
    // Une bague de version fournie par la page protège aussi son texte courant d'une ingestion concurrente.
    expect(
      primaryTranslator(await articleContributors(id, database, { ...version, dateDebut: '2025-01-01' })),
    ).toBeNull()
    expect(
      primaryTranslator(
        await articleContributors(id, database, version, { path: file, content: programChanged }),
      ),
    ).toBeNull()
    // Un brouillon plus récent et identique ne devient pas l'auteur du fichier publié.
    await database.insert(workSubmission).values({ ...arbitrage, status: 'retenue' })
    expect((await principal())?.handle).toBe(handle)
  })

  test('Une approbation sans trace du programme de A, ou qui a modifié ce programme, s’abstient', async () => {
    await replace(approbation)
    expect(await principal()).toBeNull()
    await replace({ ...auteur, content: programChanged }, approbation)
    expect(await principal()).toBeNull()
    await replace({ ...auteur, content: testsChanged.replace('2008-05-01', '2009-05-01') }, approbation)
    expect(await principal()).toBeNull()
  })

  test('Même LEGIARTI, version et hash ne prouvent pas la correspondance du fichier ; dépôt non intégré exclu', async () => {
    await replace(auteur, { ...approbation, content: programChanged })
    expect(await principal()).toBeNull()
    await replace(auteur, { ...approbation, status: 'en_pr' })
    expect(await principal()).toBeNull()
    await replace()
    expect(await principal()).toBeNull() // corpus ancien publié sans trace, malgré le bail "déposé"
  })

  test('L’arbitre qui change seulement les essais ne remplace pas A ; un programme réécrit lui revient', async () => {
    await replace(auteur, tests, arbitrage)
    expect(await principal()).toMatchObject({ handle, model: auteur.model, submittedAt: first.toISOString() })
    await replace({ ...auteur, content: programChanged }, { ...tests, content: programChanged }, arbitrage)
    expect(await principal()).toMatchObject({
      handle: arbitrage.handle,
      family: arbitrage.family,
      model: arbitrage.model,
      submittedAt: third.toISOString(),
    })
    // Historique de tests incohérent : ne pas deviner que l'arbitrage corrigé vaut l'un ou l'autre auteur.
    await replace(auteur, { ...tests, content: programChanged }, arbitrage)
    expect(await principal()).toBeNull()
    const plusieursProgrammes = `${published}\n\n\`\`\`catala\ndéclaration entier: entier\n\`\`\``
    await replace(
      { ...auteur, content: plusieursProgrammes },
      { ...tests, content: plusieursProgrammes },
      arbitrage,
    )
    expect(await principal()).toBeNull()
    await replace(auteur, { ...tests, content: plusieursProgrammes }, arbitrage)
    expect(await principal()).toBeNull()
  })

  test('Reprise d’essais publiés sans changer le programme et pseudo externe déclaré', async () => {
    const correction = { ...arbitrage, step: 'correction' as const }
    await replace({ ...auteur, status: 'integree', integratedAt: second }, correction)
    expect((await principal())?.handle).toBe(handle)
    await replace(
      { ...auteur, handle: 'api:marie', family: 'local-autre', model: 'externe' },
      { ...approbation, handle: 'api:marie', family: 'local-autre', model: 'externe' },
    )
    expect(await principal()).toMatchObject({
      handle: 'marie',
      family: null,
      model: null,
      source: 'externe',
      linked: false,
    })
  })

  test('Deux intégrations exactes qui portent des auteurs incompatibles restent indéterminées', async () => {
    await replace(auteur, approbation, {
      ...arbitrage,
      step: 'traduction',
      content: published,
    })
    expect(await principal()).toBeNull()
  })

  test('La fiche N1 intégrée conserve elle aussi auteur et date du dépôt, pas sa validation', async () => {
    const ficheId = 'LEGIARTI000036384999'
    const fichePath = `corpus/analyses/${ficheId}.md`
    const ficheContent = readFileSync(join(root, fichePath.slice('corpus/'.length)), 'utf8')
    const quoted = /^> ([^\n]+)$/m.exec(ficheContent)?.[1]
    if (!quoted) throw new Error('Citation absente')
    const texte = normalizeLegalText(quoted)
    const h = sha256Hex(texte)
    const fiche = {
      ...auteur,
      taskId: `analyst-${ficheId}`,
      node: ficheId,
      role: 'analyst' as const,
      step: 'lecture' as const,
      textSha256: h,
      content: ficheContent,
      path: fichePath,
      form: { segments: [] },
    }
    try {
      await database.insert(legalArticle).values({
        id: ficheId,
        textId,
        num: '964',
        etat: 'VIGUEUR',
        dateDebut: '2018-01-01',
        contentText: texte,
        contentHtml: `<p>${texte}</p>`,
        textSha256: h,
      })
      await database.insert(articleStatus).values({ articleId: ficheId, level: 'N1', evidence: {} })
      await database.insert(workSubmission).values([
        fiche,
        {
          ...fiche,
          ...{
            step: 'approbation' as const,
            status: 'integree' as const,
            reviewerFamily: 'openai' as const,
            reviewerModel: 'gpt-6-luna',
            createdAt: second,
            startedAt: second,
            integratedAt: mergedAt,
            prNumber: 7778,
          },
        },
      ])
      const credits = await articleContributors(ficheId, database)
      expect(credits).toHaveLength(1)
      expect(credits[0]).toMatchObject({
        role: 'analyst',
        handle,
        family: 'anthropic',
        model: auteur.model,
        submittedAt: first.toISOString(),
        startedAt: auteur.startedAt.toISOString(),
        integratedAt: mergedAt.toISOString(),
      })
      expect(primaryTranslator(credits)).toBeNull()
      await database.update(workSubmission).set({ status: 'retenue' }).where(eq(workSubmission.node, ficheId))
      expect(await articleContributors(ficheId, database)).toEqual([])
    } finally {
      await database.delete(workSubmission).where(eq(workSubmission.node, ficheId))
      await database.delete(articleStatus).where(eq(articleStatus.articleId, ficheId))
      await database.delete(legalArticle).where(eq(legalArticle.id, ficheId))
    }
  })

  test('Un nouveau terme du texte abroge cette attribution ; ancien niveau sans preuve de corpus ne suffit pas', async () => {
    await replace(auteur, approbation)
    await database.update(legalArticle).set({ dateFin: '2027-01-01' }).where(eq(legalArticle.id, id))
    expect(await principal()).toBeNull()
    await database.update(legalArticle).set({ dateFin: null }).where(eq(legalArticle.id, id))
    await database.update(articleStatus).set({ evidence: {} }).where(eq(articleStatus.articleId, id))
    expect(await principal()).toBeNull()
    await database
      .update(articleStatus)
      .set({ evidence: { corpus: { file } } })
      .where(eq(articleStatus.articleId, id))
  })
})
