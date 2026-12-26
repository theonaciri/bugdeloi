import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createSql, deskTask, legalArticle, legalText, schema, workError, workSubmission } from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import { eq, like } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { computeFlowStats } from './work-flow.ts'

const reachable = await testDatabaseReachable()
const prefix = 'flow-fixture-'
const now = Date.now()
const ago = (hours: number) => new Date(now - hours * 3_600_000)
const code = (rule: string, tests: unknown[] = []) => ({ internes: [], regles: [{ code: rule }], tests })
const testCase = { nom: 'aveugle', entrees: { a: '1' }, resultats: { b: '2' } }

type Submission = typeof workSubmission.$inferInsert
type Task = typeof deskTask.$inferInsert
let serial = 0
function depot(
  id: string,
  role: Submission['role'],
  step: Submission['step'],
  status: Submission['status'],
  hours: number,
  extra: Partial<Submission> = {},
): Submission {
  serial++
  return {
    taskId: prefix + id,
    node: prefix + id,
    role,
    step,
    status,
    family: 'meta',
    model: 'flow-muse',
    textSha256: 'sha',
    session: `session-${serial}`,
    handle: 'test',
    form: role === 'translate' ? code('v1') : { regles: [] },
    path: prefix + id,
    content: 'test',
    startedAt: new Date(ago(hours).getTime() - 1000),
    createdAt: ago(hours),
    telemetry: { reasoning: 'low' },
    ...extra,
  }
}

function task(id: string, role: Task['role'], priority: number, extra: Partial<Task> = {}): Task {
  return {
    id: prefix + id,
    role,
    priority,
    payload: {
      node: prefix + id,
      interface: role === 'translate' ? 'Test@v1' : null,
      allowed_paths: [],
      context_pack: { objective: '', code_title: 'Fixture', article_number: '1' },
      blind_to: [],
      legal_units: [
        {
          legiarti: prefix + id,
          date_debut: '2000-01-01',
          date_fin: null,
          text: '',
          text_sha256: 'sha',
          source_url: '',
        },
      ],
    },
    ...extra,
  }
}

