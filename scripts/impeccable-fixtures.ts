import { createHash, randomUUID } from 'node:crypto'
import { getTableName, is, sql } from '../packages/db/node_modules/drizzle-orm'
import { PgTable } from '../packages/db/node_modules/drizzle-orm/pg-core'
import {
  createDb,
  type Db,
  deskTask,
  event,
  finding,
  legalArticle,
  legalText,
  observation,
  observationReview,
  schema,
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
  ['/enquetes/[slug]', '/enquetes/falaise-rsa-apl'],
  ['/evenement/[id]', `/evenement/${eventId}`],
  ['/observations/[id]', '/observations/1'],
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
  const fixtureSchema = `impeccable_${randomUUID().replaceAll('-', '')}`
  const namespace = sql.identifier(fixtureSchema)
  const searchPath = `${fixtureSchema},public`
  const renderUrl = new URL(testUrl)
  renderUrl.searchParams.set('search_path', searchPath)
  const contentText = 'Texte fictif utilisé pour contrôler le rendu de la fiche.'
  const textSha256 = createHash('sha256').update(contentText).digest('hex')
  try {
    await db.transaction(async (tx) => {
      await assertDatabase(tx, expectedDatabase)
      await tx.execute(sql`CREATE SCHEMA ${namespace}`)
      for (const table of Object.values(schema)) {
        if (!is(table, PgTable)) continue
        const name = sql.identifier(getTableName(table))
        await tx.execute(sql`CREATE TABLE ${namespace}.${name} (LIKE public.${name} INCLUDING ALL)`)
      }
      await tx.execute(sql`SELECT set_config('search_path', ${searchPath}, true)`)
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
      await tx.insert(finding).values([
        {
          id: findingId,
          type: 'SYNTAXE',
          status: 'reproduced',
          claim: 'Constat fictif utilisé pour contrôler le rendu de la fiche.',
          legalUnits: [articleId],
          certificate: {
            independent_reproduction: { source: 'source synthétique', verdict: 'confirmé' },
          },
          detector: 'impeccable-fixture',
        },
        {
          id: 'F-2099-9997',
          type: 'REF_MORTE',
          status: 'reproduced',
          claim: 'Renvoi fictif utilisé pour contrôler le rendu du registre.',
          legalUnits: [articleId],
          certificate: {
            independent_reproduction: { source: 'source synthétique', verdict: 'confirmé' },
          },
          detector: 'impeccable-fixture',
        },
        {
          id: 'F-2099-9998',
          type: 'REF_MORTE',
          status: 'candidate',
          claim: 'Renvoi fictif détecté par un premier programme.',
          legalUnits: [articleId],
          certificate: {
            // Contrôle complet, pour mesurer le rendu du réexamen.
            independent_reproduction: {
              source: 'réexamen synthétique',
              checker: 'exemple',
              agent: 'exemple',
              verdict: 'indéterminé',
              reason: 'Raison fictive utilisée pour contrôler le rendu.',
              checked_at: '2099-01-02T10:00:00.000Z',
              reference_date: '2099-01-01',
              commit: 'a'.repeat(40),
              dossier: 'docs/dossiers/exemple.md',
              replay: 'bun exemple.ts',
              effet: 'Effet fictif.',
              portee: 'Portée fictive.',
              objections: [{ hypothese: 'Hypothèse fictive', verification: 'Essai', resultat: 'Sans suite' }],
              limites: ['Limite fictive'],
            },
          },
          detector: 'impeccable-fixture',
        },
        {
          id: 'F-2099-9996',
          type: 'REF_MORTE',
          status: 'withdrawn',
          claim: 'Renvoi fictif utilisé pour contrôler le rendu du cimetière.',
          legalUnits: [articleId],
          certificate: {
            withdrawal: {
              reason: 'detector_fix',
              note: 'Le programme avait associé deux versions différentes.',
            },
          },
          detector: 'impeccable-fixture',
        },
      ])
      await tx.insert(observation).values({
        id: 1,
        findingId,
        kind: 'contre-exemple',
        articleId,
        checkedFrom: 'inconnue',
        textSha256,
        passage: contentText,
      })
      await tx.insert(observationReview).values({
        observationId: 1,
        attempts: 1,
        lastAttemptAt: new Date('2099-01-02T10:00:00Z'),
        outcome: 'element_nouveau',
        reason: 'exception',
        passages: [{ article: articleId, passage: contentText }],
        families: ['anthropic', 'google'],
        reviewedAt: new Date('2099-01-02T10:00:00Z'),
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
    databaseUrl: renderUrl.toString(),
    async cleanup() {
      try {
        await db.transaction(async (tx) => {
          await assertDatabase(tx, expectedDatabase)
          await tx.execute(sql`DROP SCHEMA ${namespace} CASCADE`)
        })
      } finally {
        await client.end()
      }
    },
  }
}
