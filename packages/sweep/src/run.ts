/**
 * Lancement d'un balayage : charge le contexte, exécute les détecteurs, insère les candidats
 * (dédoublonnés par empreinte), consigne `sweep_run` et l'événement public `sweep.finished`.
 * Chaque nouvelle détection a aussi son événement. Les compteurs lisent les statuts dans `finding`.
 */
import { type Db, event, finding, findingFingerprint, legiState, sweepRun } from '@bugdeloi/db'
import { and, eq, inArray, like, sql } from 'drizzle-orm'
import { buildCertificate, fingerprintOf } from './certificate-builder.ts'
import { loadContext } from './context.ts'
import { DEFAULT_DETECTORS, DETECTORS } from './detectors/index.ts'
import {
  type Candidate,
  type Detector,
  detectorId,
  runDetector,
  type ScanResult,
  type SweepContext,
} from './types.ts'

export interface RunOptions {
  codes?: string[]
  detectors?: string[]
  /** Calcule tout, n'écrit rien en base. */
  dryRun?: boolean
  /** Contexte déjà chargé (évite un second chargement d'environ 500 Mio) et le temps qu'il a pris. */
  context?: SweepContext
  contextMs?: number
}

export interface DetectorOutcome {
  detector: string
  candidates: number
  new: number
  alreadyKnown: number
  durationMs: number
  stats: ScanResult['stats']
  bySubtype: Record<string, number>
  /** Diagnostics du détecteur (jamais des findings), plafonnés à `NOTE_LIMIT` entrées par liste. */
  notes?: Record<string, { total: number; items: Array<Record<string, unknown>> }>
}

const NOTE_LIMIT = 200

function capNotes(notes: ScanResult['notes']): DetectorOutcome['notes'] {
  if (!notes) return undefined
  return Object.fromEntries(
    Object.entries(notes).map(([k, items]) => [
      k,
      { total: items.length, items: items.slice(0, NOTE_LIMIT) },
    ]),
  )
}

export interface RunSummary {
  runId: number | null
  asOf: Record<string, string>
  codes: string[]
  articlesChecked: Record<string, number>
  durationMs: number
  outcomes: DetectorOutcome[]
}

export function selectDetectors(names?: string[]): Detector[] {
  if (!names || names.length === 0) return [...DEFAULT_DETECTORS]
  return names.map((n) => {
    const d = DETECTORS.find((x) => x.name === n)
    if (!d)
      throw new Error(`Détecteur inconnu : ${n} (disponibles : ${DETECTORS.map((x) => x.name).join(', ')})`)
    return d
  })
}

export interface Collected {
  detector: Detector
  candidate: Candidate
  fingerprint: string
}

/** Exécute les détecteurs en mémoire (aucune écriture) : base du balayage, de l'échantillon de triage et des tests. */
export function collectCandidates(ctx: SweepContext, detectors: Detector[], codes?: ReadonlySet<string>) {
  const out: Collected[] = []
  const results: Array<{ detector: Detector; result: ScanResult; durationMs: number }> = []
  for (const detector of detectors) {
    if (detector.prepare)
      throw new Error(
        `${detector.name} exige une étape préalable asynchrone : utilisez runSweep ou runDetector.`,
      )
    const t0 = performance.now()
    const result = detector.scan(ctx, { codes })
    results.push({ detector, result, durationMs: Math.round(performance.now() - t0) })
    for (const candidate of result.candidates)
      out.push({ detector, candidate, fingerprint: fingerprintOf(detector, candidate) })
  }
  return { collected: out, results }
}

