import { describe, expect, test } from 'bun:test'
import { sha256Hex } from '@bugdeloi/core/legi'
import {
  articleStatus,
  createSql,
  type DeskTaskPayload,
  deskTask,
  event,
  legalArticle,
  legalSection,
  legalText,
  schema,
} from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import { eq, inArray, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { beatResults, CLAIM_BUDGET_MS, claimTask, claimTasks, renewLeases, updateLease } from './desk.ts'
import { newDeskTaskFilter, notaText, sectionPathField } from './desk-catalog.ts'
import { createDeskRateLimiter, DEFAULT_MAX_REQUESTS } from './desk-http.ts'
import { deskInput, parseBeatBatch, parseDeskInput, parseDeskNextInput } from './desk-input.ts'
import { frozenInterfaces } from './interfaces.ts'
import { taskJourney } from './work.ts'

const leaseId = '78dd2fef-c09b-4fd6-9d8c-ad2b495347fb'

describe('schémas du desk', () => {
  test('valide le pseudo, le rôle et la famille', () => {
    const params = (query: string) => parseDeskInput(new URLSearchParams(query), deskInput.next)
    expect(params('handle=Git-Hub&role=analyst&family=humain')).toEqual({
      handle: 'Git-Hub',
      role: 'analyst',
      family: 'humain',
    })
    for (const invalid of [
      'handle=a_b&role=analyst&family=openai',
      'handle=-user&role=analyst&family=openai',
      'handle=alice--bob&role=analyst&family=openai',
      `handle=${'x'.repeat(40)}&role=analyst&family=openai`,
      'handle=a&role=other&family=openai',
      'handle=a&role=analyst&family=unknown',
      'handle=a&role=analyst',
      'handle=a&role=analyst&family=openai&extra=1',
      'handle=a&handle=b&role=analyst',
    ]) {
      expect(params(invalid)).toBeNull()
    }
  })

  test('beat-batch accepte un lot non vide d’UUID v4 uniquement', () => {
    const leases = Array.from({ length: 120 }, () => crypto.randomUUID())
    expect(parseBeatBatch({ leases })).toEqual(leases)
    expect(parseBeatBatch({ leases: [leaseId] })).toEqual([leaseId])
    for (const body of [
      null,
      {},
      { leases: [] },
      { leases: leaseId },
      { leases: [leaseId, 42] },
      { leases: ['bad'] },
      { leases: [...leases, 'bad'] },
    ]) {
      expect(parseBeatBatch(body)).toBeNull()
    }
  })

  test('beat-batch restitue les statuts dans l’ordre des jetons', () => {
    const gone = crypto.randomUUID()
    const expiry = new Date()
    expect(beatResults([gone, leaseId], new Map([[sha256Hex(leaseId), expiry]]))).toEqual([
      { lease: gone, status: 410 },
      { lease: leaseId, status: 200, expires_at: expiry.toISOString() },
    ])
  })

  test('valide le bail et le motif', () => {
    const beat = (query: string) => parseDeskInput(new URLSearchParams(query), deskInput.beat)
    const release = (query: string) => parseDeskInput(new URLSearchParams(query), deskInput.release)
    expect(beat(`lease=${leaseId}`)).toEqual({ lease: leaseId })
    expect(beat('lease=01234')).toBeNull()
    expect(beat('lease=')).toBeNull()
    expect(release(`lease=${leaseId}&reason=text_mismatch`)).toEqual({
      lease: leaseId,
      reason: 'text_mismatch',
    })
    expect(release(`lease=${leaseId}`)).toBeNull()
    expect(release(`lease=${leaseId}&reason=finished`)).toBeNull()
    expect(release(`lease=${leaseId}&reason=other&reason=submitted`)).toBeNull()
  })

  test('parseDeskNextInput applique les valeurs par défaut (limit=20, role omis) et valide les bornes', () => {
    expect(parseDeskNextInput(new URLSearchParams(''))).toEqual({
      handle: 'anonymous',
      role: undefined,
      family: 'local-autre',
      limit: 20,
    })
    expect(
      parseDeskNextInput(new URLSearchParams('limit=5&role=translate&handle=alice&family=openai')),
    ).toEqual({
      handle: 'alice',
      role: 'translate',
      family: 'openai',
      limit: 5,
    })
    for (const invalid of ['limit=0', 'limit=abc', 'limit=1.5', 'role=unknown', 'extra=1']) {
      expect(parseDeskNextInput(new URLSearchParams(invalid))).toBeNull()
    }
    // Aucun plafond supérieur sur le nombre de tâches demandées.
    expect(parseDeskNextInput(new URLSearchParams('limit=1001'))?.limit).toBe(1001)
    expect(parseDeskNextInput(new URLSearchParams('limit=100000'))?.limit).toBe(100000)
  })

  test('décode les entités HTML numériques et nommées de la note LEGI sans double décodage', () => {
    expect(notaText('<p>Seuil &#8804; 100&nbsp;&euro; (n&deg; 1, &#x2265; 0).</p>')).toEqual({
      nota: 'Seuil ≤ 100 € (n° 1, ≥ 0).',
    })
    expect(notaText('<p>Littéral &amp;#8804; et &lt;b&gt;.</p>')).toEqual({
      nota: 'Littéral &#8804; et <b>.',
    })
    expect(notaText('   <p></p> ')).toEqual({})
  })

  test('normalise section_path et omet le champ quand la liste est vide', () => {
    expect(sectionPathField(['  Livre I  ', '', 'Section 2'])).toEqual({
      section_path: ['Livre I', 'Section 2'],
    })
    expect(sectionPathField(['   ', ''])).toEqual({})
  })
})

test('débit indépendant par IP, avec délai de reprise', () => {
  const limit = createDeskRateLimiter()
  for (let i = 0; i < DEFAULT_MAX_REQUESTS; i++) expect(limit('192.0.2.1', 0)).toBeNull()
  const rejected = limit('192.0.2.1', 1000)
  expect(rejected?.status).toBe(429)
  expect(rejected?.headers.get('retry-after')).toBe('59')
  expect(limit('192.0.2.2', 1000)).toBeNull()
  expect(limit('192.0.2.1', 60_000)).toBeNull()
})

const url = TEST_DATABASE_URL
const reachable = await testDatabaseReachable()

test.skipIf(!reachable)(
  'attribution concurrente, renouvellement, expiration et clôture sur Postgres',
  async () => {
    const client = createSql(url, {
      connection: { default_transaction_read_only: true },
    })
    const database = drizzle(client, { schema })
    const id = `test-desk-${crypto.randomUUID()}`
    const payload: DeskTaskPayload = {
      node: 'test',
      legal_units: [],
      interface: null,
      context_pack: { objective: 'Donnée de test', code_title: '', article_number: null },
      blind_to: [],
      allowed_paths: [],
    }
    const assignment = { handle: 'Alice', role: 'reduce', family: 'openai' } as const
    const fixture = eq(deskTask.id, id)
    async function setTime(startMinutesAgo: number, expiresInMinutes: number) {
      await database.transaction(
        (tx) =>
          tx
            .update(deskTask)
            .set({
              leaseStartedAt: sql`statement_timestamp() - make_interval(mins => ${startMinutesAgo})`,
              leaseExpiresAt: sql`statement_timestamp() + make_interval(mins => ${expiresInMinutes})`,
            })
            .where(fixture),
        { accessMode: 'read write' },
      )
    }
    try {
      await database.transaction((tx) => tx.insert(deskTask).values({ id, role: assignment.role, payload }), {
        accessMode: 'read write',
      })

      const claims = await Promise.all(
        ['Alice', 'Bob', 'Chloe', 'Diane'].map((handle) => claimTask(database, { ...assignment, handle })),
      )
      const claimsWon = claims.filter((claim) => claim !== null)
      expect(claimsWon).toHaveLength(1)
      const [claim] = claimsWon
      if (!claim) throw new Error('Bail de test absent')
      expect(claim.task.id).toBe(id)
      expect(claim.expires_at.getTime() - Date.now()).toBeCloseTo(20 * 60_000, -4)
      const [row] = await database.select().from(deskTask).where(fixture)
      expect(row?.leaseDigest).toMatch(/^[a-f0-9]{64}$/)
      expect(row?.leaseDigest).not.toBe(claim.lease)
      expect(row?.leaseHandle).toMatch(/^(alice|bob|chloe|diane)$/)

      await setTime(10, 10)
      const renewed = await updateLease(database, claim.lease)
      expect((renewed?.expires_at?.getTime() ?? 0) - Date.now()).toBeCloseTo(20 * 60_000, -4)

      await setTime(350, 5)
      const capped = await updateLease(database, claim.lease)
      const [end] = await database.select({ start: deskTask.leaseStartedAt }).from(deskTask).where(fixture)
      expect(capped?.expires_at?.getTime()).toBe((end?.start?.getTime() ?? 0) + 6 * 60 * 60_000)

      expect(await renewLeases(database, [claim.lease, leaseId])).toEqual([
        { lease: claim.lease, status: 200, expires_at: capped?.expires_at?.toISOString() },
        { lease: leaseId, status: 410 },
      ])
      await setTime(361, -1)
      expect(await updateLease(database, claim.lease)).toBeNull()
      expect(await updateLease(database, claim.lease, 'submitted')).toBeNull()
      const retry = await claimTask(database, assignment)
      if (!retry) throw new Error('Tâche expirée indisponible')
      expect(retry.task.id).toBe(id)
      expect(retry.lease).not.toBe(claim.lease)
      expect(await updateLease(database, claim.lease)).toBeNull()

      expect(await updateLease(database, retry.lease, 'other')).toEqual({ expires_at: null })
      // La personne qui vient de rendre la tâche ne la reçoit pas à nouveau ; une autre, oui.
      expect(await claimTask(database, assignment)).toBeNull()
      const final = await claimTask(database, { ...assignment, handle: 'Bob' })
      if (!final) throw new Error('Tâche libérée indisponible')
      expect(await updateLease(database, final.lease, 'submitted')).toEqual({ expires_at: null })
      expect(await updateLease(database, final.lease)).toBeNull()
      // Dépôt rejoué sous le même jeton : confirmé, sans nouvel événement ; tout autre motif reste refusé, et
      // un jeton rendu autrement (« other ») n'est jamais confirmé comme dépôt.
      expect(await updateLease(database, final.lease, 'submitted')).toEqual({ expires_at: null })
      expect(await updateLease(database, final.lease, 'other')).toBeNull()
      expect(await updateLease(database, retry.lease, 'submitted')).toBeNull()
      expect(await claimTask(database, assignment)).toBeNull()

      // Journal : trois réservations, une libération « other » puis un dépôt ; jamais le battement.
      const logged = await database
        .select({ type: event.type, actor: event.actor, payload: event.payload })
        .from(event)
        .where(eq(event.subject, id))
        .orderBy(event.id)
      expect(logged.map((e) => e.type)).toEqual([
        'desk.claimed',
        'desk.claimed',
        'desk.released',
        'desk.claimed',
        'desk.released',
      ])
      expect(logged.filter((e) => e.type === 'desk.released').map((e) => e.payload.reason)).toEqual([
        'other',
        'submitted',
      ])
      expect(logged.every((e) => /^github:(alice|bob|chloe|diane)$/.test(e.actor))).toBe(true)
    } finally {
      try {
        await database.transaction(
          async (tx) => {
            await tx.delete(event).where(eq(event.subject, id))
            await tx.delete(deskTask).where(fixture)
          },
          { accessMode: 'read write' },
        )
      } finally {
        await client.end()
      }
    }
  },
)

test.skipIf(!reachable)(
  'une analyse rendue n’est plus distribuée quand son article a dépassé N0',
  async () => {
    const client = createSql(url, { max: 1 })
    const database = drizzle(client, { schema })
    const textId = 'LEGITEXT999000000003'
    const id = 'LEGIARTI999000000031'
    const taskId = `analyst-${id}`
    const text = 'Disposition fictive.'
    const setLevel = async (level: 'N0' | 'N1' | 'N2' | 'REF' | null) => {
      await database.delete(articleStatus).where(eq(articleStatus.articleId, id))
      if (level)
        await database.insert(articleStatus).values({ articleId: id, level, flags: [], evidence: {} })
    }
    const cases = [
      { level: null, open: true },
      { level: 'N0', open: true },
      { level: 'N1', open: false },
      { level: 'N2', open: false },
      { level: 'REF', open: false },
    ] as const
    try {
      await database.insert(legalText).values({ id: textId, title: 'Code fictif' })
      await database.insert(legalArticle).values({
        id,
        textId,
        num: '1',
        etat: 'VIGUEUR',
        type: 'AUTONOME',
        dateDebut: '2000-01-01',
        contentText: text,
        textSha256: sha256Hex(text),
      })
      await database.insert(deskTask).values({
        id: taskId,
        role: 'analyst',
        payload: {
          node: id,
          legal_units: [
            {
              legiarti: id,
              date_debut: '2000-01-01',
              date_fin: null,
              text,
              text_sha256: sha256Hex(text),
              source_url: '',
            },
          ],
          interface: null,
          context_pack: { objective: 'Donnée de test', code_title: '', article_number: null },
          blind_to: [],
          allowed_paths: [`analyses/${id}.md`],
        },
      })
      for (const [index, { level, open }] of cases.entries()) {
        await setLevel(level)
        const claim = await claimTask(database, {
          handle: `analyste-${index}`,
          role: 'analyst',
          family: 'openai',
        })
        expect(claim?.task.id ?? null).toBe(open ? taskId : null)
        if (claim) await updateLease(database, claim.lease, 'other')
        const detail = await taskJourney(taskId, database)
        expect(detail?.column).toBe(open || level === 'REF' ? 'todo' : 'done')
        if (open) expect(detail?.position).toBe(1)
        else expect(detail?.position).toBeNull()
        if (level === 'REF') expect(detail?.blockedReason).toContain('référence externe')
        else expect(detail?.blockedReason).toBeNull()
      }
      // Une révision demandée reste distribuable même après N1 ; une reprise suspendue n'a pas de rang.
      await setLevel('N1')
      const [initial] = await database.select().from(deskTask).where(eq(deskTask.id, taskId))
      if (!initial) throw new Error('Tâche initiale manquante')
      const revisionId = taskId + '-v2'
      await database.insert(deskTask).values({
        id: revisionId,
        role: 'analyst',
        payload: { ...initial.payload, revision: { version: 2, motif: 'Contre-exemple' } },
      })
      try {
        expect(await taskJourney(revisionId, database)).toMatchObject({
          column: 'todo',
          position: 1,
          blockedReason: null,
        })
        await database.update(deskTask).set({ priority: -4 }).where(eq(deskTask.id, revisionId))
        expect(await taskJourney(revisionId, database)).toMatchObject({
          column: 'todo',
          position: null,
          blockedReason: 'La tâche est suspendue : le guichet ne la distribue pas pour l’instant.',
        })
      } finally {
        await database.delete(deskTask).where(eq(deskTask.id, revisionId))
      }
    } finally {
      try {
        await database.delete(event).where(eq(event.subject, taskId))
        await database.delete(deskTask).where(eq(deskTask.id, taskId))
        await database.delete(articleStatus).where(eq(articleStatus.articleId, id))
        await database.delete(legalArticle).where(eq(legalArticle.textId, textId))
        await database.delete(legalText).where(eq(legalText.id, textId))
      } finally {
        await client.end()
      }
    }
  },
)

test.skipIf(!reachable)('une traduction déjà intégrée n’est plus distribuée, article ★ compris', async () => {
  const client = createSql(url, { max: 1 })
  const database = drizzle(client, { schema })
  const textId = 'LEGITEXT999000000002'
  // Interface réelle : le filtre des tâches nouvelles compare l'empreinte du texte à celle de la fiche.
  const [spec] = frozenInterfaces().values()
  if (!spec) throw new Error('Aucune interface figée')
  const id = spec.legiarti
  const taskId = `translate-${id}-test`
  const setStatus = async (level: 'N1' | 'N2' | 'REF', evidence: Record<string, unknown>) => {
    await database.delete(articleStatus).where(eq(articleStatus.articleId, id))
    await database.insert(articleStatus).values({ articleId: id, level, flags: [], evidence })
  }
  const isNew = async () =>
    (await database.select({ id: legalArticle.id }).from(legalArticle).where(newDeskTaskFilter('translate')))
      .length === 1
  const corpus = { corpus: { file: 'corpus/fictif.catala_fr' } }
  const cases = [
    { level: 'N1', evidence: {}, open: true },
    { level: 'N2', evidence: corpus, open: false },
    // ★ seul : l'Inria l'a formalisé, pas BugDeLoi.
    { level: 'REF', evidence: {}, open: true },
    { level: 'REF', evidence: corpus, open: false },
  ] as const
  try {
    await database.insert(legalText).values({ id: textId, title: 'Code fictif' })
    await database.insert(legalArticle).values({
      id,
      textId,
      num: '1',
      etat: 'VIGUEUR',
      type: 'AUTONOME',
      dateDebut: '2000-01-01',
      contentText: 'Disposition fictive.',
      textSha256: spec.hash,
    })
    for (const { level, evidence, open } of cases) {
      await setStatus(level, evidence)
      expect(await isNew()).toBe(open)
    }

    await database.insert(deskTask).values({
      id: taskId,
      role: 'translate',
      payload: {
        node: id,
        legal_units: [],
        interface: spec.interface,
        context_pack: { objective: 'Donnée de test', code_title: '', article_number: null },
        blind_to: [],
        allowed_paths: [],
      },
    })
    for (const [index, { level, evidence, open }] of cases.entries()) {
      await setStatus(level, evidence)
      const claim = await claimTask(database, {
        handle: `agent-${index}`,
        role: 'translate',
        family: 'openai',
      })
      expect(claim?.task.id ?? null).toBe(open ? taskId : null)
      if (claim) await updateLease(database, claim.lease, 'other')
    }
    await setStatus('N1', {})
    await database.update(deskTask).set({ priority: 5 }).where(eq(deskTask.id, taskId))
    const prise = (session: string) =>
      claimTask(database, {
        handle: 'flotte',
        role: 'translate',
        family: 'openai',
        context: { session, model: 'x', directives: [], refusals: 0 },
      })
    const premiere = await prise('s1')
    expect(premiere?.task.id).toBe(taskId)
    if (!premiere) throw new Error('Bail absent')
    await updateLease(database, premiere.lease, 'other')
    expect(await prise('s2')).toBeNull()
    const lot = await claimTasks(database, { handle: 'autre', role: 'translate', family: 'openai', limit: 1 })
    expect(lot.map((t) => t.task.id)).toEqual([taskId])
  } finally {
    try {
      await database.delete(event).where(eq(event.subject, taskId))
      await database.delete(deskTask).where(eq(deskTask.id, taskId))
      await database.delete(articleStatus).where(eq(articleStatus.articleId, id))
      await database.delete(legalArticle).where(eq(legalArticle.textId, textId))
      await database.delete(legalText).where(eq(legalText.id, textId))
    } finally {
      await client.end()
    }
  }
})

test.skipIf(!reachable)(
  'matérialise des analyses distinctes sous 300 demandes concurrentes',
  async () => {
    const client = createSql(url, { max: 8, connection: { default_transaction_read_only: true } })
    const database = drizzle(client, { schema })
    const textId = 'LEGITEXT999000000001'
    const contentText = 'Disposition fictive pour le test du guichet.'
    const ids = Array.from({ length: 300 }, (_, index) => `LEGIARTI999${String(index).padStart(9, '0')}`)
    const assignment = { role: 'analyst', family: 'openai' } as const
    try {
      await database.transaction(
        async (tx) => {
          await tx.insert(legalText).values({ id: textId, title: 'Code fictif' })
          await tx.insert(legalSection).values([
            {
              id: 'LEGISCTA999000000000',
              textId,
              parentId: null,
              path: `${textId}.LEGISCTA999000000000`,
              depth: 1,
              position: 0,
              title: 'Livre I : Impôts fictifs',
            },
            {
              id: 'LEGISCTA999000000001',
              textId,
              parentId: 'LEGISCTA999000000000',
              path: `${textId}.LEGISCTA999000000000.LEGISCTA999000000001`,
              depth: 2,
              position: 0,
              title: 'Section 1 : Taux fictif',
            },
          ])
          await tx.insert(legalArticle).values(
            ids.map((id, index) => ({
              id,
              textId,
              num: String(index + 1),
              sectionId: 'LEGISCTA999000000001',
              etat: 'VIGUEUR',
              type: 'AUTONOME',
              dateDebut: '2000-01-01',
              contentText,
              textSha256: sha256Hex(contentText),
              // Le premier article a une autre version : la tâche doit la lister.
              versionIds: index === 0 ? [id, ids[1] as string] : [],
              notaHtml: index === 0 ? '<p>Note fictive : abrogée à une date.</p>' : null,
            })),
          )
        },
        { accessMode: 'read write' },
      )

      const claims = await Promise.all(
        ids.map((_, index) => claimTask(database, { ...assignment, handle: `agent-${index}` })),
      )
      expect(claims.every((claim) => claim !== null)).toBe(true)
      expect(new Set(claims.map((claim) => claim?.task.id)).size).toBe(ids.length)
      expect(await claimTask(database, { ...assignment, handle: 'extra' })).toBeNull()
      const withVersion = claims.find((claim) => claim?.task.node === ids[0])
      expect(withVersion?.task.context_pack.other_versions?.map((v) => v.legiarti)).toEqual([
        ids[1] as string,
      ])
      expect(claims.find((claim) => claim?.task.node === ids[2])?.task.context_pack.other_versions).toEqual(
        [],
      )
      expect(withVersion?.task.context_pack.nota).toBe('Note fictive : abrogée à une date.')
      expect(withVersion?.task.context_pack.section_path).toEqual([
        'Livre I : Impôts fictifs',
        'Section 1 : Taux fictif',
      ])
      const withoutNota = claims.find((claim) => claim?.task.node === ids[2])
      expect(withoutNota?.task.context_pack).not.toHaveProperty('nota')
      if (!withoutNota) throw new Error('Bail sans note absent')

      // Une tâche déjà créée sans note (ex. avant déploiement) reçoit la note LEGI courante à la reprise,
      // et la perd si la note est ensuite retirée de l'article.
      await database.transaction(
        (tx) =>
          tx
            .update(legalArticle)
            .set({ notaHtml: '<p>Note ajoutée &#8804; 2027.</p>' })
            .where(eq(legalArticle.id, ids[2] as string)),
        { accessMode: 'read write' },
      )
      expect(await updateLease(database, withoutNota.lease, 'other')).toEqual({ expires_at: null })
      const reclaimedWithNota = await claimTask(database, { ...assignment, handle: 'extra' })
      expect(reclaimedWithNota?.task.node).toBe(ids[2])
      expect(reclaimedWithNota?.task.context_pack.nota).toBe('Note ajoutée ≤ 2027.')
      expect(reclaimedWithNota?.task.context_pack.section_path).toEqual([
        'Livre I : Impôts fictifs',
        'Section 1 : Taux fictif',
      ])
      if (!reclaimedWithNota) throw new Error('Tâche reprise avec note absente')

      await database.transaction(
        (tx) =>
          tx
            .update(legalArticle)
            .set({ notaHtml: null, sectionId: null })
            .where(eq(legalArticle.id, ids[2] as string)),
        { accessMode: 'read write' },
      )
      expect(await updateLease(database, reclaimedWithNota.lease, 'other')).toEqual({ expires_at: null })
      const reclaimedCleared = await claimTask(database, { ...assignment, handle: 'extra-2' })
      expect(reclaimedCleared?.task.node).toBe(ids[2])
      expect(reclaimedCleared?.task.context_pack).not.toHaveProperty('nota')
      expect(reclaimedCleared?.task.context_pack).not.toHaveProperty('section_path')

      const first = withVersion
      if (!first) throw new Error('Bail de test absent')
      const articleId = first.task.node
      await database.transaction(
        (tx) => tx.update(legalArticle).set({ dateFin: '2001-01-01' }).where(eq(legalArticle.id, articleId)),
        { accessMode: 'read write' },
      )
      expect(await updateLease(database, first.lease, 'other')).toEqual({ expires_at: null })
      expect(await claimTask(database, { ...assignment, handle: 'extra' })).toBeNull()
    } finally {
      try {
        await database.transaction(
          async (tx) => {
            const taskIds = ids.map((id) => `analyst-${id}`)
            await tx.delete(event).where(inArray(event.subject, taskIds))
            await tx.delete(deskTask).where(inArray(deskTask.id, taskIds))
            await tx.delete(legalArticle).where(eq(legalArticle.textId, textId))
            await tx.delete(legalSection).where(eq(legalSection.textId, textId))
            await tx.delete(legalText).where(eq(legalText.id, textId))
          },
          { accessMode: 'read write' },
        )
      } finally {
        await client.end()
      }
    }
  },
  20_000,
)

test.skipIf(!reachable)('réservation par tranches, sans plafond de baux actifs par pseudo', async () => {
  const client = createSql(url, { connection: { default_transaction_read_only: true } })
  const database = drizzle(client, { schema })
  const prefix = `test-plafond-${crypto.randomUUID()}`
  const ids = Array.from({ length: 5 }, (_, i) => `${prefix}-${i}`)
  const payload: DeskTaskPayload = {
    node: 'test',
    legal_units: [],
    interface: null,
    context_pack: { objective: 'Donnée de test', code_title: '', article_number: null },
    blind_to: [],
    allowed_paths: [],
  }
  const handle = `plafond-${crypto.randomUUID().slice(0, 8)}`
  try {
    await database.transaction(
      (tx) => tx.insert(deskTask).values(ids.map((id) => ({ id, role: 'reduce' as const, payload }))),
      { accessMode: 'read write' },
    )
    const input = { handle, role: 'reduce', family: 'openai', limit: 5 } as const
    // Toutes les tâches sont attribuées en une demande, malgré le découpage par tranches de 2.
    expect(await claimTasks(database, input, { chunk: 2 })).toHaveLength(5)
    expect(await claimTasks(database, input, { chunk: 2 })).toHaveLength(0)
    expect(await claimTasks(database, { ...input, handle: `${handle}-b` }, { chunk: 2 })).toHaveLength(0)

    // Tâches rendues par le seul pseudo de la flotte : en pause, puis redonnées, la plus ancienne d'abord.
    const releasedAgo = (id: string, minutes: number) =>
      database.transaction(
        (tx) =>
          tx
            .update(deskTask)
            .set({
              leaseDigest: null,
              leaseExpiresAt: null,
              releaseReason: 'other',
              touchedAt: sql`statement_timestamp() - make_interval(mins => ${minutes})`,
            })
            .where(eq(deskTask.id, id)),
        { accessMode: 'read write' },
      )
    await releasedAgo(ids[0] as string, 1)
    await releasedAgo(ids[1] as string, 30)
    await releasedAgo(ids[2] as string, 60)
    expect((await claimTasks(database, input)).map(({ task }) => task.id)).toEqual([
      ids[2] as string,
      ids[1] as string,
    ])
    const other = await claimTasks(database, { ...input, handle: `${handle}-b` })
    expect(other.map(({ task }) => task.id)).toEqual([ids[0] as string])
  } finally {
    try {
      await database.transaction(
        async (tx) => {
          await tx.delete(event).where(inArray(event.subject, ids))
          await tx.delete(deskTask).where(inArray(deskTask.id, ids))
        },
        { accessMode: 'read write' },
      )
    } finally {
      await client.end()
    }
  }
})

test('claimTasks rend une réponse partielle avant le délai client si les tranches sont lentes', async () => {
  // Simule quatre tranches de 5 tâches prenant chacune 4 s (soit 16 s au total, au-delà des 15 s de tools/bdl.sh).
  let clock = 0
  let txCount = 0
  const committed: { id: string; lease: string }[] = []
  let seq = 0
  const fakeDb = {
    async transaction(fn: (tx: unknown) => Promise<unknown>) {
      txCount++
      const tx = {
        execute: async () => [],
        select: () => ({
          from: () => ({
            where: () => ({
              orderBy: () => ({
                limit: () => ({
                  for: async () => [{ id: `reduce-slow-${++seq}` }],
                }),
              }),
            }),
          }),
        }),
        update: () => ({
          set: () => ({
            where: () => ({
              returning: async () => [
                {
                  id: `reduce-slow-${seq}`,
                  payload: { node: `LEGIARTI00000000000${seq}`, legal_units: [] },
                  expires_at: new Date('2026-12-15T12:00:00Z'),
                },
              ],
            }),
          }),
        }),
        insert: () => ({ values: async () => [] }),
      }
      const res = (await fn(tx)) as { tasks: { task: { id: string }; lease: string }[]; exhausted: boolean }
      clock += 4_000
      for (const t of res.tasks) committed.push({ id: t.task.id, lease: t.lease })
      return res
    },
  } as unknown as Parameters<typeof claimTasks>[0]

  const result = await claimTasks(
    fakeDb,
    { handle: 'agent-lent', role: 'reduce', family: 'google', limit: 20 },
    { chunk: 5, budgetMs: CLAIM_BUDGET_MS, now: () => clock },
  )

  expect(txCount).toBe(2)
  expect(clock).toBe(8_000)
  expect(clock).toBeLessThan(15_000)
  expect(result).toHaveLength(committed.length)
  expect(result.map((r) => ({ id: r.task.id, lease: r.lease }))).toEqual(committed)
})
