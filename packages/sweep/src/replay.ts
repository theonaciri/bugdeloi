/**
 * Rejeu d'un finding : recalcule la preuve depuis la base et la compare à celle du certificat.
 * Le détecteur appliqué est celui du dépôt courant ; si sa version diffère de celle du certificat,
 * le rejeu le dit (la comparaison reste faite).
 */
import { type Db, finding } from '@bugdeloi/db'
import { eq } from 'drizzle-orm'
import { canonicalJson, hashOf } from './certificate.ts'
import { fingerprintOf, pinnedStates } from './certificate-builder.ts'
import { loadContext } from './context.ts'
import { daysBetween } from './dates.ts'
import { detectorByName } from './detectors/index.ts'
import { certificateScope, coveredSource } from './run.ts'
import { detectorId, runDetector } from './types.ts'

export type ReplayVerdict = 'identique' | 'date_avancee' | 'différente' | 'introuvable' | 'non_concluant'

export interface ReplayResult {
  id: string
  verdict: ReplayVerdict
  detector: { stored: string; current: string | null; sameVersion: boolean }
  legiState: { same: boolean; stored: unknown; current: unknown }
  storedProofSha256: string | null
  recomputedProofSha256: string | null
  /** Chemins (notation pointée) où la preuve recalculée diffère de la preuve stockée. */
  differences: string[]
  /** Valeurs stockée et recalculée à chacun de ces chemins (au plus 25). */
  changes: Change[]
  /** Preuve recalculée complète quand elle diffère (aucune limite de chemins), sinon null. */
  recomputedProof: unknown

  /** Force de l'indice recalculée (null si le rejeu ne produit pas le finding). */
  recomputedSignal: string | null
  note: string
}

export interface Change {
  path: string
  stored: unknown
  recomputed: unknown
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const isPlainObject = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === 'object' && !Array.isArray(x)

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(value)
}

function collectDiffs(a: unknown, b: unknown, path: string, out: Change[], limit: number): boolean {
  if (isPlainObject(a) && isPlainObject(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (out.length >= limit) return true
      const childPath = path ? `${path}.${k}` : k
      const hasA = Object.hasOwn(a, k)
      const hasB = Object.hasOwn(b, k)
      if (hasA !== hasB) {
        out.push({ path: childPath, stored: hasA ? a[k] : null, recomputed: hasB ? b[k] : null })
        continue
      }
      if (collectDiffs(a[k], b[k], childPath, out, limit)) return true
    }
    return false
  }
  if (canonicalJson(a) === canonicalJson(b)) return false
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (out.length >= limit) return true
      if (collectDiffs(a[i], b[i], `${path}[${i}]`, out, limit)) return true
    }
  } else {
    if (out.length >= limit) return true
    out.push({ path: path || '(racine)', stored: a ?? null, recomputed: b ?? null })
  }
  return false
}

export function diffPaths(a: unknown, b: unknown, path = '', out: Change[] = []): Change[] {
  collectDiffs(a, b, path, out, 25)
  return out
}

const DERIVED_DAY_COUNTERS: ReadonlyArray<{ days: string; since: string; bound?: string }> = [
  { days: 'expired_days', since: 'expired_since', bound: 'latest_expiry' },
  { days: 'broken_days', since: 'broken_since' },
]

/**
 * Vrai uniquement si `proof` reproduit exactement `stored` à une date de projection strictement
 * postérieure près, et que tous les compteurs de jours (`expired_days`, `broken_days`) présents
 * sont exactement cohérents avec leur date d'origine inchangée et `projection_date`.
 */
export function isProjectionDateAdvance(stored: unknown, proof: unknown): boolean {
  if (!isPlainObject(stored) || !isPlainObject(proof)) return false
  const storedDate = stored.projection_date
  const proofDate = proof.projection_date
  if (!isValidIsoDate(storedDate) || !isValidIsoDate(proofDate) || proofDate <= storedDate) {
    return false
  }
  const allDiffs: Change[] = []
  const truncated = collectDiffs(stored, proof, '', allDiffs, 26)
  if (truncated || allDiffs.length === 0) return false
  const allowedPaths = new Set(['projection_date', ...DERIVED_DAY_COUNTERS.map((c) => c.days)])
  const diffPathSet = new Set(allDiffs.map((c) => c.path))
  if (!diffPathSet.has('projection_date')) return false
  for (const p of diffPathSet) {
    if (!allowedPaths.has(p)) return false
  }
  for (const { days, since, bound } of DERIVED_DAY_COUNTERS) {
    const hasDaysA = Object.hasOwn(stored, days)
    const hasDaysB = Object.hasOwn(proof, days)
    const hasSinceA = Object.hasOwn(stored, since)
    const hasSinceB = Object.hasOwn(proof, since)
    if (!hasDaysA && !hasDaysB && !hasSinceA && !hasSinceB) continue
    if (hasDaysA !== hasDaysB || hasSinceA !== hasSinceB) return false
    if (!hasDaysA || !hasSinceA) return false
    const storedSince = stored[since]
    const proofSince = proof[since]
    const storedDays = stored[days]
    const proofDays = proof[days]
    if (storedSince === null && proofSince === null && storedDays === null && proofDays === null) {
      continue
    }
    if (!isValidIsoDate(storedSince) || storedSince !== proofSince) return false
    if (bound && Object.hasOwn(stored, bound) && stored[bound] !== storedSince) return false
    if (bound && Object.hasOwn(proof, bound) && proof[bound] !== proofSince) return false
    if (!Number.isInteger(storedDays) || !Number.isInteger(proofDays)) return false
    if (storedDays !== daysBetween(storedSince, storedDate)) return false
    if (proofDays !== daysBetween(proofSince, proofDate)) return false
  }
  return true
}

