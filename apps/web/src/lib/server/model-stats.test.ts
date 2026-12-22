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
import { eq, like } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { computeWorkStats } from './model-stats.ts'

const joignable = await testDatabaseReachable()
const PREFIXE = 'stats-essai'

describe.skipIf(!joignable)('statistiques des modèles sur Postgres', () => {
  const client = createSql(TEST_DATABASE_URL)
  const db = drizzle(client, { schema })
  const nettoyer = async () => {
    await db.delete(workSubmission).where(like(workSubmission.taskId, `${PREFIXE}%`))
    await db.delete(workError).where(like(workError.taskId, `${PREFIXE}%`))
    await db.delete(deskTask).where(like(deskTask.id, `${PREFIXE}%`))
    await db.delete(directive).where(eq(directive.reason, PREFIXE))
  }
  let minute = 0
  const depot = (
    tache: string,
    step: (typeof WORK_STEPS)[number],
    model: string,
    status: (typeof schema.SUBMISSION_STATUSES)[number],
    content: string,
    plus: Partial<typeof workSubmission.$inferInsert> = {},
  ) => {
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
      startedAt: new Date(createdAt.getTime() - 30_000),
      createdAt,
      ...plus,
    }
  }
  beforeAll(async () => {
    await nettoyer()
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
      // Texte repris par un critique, encore en attente.
      depot('deux', 'revision', 'essai-petit', 'ecartee', 'w1'),
      depot('deux', 'critique', 'essai-fort', 'a_critiquer', 'w2'),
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
    expect(s.rows.some((r) => r.model.includes('<'))).toBe(false)
  })
})
