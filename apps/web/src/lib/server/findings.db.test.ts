import { expect, test } from 'bun:test'
import { createSql, type Db, event, finding, schema } from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import { eq, inArray, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import {
  eventDetail,
  feedEvents,
  findingDetail,
  historicalFindingFeedEntries,
  publicFindingCounts,
  refutedFindings,
  workingFindings,
} from './queries.ts'

const url = TEST_DATABASE_URL
const reachable = await testDatabaseReachable()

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
    { id: 'F-2099-7029', status: 'reproduced' },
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
            type: id === 'F-2099-7029' || status === 'candidate' ? 'REF_MORTE' : 'AMBIGUITE',
            legalUnits: ['LEGIARTI999999999801@2020-01-01'],
            certificate: {
              qualification,
              ...(status === 'withdrawn'
                ? { withdrawal: { reason: 'detector_fix', note: 'Retrait fictif' } }
                : {}),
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
        const refutations = async () => (await refutedFindings(db)).filter((row) => ids.has(row.id))
        expect(await refutations()).toEqual([])
        await tx
          .update(finding)
          .set({
            certificate: sql`${finding.certificate} || '{"independent_reproduction":{"verdict":"infirmé"}}'::jsonb`,
          })
          .where(inArray(finding.id, ['F-2099-7022', 'F-2099-7023']))
        expect(await refutations()).toEqual([{ id: 'F-2099-7022' }])
        const id = 'F-2099-7022'
        for (const [first, second, expected] of [
          [null, 'infirmé', true],
          ['infirmé', 'confirmé', false],
          ['infirmé', false, true],
        ] as const) {
          await tx
            .update(finding)
            .set({
              certificate: {
                withdrawal: {
                  reason: first ? 'detector_fix' : 'independent_reproduction',
                  note: 'Retrait fictif',
                },
                ...(first ? { independent_reproduction: { verdict: first } } : {}),
                independent_reproduction_dila_xml: { verdict: second },
              },
            })
            .where(eq(finding.id, id))
          expect((await findingDetail(id, db))?.reproduction.verdict).toBe(expected ? 'infirmé' : 'confirmé')
          expect(await refutations()).toEqual(expected ? [{ id }] : [])
        }
        const after = await publicFindingCounts(db)
        expect(after.anomalies - before.anomalies).toBe(3)
        expect(after.renvois - before.renvois).toBe(2)
        expect(after.byStage.renvois.candidate - before.byStage.renvois.candidate).toBe(1)
        expect(after.removed.anomalies - before.removed.anomalies).toBe(5)
        expect(after.removed.renvois - before.removed.renvois).toBe(0)
        expect(after.byStage.anomalies.withdrawn - before.byStage.anomalies.withdrawn).toBe(1)
        expect(after.byStage.anomalies.rejected - before.byStage.anomalies.rejected).toBe(4)
        const categoryItems = async (category: 'anomalies' | 'renvois') =>
          (await workingFindings({ category, limit: 100 }, db)).items.filter(({ id }) => ids.has(id))
        expect((await categoryItems('anomalies')).map(({ id }) => id)).toEqual([
          'F-2099-7021',
          'F-2099-7026',
          'F-2099-7027',
        ])
        expect(await categoryItems('renvois')).toMatchObject([
          { id: 'F-2099-7020', category: 'renvois', statusLabel: 'Détectée' },
          { id: 'F-2099-7029', category: 'renvois' },
        ])
        const candidates = await workingFindings({ category: 'renvois', stage: 'candidate', limit: 100 }, db)
        expect(candidates.total).toBe(after.byStage.renvois.candidate)
        expect(candidates.items.filter(({ id }) => ids.has(id)).map(({ id }) => id)).toEqual(['F-2099-7020'])
        const removed = await workingFindings({ category: 'anomalies', stage: 'removed', limit: 100 }, db)
        expect(removed.total).toBe(after.removed.anomalies)
        expect(removed.items.filter(({ id }) => ids.has(id))).toMatchObject([
          { id: 'F-2099-7022', removalReason: 'Retrait fictif' },
          { id: 'F-2099-7023', removalReason: null },
          { id: 'F-2099-7024', removalReason: null },
          { id: 'F-2099-7025', statusLabel: 'Écartée' },
          { id: 'F-2099-7028', removalReason: 'Motif fictif' },
        ])
        const withdrawn = await workingFindings({ category: 'anomalies', stage: 'withdrawn', limit: 100 }, db)
        expect(withdrawn.total).toBe(after.byStage.anomalies.withdrawn)
        const renvois = await workingFindings({ category: 'renvois', limit: 1 }, db)
        const next = await workingFindings({ category: 'renvois', limit: 1, offset: 1 }, db)
        expect(next.total).toBe(renvois.total)
        expect(next.items).toHaveLength(1)
        expect(next.items[0]?.id).not.toBe(renvois.items[0]?.id)
        for (const { id, status } of fixtures.slice(0, 2)) {
          expect(await findingDetail(id, db)).toMatchObject({ id, status, qualification: null })
        }
        expect(await findingDetail('F-2099-7022', db)).toMatchObject({
          statusLabel: 'Retirée',
          removalReason: 'Retrait fictif',
        })
        expect(await findingDetail('F-2099-7028', db)).toMatchObject({
          statusLabel: 'Écartée',
          removalReason: 'Motif fictif',
        })
        for (const { id } of fixtures.slice(6)) expect((await findingDetail(id, db))?.id).toBe(id)
        const reproducedDetail = await findingDetail('F-2099-7021', db)
        expect(reproducedDetail).toMatchObject({
          statusLabel: 'Reproduite par un second programme',
        })
        expect(reproducedDetail?.reproduction).toEqual({
          source: 'seconde source fictive',
          verdict: 'confirmé',
        })
        const reproduced = await workingFindings({ type: 'AMBIGUITE', code: 'CGI', limit: 100 }, db)
        expect(reproduced.items.filter(({ id }) => ids.has(id))).toEqual([
          expect.objectContaining({
            id: 'F-2099-7021',
            statusLabel: 'Reproduite par un second programme',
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
  'le journal et le flux publient les détections et le flux distingue les catégories',
  async () => {
    const client = createSql(url, { max: 1 })
    const database = drizzle(client, { schema })
    const rollback = new Error('annulation des données fictives')
    try {
      await expect(
        database.transaction(async (tx) => {
          const db = tx as unknown as Db
          await tx.insert(finding).values([
            {
              id: 'F-2099-7020',
              type: 'REF_MORTE',
              status: 'candidate',
              claim: 'Fictif',
              detector: 'test',
              certificate: {},
            },
            {
              id: 'F-2099-7030',
              type: 'REF_MORTE',
              status: 'candidate',
              claim: 'Fictif ancien',
              detector: 'test',
              certificate: {},
            },
            {
              id: 'F-2099-7021',
              type: 'AMBIGUITE',
              status: 'reproduced',
              claim: 'Fictif',
              detector: 'test',
              certificate: {},
            },
            {
              id: 'F-2099-7029',
              type: 'REF_MORTE',
              status: 'reproduced',
              claim: 'Fictif',
              detector: 'test',
              certificate: {},
            },
          ])
          const rows = await tx
            .insert(event)
            .values([
              { type: 'finding.candidate', actor: 'test', subject: 'F-2099-7020' },
              { type: 'finding.rejected', actor: 'test', subject: 'F-2099-7028' },
              { type: 'finding.qualified', actor: 'test', subject: 'F-2099-7026' },
              { type: 'finding.reproduced', actor: 'test', subject: 'F-2099-7021' },
              { type: 'finding.reproduced', actor: 'test', subject: 'F-2099-7029' },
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
          const [candidate, rejected, qualified, reproduced, reference, reproduction, sweep] = rows.map(
            ({ id }) => id,
          )
          if (!candidate || !rejected || !qualified || !reproduced || !reference || !reproduction || !sweep)
            throw new Error('Événements fictifs absents')
          expect(await eventDetail(candidate, db)).toMatchObject({ findingHref: '/anomalies/F-2099-7020' })
          expect(await eventDetail(rejected, db)).toMatchObject({ headline: 'Constat F-2099-7028 écarté' })
          expect(await eventDetail(qualified, db)).toMatchObject({ findingHref: '/anomalies/F-2099-7026' })
          expect(await eventDetail(reproduced, db)).toMatchObject({
            headline: 'Constat F-2099-7021 · reproduit',
            findingHref: '/anomalies/F-2099-7021',
          })
          const feed = await feedEvents(50, db)
          expect(feed.find(({ id }) => id === reproduced)?.headline).toContain('reproduit')
          expect(feed.some(({ id }) => id === candidate)).toBe(true)
          expect(feed.some(({ id }) => id === rejected)).toBe(true)
          const ids = new Set([reproduced, reference, candidate])
          expect(
            (await feedEvents(50, db, 'anomalies')).filter(({ id }) => ids.has(id)).map(({ id }) => id),
          ).toEqual([reproduced])
          expect(
            (await feedEvents(50, db, 'renvois')).filter(({ id }) => ids.has(id)).map(({ id }) => id),
          ).toEqual([reference, candidate])
          const historical = await historicalFindingFeedEntries(50, 'renvois', db)
          // Une détection sans événement reste dans le flux après reproduction (F-2099-7029).
          expect(
            historical
              .filter(({ actor }) => actor === 'test')
              .map(({ path, type }) => ({ path, type }))
              .sort((a, b) => a.path.localeCompare(b.path)),
          ).toEqual([
            { path: '/anomalies/F-2099-7029', type: 'finding.candidate' },
            { path: '/anomalies/F-2099-7030', type: 'finding.candidate' },
          ])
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
