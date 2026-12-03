import { createHash } from 'node:crypto'
import { eq, sql } from '../packages/db/node_modules/drizzle-orm'
import {
  createDb,
  type Db,
  deskTask,
  event,
  finding,
  legalArticle,
  legalText,
} from '../packages/db/src/index.ts'

const articleId = 'LEGIARTI999999999991'
const textId = 'LEGITEXT999999999991'
const findingId = 'F-2099-9999'
const eventId = 9007199254740000
const handle = 'exemple-impeccable'
const taskId = `analyst-${articleId}`

export const fixtureRoutes = new Map([
  ['/a/[handle]', `/a/${handle}`],
  ['/anomalies/[id]', `/anomalies/${findingId}`],
  ['/article/[legiarti]', `/article/${articleId}`],
  ['/evenement/[id]', `/evenement/${eventId}`],
  ['/taches/[id]', `/taches/${taskId}`],
])

async function assertDatabase(db: Pick<Db, 'execute'>, expectedDatabase: string): Promise<void> {
  const [connected] = await db.execute<{ name: string }>(sql`SELECT current_database() AS name`)
  if (connected?.name !== expectedDatabase) {
    throw new Error('La connexion Impeccable ne pointe pas vers la base de test indiquée dans l’URL.')
  }
}

export async function seedImpeccableFixtures(testUrl: string | undefined) {
  const expectedDatabase = testUrl ? new URL(testUrl).pathname.slice(1) : ''
  if (!testUrl || !/^bugdeloi_(test|impeccable_[a-z0-9_]+)$/.test(expectedDatabase)) {
    throw new Error('Les exemples Impeccable exigent TEST_DATABASE_URL vers une base de test dédiée.')
  }
  const { db, sql: client } = createDb(testUrl)
  const contentText = 'Texte fictif utilisé pour contrôler le rendu de la fiche.'
  const textSha256 = createHash('sha256').update(contentText).digest('hex')
  try {
    await db.transaction(async (tx) => {
      await assertDatabase(tx, expectedDatabase)
      // Une collision annule le lot. La suppression finale ne concerne que les IDs insérés ici.
      await tx.insert(legalText).values({ id: textId, title: 'Texte synthétique Impeccable' })
      await tx.insert(legalArticle).values({
        id: articleId,
        textId,
        num: '1',
        contentText,
        contentHtml: `<p>${contentText}</p>`,
        textSha256,
      })
      await tx.insert(deskTask).values({
        id: taskId,
        role: 'analyst',
        leaseHandle: handle,
        leaseFamily: 'openai',
        leaseStartedAt: new Date('2026-01-01T10:00:00Z'),
        completedAt: new Date('2026-01-01T10:05:00Z'),
        releaseReason: 'submitted',
        payload: {
          node: 'Article 1 · exemple synthétique',
          legal_units: [
            {
              legiarti: articleId,
              date_debut: '2026-01-01',
              date_fin: null,
              text: contentText,
              text_sha256: textSha256,
              source_url: `https://example.test/article/${articleId}`,
            },
          ],
          interface: null,
          context_pack: {
            objective: 'Contrôler le rendu du parcours d’une contribution.',
            code_title: 'Texte synthétique Impeccable',
            article_number: '1',
          },
          blind_to: [],
          allowed_paths: [],
        },
      })
      await tx.insert(finding).values({
        id: findingId,
        type: 'SYNTAXE',
        status: 'candidate',
        claim: 'Constat fictif utilisé pour contrôler le rendu de la fiche.',
        legalUnits: [articleId],
        certificate: {},
        detector: 'impeccable-fixture',
      })
      await tx
        .insert(event)
        .values({ id: eventId, type: 'ingest.finished', actor: 'system:impeccable-fixture' })
    })
  } catch (error) {
    await client.end()
    throw error
  }
  return {
    databaseUrl: testUrl,
    async cleanup() {
      try {
        await db.transaction(async (tx) => {
          await assertDatabase(tx, expectedDatabase)
          await tx.delete(event).where(eq(event.id, eventId))
          await tx.delete(finding).where(eq(finding.id, findingId))
          await tx.delete(deskTask).where(eq(deskTask.id, taskId))
          await tx.delete(legalArticle).where(eq(legalArticle.id, articleId))
          await tx.delete(legalText).where(eq(legalText.id, textId))
        })
      } finally {
        await client.end()
      }
    },
  }
}