export async function runSweep(db: Db, options: RunOptions = {}): Promise<RunSummary> {
  const started = performance.now()
  const detectors = selectDetectors(options.detectors)
  const ctx = options.context ?? (await loadContext(db))
  const codes = (options.codes?.length ? options.codes : ctx.codes.map((c) => c.code)).map((c) =>
    c.toUpperCase(),
  )
  for (const c of codes) if (!ctx.codes.some((k) => k.code === c)) throw new Error(`Code non ingéré : ${c}`)
  const codeSet = new Set(codes)

  let runId: number | null = null
  if (!options.dryRun) {
    const [row] = await db
      .insert(sweepRun)
      .values({
        codes,
        detectors: Object.fromEntries(detectors.map((d) => [d.name, d.version])),
        asOf: Object.fromEntries(ctx.codes.filter((c) => codeSet.has(c.code)).map((c) => [c.code, c.asOf])),
        archives: Object.fromEntries(
          ctx.codes
            .filter((c) => codeSet.has(c.code))
            .map((c) => [c.code, { archive: c.archive, sha256: c.archiveSha256 }]),
        ),
      })
      .returning({ id: sweepRun.id })
    runId = row?.id ?? null
  }

  try {
    const articlesChecked: Record<string, number> = {}
    for (const v of ctx.inForce)
      if (codeSet.has(v.code)) articlesChecked[v.code] = (articlesChecked[v.code] ?? 0) + 1

    const scans: Array<{ detector: Detector; result: ScanResult; outcome: DetectorOutcome }> = []
    for (const detector of detectors) {
      const t0 = performance.now()
      const result = await runDetector(detector, ctx, { codes: codeSet })
      const durationMs = Math.round(performance.now() - t0)
      const bySubtype: Record<string, number> = {}
      for (const c of result.candidates) bySubtype[c.subtype] = (bySubtype[c.subtype] ?? 0) + 1
      const outcome: DetectorOutcome = {
        detector: detectorId(detector),
        candidates: result.candidates.length,
        new: 0,
        alreadyKnown: 0,
        durationMs,
        stats: result.stats,
        notes: capNotes(result.notes),
        bySubtype,
      }
      scans.push({ detector, result, outcome })
    }

    const asOf = Object.fromEntries(ctx.codes.filter((c) => codeSet.has(c.code)).map((c) => [c.code, c.asOf]))
    const elapsed = () =>
      Math.round(performance.now() - started) + (options.context ? (options.contextMs ?? 0) : 0)
    const outcomes = scans.map(({ outcome }) => outcome)
    const summary: RunSummary = { runId, asOf, codes, articlesChecked, durationMs: elapsed(), outcomes }
    if (runId !== null) {
      const id = runId
      await db.transaction(async (tx) => {
        await lockFindings(tx)
        await lockProjection(tx, ctx)
        for (const { detector, result, outcome } of scans) {
          const withFp = prepareCandidates(detector, result.candidates)
          const superseded = await reconcileVersion(
            tx,
            ctx,
            detector,
            new Set(withFp.map(({ fp }) => fp)),
            codeSet,
            new Set(result.incomplete ?? []),
            result.covered ? new Set(result.covered) : undefined,
          )
          const persisted = await insertCandidates(tx, ctx, detector, withFp, id)
          await linkSuccessors(tx, superseded)
          outcome.new = persisted.added
          outcome.alreadyKnown = persisted.known
        }
        summary.durationMs = elapsed()
        await tx
          .update(sweepRun)
          .set({
            status: 'success',
            finishedAt: new Date(),
            articlesChecked,
            durationMs: summary.durationMs,
            stats: { detectors: outcomes },
          })
          .where(eq(sweepRun.id, id))
        const total = Object.values(articlesChecked).reduce((a, b) => a + b, 0)
        await tx.insert(event).values({
          type: 'sweep.finished',
          actor: 'system:sweep',
          subject: String(runId),
          payload: {
            summary: `Balayage mécanique n° ${runId} : ${total} articles en vigueur contrôlés (${codes.join(', ')}), ${detectors.length} détecteurs.`,
            runId,
            codes,
            detectors: Object.fromEntries(detectors.map((d) => [d.name, d.version])),
            asOf,
            articlesChecked,
          },
        })
      })
    }
    return summary
  } catch (error) {
    if (runId !== null) {
      await db
        .update(sweepRun)
        .set({
          status: 'failed',
          finishedAt: new Date(),
          error: error instanceof Error ? error.message : String(error),
        })
        .where(eq(sweepRun.id, runId))
    }
    throw error
  }
}

const BATCH = 200
type SweepTransaction = Parameters<Parameters<Db['transaction']>[0]>[0]

