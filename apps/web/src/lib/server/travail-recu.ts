/** Reçus privés du guichet : identifiant et empreinte du bail, jamais le jeton brut en base. */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { sha256Hex } from '@bugdeloi/core/legi'
import { type Db, kernelProposal, workReceipt, workSubmission } from '@bugdeloi/db'
import { desc, eq, sql } from 'drizzle-orm'
import type { Tx } from './desk.ts'
import type { Remise, Verdict } from './travail.ts'

export interface RequeteDepot {
  id: string
  empreinte: string
  /** Capacité du bail, gardée uniquement en mémoire pendant l'appel. */
  bail: string
}

export const CLE_DEPOT = /^[a-zA-Z0-9_.:-]{1,128}$/
const BAIL = /^(?:prop-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

// L'ordre des propriétés JSON ne change pas le sens de la requête, contrairement à celui des tableaux.
function canonique(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null'
  if (Array.isArray(v)) return `[${v.map(canonique).join(',')}]`
  const objet = v as Record<string, unknown>
  return (
    '{' +
    Object.keys(objet)
      .sort()
      .filter((k) => objet[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonique(objet[k])}`)
      .join(',') +
    '}'
  )
}

export function identifiantRecu(bail: string, cle: string): string | null {
  if (!BAIL.test(bail) || !CLE_DEPOT.test(cle)) return null
  return sha256Hex(canonique(['bugdeloi/depot/v1', bail, cle]))
}

export function requeteDepot(bail: string, cle: string, payload: unknown): RequeteDepot | null {
  const id = identifiantRecu(bail, cle)
  return id ? { id, empreinte: sha256Hex(canonique(payload)), bail } : null
}

const conflit: Verdict = { etat: 'conflit_depot' }
type Ligne = typeof workReceipt.$inferSelect

async function lire(db: Db | Tx, id: string): Promise<Ligne | undefined> {
  const [r] = await db.select().from(workReceipt).where(eq(workReceipt.id, id))
  return r
}

function verdict(r: Ligne, req: RequeteDepot): Verdict {
  return r.fingerprint === req.empreinte ? (r.verdict as Verdict) : conflit
}

export async function lireRecu(db: Db, req?: RequeteDepot): Promise<Verdict | undefined> {
  if (!req) return undefined
  const r = await lire(db, req.id)
  return r ? verdict(r, req) : undefined
}

/**
 * Même transaction que le verdict et ses effets. Aucun reçu si le bail était inconnu : on ne stocke pas
 * les sondages du public. La compilation peut être concurrente sur plusieurs processus, les écritures ne le sont pas.
 */
export async function avecRecu<T>(
  tx: Tx,
  req: RequeteDepot | undefined,
  action: () => Promise<T>,
): Promise<T | Verdict> {
  if (!req) return action()
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${req.id}, 438901))`)
  const deja = await lire(tx, req.id)
  if (deja) return verdict(deja, req)
  const resultat = await action()
  if (resultat && typeof resultat === 'object' && 'etat' in resultat) {
    const v = resultat as Verdict
    // Le dépôt historique sous un autre identifiant ne prouve pas l'identité du formulaire reçu.
    if (v.etat === 'deja_accepte') return conflit
    if (!['bail_clos', 'en_cours', 'partie', 'conflit_depot'].includes(v.etat))
      await tx.insert(workReceipt).values({
        id: req.id,
        leaseDigest: sha256Hex(req.bail),
        fingerprint: req.empreinte,
        verdict: v,
      })
  }
  return resultat
}

function cleSuite(req: RequeteDepot): Buffer {
  return createHash('sha256')
    .update('bugdeloi/suite/v1\0')
    .update(req.bail)
    .update('\0')
    .update(req.id)
    .digest()
}

/** La suite contient le prochain jeton et potentiellement une lecture à l'aveugle : les chiffrer avec le bail d'origine. */
function sceller(req: RequeteDepot, suite: Remise): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', cleSuite(req), iv)
  cipher.setAAD(Buffer.from(req.empreinte))
  return Buffer.concat([
    iv,
    cipher.update(JSON.stringify(suite), 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64')
}

function ouvrir(req: RequeteDepot, texte: string): Remise {
  const bytes = Buffer.from(texte, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', cleSuite(req), bytes.subarray(0, 12))
  decipher.setAAD(Buffer.from(req.empreinte))
  decipher.setAuthTag(bytes.subarray(-16))
  return JSON.parse(
    Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]).toString('utf8'),
  ) as Remise
}

export async function lireSuite(db: Db, req?: RequeteDepot): Promise<Remise | undefined> {
  if (!req) return undefined
  const r = await lire(db, req.id)
  return r?.fingerprint === req.empreinte && r.continuation ? ouvrir(req, r.continuation) : undefined
}

/** L'accusé enregistré est indépendant de l'attribution suivante. Celle-ci, si demandée, est aussi atomique. */
export async function avecSuite(
  tx: Tx,
  req: RequeteDepot | undefined,
  action: () => Promise<Remise>,
): Promise<Remise> {
  if (!req) return action()
  const [r] = await tx.select().from(workReceipt).where(eq(workReceipt.id, req.id)).for('update')
  if (!r || r.fingerprint !== req.empreinte) throw new Error('Reçu de dépôt absent ou incompatible')
  if (r.continuation) return ouvrir(req, r.continuation)
  const suite = await action()
  await tx
    .update(workReceipt)
    .set({ continuation: sceller(req, suite) })
    .where(eq(workReceipt.id, req.id))
  return suite
}

export function transactionRecu<T>(db: Db, req: RequeteDepot | undefined, action: (tx: Tx) => Promise<T>) {
  return db.transaction((tx) => avecRecu(tx, req, () => action(tx)), { accessMode: 'read write' })
}

export function transactionSuite(db: Db, req: RequeteDepot | undefined, action: (tx: Tx) => Promise<Remise>) {
  return db.transaction((tx) => avecSuite(tx, req, () => action(tx)), { accessMode: 'read write' })
}

/** Consultation via la capacité d'origine (bail + clé), jamais par ID numérique, modèle, pseudo ou session. */
export async function statutRecu(db: Db, bail: string, cle: string) {
  const id = identifiantRecu(bail, cle)
  if (!id) return null
  const r = await lire(db, id)
  if (!r) return null
  const v = r.verdict as Verdict
  const [depot] =
    v.etat === 'accepte'
      ? await db
          .select({ status: workSubmission.status, pr: workSubmission.prNumber })
          .from(workSubmission)
          .where(eq(workSubmission.leaseDigest, r.leaseDigest))
          .orderBy(desc(workSubmission.id))
          .limit(1)
      : []
  const [proposition] =
    v.etat === 'accepte' && v.suite === 'hypothese'
      ? await db
          .select({ outcome: kernelProposal.outcome })
          .from(kernelProposal)
          .where(eq(kernelProposal.digest, r.leaseDigest))
      : []
  return {
    etat: v.etat,
    ...(v.etat === 'accepte' ? { suite: v.suite } : {}),
    ...(v.etat === 'refuse' ? { restant: v.restant } : {}),
    ...(depot ? { admission: depot.status, ...(depot.pr ? { pr: depot.pr } : {}) } : {}),
    ...(proposition ? { proposition: proposition.outcome } : {}),
    suite_enregistree: r.continuation !== null,
    date: r.createdAt.toISOString(),
  }
}
