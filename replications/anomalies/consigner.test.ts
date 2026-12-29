import { describe, expect, test } from 'bun:test'
import { createSql } from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import {
  AGENT,
  buildReproduction,
  CHECKER,
  type CommitCheck,
  dilaNormalizeText,
  type FindingRow,
  findCitizenTextIssues,
  isDashOnlyTextMatch,
  loadDossiers,
  planConsignation,
  type ReplayResult,
  runConsignation,
  SOURCE,
  validateReplayResults,
  verifyMatch,
} from './consigner.ts'

const hasTestDb = await testDatabaseReachable()

function withSearchPath(rawUrl: string, schema: string): string {
  const u = new URL(rawUrl)
  u.searchParams.set('options', `-c search_path=${schema}`)
  return u.toString()
}

describe('consigner', () => {
  const dossiers = loadDossiers()
  const byId = new Map(dossiers.map((d) => [d.id, d]))

  test('charge les 21 dossiers valides et applique les verdicts attendus (F-2026-2404 indéterminé)', () => {
    expect(dossiers).toHaveLength(21)
    const d2404 = byId.get('F-2026-2404')
    const d1494 = byId.get('F-2026-1494')
    expect(d2404).toBeDefined()
    expect(d1494).toBeDefined()
    if (!d2404 || !d1494) return

    const r2404 = buildReproduction(d2404, '2026-12-29T03:00:00Z', 'a'.repeat(40))
    expect(r2404.source).toBe(SOURCE)
    expect(r2404.checker).toBe(CHECKER)
    expect(r2404.agent).toBe(AGENT)
    expect(r2404.verdict).toBe('indéterminé')
    expect(r2404.reason).toContain('chaîne de paie')
    expect(r2404.dossier).toBe('replications/anomalies/F-2026-2404/dossier.yaml')
    expect(r2404.effet).toBe(d2404.ce_que_cela_change_concretement)
    expect(r2404.portee).toBe(d2404.distinction_juridique)

    const r1494 = buildReproduction(d1494, '2026-12-29T03:00:00Z', 'a'.repeat(40))
    expect(r1494.verdict).toBe('confirmé')
    expect(r1494.effet).toBe(
      "Le recours reste possible. Mais la loi renvoie à un point 3 qui n'existe plus depuis le 1er janvier 2020 : la règle se trouve maintenant au point 2.",
    )
    expect(Object.keys(r1494).sort()).toEqual(
      [
        'agent',
        'checked_at',
        'checker',
        'commit',
        'dossier',
        'effet',
        'limites',
        'objections',
        'portee',
        'reason',
        'reference_date',
        'replay',
        'source',
        'verdict',
      ].sort(),
    )
  })

  test('refuse toute divergence claim / article / text_sha256 et ne touche pas aux lignes déjà annotées', () => {
    const d1494 = byId.get('F-2026-1494')
    if (!d1494) throw new Error('F-2026-1494 absent')
    const src = d1494.sources_officielles[0]
    if (!src) throw new Error('source absente')
    const goodRow: FindingRow = {
      id: d1494.id,
      status: 'candidate',
      detector: d1494.detecteur,
      claim: d1494.claim_publie,
      certificate: {
        proof: { source: { id: src.legiarti, text_sha256: src.text_sha256, etat: src.etat } },
      },
    }
    expect(verifyMatch(goodRow, d1494)).toEqual([])
    expect(verifyMatch({ ...goodRow, claim: 'Autre texte' }, d1494)).toHaveLength(1)
    expect(
      verifyMatch(
        {
          ...goodRow,
          certificate: { proof: { source: { id: src.legiarti, text_sha256: '0'.repeat(64) } } },
        },
        d1494,
      ),
    ).toHaveLength(1)
    expect(
      verifyMatch({ ...goodRow, certificate: { proof: { source: { id: 'LEGIARTI999999999999' } } } }, d1494),
    ).toHaveLength(1)

    const { entries } = planConsignation(
      [{ ...goodRow, certificate: { ...goodRow.certificate, independent_reproduction: { old: true } } }],
      [d1494],
      '2026-12-29T03:00:00Z',
      'a'.repeat(40),
    )
    expect(entries[0]?.action).toBe('skip_already_done')
  })

  test('tolère uniquement la normalisation des tirets Unicode expliquée par content_html', () => {
    const html = '<p>I. ― Texte d’essai.</p>'
    const dila = dilaNormalizeText(html)
    const dbText = dila.replaceAll('―', '-')
    const dilaSha = new Bun.CryptoHasher('sha256').update(dila).digest('hex')
    const dbSha = new Bun.CryptoHasher('sha256').update(dbText).digest('hex')
    expect(
      isDashOnlyTextMatch(dbSha, dilaSha, { id: 'LEGIARTI1', content_html: html, content_text: dbText }),
    ).toBe(true)
    expect(
      isDashOnlyTextMatch(dbSha, dilaSha, {
        id: 'LEGIARTI1',
        content_html: '<p>I. - Texte d’essai.</p>',
        content_text: dbText,
      }),
    ).toBe(false)
    expect(
      isDashOnlyTextMatch(dbSha, dilaSha, {
        id: 'LEGIARTI1',
        content_html: html,
        content_text: 'I. - Texte modifié.',
      }),
    ).toBe(false)
  })

  test('refuse les termes techniques dans les champs publics (21 dossiers propres)', () => {
    for (const d of dossiers) {
      const rep = buildReproduction(d, '2026-12-29T03:00:00Z', 'a'.repeat(40))
      expect(findCitizenTextIssues(rep)).toEqual([])
    }
    const d1494 = byId.get('F-2026-1494')
    if (!d1494) throw new Error('F-2026-1494 absent')
    const base = buildReproduction(d1494, '2026-12-29T03:00:00Z', 'a'.repeat(40))
    for (const bad of [
      'affiché VIGUEUR',
      'fichier article.xml',
      'mention NOTA',
      'balise <VERSIONS>',
      'dernier incrément',
      'non_retenue (test)',
      'selection.ts',
      'renvoi-subdivision@1.0.9',
      'le 2020-01-01',
      'code CSS',
    ]) {
      expect(findCitizenTextIssues({ ...base, effet: bad }).length).toBeGreaterThan(0)
    }
  })

  test('refuse tout écart ou échec du rejeu verifier_tous.py avant de planifier', async () => {
    const okReplay: ReplayResult[] = dossiers.map((d) => ({
      id: d.id,
      ok: true,
      conclusion: d.conclusion,
      errors: [],
    }))
    expect(validateReplayResults(dossiers, okReplay).size).toBe(21)

    const diverging = okReplay.map((r) => (r.id === 'F-2026-1494' ? { ...r, conclusion: 'réfuté' } : r))
    expect(() => validateReplayResults(dossiers, diverging)).toThrow('conclusion divergente')

    const failed = okReplay.map((r) =>
      r.id === 'F-2026-1494' ? { ...r, ok: false, errors: ['empreinte modifiée'] } : r,
    )
    expect(() => validateReplayResults(dossiers, failed)).toThrow('rejeu en échec')

    const missing = okReplay.slice(1)
    expect(() => validateReplayResults(dossiers, missing)).toThrow('absent du rejeu')

    await expect(
      runConsignation({
        apply: false,
        replayRunner: () => diverging,
        commitInspector: () => ({ commit: 'b'.repeat(40), clean: true, onMain: true, errors: [] }),
      }),
    ).rejects.toThrow('conclusion divergente')
  })

  test('refuse --apply si l’arbre Git est sale ou si le commit n’est pas un ancêtre d’origin/main', async () => {
    const okReplay = () => dossiers.map((d) => ({ id: d.id, ok: true, conclusion: d.conclusion, errors: [] }))
    const dirty: CommitCheck = {
      commit: 'b'.repeat(40),
      clean: false,
      onMain: true,
      errors: ['Arbre Git non propre'],
    }
    await expect(
      runConsignation({ apply: true, replayRunner: okReplay, commitInspector: () => dirty }),
    ).rejects.toThrow('Arbre Git non propre')

    const offMain: CommitCheck = {
      commit: 'b'.repeat(40),
      clean: true,
      onMain: false,
      errors: ["Le commit n'est pas un ancêtre d'origin/main."],
    }
    await expect(
      runConsignation({ apply: true, replayRunner: okReplay, commitInspector: () => offMain }),
    ).rejects.toThrow("ancêtre d'origin/main")
  })

  test.skipIf(!hasTestDb)(
    'exécution --apply idempotente sur schéma PostgreSQL temporaire (supprimé ensuite)',
    async () => {
      const okReplay = () =>
        dossiers.map((d) => ({ id: d.id, ok: true, conclusion: d.conclusion, errors: [] }))
      const cleanMain = (): CommitCheck => ({
        commit: 'b'.repeat(40),
        clean: true,
        onMain: true,
        errors: [],
      })
      const schema = `consigner_test_${process.pid}`
      const adminSql = createSql(TEST_DATABASE_URL, { max: 1 })
      const scopedUrl = withSearchPath(TEST_DATABASE_URL, schema)
      try {
        await adminSql.unsafe(`drop schema if exists ${schema} cascade`)
        await adminSql.unsafe(`create schema ${schema}`)
        const sql = createSql(scopedUrl, { max: 2 })
        try {
          await sql.unsafe(`
            create table finding (
              id text primary key,
              status text not null,
              detector text not null,
              claim text not null,
              certificate jsonb not null
            );
            create table legal_article (
              id text primary key,
              content_html text not null,
              content_text text not null
            );
            create table event (
              id bigserial primary key,
              ts timestamptz not null default now(),
              type text not null,
              actor text not null,
              subject text,
              payload jsonb not null default '{}'::jsonb
            );
          `)
          // Insérer les 21 constats fidèles aux dossiers (dont F-2026-1494 et F-2026-2404).
          for (const d of dossiers) {
            const s0 = d.sources_officielles[0]
            if (!s0) throw new Error(`${d.id} sans source`)
            await sql`
              insert into finding (id, status, detector, claim, certificate)
              values (
                ${d.id},
                'candidate',
                ${d.detecteur},
                ${d.claim_publie},
                ${sql.json({
                  proof: { source: { id: s0.legiarti, text_sha256: s0.text_sha256, etat: s0.etat } },
                })}::jsonb
              )`
          }
          // 1er --apply : 20 confirmés (-> reproduced), 1 indéterminé (F-2026-2404 reste candidate).
          const first = await runConsignation({
            apply: true,
            databaseUrl: scopedUrl,
            commit: 'b'.repeat(40),
            replayRunner: okReplay,
            commitInspector: cleanMain,
          })
          expect(first.totals).toEqual({ confirmé: 20, infirmé: 0, indéterminé: 1 })
          const r1494 =
            await sql`select status, certificate->'independent_reproduction'->>'verdict' as v from finding where id = 'F-2026-1494'`
          expect(r1494[0]).toEqual({ status: 'reproduced', v: 'confirmé' })
          const r2404 =
            await sql`select status, certificate->'independent_reproduction'->>'verdict' as v from finding where id = 'F-2026-2404'`
          expect(r2404[0]).toEqual({ status: 'candidate', v: 'indéterminé' })
          const evs = await sql`select type, payload from event where type = 'reproduction.finished'`
          expect(evs).toHaveLength(1)
          const repEvs = await sql`select subject from event where type = 'finding.reproduced'`
          expect(repEvs).toHaveLength(20)

          // 2e --apply : strictement idempotent (aucune écriture ni second événement).
          const second = await runConsignation({
            apply: true,
            databaseUrl: scopedUrl,
            commit: 'b'.repeat(40),
            replayRunner: okReplay,
            commitInspector: cleanMain,
          })
          expect(second.counts).toEqual({
            reproduced: 0,
            annotated_only: 0,
            skipped_already_done: 21,
            skipped_status: 0,
          })
          const evs2 = await sql`select id from event where type = 'reproduction.finished'`
          expect(evs2).toHaveLength(1)
        } finally {
          await sql.end({ timeout: 5 })
        }
      } finally {
        await adminSql.unsafe(`drop schema if exists ${schema} cascade`)
        await adminSql.end({ timeout: 5 })
      }
    },
  )
})
