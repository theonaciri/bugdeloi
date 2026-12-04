import { expect, test } from 'bun:test'
import { createSql, type Db, event, finding, schema } from '@bugdeloi/db'
import { drizzle } from 'drizzle-orm/postgres-js'
import {
  eventDetail,
  feedEvents,
  findingDetail,
  publicFindingCounts,
  rejectedFindings,
  validatedFindings,
  workingFindings,
} from './queries.ts'

const url =
  process.env.TEST_DATABASE_URL ?? 'postgres://ubuntu@localhost:5432/bugdeloi_test?host=/var/run/postgresql'
const sql = createSql(url, { max: 1, connect_timeout: 2 })
const reachable = await sql`select current_database() as name`.catch(() => null)
await sql.end()
if (reachable && reachable[0]?.name !== 'bugdeloi_test') throw new Error('bugdeloi_test attendue.')

test.skipIf(!reachable)('requêtes publiques et cimetière sur bugdeloi_test', async () => {
  const client = createSql(url, { max: 1 })
  const database = drizzle(client, { schema })
  const rollback = new Error('annulation des données fictives')
  const qualification = {
    reviewer: 'exemple',
    note: 'Motif fictif',
    file: 'qualifications/verdicts/2099-01-01-exemple.yaml',
    commit: 'a'.repeat(40),
    qualified_at: '2099-01-01T10:00:00.000Z',
  }
  const positive = { ...qualification, verdict: 'lacune' }
  const negative = { ...qualification, verdict: 'choix_assumé' }
  const fixtures = [
    { id: 'F-2099-7020', status: 'candidate', qualification: negative },
    { id: 'F-2099-7021', status: 'reproduced', qualification: positive },
    { id: 'F-2099-7022', status: 'withdrawn', qualification: negative },
    { id: 'F-2099-7023', status: 'rejected' },
    { id: 'F-2099-7024', status: 'rejected', qualification: { verdict: 'choix_assumé' } },
    { id: 'F-2099-7025', status: 'rejected', qualification: positive },
    { id: 'F-2099-7026', status: 'qualified', qualification: positive },
    { id: 'F-2099-7027', status: 'published', qualification: positive },
    { id: 'F-2099-7028', status: 'rejected', qualification: negative },
  ]
  try {
    await expect(
      database.transaction(async (tx) => {
        const db = tx as unknown as Db
        const before = await publicFindingCounts(db)
        await tx.insert(finding).values(
          fixtures.map(({ id, status, qualification }) => ({
            id,
            status,
            claim: 'Donnée fictive',
            detector: 'test',
            type: 'AMBIGUITE',
            legalUnits: ['LEGIARTI999999999801@2020-01-01'],
            certificate: {
              qualification,
              ...(status === 'reproduced'
                ? {
                    independent_reproduction: { source: 'première source fictive', verdict: 'indéterminé' },
                    independent_reproduction_dila_xml: {
                      source: 'seconde source fictive',
                      verdict: 'confirmé',
                    },
                  }
                : {}),
              proof: {
                source: { id: 'LEGIARTI999999999801', code: status === 'reproduced' ? 'CGI' : 'CSS' },
                text_mentions: {
                  first: { excerpt: 'avant L. 1 après', cited: 'L. 1', start: 106, excerpt_offset: 100 },
                },
              },
            },
          })),
        )
        const ids = new Set(fixtures.map(({ id }) => id))
        const after = await publicFindingCounts(db)
        expect(after.reproduced - before.reproduced).toBe(1)
        expect(after.validated - before.validated).toBe(2)
        expect((await validatedFindings(db)).map(({ id }) => id).filter((id) => ids.has(id))).toEqual([
          'F-2099-7026',
          'F-2099-7027',
        ])
        expect(
          (await rejectedFindings(db))
            .filter(({ id }) => ids.has(id))
            .map(({ id, qualification }) => [id, qualification.note]),
        ).toEqual([['F-2099-7028', 'Motif fictif']])
        for (const { id, status } of fixtures.slice(0, 2)) {
          expect(await findingDetail(id, db)).toMatchObject({ id, status, qualification: null })
        }
        for (const { id } of fixtures.slice(2, 6)) expect(await findingDetail(id, db)).toBeNull()
        for (const { id } of fixtures.slice(6)) expect((await findingDetail(id, db))?.id).toBe(id)
        const reproducedDetail = await findingDetail('F-2099-7021', db)
        expect(reproducedDetail).toMatchObject({
          statusLabel: 'Reproduit, non relu par un humain',
          humanQualified: false,
        })
        expect(reproducedDetail?.reproduction).toEqual({
          source: 'seconde source fictive',
          verdict: 'confirmé',
        })
        const reproduced = await workingFindings({ type: 'AMBIGUITE', code: 'CGI', limit: 100 }, db)
        expect(reproduced.items.filter(({ id }) => ids.has(id))).toEqual([
          expect.objectContaining({
            id: 'F-2099-7021',
            humanQualified: false,
            statusLabel: 'Reproduit, non relu par un humain',
            reproductionSource: 'seconde source fictive',
            reproductionVerdict: 'confirmé',
          }),
        ])
        const beyond = await workingFindings({ type: 'AMBIGUITE', code: 'CGI', offset: reproduced.total }, db)
        expect(beyond).toEqual({ total: reproduced.total, items: [] })
        expect(await findingDetail('id-invalide', db)).toBeNull()
        const detail = await findingDetail('F-2099-7026', db)
        expect(detail?.articles[0]?.url).toContain('https://www.legifrance.gouv.fr/')
        expect(detail?.excerpts).toEqual([{ before: 'avant ', marked: 'L. 1', after: ' après' }])
        throw rollback
      }),
    ).rejects.toBe(rollback)
  } finally {
    await client.end()
  }
})

