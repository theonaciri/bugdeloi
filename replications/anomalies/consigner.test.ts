import { describe, expect, test } from 'bun:test'
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSql } from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import {
  AGENT,
  buildReproduction,
  CHECKER,
  type CommitCheck,
  type Dossier,
  EXPECTED_DETECTORS,
  type FindingRow,
  findCitizenTextIssues,
  hashOf,
  inspectGitCommit,
  loadDossiers,
  planConsignation,
  type ReplayResult,
  runConsignation,
  runVerifierReplay,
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
  return new Map(lines.map((line) => JSON.parse(line) as FindingRow).map((row) => [row.id, row]))
}

function buildPinnedRow(d: Dossier): FindingRow {
  const expected = EXPECTED_DETECTORS[d.verification]
  if (!expected) throw new Error(`Famille inconnue : ${d.verification}`)
  return {
    id: d.id,
    type: d.type,
    status: 'candidate',
    detector: expected.db,
    claim: d.claim_publie,
    certificate: { proof: { stub: d.id }, proof_sha256: d.preuve_sha256 },
  }
}

describe('consigner', () => {
  const dossiers = loadDossiers()
  const byId = new Map(dossiers.map((d) => [d.id, d]))
  const realRows = loadRealRows()

  test('charge les 21 dossiers, respecte le contrat et vérifie les textes citoyens', () => {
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
    expect(d4839.ce_que_cela_change_concretement).toBe(
      "Aucun effet pratique identifié. L'article D. 161-3 fixe un délai pour une règle qui a disparu ; le numéro qu'il cite concerne aujourd'hui la preuve d'existence des retraités vivant à l'étranger.",
    )
    expect(d4850.objections_essayees.map((o) => o.resultat).join(' ')).toContain(
      'les deux versions ont chacune conservé leur texte et leur empreinte depuis le contrôle initial.',
    )
    for (const d of dossiers) {
      expect(findCitizenTextIssues(buildReproduction(d, '2026-12-29T03:00:00Z', 'a'.repeat(40)))).toEqual([])
    }
    expect(
      findCitizenTextIssues({ ...r1494, effet: 'affiché VIGUEUR le 2020-01-01' }).length,
    ).toBeGreaterThan(0)
  })

  test('empreinte épinglée : 5 vrais certificats acceptés, lien dossier/preuve par rôle vérifié', () => {
    for (const [id, row] of realRows) {
      const d = byId.get(id)
      if (!d) throw new Error(`dossier absent : ${id}`)
      expect(verifyMatch(row, d)).toEqual([])

      // Les articles des rôles de la preuve sont exactement ceux que le dossier cite sous le même rôle.
      const proof = row.certificate.proof as Record<string, { id?: string } | undefined>
      const citByRole = new Map(d.citations_exactes.map((c) => [c.role, c.legiarti]))
      const sourceRole = citByRole.get('citant')
      if (sourceRole) expect(proof.source?.id).toBe(sourceRole)
      if (d.verification === 'alinea_deplace') {
        expect(proof.target_initial?.id).toBe(citByRole.get('cible_origine'))
        expect(proof.target?.id).toBe(citByRole.get('cible_actuelle'))
      } else {
        const targetRole = citByRole.get('cible') ?? citByRole.get('cible_origine')
        if (targetRole) expect(proof.target?.id).toBe(targetRole)
        const currentRole = citByRole.get('cible_actuelle')
        if (currentRole && proof.projected_target) expect(proof.projected_target.id).toBe(currentRole)
      }
    }
  })

  test('refuse les quatre mutants de Dot avec proof_sha256 recalculé', () => {
    const d1494 = byId.get('F-2026-1494')
    const r1494 = realRows.get('F-2026-1494')
    if (!d1494 || !r1494) throw new Error('fixture F-2026-1494 absente')
    const orig = r1494.certificate.proof as Record<string, unknown>
    const withRecalc = (mutatedProof: Record<string, unknown>): FindingRow => ({
      ...r1494,
      certificate: { proof: mutatedProof, proof_sha256: hashOf(mutatedProof) },
    })

    const mutants: Array<[string, Record<string, unknown>]> = [
      ['(a) source et target permutés', { ...orig, source: orig.target, target: orig.source }],
      [
        '(b) subdivision_cited 2°',
        {
          ...orig,
          subdivision_cited: ['2°'],
          subdivisions_found: ['1°', '2°'],
          citation: { ...(orig.citation as Record<string, unknown>), cited: '2°' },
        },
      ],
      ['(c) projection_date 2099-01-01', { ...orig, projection_date: '2099-01-01' }],
      ['(d) target = source', { ...orig, target: orig.source }],
    ]
    for (const [_label, mutatedProof] of mutants) {
      const row = withRecalc(mutatedProof)
      expect(verifyMatch(row, d1494).some((e) => e.includes('proof_sha256 divergent du dossier'))).toBe(true)
      const plan = planConsignation([row], [d1494], '2026-12-29T03:00:00Z', 'a'.repeat(40))
      expect(plan.entries).toEqual([])
      expect(plan.mismatchErrors.length).toBeGreaterThan(0)
    }

    // Mutants identité : détecteur étranger, type divergent, claim divergent, empreinte incohérente.
    expect(verifyMatch({ ...r1494, detector: 'unrelated@9' }, d1494)).toHaveLength(1)
    expect(verifyMatch({ ...r1494, type: 'REF_MORTE' }, d1494)).toHaveLength(1)
    expect(verifyMatch({ ...r1494, claim: 'Autre texte' }, d1494)).toHaveLength(1)
    expect(
      verifyMatch({ ...r1494, certificate: { ...r1494.certificate, proof_sha256: '0'.repeat(64) } }, d1494)
        .length,
    ).toBe(2)
  })

  test('refuse les conflits avec tout contrôle indépendant existant', () => {
    const d1494 = byId.get('F-2026-1494')
    const r1494 = realRows.get('F-2026-1494')
    if (!d1494 || !r1494) throw new Error('fixture F-2026-1494 absente')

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
  })

  test('ignore tout __pycache__ préexistant (même taille, même date) pour loadDossiers et runVerifierReplay', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'bugdeloi-stale-pyc-'))
    try {
      // Copier le répertoire minimal (21 dossiers) sans toucher au dépôt utilisateur.
      for (const d of dossiers) {
        cpSync(join(import.meta.dir, d.id, 'dossier.yaml'), join(tmp, d.id, 'dossier.yaml'))
      }

      // (1) Mutant schema.py : cache valide acceptant tout, source modifié (même taille + mtime) retournant REJECTED.
      const acceptSrc =
        'def load_dossier(p): return {}\ndef validate_dossier(d, expected_dir_name=None): return []           \n'
      const rejectSrc =
        "def load_dossier(p): return {}\ndef validate_dossier(d, expected_dir_name=None): return ['REJECTED'] \n"
      expect(rejectSrc.length).toBe(acceptSrc.length)
      const schemaPath = join(tmp, 'schema.py')
      writeFileSync(schemaPath, acceptSrc)
      const origStat = statSync(schemaPath)
      const compile = Bun.spawnSync([
        'python3',
        '-I',
        '-c',
        'import py_compile, sys; py_compile.compile(sys.argv[1], doraise=True)',
        schemaPath,
      ])
      expect(compile.exitCode).toBe(0)
      writeFileSync(schemaPath, rejectSrc)
      utimesSync(schemaPath, origStat.atime, origStat.mtime)
      expect(() => loadDossiers(tmp)).toThrow('REJECTED')

      // (2) Mutant checks.py via runVerifierReplay : cache valide retournant "reproduit", source modifié retournant "réfuté".
      const replayDir = join(tmp, 'replay')
      const checksPath = join(replayDir, 'checks.py')
      const verifierPath = join(replayDir, 'verifier_tous.py')
      cpSync(schemaPath, join(replayDir, 'schema.py')) // crée le dossier replay/
      writeFileSync(
        verifierPath,
        'import json, sys\nsys.path.insert(0, __import__("pathlib").Path(__file__).parent.as_posix())\nimport checks\nprint(json.dumps([{"id":"F-2026-1494","ok":True,"conclusion":checks.VERDICT,"errors":[]}]))\n',
      )
      const oldChecks = 'VERDICT = "reproduit"  \n'
      const newChecks = 'VERDICT = "réfuté"   \n'
      expect(Buffer.byteLength(newChecks, 'utf8')).toBe(Buffer.byteLength(oldChecks, 'utf8'))
      writeFileSync(checksPath, oldChecks)
      const checksStat = statSync(checksPath)
      const compile2 = Bun.spawnSync([
        'python3',
        '-I',
        '-c',
        'import py_compile, sys; py_compile.compile(sys.argv[1], doraise=True)',
        checksPath,
      ])
      expect(compile2.exitCode).toBe(0)
      writeFileSync(checksPath, newChecks)
      utimesSync(checksPath, checksStat.atime, checksStat.mtime)
      expect(runVerifierReplay(replayDir)[0]?.conclusion).toBe('réfuté')

      // (3) Sans cache préalable : aucun __pycache__ créé.
      const cleanDir = join(tmp, 'clean')
      cpSync(join(import.meta.dir, 'schema.py'), join(cleanDir, 'schema.py'))
      for (const d of dossiers) {
        cpSync(join(import.meta.dir, d.id, 'dossier.yaml'), join(cleanDir, d.id, 'dossier.yaml'))
      }
      expect(loadDossiers(cleanDir)).toHaveLength(21)
      expect(existsSync(join(cleanDir, '__pycache__'))).toBe(false)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('ancre Git au dépôt du script (jamais cwd) et refuse tout écart de rejeu', async () => {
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
            const row = realRows.get(d.id) ?? buildPinnedRow(d)
            await sql`
              insert into finding (id, type, status, detector, claim, certificate)
              values (${row.id}, ${row.type}, ${row.status}, ${row.detector}, ${row.claim}, ${sql.json(row.certificate as Record<string, unknown>)}::jsonb)`
          }

          // Course concurrente sur F-2026-1494 (vrai certificat complet).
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

          await sql`
            update finding
               set certificate = certificate - 'independent_reproduction_dila_xml'
             where id = 'F-2026-1494'`
          // Pour les 16 autres cas (sans fixture complète en dépôt), utiliser un jeu temporaire cohérent
          // afin d'exercer un --apply complet 21 lignes (20 confirmés + F-2026-2404 indéterminé) et son rejeu idempotent.
          const tmpDossiers = mkdtempSync(join(tmpdir(), 'bugdeloi-consigner-dossiers-'))
          try {
            cpSync(join(import.meta.dir, 'schema.py'), join(tmpDossiers, 'schema.py'))
            for (const d of dossiers) {
              const targetDir = join(tmpDossiers, d.id)
              cpSync(join(import.meta.dir, d.id, 'dossier.yaml'), join(targetDir, 'dossier.yaml'))
              if (realRows.has(d.id)) continue
              const stubProof = { stub: d.id }
              const stubSha = hashOf(stubProof)
              await sql`
                update finding
                   set certificate = ${sql.json({ proof: stubProof, proof_sha256: stubSha })}::jsonb
                 where id = ${d.id}`
              const raw = readFileSync(join(targetDir, 'dossier.yaml'), 'utf8')
              writeFileSync(
                join(targetDir, 'dossier.yaml'),
                raw.replace(/^preuve_sha256: .+$/m, `preuve_sha256: ${stubSha}`),
              )
            }
            const first = await runConsignation({
              apply: true,
              dossiersDir: tmpDossiers,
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

            const second = await runConsignation({
              apply: true,
              dossiersDir: tmpDossiers,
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
          } finally {
            rmSync(tmpDossiers, { recursive: true, force: true })
          }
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