function lockFindings(tx: SweepTransaction) {
  return tx.execute(sql`select pg_advisory_xact_lock(hashtext('bugdeloi.finding.id'))`)
}

/**
 * Lie les écritures du balayage à la projection qu'il a lue : les lignes `legi_state` sont verrouillées en
 * partage jusqu'à la fin de la transaction, et le balayage échoue si une ingestion les a changées depuis le
 * chargement du contexte. Il faut alors le relancer ; aucun retrait ni remise ne repose sur un texte périmé.
 */
async function lockProjection(tx: SweepTransaction, ctx: SweepContext) {
  const ids = ctx.codes.map((c) => c.textId)
  if (ids.length === 0) return
  // `xmin` change à chaque écriture de la ligne : l'ingestion et la reprojection (classement en annexe
  // compris) réécrivent `legi_state` dans leur transaction, même quand la date et le lot sont inchangés.
  const rows = await tx
    .select({ textId: legiState.textId, rowVersion: sql<string>`${legiState}.xmin::text` })
    .from(legiState)
    .where(inArray(legiState.textId, ids))
    .for('share')
  const now = new Map(rows.map((r) => [r.textId, r.rowVersion]))
  const changed = ctx.codes
    .filter((c) => c.rowVersion !== undefined && now.get(c.textId) !== c.rowVersion)
    .map((c) => c.code)
  if (changed.length > 0)
    throw new Error(
      `Projection LEGI modifiée pendant le balayage (${changed.join(', ')}) : relancer le balayage.`,
    )
}

/** Réconcilie uniquement les versions antérieures et les sources du périmètre balayé. */
/**
 * Une disparition ne vaut correction que si l'exécution a couvert la source : ni incomplète, ni absente de la
 * liste des sources couvertes quand le détecteur la déclare (plus aucune traduction, en-tête illisible).
 */
export function coveredSource(
  sourceId: unknown,
  uncovered: ReadonlySet<string>,
  covered: ReadonlySet<string> | undefined,
  scope?: unknown,
): boolean {
  if (typeof sourceId !== 'string') return covered === undefined
  if (uncovered.has(sourceId)) return false
  if (covered === undefined) return true
  // Le champ consigné dans le certificat doit avoir été exécuté, pas seulement un autre champ de l'article.
  return typeof scope === 'string' && scope !== ''
    ? covered.has(`${sourceId}#${scope}`)
    : covered.has(sourceId)
}

/** Champ d'application consigné dans le certificat d'un finding Catala, s'il y en a un. */
export function certificateScope(certificate: unknown): string | undefined {
  const scope = (certificate as { proof?: { translation?: { scope?: unknown } } } | null)?.proof?.translation
    ?.scope
  return typeof scope === 'string' ? scope : undefined
}

function asOfNote(ctx: SweepContext, code: string) {
  const asOf = ctx.codes.find((c) => c.code === code)?.asOf
  return asOf ? ` au ${asOf}` : ''
}