test.skipIf(!reachable)(
  'le détail du journal masque les constats non publics et les décomptes internes',
  async () => {
    const client = createSql(url, { max: 1 })
    const database = drizzle(client, { schema })
    const rollback = new Error('annulation des données fictives')
    try {
      await expect(
        database.transaction(async (tx) => {
          const db = tx as unknown as Db
          const rows = await tx
            .insert(event)
            .values([
              { type: 'finding.candidate', actor: 'test', subject: 'F-2099-7020' },
              { type: 'finding.rejected', actor: 'test', subject: 'F-2099-7028' },
              { type: 'finding.qualified', actor: 'test', subject: 'F-2099-7026' },
              { type: 'finding.reproduced', actor: 'test', subject: 'F-2099-7021' },
              {
                type: 'reproduction.finished',
                actor: 'test',
                payload: { confirmed: 42, summary: 'Décompte interne' },
              },
              {
                type: 'sweep.finished',
                actor: 'test',
                payload: { articlesChecked: { CGI: 60 }, asOf: { CGI: '2099-01-01' } },
              },
            ])
            .returning({ id: event.id })
          const [candidate, rejected, qualified, reproduced, reproduction, sweep] = rows.map(({ id }) => id)
          if (!candidate || !rejected || !qualified || !reproduced || !reproduction || !sweep)
            throw new Error('Événements fictifs absents')
          expect(await eventDetail(candidate, db)).toBeNull()
          expect(await eventDetail(rejected, db)).toBeNull()
          expect(await eventDetail(qualified, db)).toMatchObject({ findingHref: '/anomalies/F-2099-7026' })
          expect(await eventDetail(reproduced, db)).toMatchObject({
            headline: 'Constat F-2099-7021 · reproduit, non relu par un humain',
            findingHref: '/anomalies/F-2099-7021',
          })
          const feed = await feedEvents(50, db)
          expect(feed.find(({ id }) => id === reproduced)?.headline).toContain('non relu par un humain')
          expect(feed.some(({ id }) => id === candidate || id === rejected)).toBe(false)
          const reproductionDetail = await eventDetail(reproduction, db)
          expect(reproductionDetail).toMatchObject({ summary: null })
          expect(reproductionDetail).not.toHaveProperty('payload')
          expect(await eventDetail(sweep, db)).toMatchObject({
            scopes: [{ code: 'CGI', total: 60, date: '2099-01-01' }],
          })
          throw rollback
        }),
      ).rejects.toBe(rollback)
    } finally {
      await client.end()
    }
  },
)
