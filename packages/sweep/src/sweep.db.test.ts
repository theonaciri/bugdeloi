/**
 * Intégration : balayage complet sur `bugdeloi_test`, dans une transaction annulée.
 * Vérifie l'idempotence (même empreinte → pas de doublon), le rejeu, l'événement public sans nombre
 * de candidats et l'absence d'écriture dans `replication_run`. Sauté si la base est injoignable.
 */
import { describe, expect, test } from 'bun:test'
import { normalizeLegalText } from '@bugdeloi/core/legi'
import {
  createSql,
  type Db,
  event,
  finding,
  findingFingerprint,
  legalArticle,
  legalLink,
  legalText,
  legiState,
  replicationRun,
  schema,
  sweepRun,
} from '@bugdeloi/db'
import { eq, like, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { legalUnit } from './certificate.ts'
import { loadContext } from './context.ts'
import { listFindings } from './list.ts'
import { replayFinding } from './replay.ts'
import { runSweep } from './run.ts'

const TEST_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://ubuntu@localhost:5432/bugdeloi_test?host=/var/run/postgresql'
const TEXT_ID = 'LEGITEXT999999999998'
const AS_OF = '2026-11-25'

async function reachable(): Promise<boolean> {
  const probe = createSql(TEST_URL, { max: 1, connect_timeout: 2 })
  try {
    await probe`select 1`
    return true
  } catch {
    return false
  } finally {
    await probe.end()
  }
}

const html =
  "<p>Pour l'application de l'article L. 200-1 du présent code, le montant (hors taxes est fixé.</p>"

describe('sweep sur bugdeloi_test', async () => {
  const ok = await reachable()
  test.skipIf(!ok)('run → findings dédoublonnés, rejeu identique, événement sans compteur', async () => {
    const client = createSql(TEST_URL, { max: 1 })
    const db = drizzle(client, { schema })
    try {
      await db.transaction(
        async (tx) => {
          const t = tx as unknown as Db
          await tx.insert(legalText).values({ id: TEXT_ID, title: 'Texte de test (fictif)' })
          await tx
            .insert(legiState)
            .values({ textId: TEXT_ID, archive: 'test.tar.gz', archiveSha256: 'b'.repeat(64), asOf: AS_OF })
          const row = (id: string, num: string, etat: string, debut: string, fin: string | null, h = '') => ({
            id,
            textId: TEXT_ID,
            num,
            articleKey: `${TEXT_ID}:${num}`,
            etat,
            dateDebut: debut,
            dateFin: fin,
            contentHtml: h,
            contentText: normalizeLegalText(h),
            textSha256: `sha-${id}`,
            versionIds: [id],
          })
          await tx
            .insert(legalArticle)
            .values([
              row('LEGIARTI999999999801', 'L100-1', 'VIGUEUR', '2020-01-01', '2999-01-01', html),
              row('LEGIARTI999999999802', 'L200-1', 'ABROGE', '2000-01-01', '2018-01-01'),
            ])
          await tx.insert(legalLink).values({
            articleId: 'LEGIARTI999999999801',
            typeLien: 'CITATION',
            sens: 'source',
            targetId: 'LEGIARTI999999999802',
            targetCid: TEXT_ID,
            targetNum: 'L200-1',
            targetNature: 'CODE',
            label: 'Code de test - art. L200-1',
          })
          const before = (await tx.select().from(replicationRun)).length

          const first = await runSweep(t, { codes: [TEXT_ID] })
          const created = first.outcomes.reduce((n, o) => n + o.new, 0)
          expect(created).toBe(3) // 1 lien + 1 citation textuelle + 1 parenthèse
          const rows = await tx.select().from(finding).where(like(finding.id, 'F-%'))
          const mine = rows.filter((r) =>
            r.legalUnits.includes(legalUnit({ id: 'LEGIARTI999999999801', dateDebut: '2020-01-01' })),
          )
          expect(
            mine.map((r) => `${r.type}/${(r.certificate as { subtype: string }).subtype}`).sort(),
          ).toEqual(['REF_MORTE/abrogé', 'REF_MORTE/abrogé', 'SYNTAXE/parenthese_non_fermee'])
          expect(mine.every((r) => r.status === 'candidate')).toBe(true)

          // idempotence : même base, mêmes empreintes, aucun doublon
          const second = await runSweep(t, { codes: [TEXT_ID] })
          expect(second.outcomes.reduce((n, o) => n + o.new, 0)).toBe(0)
          expect(second.outcomes.reduce((n, o) => n + o.alreadyKnown, 0)).toBe(created)

          // rejeu : preuve identique recalculée depuis la base
          const target = mine.find((r) => r.detector.startsWith('ref-morte-liens'))
          expect(target).toBeDefined()
          const same = await replayFinding(t, (target as { id: string }).id)
          expect(same.verdict).toBe('identique')
          expect(same.legiState.same).toBe(true)

          // la base change (l'article cité a une autre date de fin) → le rejeu le dit
          await tx
            .update(legalArticle)
            .set({ dateFin: '2019-01-01' })
            .where(eq(legalArticle.id, 'LEGIARTI999999999802'))
          const changed = await replayFinding(t, (target as { id: string }).id)
          expect(changed.verdict).toBe('différente')
          expect(changed.differences.length).toBeGreaterThan(0)
          // chaque chemin modifié porte la valeur stockée et la valeur recalculée
          expect(changed.changes.map((c) => c.path)).toEqual(changed.differences)
          expect(changed.changes.some((c) => c.recomputed === '2019-01-01')).toBe(true)
          // la preuve recalculée complète accompagne une preuve différente
          expect(JSON.stringify(changed.recomputedProof)).toContain('2019-01-01')
          expect(same.recomputedProof).toBeNull()

          // liste
          const listed = await listFindings(t, { type: 'SYNTAXE' })
          expect(listed.some((l) => l.subtype === 'parenthese_non_fermee')).toBe(true)

          // événement public : ni nombre de candidats ni identifiant de finding
          const [ev] = await tx
            .select()
            .from(event)
            .where(eq(event.subject, String(second.runId)))
          expect(ev?.type).toBe('sweep.finished')
          expect(JSON.stringify(ev?.payload)).not.toMatch(/candidat|F-20|findings?"/)
          expect(Object.keys(ev?.payload ?? {}).sort()).toEqual([
            'articlesChecked',
            'asOf',
            'codes',
            'detectors',
            'runId',
            'summary',
          ])

          // un balayage ne pollue pas replication_run
          expect((await tx.select().from(replicationRun)).length).toBe(before)
          const [run] = await tx
            .select()
            .from(sweepRun)
            .where(eq(sweepRun.id, first.runId as number))
          expect(run?.status).toBe('success')
          expect(run?.articlesChecked).toEqual({ [TEXT_ID]: 1 })
          const surviving = mine.find((r) => r.detector.startsWith('ref-morte-liens'))
          if (!surviving) throw new Error('Finding de test absent.')
          const previous = 'ref-morte-liens@1.0.0'
          const current = 'ref-morte-liens@1.1.0'
          await tx.update(finding).set({ detector: previous }).where(eq(finding.id, surviving.id))
          const ghosts = ['candidate', 'reproduced', 'qualified', 'published', 'rejected'].map((status) => ({
            id: `sweep-test-${status}`,
            status,
            type: surviving.type,
            claim: surviving.claim,
            detector: previous,
            certificate: {
              source_id: surviving.certificate.source_id,
              independent_reproduction: { result: 'test' },
            },
          }))
          await tx.insert(finding).values(ghosts)
          await tx
            .insert(findingFingerprint)
            .values(ghosts.map(({ id }) => ({ findingId: id, fingerprint: id })))

          const upgraded = () => runSweep(t, { codes: [TEXT_ID], detectors: ['ref-morte-liens'] })
          const snapshots = () =>
            tx.select().from(finding).where(like(finding.id, 'sweep-test-%')).orderBy(finding.id)
          const beforeUpgrade = await snapshots()
          await expect(upgraded()).rejects.toThrow(
            'sweep-test-published (published), sweep-test-qualified (qualified).',
          )
          expect(await snapshots()).toEqual(beforeUpgrade)
          const [failed] = await tx
            .select()
            .from(sweepRun)
            .where(eq(sweepRun.status, 'failed'))
            .orderBy(sweepRun.id)
          expect(failed?.error).toContain('Balayage bloqué')
          for (const status of ['qualified', 'published']) {
            // Place les cas protégés dans la version courante pour tester le retrait des deux autres.
            await tx
              .update(finding)
              .set({ detector: current })
              .where(eq(finding.id, `sweep-test-${status}`))
          }

          expect((await upgraded()).outcomes[0]?.new).toBe(0)
          const [retained] = await tx.select().from(finding).where(eq(finding.id, surviving.id))
          expect(retained?.detector).toBe(current)
          expect(retained?.certificate).toEqual(surviving.certificate)
          const afterUpgrade = await snapshots()
          // Le finding rejeté que la nouvelle version ne reproduit pas reste tel quel, sans bloquer.
          expect(afterUpgrade.find(({ id }) => id === 'sweep-test-rejected')).toMatchObject({
            status: 'rejected',
            detector: previous,
          })
          for (const row of afterUpgrade.filter(({ id }) => /candidate|reproduced/.test(id))) {
            expect(row.status).toBe('withdrawn')
            expect(row.detector).toBe(previous)
            expect(row.certificate).toMatchObject({
              independent_reproduction: { result: 'test' },
              withdrawal: {
                reason: 'detector_fix',
                by: current,
                at: expect.any(String),
                note: expect.any(String),
              },
            })
          }
          await upgraded()
          expect(await snapshots()).toEqual(afterUpgrade)

          // Même version, texte changé : un constat actif que le balayage ne produit plus est retiré
          // (`source_change`) ; un constat protégé reste tel quel, sans bloquer le balayage.
          const stale = ['candidate', 'published'].map((status) => ({
            id: `sweep-test-same-${status}`,
            status,
            type: surviving.type,
            claim: surviving.claim,
            detector: current,
            certificate: { source_id: surviving.certificate.source_id },
          }))
          await tx.insert(finding).values(stale)
          await tx
            .insert(findingFingerprint)
            .values(stale.map(({ id }) => ({ findingId: id, fingerprint: id })))
          await upgraded()
          const [gone] = await tx.select().from(finding).where(eq(finding.id, 'sweep-test-same-candidate'))
          expect(gone?.status).toBe('withdrawn')
          expect(gone?.detector).toBe(current)
          expect(gone?.certificate).toMatchObject({
            withdrawal: { reason: 'source_change', by: current, note: expect.stringContaining(AS_OF) },
          })
          const [kept] = await tx.select().from(finding).where(eq(finding.id, 'sweep-test-same-published'))
          expect(kept?.status).toBe('published')
          const [stillThere] = await tx.select().from(finding).where(eq(finding.id, surviving.id))
          expect(stillThere?.status).toBe(surviving.status)

          // Réapparition : le constat retiré parce que le texte avait changé est de nouveau produit (même
          // empreinte). C'est une nouvelle détection : nouvel identifiant, nouveau certificat ; l'ancien reste
          // retiré et les deux sont reliés.
          const survivingFp = await tx
            .select({ fp: findingFingerprint.fingerprint })
            .from(findingFingerprint)
            .where(eq(findingFingerprint.findingId, surviving.id))
          await tx.delete(findingFingerprint).where(eq(findingFingerprint.findingId, surviving.id))
          await tx
            .update(findingFingerprint)
            .set({ fingerprint: survivingFp[0]?.fp as string })
            .where(eq(findingFingerprint.findingId, 'sweep-test-same-candidate'))
          await tx.delete(finding).where(eq(finding.id, surviving.id))
          const successorOf = async (id: string) => {
            const [old] = await tx.select().from(finding).where(eq(finding.id, id))
            const next = (old?.certificate as { superseded_by?: string } | undefined)?.superseded_by
            const [row] = next ? await tx.select().from(finding).where(eq(finding.id, next)) : []
            return { old, row }
          }
          expect((await upgraded()).outcomes[0]?.new).toBe(1)
          const reborn = await successorOf('sweep-test-same-candidate')
          expect(reborn.old?.status).toBe('withdrawn')
          expect(reborn.old?.certificate).toMatchObject({ withdrawal: { reason: 'source_change' } })
          expect(reborn.row?.status).toBe('candidate')
          expect(reborn.row?.id).not.toBe('sweep-test-same-candidate')
          expect(reborn.row?.certificate).toMatchObject({ supersedes: 'sweep-test-same-candidate' })
          expect(reborn.row?.certificate).not.toHaveProperty('withdrawal')
          // (la base de test date désormais la fin de l'article cité au 2019-01-01, plus haut dans ce test)
          expect(reborn.row?.claim).toContain('fin le 2019-01-01')

          // Même règle pour un retrait `detector_fix`, sauf s'il a été écrit par une version plus récente : un
          // balayage plus ancien ne l'annule pas.
          const successorId = reborn.row?.id as string
          await tx.delete(findingFingerprint).where(eq(findingFingerprint.findingId, 'sweep-test-reproduced'))
          await tx
            .update(findingFingerprint)
            .set({ findingId: 'sweep-test-reproduced' })
            .where(eq(findingFingerprint.findingId, successorId))
          await tx.delete(finding).where(eq(finding.id, successorId))
          const [reproducedRow] = await tx
            .select()
            .from(finding)
            .where(eq(finding.id, 'sweep-test-reproduced'))
          const original = reproducedRow?.certificate as Record<string, unknown>
          await tx
            .update(finding)
            .set({
              certificate: {
                ...original,
                withdrawal: { reason: 'detector_fix', by: 'ref-morte-liens@9.0.0' },
              },
            })
            .where(eq(finding.id, 'sweep-test-reproduced'))
          expect((await upgraded()).outcomes[0]?.new).toBe(0)
          expect((await successorOf('sweep-test-reproduced')).row).toBeUndefined()
          await tx
            .update(finding)
            .set({ certificate: original })
            .where(eq(finding.id, 'sweep-test-reproduced'))
          expect((await upgraded()).outcomes[0]?.new).toBe(1)
          const refixed = await successorOf('sweep-test-reproduced')
          // La reproduction indépendante portait sur l'ancienne détection : elle reste sur l'ancien constat.
          expect(refixed.old?.status).toBe('withdrawn')
          expect(refixed.old?.certificate).toMatchObject({ independent_reproduction: { result: 'test' } })
          expect(refixed.row?.status).toBe('candidate')
          expect(refixed.row?.detector).toBe(current)
          expect(refixed.row?.certificate).not.toHaveProperty('independent_reproduction')
          expect(refixed.row?.certificate).toMatchObject({ supersedes: 'sweep-test-reproduced' })

          // Une ingestion entre le chargement du contexte et l'écriture : le balayage échoue sans rien écrire.
          const beforeRace = await snapshots()
          // Une reprojection peut réécrire la ligne sans changer la date ni le lot (classement en annexe) :
          // la version de ligne suffit à la repérer.
          // La réécriture a lieu dans une sous-transaction, qui reçoit son propre identifiant : `xmin` change,
          // comme lors d'une ingestion commitée par une autre connexion.
          const loaded = await loadContext(t)
          const rowVersion = async () =>
            (
              await tx
                .select({ v: sql<string>`${legiState}.xmin::text` })
                .from(legiState)
                .where(eq(legiState.textId, TEXT_ID))
            )[0]?.v
          const versionBefore = await rowVersion()
          expect(loaded.codes.find((c) => c.textId === TEXT_ID)?.rowVersion).toBe(versionBefore)
          await tx.transaction(async (sp) => {
            const [state] = await sp.select().from(legiState).where(eq(legiState.textId, TEXT_ID))
            await sp
              .update(legiState)
              .set({ asOf: state?.asOf as string })
              .where(eq(legiState.textId, TEXT_ID))
          })
          expect(await rowVersion()).not.toBe(versionBefore)
          await expect(
            runSweep(t, { codes: [TEXT_ID], detectors: ['ref-morte-liens'], context: loaded }),
          ).rejects.toThrow('Projection LEGI modifiée')
          expect(await snapshots()).toEqual(beforeRace)

          tx.rollback()
        },
        { isolationLevel: 'repeatable read' },
      )
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('Rollback'))) throw error
    } finally {
      await client.end()
    }
  })
})
