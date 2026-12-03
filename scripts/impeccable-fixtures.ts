import { createHash } from 'node:crypto'
import { createDb, event, finding, legalArticle, legalText } from '../packages/db/src/index.ts'

const articleId = 'LEGIARTI999999999991'
const textId = 'LEGITEXT999999999991'
const findingId = 'F-2099-9999'
const eventId = 9007199254740000

export const fixtureRoutes = new Map([
  ['/a/[handle]', '/a/exemple-impeccable'],
  ['/anomalies/[id]', `/anomalies/${findingId}`],
  ['/article/[legiarti]', `/article/${articleId}`],
  ['/evenement/[id]', `/evenement/${eventId}`],
  ['/taches/[id]', `/taches/analyst-${articleId}`],
])

export async function seedImpeccableFixtures(testUrl: string | undefined): Promise<string> {
  if (!testUrl || !/^\/bugdeloi_(test|impeccable_[a-z0-9_]+)$/.test(new URL(testUrl).pathname)) {
    throw new Error('Les exemples Impeccable exigent TEST_DATABASE_URL vers une base de test dédiée.')
  }
  const { db, sql } = createDb(testUrl)
  const contentText = 'Texte fictif utilisé pour contrôler le rendu de la fiche.'
  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(legalText)
        .values({ id: textId, title: 'Texte synthétique Impeccable' })
        .onConflictDoNothing()
      await tx
        .insert(legalArticle)
        .values({
          id: articleId,
          textId,
          num: '1',
          contentText,
          contentHtml: `<p>${contentText}</p>`,
          textSha256: createHash('sha256').update(contentText).digest('hex'),
        })
        .onConflictDoNothing()
      await tx
        .insert(finding)
        .values({
          id: findingId,
          type: 'SYNTAXE',
          status: 'candidate',
          claim: 'Constat fictif utilisé pour contrôler le rendu de la fiche.',
          legalUnits: [articleId],
          certificate: {},
          detector: 'impeccable-fixture',
        })
        .onConflictDoNothing()
      await tx
        .insert(event)
        .values({ id: eventId, type: 'ingest.finished', actor: 'system:impeccable-fixture' })
        .onConflictDoNothing()
    })
  } finally {
    await sql.end()
  }
  return testUrl
}