async function reconcileVersion(
  tx: SweepTransaction,
  ctx: SweepContext,
  detector: Detector,
  produced: ReadonlySet<string>,
  codes: ReadonlySet<string>,
  /** Sources que l'exécution n'a pas couvertes : leurs findings ne sont ni retirés ni bloquants. */
  uncovered: ReadonlySet<string> = new Set(),
  /** Sources couvertes, si le détecteur les déclare : une autre source n'est jamais réconciliée. */
  covered?: ReadonlySet<string>,
): Promise<Map<string, string>> {
  /** Empreinte → constat retiré qu'une nouvelle détection remplace. */
  const superseded = new Map<string, string>()
  const current = detectorId(detector)
  const prefix = `${detector.name}@`
  const rows = await tx
    .select({ row: finding, fp: findingFingerprint.fingerprint })
    .from(finding)
    .innerJoin(findingFingerprint, eq(findingFingerprint.findingId, finding.id))
    .where(like(finding.detector, `${prefix}%`))
    .for('update', { of: finding })
  const at = new Date()
  const protectedMissing: string[] = []
  const retained: string[] = []
  for (const { row, fp } of rows) {
    const version = row.detector.slice(prefix.length)
    if (!/^\d+\.\d+\.\d+$/.test(version)) continue
    const order = Bun.semver.order(version, detector.version)
    if (order > 0) continue
    // Même version : seul le texte projeté a pu changer (mise à jour LEGI). Un constat que le balayage ne
    // produit plus sur une source couverte est retiré ; un constat protégé reste tel quel sans bloquer,
    // car aucune correction du détecteur n'est en cause.
    const sameVersion = order === 0
    const sourceId = row.certificate.source_id
    const source = typeof sourceId === 'string' ? ctx.versions.get(sourceId) : undefined
    // La version source peut être absente du stock courant. Le certificat en conserve le code.
    const proof = row.certificate.proof as
      | { source?: { code?: string }; versions?: { code?: string }[] }
      | undefined
    const code = source?.code ?? proof?.source?.code ?? proof?.versions?.[0]?.code
    if (!code || !codes.has(code)) continue

    const present = produced.has(fp)
    if (!present && !coveredSource(sourceId, uncovered, covered, certificateScope(row.certificate))) continue
    // Un finding `rejected` est déjà écarté par un verdict humain et présenté au cimetière : sa disparition
    // ne change rien et ne bloque pas le balayage. C'est la transition qui débloque un finding
    // `qualified` ou `published` disparu : le mainteneur le rejette, puis relance le balayage.
    if (row.status === 'rejected') continue
    if (row.status === 'qualified' || row.status === 'published') {
      if (!present && !sameVersion) protectedMissing.push(`${row.id} (${row.status})`)
      continue
    }
    if (row.status === 'withdrawn') {
      // Un constat retiré par une machine (texte changé ou détecteur corrigé) que le balayage produit de
      // nouveau est une nouvelle détection : il reçoit un nouvel identifiant et un nouveau certificat, et
      // l'empreinte (unique) lui passe. L'ancien constat reste retiré avec tout son historique ; un verdict ou
      // une reproduction préparés pour lui ne peuvent donc pas viser la nouvelle preuve. Un retrait par la
      // reproduction indépendante n'est pas levé, ni un retrait écrit par une version plus récente.
      const withdrawal = row.certificate.withdrawal as { reason?: unknown; by?: unknown } | undefined
      if (!present || (withdrawal?.reason !== 'source_change' && withdrawal?.reason !== 'detector_fix'))
        continue
      const by = typeof withdrawal.by === 'string' && withdrawal.by.startsWith(prefix) ? withdrawal.by : ''
      const byVersion = by.slice(prefix.length)
      if (/^\d+\.\d+\.\d+$/.test(byVersion) && Bun.semver.order(byVersion, detector.version) > 0) continue
      await tx.delete(findingFingerprint).where(eq(findingFingerprint.findingId, row.id))
      superseded.set(fp, row.id)
      continue
    }
    if (row.status !== 'candidate' && row.status !== 'reproduced') continue
    if (present) {
      if (!sameVersion) retained.push(row.id)
      continue
    }
    await tx
      .update(finding)
      .set({
        status: 'withdrawn',
        updatedAt: at,
        certificate: {
          ...row.certificate,
          withdrawal: sameVersion
            ? {
                reason: 'source_change',
                by: current,
                at: at.toISOString(),
                note: `Constat absent du balayage de ${current} sur le texte projeté${asOfNote(ctx, code)} : le texte en vigueur a changé.`,
              }
            : {
                reason: 'detector_fix',
                by: current,
                at: at.toISOString(),
                note: `Empreinte produite par ${row.detector}, absente du balayage de ${current}.`,
              },
        },
      })
      .where(eq(finding.id, row.id))
    await tx.insert(event).values({ type: 'finding.withdrawn', actor: 'system:sweep', subject: row.id })
  }
  if (protectedMissing.length > 0) {
    throw new Error(
      `Balayage bloqué : ${current} ne reproduit plus les findings protégés suivants : ${protectedMissing.sort().join(', ')}.`,
    )
  }
  for (let i = 0; i < retained.length; i += 1000) {
    await tx
      .update(finding)
      .set({ detector: current, updatedAt: at })
      .where(inArray(finding.id, retained.slice(i, i + 1000)))
  }
  return superseded
}

