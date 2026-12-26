/** Rejeu d'une vraie lignée LEGI dans la base jetable de CI, sans écriture en production. */
import { expect, test } from 'bun:test'
import { normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import {
  createSql,
  type Db,
  finding,
  legalArticle,
  legalLink,
  legalText,
  legiState,
  schema,
} from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import fixture from '../fixtures/renvoi-r742.json'
import { loadContext } from './context.ts'
import { detector, prepare } from './detectors/renvoi-temporel.ts'
import { TEXT_A } from './fixtures.ts'
import { replayFinding } from './replay.ts'
import { runSweep } from './run.ts'
import { detectorId } from './types.ts'

const reachable = await testDatabaseReachable()
test.skipIf(!reachable)(
  'balayage historique sélectif, candidat et rejeu réel sur Postgres ; snapshot périmé refusé',
  async () => {
    const client = createSql(TEST_DATABASE_URL, { max: 1 })
    const db = drizzle(client, { schema })
    try {
      await db.transaction(async (tx) => {
        await tx.setTransaction({ isolationLevel: 'repeatable read' })
        const t = tx as unknown as Db
        await tx.insert(legalText).values({ id: TEXT_A, title: 'Code de la sécurité sociale' })
        await tx.insert(legiState).values({
          textId: TEXT_A,
          archive: 'fixture-dila-test.tar.gz',
          archiveSha256: 'a'.repeat(64),
          asOf: '2026-12-25',
        })
        await tx.insert(legalArticle).values(
          fixture.rows.map((row) => ({
            id: row.id,
            textId: row.textId,
            num: row.num,
            etat: row.etat,
            dateDebut: row.dateDebut,
            dateFin: row.dateFin,
            versionIds: row.versionIds,
            textSha256: row.textSha256,
            contentText: row.contentText,
            contentHtml: row.contentHtml,
            notaHtml: row.notaHtml,
            type: 'AUTONOME',
          })),
        )
        await tx
          .insert(legalLink)
          .values(
            fixture.rows.flatMap((row) => [
              ...row.citations,
              ...row.provenance.map((p) => ({ ...p, articleId: row.id })),
            ]),
          )
        // Cent anciennes versions non citées : elles existent dans la base, mais leur contenu
        // ne doit pas être chargé par ce détecteur.
        const unrelated = Array.from({ length: 100 }, (_, i) => {
          const key = String(i).padStart(3, '0')
          const oldId = 'LEGIARTI999900000' + key
          const currentId = 'LEGIARTI999901000' + key
          const text = 'Disposition fictive.'
          return [oldId, currentId].map((id, version) => ({
            id,
            textId: TEXT_A,
            num: 'R9999-' + (i + 1),
            etat: version ? 'VIGUEUR' : 'MODIFIE',
            dateDebut: version ? '2020-01-01' : '2000-01-01',
            dateFin: version ? '2999-01-01' : '2020-01-01',
            versionIds: [oldId, currentId],
            contentText: text,
            contentHtml: '<p>' + text + '</p>',
            textSha256: sha256Hex(text),
          }))
        }).flat()
        await tx.insert(legalArticle).values(unrelated)
        const ctx = await loadContext(t)
        const ready = await prepare(ctx)
        expect(ready.texts.size).toBe(5)
        expect(ready.plan.plans.length).toBe(1)
        const summary = await runSweep(t, { codes: ['CSS'], detectors: [detector.name] })
        expect(
          summary.outcomes.map((o) => ({
            new: o.new,
            candidates: o.candidates,
            stats: o.stats.histoires_chargees,
          })),
        ).toEqual([{ new: 1, candidates: 1, stats: 5 }])
        const [stored] = await tx
          .select()
          .from(finding)
          .where(eq(finding.detector, detectorId(detector)))
        if (!stored) throw new Error('Candidat absent.')
        expect(stored.status).toBe('candidate')
        const proof = stored.certificate.proof as {
          target: { provenance: { targetTextNum: string | null }[] }
        }
        expect(proof.target.provenance.some((p) => p.targetTextNum === '2018-1255')).toBe(true)
        const replay = await replayFinding(t, stored.id)
        expect(replay.verdict).toBe('identique')
        expect(replay.legiState.same).toBe(true)
        const second = await runSweep(t, { codes: ['CSS'], detectors: [detector.name] })
        expect(second.outcomes[0]?.alreadyKnown).toBe(1)
        expect(second.outcomes[0]?.new).toBe(0)
        // HTML seule : deux alinéas fusionnés gardent les mêmes mots et la même empreinte LEGI.
        const source = fixture.rows.find((row) => row.id === 'LEGIARTI000006752540')!
        const added = '<p>Une autre disposition.</p>'
        const splitHtml = added + source.contentHtml
        const splitText = normalizeLegalText(splitHtml)
        await tx
          .update(legalArticle)
          .set({
            contentHtml: splitHtml,
            contentText: splitText,
            textSha256: sha256Hex(splitText),
          })
          .where(eq(legalArticle.id, source.id))
        const splitCtx = await loadContext(t)
        expect((await prepare(splitCtx)).plan.plans).toHaveLength(1)
        const joinedHtml = '<p>Une autre disposition. ' + source.contentText + '</p>'
        expect(normalizeLegalText(joinedHtml)).toBe(splitText)
        await tx.update(legalArticle).set({ contentHtml: joinedHtml }).where(eq(legalArticle.id, source.id))
        await expect(prepare(splitCtx)).rejects.toThrow('alinéas de la source modifiés')
        await tx
          .update(legalArticle)
          .set({
            contentHtml: source.contentHtml,
            contentText: source.contentText,
            textSha256: source.textSha256,
          })
          .where(eq(legalArticle.id, source.id))
        // Mutation du contenu/état après le contexte : ne pas mêler les deux snapshots.
        await tx
          .update(legalArticle)
          .set({ dateFin: '2010-12-31' })
          .where(eq(legalArticle.id, 'LEGIARTI000006752526'))
        await expect(prepare(ctx)).rejects.toThrow('version LEGI modifiée')
        await tx
          .update(legiState)
          .set({ archive: 'fixture-dila-nouveau.tar.gz' })
          .where(eq(legiState.textId, TEXT_A))
        await expect(prepare(ctx)).rejects.toThrow('état LEGI modifié')
        tx.rollback()
      })
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('Rollback'))) throw error
    } finally {
      await client.end()
    }
  },
  30000,
)
