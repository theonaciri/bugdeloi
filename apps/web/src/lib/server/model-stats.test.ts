import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import {
  createSql,
  deskTask,
  directive,
  schema,
  type WORK_STEPS,
  workError,
  workSubmission,
} from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import { and, eq, isNull, like } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { computeWorkStats } from './model-stats.ts'
import { evaluerConsignes, recoitEssai } from './travail.ts'

const joignable = await testDatabaseReachable()
const PREFIXE = 'stats-essai'

describe.skipIf(!joignable)('statistiques des modèles sur Postgres', () => {
  const client = createSql(TEST_DATABASE_URL)
  const db = drizzle(client, { schema })
  const nettoyer = async () => {
    await db.delete(workSubmission).where(like(workSubmission.taskId, `${PREFIXE}%`))
    await db.delete(workError).where(like(workError.taskId, `${PREFIXE}%`))
    await db.delete(deskTask).where(like(deskTask.id, `${PREFIXE}%`))
    await db.delete(directive).where(like(directive.reason, `${PREFIXE}%`))
  }
  let minute = 0
  const depot = (
    tache: string,
    step: (typeof WORK_STEPS)[number],
    model: string,
    status: (typeof schema.SUBMISSION_STATUSES)[number],
    content: string,
    plus: Partial<typeof workSubmission.$inferInsert> & { seconds?: number } = {},
  ) => {
    const { seconds: _duree, ...reste } = plus
    minute++
    const createdAt = new Date(Date.UTC(2026, 0, 1, 0, minute))
    return {
      taskId: `${PREFIXE}-${tache}`,
      role: 'analyst' as const,
      node: `${PREFIXE}-${tache}`,
      textSha256: 'x',
      session: `${model}-${minute}`,
      handle: 'a',
      family: 'google' as const,
      model,
      step,
      status,
      form: { regles: [{}] },
      path: 'x',
      content,
      startedAt: new Date(createdAt.getTime() - (plus.seconds ?? 30) * 1000),
      createdAt,
      ...reste,
    }
  }
  const programme = (regle: string) => ({
    role: 'translate' as const,
    form: { internes: [], regles: [{ code: regle }], tests: [] },
  })
  const traduction = (tache: string, traducteur: string, arbitre: string, final: string) => [
    depot(tache, 'traduction', traducteur, 'ecartee', `${tache}-1`, programme('v1')),
    depot(tache, 'tests', 'essai-testeur', 'ecartee', `${tache}-2`, programme('rien')),
    depot(tache, 'arbitrage', arbitre, 'integree', `${tache}-3`, programme(final)),
  ]
  beforeAll(async () => {
    await nettoyer()
    // Une seule lecture de l’horloge : deux lectures donnaient parfois 999,999 s au lieu de 1 000.
    const depose = Date.now() - 30 * 3_600_000
    await db.insert(workSubmission).values([
      // Double lecture normale, texte refusé en relecture, corrigé, validé tel quel, puis intégré.
      depot('un', 'lecture', 'essai-petit', 'ecartee', 'v1'),
      depot('un', 'seconde_lecture', 'essai-petit', 'refusee', 'v2', { prNumber: 1, refusals: 2 }),
      depot('un', 'correction', 'essai-fort', 'ecartee', 'v3'),
      depot('un', 'approbation', 'essai-fort', 'integree', 'v3', {
        prNumber: 2,
        reviewerFamily: 'openai',
        reviewerModel: 'essai-relecteur',
      }),
      // Validation reprise de l'ancien relevé : ni sa durée ni ses refus ne sont les siens.
      depot('huit', 'correction', 'essai-ancien', 'ecartee', 'h1', { refusals: 3 }),
      depot('huit', 'approbation', 'essai-ancien', 'integree', 'h1', {
        refusals: 3,
        seconds: 0,
        reviewerFamily: 'openai',
        reviewerModel: 'essai-reprise',
      }),
      // Texte repris par un critique, encore en attente.
      depot('deux', 'revision', 'essai-petit', 'ecartee', 'w1'),
      depot('deux', 'critique', 'essai-fort', 'a_critiquer', 'w2'),
      // Traduction reprise à l'arbitrage : le programme a changé.
      ...traduction('quatre', 'essai-trad', 'essai-arbitre', 'corrigé'),
      // Arbitrage qui ne touche qu'aux tests : la traduction est gardée, l'arbitre n'est pas jugé.
      ...traduction('cinq', 'essai-juste', 'essai-tests', 'v1'),
      // Traduction confirmée par les tests aveugles : le fichier change, pas le programme.
      depot('six', 'traduction', 'essai-direct', 'ecartee', 'p1', programme('v1')),
      depot('six', 'approbation', 'essai-direct', 'integree', 'p1 + tests', {
        ...programme('v1'),
        reviewerFamily: 'openai',
        reviewerModel: 'essai-verificateur',
      }),
      // Ancien dépôt sans étape : il ne crédite personne.
      { ...depot('sept', 'lecture', 'essai-inconnu', 'integree', 'q1', programme('v1')), step: null },
      // Durées très inégales : la médiane porte sur les dépôts, pas sur les médianes de chaque travail.
      ...[10, 10, 10_000].map((seconds, i) =>
        depot(`duree-${i}`, 'revision', 'essai-duree', 'integree', `d${i}`, { seconds }),
      ),
      depot('duree-3', 'correction', 'essai-duree', 'integree', 'd3', {
        seconds: 1000,
        integratedAt: new Date(),
        createdAt: new Date(depose),
        startedAt: new Date(depose - 1_000_000),
      }),
      // Nom de modèle inexploitable : jamais affiché.
      depot('trois', 'lecture', '<b>faux</b>', 'integree', 'z1', { prNumber: 3 }),
    ])
  })
  afterAll(async () => {
    await nettoyer()
    await client.end()
  })

  test('chaque texte a un auteur, un sort et une durée', async () => {
    const s = await computeWorkStats(db)
    const de = (model: string, group: string) => s.rows.find((r) => r.model === model && r.group === group)
    // La première lecture remplacée par la seconde n'est pas jugée ; les deux autres textes ont été repris.
    expect(de('essai-petit', 'redaction')).toMatchObject({ deposits: 3, clean: 2, judged: 2, kept: 0 })
    // La validation recopie le texte : il reste à son auteur, une seule fois. L'autre attend encore.
    expect(de('essai-fort', 'correction')).toMatchObject({
      deposits: 2,
      judged: 1,
      kept: 1,
      medianSeconds: 30,
    })
    expect(de('essai-relecteur', 'validation')).toMatchObject({ family: 'openai', judged: 1, kept: 1 })
    expect(de('essai-relecteur', 'validation')).toMatchObject({ clean: 1, sent: 1 })
    expect(de('essai-reprise', 'validation')).toMatchObject({ deposits: 1, clean: 0, sent: 0, kept: 1 })
    expect(s.rows.some((r) => r.model.includes('<'))).toBe(false)
    expect(s.rows.some((r) => r.model === 'essai-inconnu')).toBe(false)
    expect(s.unclassified).toBeGreaterThanOrEqual(1)
  })

  test('profil, catégorie, prix et jugements dédupliqués par tâche/version, avec histoire UTC', async () => {
    const tache = 'profil'
    const taskId = `${PREFIXE}-${tache}`
    const maintenant = Date.now()
    const jour1 = new Date(maintenant - 2 * 86_400_000)
    const jour2 = new Date(maintenant - 86_400_000)
    const jour = (date: Date, secondes: number) => ({
      createdAt: date,
      startedAt: new Date(date.getTime() - secondes * 1000),
    })
    try {
      await db.insert(workSubmission).values([
        depot(tache, 'lecture', 'essai-profil', 'refusee', 'premier', {
          ...jour(jour1, 10),
          telemetry: { reasoning: 'medium', costMicros: 50_000 },
          prNumber: 20,
        }),
        // Même tâche, même version/profil/catégorie : nouvelle tentative ne gonfle pas le score.
        depot(tache, 'lecture', 'essai-profil', 'integree', 'deuxieme', {
          ...jour(jour2, 90),
          telemetry: { reasoning: 'medium' },
          prNumber: 21,
        }),
        // Version du texte distincte, prix réellement nul.
        depot(tache, 'lecture', 'essai-profil', 'integree', 'version2', {
          ...jour(jour2, 30),
          textSha256: 'y',
          telemetry: { reasoning: 'medium', costMicros: 0 },
          prNumber: 22,
        }),
        depot(tache, 'lecture', 'essai-profil', 'integree', 'haut', {
          ...jour(jour2, 50),
          telemetry: { reasoning: 'high' },
          prNumber: 23,
        }),
        depot(tache, 'tests', 'essai-profil', 'integree', 'test', {
          ...jour(jour2, 20),
          role: 'translate',
          telemetry: { reasoning: 'medium', costMicros: 2_000 },
        }),
        // L'approbation copie la fiche d'un autre auteur et attend un verdict indépendant.
        depot(tache, 'approbation', 'essai-auteur', 'retenue', 'v attente', {
          ...jour(jour2, 15),
          reviewerFamily: 'openai',
          reviewerModel: 'essai-valideur',
          telemetry: { reasoning: 'low', costMicros: 10_000 },
          textSha256: 'validation',
        }),
        // Le nom suffixé "high" ne suffit pas à inventer un effort.
        depot(tache, 'correction', 'essai-profil-high', 'integree', 'historique', {
          ...jour(jour2, 12),
          prNumber: 25,
        }),
        depot(tache, 'tri', 'essai-classeur', 'integree', '', {
          ...jour(jour2, 6),
          telemetry: { reasoning: 'low' },
        }),
      ])
      const s = await computeWorkStats(db)
      const row = (model: string, group: string, reasoning: string) =>
        s.performance.find((r) => r.model === model && r.group === group && r.reasoning === reasoning)
      expect(row('essai-profil', 'redaction', 'medium')).toMatchObject({
        deposits: 3,
        judged: 2,
        kept: 1,
        medianSeconds: 30,
        costSample: 2,
        costUsd: 0.025,
        costJudged: 2,
        costKept: 1,
        costJudgedUsd: 0.025,
        costSource: 'reported',
        judgedTimed: 2,
        judgedTimedKept: 1,
        judgedMedianSeconds: 20,
      })
      expect(row('essai-profil', 'redaction', 'high')).toMatchObject({
        judged: 1,
        kept: 1,
        costUsd: null,
        costSource: 'unknown',
        costSample: 0,
        costJudgedUsd: null,
      })
      expect(row('essai-profil', 'tests', 'medium')).toMatchObject({
        deposits: 1,
        judged: 0,
        kept: 0,
        costUsd: 0.002,
        costJudgedUsd: null,
      })
      expect(row('essai-valideur', 'validation', 'low')).toMatchObject({
        family: 'openai',
        judged: 0,
        kept: 0,
        costUsd: 0.01,
      })
      expect(row('essai-auteur', 'redaction', 'low')).toBeUndefined()
      expect(row('essai-profil-high', 'correction', 'unknown')).toMatchObject({ judged: 1, costUsd: null })
      expect(row('essai-classeur', 'classement', 'low')).toMatchObject({ judged: 0, kept: 0 })
      const history = s.history.filter(
        (h) => h.model === 'essai-profil' && h.group === 'redaction' && h.reasoning === 'medium',
      )
      expect(history.map((h) => h.period).sort()).toEqual(
        [jour1, jour2].map((d) => d.toISOString().slice(0, 10)),
      )
      expect(history.reduce((n, h) => n + h.judged, 0)).toBe(2)
      expect(history.reduce((n, h) => n + h.kept, 0)).toBe(1)
      expect(
        s.routing.find(
          (r) => r.model === 'essai-profil' && r.reasoning === 'medium' && r.group === 'redaction',
        ),
      ).toMatchObject({ judged: 2, kept: 1 })
      expect(s.routing.find((r) => r.model === 'essai-valideur' && r.group === 'relecture')).toMatchObject({
        judged: 0,
        kept: 0,
      })
    } finally {
      await db.delete(workSubmission).where(eq(workSubmission.taskId, taskId))
    }
  })

  test('Une traduction approuvée attribue le code à son auteur et les essais au testeur, sans franchir un contrat', async () => {
    const tache = 'contrat-mesure'
    const taskId = `${PREFIXE}-${tache}`
    try {
      await db.insert(workSubmission).values([
        depot(tache, 'traduction', 'essai-code', 'ecartee', 'p1', {
          ...programme('v1'),
          telemetry: { reasoning: 'high', contract: 'contrat1', costMicros: 10_000 },
        }),
        depot(tache, 'approbation', 'essai-code', 'integree', 'p1 + tests', {
          ...programme('v1'),
          reviewerFamily: 'openai',
          reviewerModel: 'essai-essais',
          telemetry: { reasoning: 'low', contract: 'contrat1', costMicros: 1_000 },
        }),
        depot(tache, 'traduction', 'essai-code', 'ecartee', 'p2', {
          ...programme('v1'),
          telemetry: { reasoning: 'high', contract: 'contrat2', costMicros: 15_000 },
        }),
        depot(tache, 'approbation', 'essai-code', 'integree', 'p3 + tests', {
          ...programme('v1'),
          reviewerFamily: 'openai',
          reviewerModel: 'essai-essais',
          telemetry: { reasoning: 'low', contract: 'contrat3', costMicros: 5_000 },
        }),
      ])
      const s = await computeWorkStats(db)
      expect(s.performance.find((r) => r.model === 'essai-code' && r.group === 'traduction')).toMatchObject({
        reasoning: 'high',
        deposits: 2,
        judged: 1,
        kept: 1,
        costSample: 2,
        costJudged: 1,
        costJudgedUsd: 0.01,
      })
      expect(s.performance.find((r) => r.model === 'essai-essais' && r.group === 'tests')).toMatchObject({
        reasoning: 'low',
        deposits: 2,
        judged: 0,
        kept: 0,
        costUsd: 0.003,
      })
    } finally {
      await db.delete(workSubmission).where(eq(workSubmission.taskId, taskId))
    }
  })

  test('le coût suit l’article, du classement au refus, et revient à qui a commencé la fiche', async () => {
    const ligne = async (model: string) => (await computeWorkStats(db)).costs.find((c) => c.model === model)
    // « un » : quatre dépôts de deux modèles, un refus, une intégration. « deux » n'est jamais passé en relecture.
    const avant = { articles: 1, integrated: 1, deposits: 4, reviews: 2, refusals: 1 }
    expect(await ligne('essai-petit')).toMatchObject(avant)
    expect(await ligne('essai-fort')).toBeUndefined()
    const taskId = `${PREFIXE}-cout`
    try {
      await db
        .insert(workSubmission)
        .values([
          depot('cout', 'tri', 'essai-tri', 'lecture', '', { path: '', form: {} }),
          depot('cout', 'lecture', 'essai-petit', 'refusee', 'c1', { prNumber: 9 }),
        ])
      // Un article refusé et jamais intégré pèse sur le coût des autres.
      expect(await ligne('essai-petit')).toMatchObject({
        articles: 2,
        integrated: 1,
        deposits: 6,
        reviews: 3,
        refusals: 2,
      })
      expect(await ligne('essai-tri')).toBeUndefined()
      // Brouillon écarté avec une règle, puis fiche jugée sans aucune : elle n'entre pas dans le calcul.
      await db.delete(workSubmission).where(eq(workSubmission.taskId, taskId))
      await db
        .insert(workSubmission)
        .values([
          depot('cout', 'lecture', 'essai-petit', 'ecartee', 'c2'),
          depot('cout', 'correction', 'essai-petit', 'refusee', 'c3', { prNumber: 10, form: { regles: [] } }),
        ])
      expect(await ligne('essai-petit')).toMatchObject(avant)
      // Fiche avec règle refusée, puis article intégré sans règle : le travail compte, pas une fiche intégrée.
      await db.delete(workSubmission).where(eq(workSubmission.taskId, taskId))
      await db
        .insert(workSubmission)
        .values([
          depot('cout', 'lecture', 'essai-petit', 'refusee', 'c4', { prNumber: 11 }),
          depot('cout', 'correction', 'essai-fort', 'integree', 'c5', { prNumber: 12, form: { regles: [] } }),
        ])
      expect(await ligne('essai-petit')).toMatchObject({
        articles: 2,
        integrated: 1,
        deposits: 6,
        reviews: 4,
        refusals: 2,
      })
    } finally {
      await db.delete(workSubmission).where(eq(workSubmission.taskId, taskId))
    }
  })

  test('un classement et une prise du pilote retiré ne comptent ni comme texte ni comme erreur', async () => {
    const avant = await computeWorkStats(db)
    const taskId = `${PREFIXE}-tri`
    try {
      await db
        .insert(workSubmission)
        .values(depot('tri', 'tri', 'essai-tri', 'lecture', '', { path: '', createdAt: new Date(0) }))
      await db.insert(workError).values(
        Array.from({ length: 5000 }, () => ({
          source: 'guichet' as const,
          taskId,
          role: 'analyst' as const,
          session: 'x',
          model: 'essai-tri',
          code: 'ECO_PRISE',
          message: 'x',
        })),
      )
      const apres = await computeWorkStats(db)
      expect([apres.deposits, apres.articles, apres.since]).toEqual([
        avant.deposits,
        avant.articles,
        avant.since,
      ])
      expect(apres.rows.some((r) => r.model === 'essai-tri')).toBe(false)
      expect(apres.errors.some((e) => e.code === 'ECO_PRISE')).toBe(false)
    } finally {
      await db.delete(workError).where(eq(workError.taskId, taskId))
      await db.delete(workSubmission).where(eq(workSubmission.taskId, taskId))
    }
  })

  test('un arbitrage limité aux assertions change le programme, une liste vide conserve son empreinte', async () => {
    for (const ajout of [false, true]) {
      const tache = `assertions-${ajout}`
      const auteur = `essai-auteur-${ajout}`
      const arbitre = `essai-arbitre-${ajout}`
      const assertions = ajout ? [{ condition: 'a >= 0', citation: 'a est positif ou nul.' }] : []
      try {
        await db
          .insert(workSubmission)
          .values(
            traduction(tache, auteur, arbitre, 'v1').map((r) =>
              r.step === 'arbitrage' ? { ...r, form: { ...programme('v1').form, assertions } } : r,
            ),
          )
        const s = await computeWorkStats(db)
        for (const lignes of [s.rows, s.performance]) {
          expect(lignes.find((r) => r.model === auteur && r.group === 'traduction')).toMatchObject({
            judged: 1,
            kept: ajout ? 0 : 1,
          })
          expect(
            lignes.find(
              (r) => r.model === arbitre && r.group === (lignes === s.rows ? 'traduction' : 'arbitrage'),
            ),
          ).toMatchObject({
            judged: ajout ? 1 : 0,
            kept: ajout ? 1 : 0,
          })
        }
      } finally {
        await db.delete(workSubmission).where(eq(workSubmission.taskId, `${PREFIXE}-${tache}`))
      }
    }
  })

  test('une traduction est suivie par son programme, pas par ses tests', async () => {
    const s = await computeWorkStats(db)
    const de = (model: string) => s.rows.filter((r) => r.model === model && r.group !== 'all')
    expect(de('essai-trad')).toMatchObject([{ group: 'traduction', judged: 1, kept: 0 }])
    expect(de('essai-arbitre')).toMatchObject([{ group: 'traduction', judged: 1, kept: 1 }])
    expect(de('essai-juste')).toMatchObject([{ group: 'traduction', judged: 1, kept: 1 }])
    expect(de('essai-tests')).toMatchObject([{ group: 'traduction', deposits: 1, judged: 0 }])
    expect(de('essai-direct')).toMatchObject([{ group: 'traduction', deposits: 1, judged: 1, kept: 1 }])
    expect(de('essai-testeur')).toMatchObject([{ group: 'traduction', deposits: 2, judged: 0 }])
    // Des tests qui passent ne sont ni une validation de fiche, ni un texte jugé.
    expect(de('essai-verificateur')).toMatchObject([
      { family: 'openai', group: 'traduction', deposits: 1, judged: 0, kept: 0 },
    ])
  })

  test('une consigne utile devient générale, avec ses chiffres', async () => {
    const consigne = {
      code: 'X',
      body: 'Essai.',
      role: 'analyst' as const,
      status: 'essai' as const,
      reason: PREFIXE,
    }
    const [utile, jeune] = await db
      .insert(directive)
      .values([
        { ...consigne, createdAt: new Date(Date.UTC(2025, 0, 1)) },
        // Créée après tous les textes : rien à comparer.
        { ...consigne, createdAt: new Date(Date.now() + 3_600_000) },
      ])
      .returning()
    if (!utile || !jeune) throw new Error('Consignes absentes')
    // Le côté de chaque tâche vient du tirage du guichet. Avec la consigne, tout est gardé ; sans elle, rien.
    const taches = Array.from({ length: 320 }, (_, i) => `consigne-${i}`)
    const tiree = (tache: string) => recoitEssai(utile.id, `${PREFIXE}-${tache}`)
    await db.insert(workSubmission).values(
      taches.map((tache, i) =>
        depot(tache, 'revision', 'essai-consigne', tiree(tache) ? 'integree' : 'refusee', `c${i}`, {
          directives: tiree(tache) ? [utile.id] : [],
        }),
      ),
    )
    const compte = async () => (await computeWorkStats(db)).directives.find((d) => d.id === utile.id)
    const avant = await compte()
    expect(avant).toMatchObject({ withCount: taches.filter(tiree).length })
    const deja = taches.find(tiree) ?? ''
    const nouvelles = Array.from({ length: 40 }, (_, i) => `oubli-${i}`)
    await db.insert(workSubmission).values([
      // Un article difficile, repris dix fois, ne compte qu'une fois de son côté.
      ...Array.from({ length: 10 }, (_, i) =>
        depot(deja, 'correction', 'essai-consigne', 'refusee', `reprise ${i}`, { directives: [utile.id] }),
      ),
      // Tirée au sort mais servie sans la consigne : d'aucun côté.
      ...nouvelles.filter(tiree).map((t) => depot(t, 'revision', 'essai-consigne', 'refusee', t)),
      // Prise avant la création de la consigne : d'aucun côté non plus.
      ...nouvelles
        .filter((t) => !tiree(t))
        .map((t) => depot(t, 'revision', 'essai-consigne', 'refusee', t, { seconds: 3 * 365 * 86_400 })),
    ])
    expect(await compte()).toEqual(avant)
    await evaluerConsignes(db)
    const apres = await db
      .select()
      .from(directive)
      .where(like(directive.reason, `${PREFIXE}%`))
    const de = (id: number) => apres.find((d) => d.id === id)
    expect(de(utile.id)).toMatchObject({ status: 'active' })
    expect(de(utile.id)?.reason).toMatch(/premier texte gardé dans (\d+) tâches sur \1 avec/)
    expect(de(jeune.id)).toMatchObject({ status: 'essai', reason: PREFIXE })
  })

  test('la médiane porte sur chaque dépôt, et le jour sur la fusion', async () => {
    const s = await computeWorkStats(db)
    const total = s.rows.find((r) => r.model === 'essai-duree' && r.group === 'all')
    expect(total).toMatchObject({ timed: 4, medianSeconds: 505 })
    // Des articles intégrés n'ont pas encore leur date de fusion : un compte du jour serait trop bas.
    expect(s).toMatchObject({ integratedDay: null, medianArticleSeconds: null })
    await db
      .update(workSubmission)
      .set({ integratedAt: new Date('2026-01-02') })
      .where(
        and(
          like(workSubmission.taskId, `${PREFIXE}%`),
          eq(workSubmission.status, 'integree'),
          isNull(workSubmission.integratedAt),
        ),
      )
    // Déposé il y a 30 heures, fusionné à l'instant.
    const complet = await computeWorkStats(db)
    expect(complet.integratedDay).toBeGreaterThanOrEqual(1)
    expect(complet.medianArticleSeconds).toBeGreaterThan(0)
  })
})