/** Relie chaque nouvelle détection au constat retiré qu'elle remplace, dans les deux certificats. */
async function linkSuccessors(tx: SweepTransaction, superseded: ReadonlyMap<string, string>) {
  if (superseded.size === 0) return
  const rows = await tx
    .select({ fp: findingFingerprint.fingerprint, id: findingFingerprint.findingId })
    .from(findingFingerprint)
    .where(inArray(findingFingerprint.fingerprint, [...superseded.keys()]))
  for (const { fp, id } of rows) {
    const previous = superseded.get(fp)
    if (!previous) continue
    await tx
      .update(finding)
      .set({ certificate: sql`${finding.certificate} || ${JSON.stringify({ supersedes: previous })}::jsonb` })
      .where(eq(finding.id, id))
    await tx
      .update(finding)
      .set({ certificate: sql`${finding.certificate} || ${JSON.stringify({ superseded_by: id })}::jsonb` })
      .where(eq(finding.id, previous))
  }
}

function prepareCandidates(detector: Detector, candidates: Candidate[]) {
  return candidates
    .map((c) => ({ c, fp: fingerprintOf(detector, c) }))
    .sort(
      (a, b) =>
        a.c.type.localeCompare(b.c.type) ||
        a.c.subtype.localeCompare(b.c.subtype) ||
        a.c.sourceId.localeCompare(b.c.sourceId) ||
        a.fp.localeCompare(b.fp),
    )
}

/**
 * Insère les candidats absents de `finding_fingerprint`. Numérotation F-AAAA-NNNN attribuée sous
 * verrou consultatif, dans un ordre déterministe (type, sous-type, version source, empreinte).
 */
export async function persistCandidates(
  db: Db,
  ctx: SweepContext,
  detector: Detector,
  candidates: Candidate[],
  runId: number | null,
): Promise<{ added: number; known: number }> {
  return db.transaction(async (tx) => {
    await lockFindings(tx)
    return insertCandidates(tx, ctx, detector, prepareCandidates(detector, candidates), runId)
  })
}

async function insertCandidates(
  tx: SweepTransaction,
  ctx: SweepContext,
  detector: Detector,
  withFp: ReturnType<typeof prepareCandidates>,
  runId: number | null,
): Promise<{ added: number; known: number }> {
  const known = new Set<string>()
  for (let i = 0; i < withFp.length; i += 1000) {
    const slice = withFp.slice(i, i + 1000).map((x) => x.fp)
    const rows = await tx
      .select({ fingerprint: findingFingerprint.fingerprint })
      .from(findingFingerprint)
      .where(inArray(findingFingerprint.fingerprint, slice))
    for (const r of rows) known.add(r.fingerprint)
  }
  const fresh = withFp.filter((x) => !known.has(x.fp))
  if (fresh.length === 0) return { added: 0, known: known.size }

  const year = new Date().getUTCFullYear()
  const [row] = await tx.execute<{ n: number }>(
    sql`select coalesce(max(substring(id from '^F-[0-9]+-([0-9]+)$')::int), 0) as n from finding where id like ${`F-${year}-%`}`,
  )
  let next = Number(row?.n ?? 0)
  for (let i = 0; i < fresh.length; i += BATCH) {
    const slice = fresh.slice(i, i + BATCH)
    const rows = slice.map(({ c, fp }) => {
      next += 1
      const id = `F-${year}-${String(next).padStart(4, '0')}`
      return { id, fp, c, certificate: buildCertificate(detector, c, fp, ctx, runId, id) }
    })
    await tx.insert(finding).values(
      rows.map((r) => ({
        id: r.id,
        type: r.c.type,
        status: 'candidate',
        claim: r.c.claim,
        legalUnits: r.c.legalUnits,
        certificate: r.certificate as unknown as Record<string, unknown>,
        detector: detectorId(detector),
      })),
    )
    await tx.insert(findingFingerprint).values(rows.map((r) => ({ fingerprint: r.fp, findingId: r.id })))
    await tx
      .insert(event)
      .values(rows.map(({ id }) => ({ type: 'finding.candidate', actor: 'system:sweep', subject: id })))
  }
  return { added: fresh.length, known: known.size }
}
