import { articleStatus, type Db, event, finding, findingFingerprint, legalArticle } from '@bugdeloi/db'
import { hashOf } from '@bugdeloi/sweep'
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import { type Certificate, describeCandidate, detector, dgfipDetector, findingType } from './compare.ts'
import type { Mapping } from './mapping.ts'

export async function proofLevels(db: Db, mapping: Mapping) {
  const versions = new Map(
    mapping.legalUnits.map((unit) => {
      const [id, date] = unit.split('@')
      return [id ?? '', date]
    }),
  )
  const rows = await db
    .select({
      id: legalArticle.id,
      date: legalArticle.dateDebut,
      level: articleStatus.level,
      evidence: articleStatus.evidence,
    })
    .from(legalArticle)
    .innerJoin(articleStatus, eq(articleStatus.articleId, legalArticle.id))
    .where(inArray(legalArticle.id, [...versions.keys()]))
  if (
    rows.length !== versions.size ||
    rows.some(
      ({ id, date, level, evidence }) =>
        date !== versions.get(id) ||
        !['N2', 'N3', 'N4'].includes(level) ||
        !evidence.corpus ||
        (evidence.corpus as Record<string, unknown>).file !== `corpus/${mapping.catala.file}`,
    )
  ) {
    throw new Error(`${mapping.interface} : unités, niveaux N2+ ou fichier du corpus discordants en base.`)
  }
  return Object.fromEntries(rows.map((row) => [row.id, row.level]))
}

export function candidateRow(id: string, certificate: Certificate): typeof finding.$inferInsert {
  if (
    certificate.status !== 'candidate' ||
    certificate.type !== findingType ||
    certificate.detector !== (certificate.engine === 'dgfip_m' ? dgfipDetector : detector)
  ) {
    throw new Error('Seuls les certificats candidats du comparateur peuvent être déposés.')
  }
  return {
    id,
    status: 'candidate',
    type: findingType,
    detector: certificate.detector,
    claim: certificate.claim,
    legalUnits: certificate.legal_units,
    certificate: { ...certificate, id, replay: `bun packages/compare/src/cli.ts replay ${id}` },
  }
}

export async function persistCandidates(db: Db, certificates: Certificate[], mapping: Mapping) {
  // Transaction distincte, hors du verrou d’attribution des identifiants : attendre une ligne
  // en cours de qualification ne retient pas les dépôts du balayage sweep.
  await db.transaction((tx) => refreshClaims(tx, mapping))
  if (!certificates.length) return []
  return db.transaction(async (tx) => {
    // Même verrou et série d’identifiants que le balayage sweep.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('bugdeloi.finding.id'))`)
    const known = await tx
      .select()
      .from(findingFingerprint)
      .where(
        inArray(
          findingFingerprint.fingerprint,
          certificates.map((c) => c.fingerprint),
        ),
      )
    const ids = new Map(known.map((row) => [row.fingerprint, row.findingId]))
    const year = new Date().getUTCFullYear()
    const [row] = await tx.execute<{ n: number }>(
      sql`select coalesce(max(substring(id from '^F-[0-9]+-([0-9]+)$')::int), 0) as n from finding where id like ${`F-${year}-%`}`,
    )
    let next = Number(row?.n ?? 0)
    for (const certificate of certificates) {
      if (ids.has(certificate.fingerprint)) continue
      const id = `F-${year}-${String(++next).padStart(4, '0')}`
      await tx.insert(finding).values(candidateRow(id, certificate))
      await tx.insert(findingFingerprint).values({ fingerprint: certificate.fingerprint, findingId: id })
      await tx.insert(event).values({
        type: 'finding.candidate',
        actor: `system:${certificate.detector}`,
        subject: id,
        payload: { type: findingType },
      })
      ids.set(certificate.fingerprint, id)
    }
    return [...ids.values()]
  })
}

/**
 * Réécrit la phrase de tous les constats du comparateur pour cette correspondance quand sa
 * rédaction change, à partir des preuves conservées dans leur propre certificat : mesures, statut
 * et verdict restent ceux de la base. Les lignes sont verrouillées dans l’ordre des identifiants
 * (même ordre que `qualifyFindings`) et seule la clé `claim` du certificat est réécrite.
 */
export async function refreshClaims(db: Pick<Db, 'select' | 'update'>, mapping: Mapping) {
  const rows = await db
    .select({ id: finding.id, claim: finding.claim, certificate: finding.certificate })
    .from(finding)
    .where(
      and(
        inArray(finding.detector, [detector, dgfipDetector]),
        sql`${finding.certificate}->>'mapping' = ${mapping.id}`,
      ),
    )
    .orderBy(asc(finding.id))
    .for('update')
  const updated: string[] = []
  const mappingSha256 = hashOf(mapping)
  for (const row of rows) {
    const stored = row.certificate as unknown as Certificate
    // La phrase lit période, étapes et unités dans la correspondance : seule celle qui a produit
    // le certificat peut la réécrire. Un constat d’une autre version reste tel quel.
    if (stored.pinned?.mapping_sha256 !== mappingSha256) continue
    let claim: string
    try {
      claim = describeCandidate(mapping, stored)
    } catch {
      continue
    }
    if (claim === row.claim && stored.claim === claim) continue
    await db
      .update(finding)
      .set({
        claim,
        certificate: sql`jsonb_set(${finding.certificate}, '{claim}', to_jsonb(${claim}::text))`,
        updatedAt: new Date(),
      })
      .where(eq(finding.id, row.id))
    updated.push(row.id)
  }
  return updated
}
