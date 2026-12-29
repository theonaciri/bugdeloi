import { describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSql } from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import {
  AGENT,
  type ArticleTextRow,
  buildReproduction,
  CHECKER,
  type CommitCheck,
  type Dossier,
  dilaNormalizeText,
  type FindingRow,
  findCitizenTextIssues,
  hashOf,
  inspectGitCommit,
  isDashOnlyTextMatch,
  loadDossiers,
  PROOF_REQUIREMENTS,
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

function loadRealRows(): Map<string, FindingRow> {
  const lines = readFileSync(join(import.meta.dir, 'consigner.fixture.jsonl'), 'utf8')
    .trim()
    .split('\n')
  const map = new Map<string, FindingRow>()
  for (const line of lines) {
    const row = JSON.parse(line) as FindingRow
    map.set(row.id, row)
  }
  return map
}

function refFromSource(s: Dossier['sources_officielles'][number]) {
  return {
    id: s.legiarti,
    code: s.code,
    num: s.num,
    etat: s.etat,
    date_debut: s.date_debut,
    date_fin: s.date_fin,
    text_sha256: s.text_sha256,
  }
}

/** Construit un certificat complet et cohérent (avec `proof_sha256` réel) pour les tests DB. */
function buildCompleteFindingRow(d: Dossier): FindingRow {
  const req = PROOF_REQUIREMENTS[d.verification]
  if (!req) throw new Error(`Famille inconnue : ${d.verification}`)
  const srcs = d.sources_officielles
  const proof: Record<string, unknown> = {}
  const roleIdx: Record<string, number> = {
    source: 0,
    target: Math.min(1, srcs.length - 1),
    target_last: Math.min(1, srcs.length - 1),
    projected_target: srcs.length - 1,
    target_initial: Math.min(1, srcs.length - 1),
  }
  for (const role of req.requiredRoles) {
    const s = srcs[roleIdx[role] ?? 0]
    if (!s) throw new Error(`${d.id} sans source pour ${role}`)
    proof[role] = refFromSource(s)
  }
  if (req.requireProjectionDate) proof.projection_date = d.dates_effet.projection ?? '2026-12-28'
  if (req.requireLineageId) proof.target_lineage_id = 'LEGIARTI000006741280'
  if (req.requireVersions) proof.versions = srcs.map(refFromSource)
  return {
    id: d.id,
    type: d.type,
    status: 'candidate',
    detector: req.expectedDetector,
    claim: d.claim_publie,
    certificate: { proof, proof_sha256: hashOf(proof) },
  }
}

describe('consigner', () => {
  const dossiers = loadDossiers()
  const byId = new Map(dossiers.map((d) => [d.id, d]))
  const realRows = loadRealRows()

  test('charge les 21 dossiers, respecte le contrat et vérifie les textes citoyens corrigés', () => {
    expect(dossiers).toHaveLength(21)
    const d1494 = byId.get('F-2026-1494')
    const d2404 = byId.get('F-2026-2404')
    const d4839 = byId.get('F-2026-4839')
    const d4850 = byId.get('F-2026-4850')
    if (!d1494 || !d2404 || !d4839 || !d4850) throw new Error('dossier manquant')

    const r2404 = buildReproduction(d2404, '2026-12-29T03:00:00Z', 'a'.repeat(40))
    expect(r2404.source).toBe(SOURCE)
    expect(r2404.checker).toBe(CHECKER)
    expect(r2404.agent).toBe(AGENT)
    expect(r2404.verdict).toBe('indéterminé')
    expect(r2404.reason).toContain('chaîne de paie')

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

    expect(d4839.ce_que_cela_change_concretement).toBe(
      "Aucun effet pratique identifié. L'article D. 161-3 fixe un délai pour une règle qui a disparu ; le numéro qu'il cite concerne aujourd'hui la preuve d'existence des retraités vivant à l'étranger.",
    )
    expect(d4850.objections_essayees.map((o) => o.resultat).join(' ')).toContain(
      'les deux versions ont chacune conservé leur texte et leur empreinte depuis le contrôle initial.',
    )

    for (const d of dossiers) {
      expect(findCitizenTextIssues(buildReproduction(d, '2026-12-29T03:00:00Z', 'a'.repeat(40)))).toEqual([])
    }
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
      expect(findCitizenTextIssues({ ...r1494, effet: bad }).length).toBeGreaterThan(0)
    }
  })

  test('liaison fermée sur les 5 vrais certificats complets et rejet des mutants exacts', () => {
    // 4 familles sans normalisation de tiret passent immédiatement avec les vrais certificats de la base.
    for (const id of ['F-2026-1191', 'F-2026-1494', 'F-2026-4838', 'F-2026-4850']) {
      const d = byId.get(id)
      const row = realRows.get(id)
      if (!d || !row) throw new Error(`fixture absente : ${id}`)
      expect(verifyMatch(row, d)).toEqual([])
    }

    // F-2026-2404 : refusé sans preuve de normalisation du tiret sur CGI 197, puis accepté si prouvé.
    const d2404 = byId.get('F-2026-2404')
    const r2404 = realRows.get('F-2026-2404')
    if (!d2404 || !r2404) throw new Error('fixture F-2026-2404 absente')
    expect(verifyMatch(r2404, d2404).some((e) => e.includes('LEGIARTI000053542636'))).toBe(true)

    // Mutant exact de Dot : détecteur étranger + proof vide -> refus.
    const d1494 = byId.get('F-2026-1494')
    const r1494 = realRows.get('F-2026-1494')
    if (!d1494 || !r1494) throw new Error('fixture F-2026-1494 absente')
    const mutantEmpty: FindingRow = {
      id: d1494.id,
      type: d1494.type,
      status: 'candidate',
      detector: 'unrelated@9',
      claim: d1494.claim_publie,
      certificate: { proof: {} },
    }
    expect(verifyMatch(mutantEmpty, d1494).length).toBeGreaterThanOrEqual(4)
    const planMut = planConsignation([mutantEmpty], [d1494], '2026-12-29T03:00:00Z', 'a'.repeat(40))
    expect(planMut.entries).toEqual([])
    expect(planMut.mismatchErrors.length).toBeGreaterThanOrEqual(4)

    // Mutant exact : proof.source.id seul sans hash ni cible ni dates.
    const sourceOnlyProof = { source: { id: d1494.sources_officielles[0]?.legiarti } }
    const mutantSourceOnly: FindingRow = {
      ...r1494,
      certificate: { proof: sourceOnlyProof, proof_sha256: hashOf(sourceOnlyProof) },
    }
    expect(verifyMatch(mutantSourceOnly, d1494).length).toBeGreaterThanOrEqual(3)

    // Mutant : proof_sha256 altéré.
    expect(
      verifyMatch({ ...r1494, certificate: { ...r1494.certificate, proof_sha256: '0'.repeat(64) } }, d1494),
    ).toContain('F-2026-1494 : certificate.proof_sha256 incohérent')

    // Mutant : type divergent.
    expect(
      verifyMatch({ ...r1494, type: 'REF_MORTE' }, d1494).some((e) => e.includes('type divergent')),
    ).toBe(true)

    // Mutant : rôle sans objet présent (target_last sur subdivision_absente).
    const origProof = r1494.certificate.proof as Record<string, unknown>
    const extraRoleProof = { ...origProof, target_last: origProof.target }
    expect(
      verifyMatch(
        { ...r1494, certificate: { proof: extraRoleProof, proof_sha256: hashOf(extraRoleProof) } },
        d1494,
      ),
    ).toContain('F-2026-1494 : rôle sans objet présent (target_last)')

    // Mutant : target_lineage_id absent sur F-2026-4838.
    const d4838 = byId.get('F-2026-4838')
    const r4838 = realRows.get('F-2026-4838')
    if (!d4838 || !r4838) throw new Error('fixture F-2026-4838 absente')
    const p4838 = { ...(r4838.certificate.proof as Record<string, unknown>) }
    delete p4838.target_lineage_id
    expect(
      verifyMatch({ ...r4838, certificate: { proof: p4838, proof_sha256: hashOf(p4838) } }, d4838),
    ).toContain('F-2026-4838 : target_lineage_id absent ou invalide')
  })

  test('tolère uniquement la normalisation des tirets Unicode expliquée par content_html', () => {
    const html = '<p>I. ― Texte d’essai.</p>'
    const dila = dilaNormalizeText(html)
    const dbText = dila.replaceAll('―', '-')
    const dilaSha = new Bun.CryptoHasher('sha256').update(dila).digest('hex')
    const dbSha = new Bun.CryptoHasher('sha256').update(dbText).digest('hex')
    const ok: ArticleTextRow = { id: 'LEGIARTI1', content_html: html, content_text: dbText }
    expect(isDashOnlyTextMatch(dbSha, dilaSha, ok)).toBe(true)
    expect(isDashOnlyTextMatch(dbSha, dilaSha, { ...ok, content_html: '<p>I. - Texte d’essai.</p>' })).toBe(
      false,
    )
    expect(isDashOnlyTextMatch(dbSha, dilaSha, { ...ok, content_text: 'I. - Texte modifié.' })).toBe(false)
  })

  test('refuse les conflits avec tout contrôle indépendant existant', () => {
    const d1494 = byId.get('F-2026-1494')
    const r1494 = realRows.get('F-2026-1494')
    if (!d1494 || !r1494) throw new Error('fixture F-2026-1494 absente')

    // Mutant exact de Dot : independent_reproduction_dila_xml contraire -> refus.
    const conflictDila = planConsignation(
      [
        {
          ...r1494,
          certificate: { ...r1494.certificate, independent_reproduction_dila_xml: { verdict: 'infirmé' } },
        },
      ],
      [d1494],
      '2026-12-29T03:00:00Z',
      'a'.repeat(40),
    )
    expect(conflictDila.entries).toEqual([])
    expect(conflictDila.mismatchErrors[0]).toContain('conflit avec independent_reproduction_dila_xml')

    // Conflit avec independent_reproduction existant -> refus.
    const conflictIr = planConsignation(
      [
        {
          ...r1494,
          certificate: { ...r1494.certificate, independent_reproduction: { verdict: 'infirmé' } },
        },
      ],
      [d1494],
      '2026-12-29T03:00:00Z',
      'a'.repeat(40),
    )
    expect(conflictIr.entries).toEqual([])
    expect(conflictIr.mismatchErrors[0]).toContain('conflit avec independent_reproduction')

    // Même verdict sur independent_reproduction -> skip_already_done.
    const alreadyOk = planConsignation(
      [
        {
          ...r1494,
          certificate: { ...r1494.certificate, independent_reproduction: { verdict: 'confirmé' } },
        },
      ],
      [d1494],
      '2026-12-29T03:00:00Z',
      'a'.repeat(40),
    )
    expect(alreadyOk.mismatchErrors).toEqual([])
    expect(alreadyOk.entries[0]?.action).toBe('skip_already_done')

    // Même verdict sur independent_reproduction_dila_xml seul -> autorisé sans écrasement.
    const dilaAgree = planConsignation(
      [
        {
          ...r1494,
          certificate: { ...r1494.certificate, independent_reproduction_dila_xml: { verdict: 'confirmé' } },
        },
      ],
      [d1494],
      '2026-12-29T03:00:00Z',
      'a'.repeat(40),
    )
    expect(dilaAgree.mismatchErrors).toEqual([])
    expect(dilaAgree.entries[0]?.action).toBe('reproduce')
  })

  test('ancre Git au dépôt du script (jamais cwd) et refuse tout écart de contenu ou de rejeu', async () => {
    const emptyRepo = mkdtempSync(join(tmpdir(), 'bugdeloi-empty-repo-'))
    const prevCwd = process.cwd()
    try {
      Bun.spawnSync(['git', 'init', '-b', 'main', emptyRepo])
      Bun.spawnSync(['git', '-C', emptyRepo, 'config', 'user.email', 'test@example.invalid'])
      Bun.spawnSync(['git', '-C', emptyRepo, 'config', 'user.name', 'Test'])
      writeFileSync(join(emptyRepo, 'README.md'), 'empty\n')
      Bun.spawnSync(['git', '-C', emptyRepo, 'add', 'README.md'])
      Bun.spawnSync(['git', '-C', emptyRepo, 'commit', '-m', 'init'])
      const emptySha = Bun.spawnSync(['git', '-C', emptyRepo, 'rev-parse', 'HEAD']).stdout.toString().trim()
      Bun.spawnSync(['git', '-C', emptyRepo, 'update-ref', 'refs/remotes/origin/main', emptySha])

      process.chdir(emptyRepo)
      const check = inspectGitCommit(
        import.meta.dir,
        dossiers.map((d) => d.id),
      )
      expect(check.commit).not.toBe(emptySha)
      expect(check.repoRoot).not.toBe(emptyRepo)
    } finally {
      process.chdir(prevCwd)
      rmSync(emptyRepo, { recursive: true, force: true })
    }

    const okReplay: ReplayResult[] = dossiers.map((d) => ({
      id: d.id,
      ok: true,
      conclusion: d.conclusion,
      errors: [],
    }))
    expect(validateReplayResults(dossiers, okReplay).size).toBe(21)
    expect(() =>
      validateReplayResults(
        dossiers,
        okReplay.map((r) => (r.id === 'F-2026-1494' ? { ...r, conclusion: 'réfuté' } : r)),
      ),
    ).toThrow('conclusion divergente')
    expect(() => validateReplayResults(dossiers, okReplay.slice(1))).toThrow('absent du rejeu')

    const dirty: CommitCheck = {
      commit: 'b'.repeat(40),
      repoRoot: '/tmp',
      clean: false,
      onMain: true,
      contentMatchesCommit: false,
      errors: ['Arbre Git non propre'],
    }
    await expect(
      runConsignation({ apply: true, replayRunner: () => okReplay, commitInspector: () => dirty }),
    ).rejects.toThrow('Arbre Git non propre')
  })

  test.skipIf(!hasTestDb)(
    'exécution --apply idempotente et détection de conflit concurrent (FOR UPDATE)',
    async () => {
      const okReplay = () =>
        dossiers.map((d) => ({ id: d.id, ok: true, conclusion: d.conclusion, errors: [] }))
      const cleanMain = (): CommitCheck => ({
        commit: 'b'.repeat(40),
        repoRoot: '/repo',
        clean: true,
        onMain: true,
        contentMatchesCommit: true,
        errors: [],
      })
      const schema = `consigner_test_${process.pid}`
      const adminSql = createSql(TEST_DATABASE_URL, { max: 1 })
      const scopedUrl = withSearchPath(TEST_DATABASE_URL, schema)
      try {
        await adminSql.unsafe(`drop schema if exists ${schema} cascade`)
        await adminSql.unsafe(`create schema ${schema}`)
        const sql = createSql(scopedUrl, { max: 3 })
        try {
          await sql.unsafe(`
            create table finding (
              id text primary key,
              type text not null,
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
          for (const d of dossiers) {
            const row = buildCompleteFindingRow(d)
            await sql`
              insert into finding (id, type, status, detector, claim, certificate)
              values (${row.id}, ${row.type}, ${row.status}, ${row.detector}, ${row.claim}, ${sql.json(row.certificate as Record<string, unknown>)}::jsonb)`
          }

          // 1. Course concurrente : un autre client insère un contrôle DILA contraire pendant que la ligne est verrouillée.
          let releaseLock!: () => void
          const lockReady = new Promise<void>((res) => {
            releaseLock = res
          })
          const holderDone = sql.begin(async (tx) => {
            await tx`select 1 from finding where id = 'F-2026-1494' for update`
            releaseLock()
            await Bun.sleep(150)
            await tx`
              update finding
                 set certificate = certificate || '{"independent_reproduction_dila_xml":{"verdict":"infirmé"}}'::jsonb
               where id = 'F-2026-1494'`
          })
          await lockReady
          await expect(
            runConsignation({
              apply: true,
              databaseUrl: scopedUrl,
              replayRunner: okReplay,
              commitInspector: cleanMain,
            }),
          ).rejects.toThrow('conflit avec independent_reproduction_dila_xml')
          await holderDone
          const afterConflict = await sql`select count(*)::int as n from event`
          expect(afterConflict[0]?.n).toBe(0)

          // Retirer le contrôle contraire pour tester le passage normal et son idempotence.
          await sql`
            update finding
               set certificate = certificate - 'independent_reproduction_dila_xml'
             where id = 'F-2026-1494'`

          const first = await runConsignation({
            apply: true,
            databaseUrl: scopedUrl,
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
          const evs = await sql`select payload from event where type = 'reproduction.finished'`
          expect(evs).toHaveLength(1)
          expect(evs[0]?.payload).toEqual({ confirmé: 20, infirmé: 0, indéterminé: 1 })

          // 2e passage : strictement idempotent.
          const second = await runConsignation({
            apply: true,
            databaseUrl: scopedUrl,
            replayRunner: okReplay,
            commitInspector: cleanMain,
          })
          expect(second.totals).toEqual({ confirmé: 0, infirmé: 0, indéterminé: 0 })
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