/**
 * Compare la preuve du certificat à la preuve recalculée. `changes` est borné à 25 chemins ;
 * `recomputedProof` porte la preuve complète dès qu'elle diffère, pour qu'aucun changement ne se perde.
 */
export function compareProofs(stored: unknown, storedSha256: unknown, proof: unknown) {
  const recomputed = hashOf(proof)
  const same = recomputed === storedSha256
  const storedIntegrityOk = typeof storedSha256 === 'string' && hashOf(stored) === storedSha256
  const dateAdvanced = !same && storedIntegrityOk && isProjectionDateAdvance(stored, proof)
  return {
    recomputed,
    same,
    dateAdvanced,
    changes: same ? [] : diffPaths(stored, proof),
    recomputedProof: same ? null : proof,
  }
}

export async function replayFinding(db: Db, id: string): Promise<ReplayResult> {
  const [row] = await db.select().from(finding).where(eq(finding.id, id)).limit(1)
  if (!row) throw new Error(`Finding inconnu : ${id}`)
  const cert = row.certificate as {
    schema?: string
    detector?: string
    source_id?: string
    signal?: string
    fingerprint?: string
    proof?: Record<string, unknown>
    proof_sha256?: string
    pinned?: { legi_state?: unknown }
  }
  const stored = cert.detector ?? row.detector
  const name = stored.split('@')[0] ?? stored
  const detector = detectorByName(name)
  const base = {
    id,
    detector: {
      stored,
      current: detector ? detectorId(detector) : null,
      sameVersion: detector ? detectorId(detector) === stored : false,
    },
    storedProofSha256: cert.proof_sha256 ?? null,
  }
  if (!detector || !cert.source_id || !cert.fingerprint || !cert.proof) {
    return {
      ...base,
      verdict: 'introuvable',
      legiState: { same: false, stored: cert.pinned?.legi_state ?? null, current: null },
      recomputedProofSha256: null,
      differences: [],
      changes: [],
      recomputedProof: null,
      recomputedSignal: null,
      note: !detector
        ? `Détecteur « ${name} » absent de ce dépôt.`
        : 'Certificat sans source_id, empreinte ou preuve.',
    }
  }
  const ctx = await loadContext(db)
  const result = await runDetector(detector, ctx, { only: new Set([cert.source_id]), fresh: true })
  const match = result.candidates.find((c) => fingerprintOf(detector, c) === cert.fingerprint)
  const current = pinnedStates(ctx)
  const legiState = {
    same: canonicalJson(current) === canonicalJson(cert.pinned?.legi_state ?? null),
    stored: cert.pinned?.legi_state ?? null,
    current,
  }
  const uncovered = !coveredSource(
    cert.source_id,
    new Set(result.incomplete ?? []),
    result.covered ? new Set(result.covered) : undefined,
    certificateScope(cert),
  )
  if (!match && uncovered) {
    return {
      ...base,
      verdict: 'non_concluant',
      legiState,
      recomputedProofSha256: null,
      differences: [],
      changes: [],
      recomputedProof: null,
      recomputedSignal: null,
      note: "L'exécution n'a pas couvert entièrement cette source (échec, interruption ou plus aucune traduction) : le rejeu ne conclut pas.",
    }
  }
  if (!match) {
    return {
      ...base,
      verdict: 'introuvable',
      legiState,
      recomputedProofSha256: null,
      differences: [],
      changes: [],
      recomputedProof: null,
      recomputedSignal: null,
      note: legiState.same
        ? 'Le détecteur ne produit plus cette anomalie sur une base pourtant identique (changement de détecteur ?).'
        : 'Le détecteur ne produit plus cette anomalie : la base a changé depuis le certificat (nouveau lot DILA : version modifiée, article abrogé ou corrigé).',
    }
  }
  const { recomputed, same, dateAdvanced, changes, recomputedProof } = compareProofs(
    cert.proof,
    cert.proof_sha256,
    match.proof,
  )
  const sameDetector = detectorId(detector) === stored
  const sameSignal = (match.signal ?? null) === (cert.signal ?? null)
  const onlyDateAdvanced = !same && dateAdvanced && sameDetector && sameSignal
  const verdict: ReplayVerdict = same ? 'identique' : onlyDateAdvanced ? 'date_avancee' : 'différente'
  return {
    ...base,
    verdict,
    legiState,
    recomputedProofSha256: recomputed,
    differences: changes.map((c) => c.path),
    changes,
    recomputedProof,
    recomputedSignal: match.signal ?? null,
    note: same
      ? legiState.same
        ? 'La preuve recalculée depuis la base est identique, à la même date de projection et au même lot DILA.'
        : 'La preuve recalculée est identique, mais la base a avancé (date de projection ou lot DILA différent).'
      : onlyDateAdvanced
        ? "Même constat, date de projection avancée (aucun changement de texte, d'identifiant, de subdivision, de borne, de signal ni de détecteur)."
        : 'La preuve recalculée diffère de celle du certificat (voir les chemins).',
  }
}
