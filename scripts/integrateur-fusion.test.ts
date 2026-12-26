import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { eq, inArray } from '../packages/db/node_modules/drizzle-orm'
import { createDb, deskTask, workSubmission } from '../packages/db/src/index.ts'
import { TEST_DATABASE_URL, testDatabaseReachable } from '../packages/db/src/testing.ts'
import { decider, fusionSousVerrou, reconcilierFusion, type Train } from './integrateur.ts'

const reachable = await testDatabaseReachable()
describe.skipIf(!reachable)('barrière de fusion sur PostgreSQL (GitHub simulé)', () => {
  const { db, sql } = createDb(TEST_DATABASE_URL)
  const node = 'LEGIARTI999100000101'
  const taskId = `analyst-${node}-v2`
  const suivante = `analyst-${node}-v3`
  const traduction = `translate-${node}-v2`
  const path = `corpus/analyses/${node}.v2.md`
  const head = 'a'.repeat(40)
  const hash = 'b'.repeat(64)
  const train: Train = {
    number: 99999,
    head,
    branch: 'train/fusion-test',
    createdAt: 0,
    checks: { verify: 'success', 'corpus-check': 'success', 'coderabbit-gate': 'success' },
    relectures: [head],
    bloque: false,
    tronque: false,
    remarques: [],
    fichiers: [path],
    attendus: [path],
    alteres: [],
  }
  const payload = {
    node,
    legal_units: [
      {
        legiarti: node,
        date_debut: '2020-01-01',
        date_fin: null,
        text: 'Texte.',
        text_sha256: hash,
        source_url: '',
      },
    ],
    interface: null,
    context_pack: { objective: '', code_title: 'Essai', article_number: 'R1' },
    blind_to: [],
    allowed_paths: [`analyses/${node}.v2.md`],
    revision: { version: 2, motif: 'Constat initial', publie: 'motif neutre' },
  }
  const contenu = '# Texte exact du dépôt'
  const lecture = () => db.select().from(workSubmission).where(eq(workSubmission.taskId, taskId))
  const nettoyer = () =>
    db.transaction(async (tx) => {
      await tx.delete(workSubmission).where(inArray(workSubmission.taskId, [taskId, traduction]))
      await tx.delete(deskTask).where(inArray(deskTask.id, [taskId, suivante, traduction]))
    })
  beforeEach(async () => {
    await nettoyer()
    await db.transaction(async (tx) => {
      await tx.insert(deskTask).values({ id: taskId, role: 'analyst', payload, completedAt: new Date() })
      await tx.insert(workSubmission).values({
        taskId,
        node,
        role: 'analyst',
        textSha256: hash,
        session: 'a',
        handle: 'anonymous',
        family: 'google',
        model: 'gemini',
        reviewerFamily: 'openai',
        reviewerModel: 'astra',
        status: 'en_pr',
        step: 'approbation',
        path,
        content: contenu,
        form: {},
        train: train.branch,
        prNumber: train.number,
        startedAt: new Date(),
      })
    })
  })
  afterAll(async () => {
    await nettoyer()
    await sql.end()
  })

  test('un snapshot devenu non admissible ou modifié ne déclenche aucun appel distant', async () => {
    const ancienneLecture = await lecture()
    await db.update(workSubmission).set({ status: 'a_critiquer' }).where(eq(workSubmission.taskId, taskId))
    let appels = 0
    const actions = {
      relire: () => {
        appels++
        return true
      },
      fusionner: () => {
        appels++
        return new Date()
      },
    }
    expect(await fusionSousVerrou(db, train, ancienneLecture, actions)).toBe('invalidee')
    expect(appels).toBe(0)
    await db
      .update(workSubmission)
      .set({ status: 'en_pr', content: 'Autre texte' })
      .where(eq(workSubmission.taskId, taskId))
    expect(await fusionSousVerrou(db, train, ancienneLecture, actions)).toBe('invalidee')
    expect(appels).toBe(0)
  })

  test('une alerte concurrente attend le verrou et ne peut annuler le dépôt pendant la fusion constatée', async () => {
    const depots = await lecture()
    let termine = false
    let concurrent: Promise<void> | undefined
    let vu: string | undefined
    const date = new Date('2026-12-26T02:00:00Z')
    expect(
      await fusionSousVerrou(db, train, depots, {
        relire: () => true,
        fusionner: async () => {
          concurrent = db.transaction(async (tx) => {
            await tx.select().from(deskTask).where(eq(deskTask.id, taskId)).for('update')
            const [d] = await tx.select().from(workSubmission).where(eq(workSubmission.taskId, taskId))
            vu = d?.status
            termine = true
          })
          await Bun.sleep(50)
          expect(termine).toBeFalse()
          return date
        },
      }),
    ).toBe('fusionnee')
    await concurrent
    expect(termine).toBeTrue()
    expect(vu).toBe('integree')
    expect((await lecture())[0]).toMatchObject({ status: 'integree', integratedAt: date, note: null })
  })

  test('fusion incertaine persiste ; aucun second appel et réconciliation sur blob exact après alerte tardive', async () => {
    const depots = await lecture()
    let appels = 0
    const actions = {
      relire: () => true,
      fusionner: () => {
        appels++
        return null
      },
    }
    expect(await fusionSousVerrou(db, train, depots, actions)).toBe('incertaine')
    expect(await fusionSousVerrou(db, train, depots, actions)).toBe('incertaine')
    expect(appels).toBe(1)
    const [enAttente] = await lecture()
    expect(enAttente?.note).toContain(head)
    await db.transaction(async (tx) => {
      await tx
        .update(deskTask)
        .set({
          payload: { ...payload, revision: { ...payload.revision, motif: 'Alerte tardive à instruire' } },
          completedAt: null,
          priority: 25,
        })
        .where(eq(deskTask.id, taskId))
      await tx.update(workSubmission).set({ status: 'a_critiquer' }).where(eq(workSubmission.taskId, taskId))
      await tx.insert(deskTask).values({
        id: traduction,
        role: 'translate',
        priority: 0,
        leaseDigest: 'ancien-bail',
        payload: {
          ...payload,
          interface: 'Essai@v2',
          revision: undefined,
          allowed_paths: ['css/article_r1.catala_fr'],
        },
      })
    })
    const date = new Date('2026-12-26T02:00:00Z')
    expect(
      await reconcilierFusion(db, train.branch, train.number, head, new Map([[path, 'autre contenu']]), date),
    ).toBeFalse()
    expect((await lecture())[0]?.status).toBe('a_critiquer')
    expect(
      await reconcilierFusion(db, train.branch, train.number, head, new Map([[path, contenu]]), date),
    ).toBeTrue()
    expect((await lecture())[0]).toMatchObject({ status: 'integree', integratedAt: date, note: null })
    const [revision] = await db.select().from(deskTask).where(eq(deskTask.id, suivante))
    expect(revision).toMatchObject({
      priority: 15,
      payload: { revision: { version: 3, motif: 'Alerte tardive à instruire' } },
    })
    const [n2] = await db.select().from(deskTask).where(eq(deskTask.id, traduction))
    expect(n2).toMatchObject({ priority: -2, leaseDigest: null, payload: { revisionAttendue: 3 } })
    expect(
      await reconcilierFusion(db, train.branch, train.number, head, new Map([[path, contenu]]), date),
    ).toBeTrue()
    expect(await db.select().from(deskTask).where(eq(deskTask.id, suivante))).toHaveLength(1)
  })

  test('échec avant tout appel : intention nettoyée et reprise possible après nouveau contrôle', async () => {
    const depots = await lecture()
    let appels = 0
    expect(
      await fusionSousVerrou(db, train, depots, {
        relire: () => {
          throw new Error('Réponse de lecture indisponible')
        },
        fusionner: () => {
          appels++
          return new Date()
        },
      }),
    ).toBe('invalidee')
    expect(appels).toBe(0)
    expect((await lecture())[0]?.note).toBeNull()
    const decision = decider({ ...train, intentionFusion: true })
    expect(decision.action).toBe('examiner')
    expect(
      await fusionSousVerrou(db, train, depots, {
        relire: () => true,
        fusionner: () => {
          appels++
          return new Date()
        },
      }),
    ).toBe('fusionnee')
    expect(appels).toBe(1)
  })

  test('le verrou déjà détenu par le guichet interdit une fusion (NOWAIT)', async () => {
    const depots = await lecture()
    let release!: () => void
    let acquired!: () => void
    const locked = new Promise<void>((r) => {
      acquired = r
    })
    const wait = new Promise<void>((r) => {
      release = r
    })
    const concurrent = db.transaction(async (tx) => {
      await tx.select().from(deskTask).where(eq(deskTask.id, taskId)).for('update')
      acquired()
      await wait
    })
    await locked
    let appels = 0
    try {
      const resultat = await fusionSousVerrou(db, train, depots, {
        relire: () => true,
        fusionner: () => {
          appels++
          return null
        },
      })
      expect(resultat).toBe('invalidee')
      expect(appels).toBe(0)
    } finally {
      release()
      await concurrent
    }
  })
})