describe.skipIf(!reachable)('relevé du flux sur PostgreSQL', () => {
  const client = createSql(TEST_DATABASE_URL)
  const db = drizzle(client, { schema })
  const cleanup = async () => {
    await db.delete(workSubmission).where(like(workSubmission.taskId, `${prefix}%`))
    await db.delete(workError).where(like(workError.taskId, `${prefix}%`))
    await db.delete(deskTask).where(like(deskTask.id, `${prefix}%`))
    await db.delete(legalArticle).where(eq(legalArticle.textId, `${prefix}code`))
    await db.delete(legalText).where(eq(legalText.id, `${prefix}code`))
  }
  let result: Awaited<ReturnType<typeof computeFlowStats>>
  let baseline: typeof result
  beforeAll(async () => {
    await cleanup()
    baseline = await computeFlowStats(db)
    await db.insert(legalText).values({ id: `${prefix}code`, title: 'Données fictives de test' })
    const ids = [
      'critic',
      'leased',
      'test',
      'arbit',
      'paused',
      'obsolete',
      'missing',
      'refused-open',
      'refused-wait',
      'open-admitted',
      'open-awaiting',
    ]
    await db.insert(legalArticle).values(
      ids.map((id) => ({
        id: prefix + id,
        textId: `${prefix}code`,
        etat: 'VIGUEUR',
        dateDebut: '2000-01-01',
        textSha256: id === 'obsolete' ? 'new-sha' : 'sha',
      })),
    )
    await db
      .insert(deskTask)
      .values([
        task('critic', 'analyst', 25, { touchedAt: ago(1) }),
        task('leased', 'analyst', 25, { leaseExpiresAt: new Date(now + 3600000), leaseDigest: 'flow-lease' }),
        task('test', 'translate', 10),
        task('arbit', 'translate', 20),
        task('paused', 'translate', -2),
        task('obsolete', 'analyst', 25),
        task('missing', 'analyst', 25),
        task('refused-open', 'translate', 30),
        task('refused-wait', 'translate', -2),
        task('open-admitted', 'translate', 0, { completedAt: ago(1) }),
        task('open-awaiting', 'translate', 10),
      ])
    const third = {
      family: 'google' as const,
      model: 'flow-tester',
      telemetry: { reasoning: 'high' as const },
    }
    const approvals = {
      reviewerFamily: 'google' as const,
      reviewerModel: 'flow-tester',
      telemetry: { reasoning: 'high' as const },
    }
    await db.insert(workSubmission).values([
      depot('critic', 'analyst', 'lecture', 'a_critiquer', 30),
      depot('leased', 'analyst', 'lecture', 'a_critiquer', 1),
      depot('test', 'translate', 'traduction', 'lecture', 5),
      depot('arbit', 'translate', 'traduction', 'lecture', 6),
      depot('arbit', 'translate', 'tests', 'lecture', 2, {
        ...third,
        form: code('', [testCase]),
        divergences: ['échec'],
      }),
      depot('obsolete', 'analyst', 'lecture', 'a_critiquer', 100),
      depot('pr', 'analyst', 'lecture', 'ecartee', 9),
      depot('pr', 'analyst', 'approbation', 'en_pr', 8, approvals),
      depot('good', 'translate', 'traduction', 'ecartee', 4, { refusals: 1 }),
      depot('good', 'translate', 'approbation', 'integree', 3, {
        ...approvals,
        form: { ...code('v1'), assertions: [], aveugles: [testCase] },
        integratedAt: ago(2),
      }),
      depot('bad', 'translate', 'traduction', 'ecartee', 6),
      depot('bad', 'translate', 'tests', 'ecartee', 5, {
        ...third,
        form: code('', [testCase]),
        divergences: ['échec'],
      }),
      depot('bad', 'translate', 'arbitrage', 'integree', 4, {
        ...third,
        // Seule l’assertion change, le cas aveugle est conservé.
        form: {
          ...code('v1', [testCase]),
          assertions: [{ condition: 'a >= 0', citation: 'a est positif ou nul.' }],
        },
        integratedAt: ago(2),
      }),
      depot('changed-test', 'translate', 'traduction', 'ecartee', 6),
      depot('changed-test', 'translate', 'tests', 'ecartee', 5, {
        ...third,
        form: code('', [testCase]),
        divergences: ['échec'],
      }),
      depot('changed-test', 'translate', 'arbitrage', 'integree', 4, {
        ...third,
        form: code('v2', [{ ...testCase, resultats: { b: '3' } }]),
        integratedAt: ago(2),
      }),
      depot('no-blind', 'translate', 'traduction', 'ecartee', 6, { model: 'flow-no-blind' }),
      depot('no-blind', 'translate', 'approbation', 'integree', 5, {
        ...approvals,
        model: 'flow-no-blind',
        integratedAt: ago(4),
      }),
      depot('same-family', 'translate', 'traduction', 'ecartee', 6, { model: 'flow-same-family' }),
      depot('same-family', 'translate', 'tests', 'ecartee', 5, {
        family: 'meta',
        model: 'flow-false-test',
        form: code('', [testCase]),
        divergences: ['échec'],
      }),
      depot('other-cycle', 'translate', 'traduction', 'ecartee', 6, {
        model: 'flow-other-cycle',
        telemetry: { reasoning: 'low', contract: 'v1', cycle: 'old' },
      }),
      depot('other-cycle', 'translate', 'tests', 'ecartee', 5, {
        ...third,
        telemetry: { reasoning: 'high', contract: 'v1', cycle: 'new' },
        form: code('', [testCase]),
        divergences: ['échec'],
      }),
      depot('prior', 'analyst', 'lecture', 'integree', 72, {
        node: `${prefix}revised`,
        integratedAt: ago(70),
      }),
      depot('revision', 'analyst', 'revision', 'ecartee', 3, { node: `${prefix}revised` }),
      depot('revision', 'analyst', 'approbation', 'integree', 2, {
        ...approvals,
        node: `${prefix}revised`,
        integratedAt: ago(1),
      }),
      depot('rework', 'translate', 'traduction', 'integree', 72, { integratedAt: ago(70) }),
      depot('rework', 'translate', 'correction', 'integree', 2, {
        telemetry: { reasoning: 'low', cycle: 'new', rework: true },
        integratedAt: ago(1),
      }),
      depot('refused', 'analyst', 'lecture', 'refusee', 3, { prNumber: 1 }),
      depot('refused-open', 'translate', 'traduction', 'refusee', 3, { prNumber: 2, model: 'flow-reprise' }),
      depot('refused-wait', 'translate', 'traduction', 'refusee', 3, { prNumber: 3, model: 'flow-reprise' }),
      depot('open-admitted', 'translate', 'traduction', 'integree', 3, {
        prNumber: 4,
        model: 'flow-reprise',
        integratedAt: ago(1),
      }),
      depot('open-awaiting', 'translate', 'traduction', 'lecture', 2, { model: 'flow-reprise' }),
    ])
    await db.insert(workError).values([
      {
        source: 'relecture',
        taskId: `${prefix}critic`,
        role: 'analyst',
        code: 'CRITIQUE',
        message: 'Critique interne, pas un retour de PR',
        model: 'flow-muse',
      },
      {
        source: 'guichet',
        taskId: `${prefix}test`,
        role: 'translate',
        code: 'ALERTE_FICHE',
        message: 'Allégation',
        model: 'flow-muse',
      },
      {
        source: 'relecture',
        taskId: `${prefix}refused`,
        role: 'analyst',
        code: 'RELECTURE',
        message: 'Remarque',
        model: 'flow-muse',
      },
      {
        source: 'ci',
        taskId: `${prefix}refused`,
        role: 'analyst',
        code: 'CI',
        message: 'Refus CI',
        model: 'flow-muse',
      },
    ])
    const hash = 'a'.repeat(64)
    const newAlert = `[alerte ${hash}] Contrat interface ; LEGI sha ; cas_non_representable ; segment A1 motif confidentiel`
    const error = (code: string, task: string, message: string): typeof workError.$inferInsert => ({
      source: 'guichet',
      role: 'translate',
      taskId: prefix + task,
      model: 'flow-declarant',
      code,
      message,
    })
    await db.insert(workError).values([
      error('ABANDON', 'critic', '[obstacle INTERFACE_INCOMPLETE] Motif confidentiel'),
      error('ABANDON', 'critic', '[obstacle INTERFACE_INCOMPLETE] Motif répété'),
      error('ABANDON', 'test', '[obstacle DUREE_INFRAJOUR] Cas de test'),
      error('ABANDON', 'test', 'ancien motif'),
      error('ABANDON', 'test', '[obstacle AUTRE]'), // pas de séparateur : historique non structuré
      error('ABANDON', 'test', '[obstacle INCONNU] motif'),
      error('ALERTE_FICHE', 'test', newAlert),
      error('ALERTE_FICHE', 'test', newAlert),
      error('ALERTE_FICHE', 'paused', newAlert),
      error('ALERTE_FICHE', 'test', `${newAlert} ; motif déclaré : QUALITE_ABSENTE`),
      error('ALERTE_FICHE', 'test', `${newAlert} ; motif déclaré : QUALITE_ABSENTE`),
      error('ALERTE_FICHE', 'test', `${newAlert} ; motif déclaré : INVALIDE`),
      error(
        'ALERTE_FICHE',
        'test',
        `[alerte ${hash}] Contrat interface ; LEGI sha ; autre_genre ; segment A1`,
      ),
    ])
    result = await computeFlowStats(db)
  })

  afterAll(async () => {
    await cleanup()
    await client.end()
  })

  test('stock courant, âge du dépôt et exclusion de la famille, sans mélanger un bail actif', () => {
    const critique = result.queues.find((r) => r.stage === 'critique' && r.model === 'flow-muse')
    if (!critique) throw new Error('file de critique absente')
    expect(critique).toMatchObject({ count: 2, leased: 1, timed: 2, aged: 1, reasoning: 'low' })
    expect(critique.oldestSeconds ?? -1).toBeGreaterThanOrEqual(30 * 3600)
    expect(critique.eligible).not.toContain('meta')
    expect(critique.eligible).toContain('google')
    const missing = result.queues.find((r) => r.stage === 'critique' && r.model === 'inconnu')
    expect(missing).toMatchObject({ count: 1, timed: 0, eligible: null, oldestSeconds: null })
    const paused = result.queues.find((r) => r.stage === 'attend_fiche')
    expect(paused).toMatchObject({ count: 2, timed: 0, eligible: null })
    const arb = result.queues.find((r) => r.stage === 'arbitrage' && r.model === 'flow-muse')
    if (!arb) throw new Error('file d’arbitrage absente')
    expect(arb.medianSeconds ?? -1).toBeGreaterThanOrEqual(2 * 3600)
    expect(arb.medianSeconds ?? -1).toBeLessThan(3 * 3600)
    expect(result.queues.find((r) => r.stage === 'tests' && r.model === 'flow-muse')?.eligible).not.toContain(
      'meta',
    )
  })

  test('approbation attribuée au critique pour le débit, à l’auteur pour le stock et le sort', () => {
    expect(result.queues.find((r) => r.stage === 'en_pr' && r.model === 'flow-muse')).toMatchObject({
      reasoning: 'low',
      count: 1,
    })
    expect(result.throughput.find((r) => r.stage === 'critique' && r.model === 'flow-tester')).toMatchObject({
      reasoning: 'high',
      day: 2,
      week: 2,
    })
    const cycles = result.cycles.find((r) => r.role === 'translate' && r.model === 'flow-muse')
    if (!cycles) throw new Error('cycles absents')
    expect(cycles.started).toBe(7)
    expect(cycles.clean).toBe(6)
    expect(cycles.admitted).toBe(5)
    expect(cycles.other).toBe(2)
  })

  test('derniers états admis/refusés et tâches ouvertes ne sont pas des cycles clos', () => {
    const row = result.cycles.find((r) => r.model === 'flow-reprise' && r.role === 'translate')
    expect(row).toMatchObject({ started: 4, admitted: 1, refused: 2, other: 1 })
    expect(result.reviewReturns - baseline.reviewReturns).toBe(1)
    expect(result.ciReturns - baseline.ciReturns).toBe(1)
  })

  test('motifs stricts : événements, tâches et couples distincts, aucun contenu exposé', () => {
    const b = baseline.obstacles.find((r) => r.category === 'INTERFACE_INCOMPLETE')
    const o = result.obstacles.find((r) => r.category === 'INTERFACE_INCOMPLETE')
    expect((o?.events ?? 0) - (b?.events ?? 0)).toBe(2)
    expect((o?.tasks ?? 0) - (b?.tasks ?? 0)).toBe(1)
    const old = result.obstacles.find((r) => r.category === 'NON_CATEGORISE')
    const oldBefore = baseline.obstacles.find((r) => r.category === 'NON_CATEGORISE')
    expect((old?.events ?? 0) - (oldBefore?.events ?? 0)).toBe(3)
    expect((old?.tasks ?? 0) - (oldBefore?.tasks ?? 0)).toBe(1)
    const a = result.alertKinds.find((r) => r.kind === 'cas_non_representable' && r.motif === 'NON_RENSEIGNE')
    const ab = baseline.alertKinds.find(
      (r) => r.kind === 'cas_non_representable' && r.motif === 'NON_RENSEIGNE',
    )
    expect((a?.events ?? 0) - (ab?.events ?? 0)).toBe(4)
    expect((a?.tasks ?? 0) - (ab?.tasks ?? 0)).toBe(2)
    expect((a?.fingerprints ?? 0) - (ab?.fingerprints ?? 0)).toBe(2)
    const motif = result.alertKinds.find(
      (r) => r.kind === 'cas_non_representable' && r.motif === 'QUALITE_ABSENTE',
    )
    const mb = baseline.alertKinds.find(
      (r) => r.kind === 'cas_non_representable' && r.motif === 'QUALITE_ABSENTE',
    )
    expect((motif?.events ?? 0) - (mb?.events ?? 0)).toBe(2)
    expect((motif?.tasks ?? 0) - (mb?.tasks ?? 0)).toBe(1)
    expect((motif?.fingerprints ?? 0) - (mb?.fingerprints ?? 0)).toBe(1)
    const unknown = result.alertKinds.find((r) => r.kind === 'NON_STRUCTUREE')
    const ub = baseline.alertKinds.find((r) => r.kind === 'NON_STRUCTUREE')
    expect((unknown?.events ?? 0) - (ub?.events ?? 0)).toBe(2)
    expect(unknown?.fingerprints).toBeNull()
    expect(JSON.stringify(result.alertKinds)).not.toContain('motif confidentiel')
    expect(JSON.stringify(result.alertKinds)).not.toContain('a'.repeat(64))
    expect(JSON.stringify(result.obstacles)).not.toContain('Motif confidentiel')
  })
  test('les résultats modifiés ne sont pas des contre-épreuves conservées ; les signalements restent des allégations', () => {
    expect(result.blind.find((r) => r.model === 'flow-muse')).toMatchObject({
      passed: 1,
      failed: 3,
      arbitrated: 2,
      retainedCases: 1,
    })
    for (const model of ['flow-no-blind', 'flow-same-family', 'flow-other-cycle'])
      expect(result.blind.find((r) => r.model === model)).toBeUndefined()
    expect(result.alerts.find((r) => r.model === 'flow-muse')).toMatchObject({ count: 1 })
    expect(result.revisionAdmitted).toBeGreaterThanOrEqual(1)
    expect(result.translationReworkAdmitted).toBeGreaterThanOrEqual(1)
    expect(result.reviewReturns).toBeGreaterThanOrEqual(1)
    expect(result.ciReturns).toBeGreaterThanOrEqual(1)
  })
})
