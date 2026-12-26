import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, readdirSync } from 'node:fs'
import { SandboxServiceError } from '@bugdeloi/runner/client'
import { type SandboxServerHandle, startSandboxServer } from '@bugdeloi/runner/server'
import { applyQuickEdit, EDITOR_PRESETS } from '#lib/editor-presets.ts'
import { _createEditorHandlers } from '../../routes/editeur/api/+server.ts'
import {
  checkEditorSource,
  createEditorDeps,
  createEditorJobQueue,
  createEditorRateLimiter,
  createSemaphore,
  EDITOR_LIMITS,
  type EditorDeps,
  execAsync,
  executePreparedEditorRun,
  formValueToLiteral,
  JOB_ID_PATTERN,
  listEditableFiles,
  literalToFormValue,
  mainScope,
  maxSourceBytes,
  officialText,
  oraclesFor,
  parseEditorPayload,
  parseSandboxOutput,
  podmanRunner,
  readEditableFile,
  removeTimedOutContainer,
  repoRoot,
  resolveSandboxServiceUrl,
  runEditor,
  type SandboxRunOptions,
  type SandboxRunResult,
  SCENARIO_SCOPE,
  sandboxServiceRunner,
  scenarioBlock,
  scenarioForm,
} from './editor-sandbox.ts'

const root = repoRoot()
if (!root) throw new Error('Racine du dépôt introuvable.')
const noyau = EDITOR_PRESETS[0]
if (!noyau) throw new Error('Préréglage absent.')
const official = readEditableFile(noyau.file, root) ?? ''
const noyauFileName = noyau.file.split('/').at(-1) ?? ''
const tva = EDITOR_PRESETS.find((preset) => preset.id === 'cgi-278-tva')
const d2318 = EDITOR_PRESETS.find((preset) => preset.id === 'css-d231-8')
const tvaSource = readEditableFile(tva?.file ?? '', root) ?? ''
const d2318Source = readEditableFile(d2318?.file ?? '', root) ?? ''

describe('corpus', () => {
  test('liste les traductions et refuse tout autre chemin', () => {
    const files = listEditableFiles(root)
    expect(files.length).toBeGreaterThan(EDITOR_PRESETS.length)
    for (const preset of EDITOR_PRESETS) expect(files.some((f) => f.path === preset.file)).toBe(true)
    expect(files.some((f) => f.path.startsWith('interfaces/') || f.path.startsWith('oracles/'))).toBe(false)
    expect(official).toContain('> Module Noyau_ir')
    for (const path of [
      '../../etc/passwd',
      'cgi/../../package.json',
      'interfaces/prologue_france.catala_fr',
      '',
    ])
      expect(readEditableFile(path, root)).toBeNull()
  })

  test('texte officiel cité sous chaque titre d’article', () => {
    const sections = officialText(official)
    expect(sections.map((s) => s.legiarti)).toEqual([
      'LEGIARTI000054373592',
      'LEGIARTI000033817781',
      'LEGIARTI000053542636',
      'LEGIARTI000051219510',
    ])
    expect(sections[0]?.paragraphs.join(' ')).toContain("le revenu imposable est pour le calcul de l'impôt")
    expect(sections.flatMap((s) => s.paragraphs).some((p) => p.includes('définition'))).toBe(false)
  })

  test('CGI 278 : sépare la citation LEGI des notes d’interface et de traduction', () => {
    const sections = officialText(tvaSource)
    expect(sections).toHaveLength(1)
    expect(sections[0]?.paragraphs).toEqual([
      'Le taux normal de la taxe sur la valeur ajoutée est fixé à 20 %.',
    ])
    expect(sections[0]?.notes).toHaveLength(2)
    expect(sections[0]?.notes[0]).toContain('Interface `TauxNormalTva@v1`')
  })

  test('cas d’oracle indépendants rattachés au fichier', () => {
    expect(oraclesFor(tvaSource, root)?.count).toBe(2)
    expect(oraclesFor(official, root)?.names.every((name) => name.startsWith('TestOracle_'))).toBe(true)
  })
})

describe('liste blanche (AGENTS.md §8)', () => {
  test('accepte la version officielle et une modification de seuil', () => {
    expect(checkEditorSource(official, official)).toEqual([])
    const edit = noyau.edits[0]
    expect(checkEditorSource(edit ? applyQuickEdit(official, edit) : '', official)).toEqual([])
  })

  test.each([
    ['inclusion', '> Inclusion: ../../etc/passwd\n'],
    ['usage', '> Usage de Prologue_france\n'],
    ['module externe', '> Module Noyau_ir externe\n'],
    ['directive dans un bloc', '```catala\n> Inclusion: x.catala_fr\n```\n'],
    ['bloc de tests en ligne de commande', '```catala-test-cli\n$ catala interpret\n```\n'],
    ['bloc non fermé', "```catala\ndéclaration champ d'application X:\n"],
    ['mot-clé externe', '```catala\ndéclaration structure externe X:\n```\n'],
    ['attribut', '```catala\n#[debug.print]\n```\n'],
  ])('refuse : %s', (_, addition) => {
    expect(checkEditorSource(`${official}\n${addition}`, official).length).toBeGreaterThan(0)
  })

  test('« externe » reste permis dans le texte de loi et les commentaires', () => {
    const source = `${official}\nUne personne externe au foyer.\n\n\`\`\`catala\n# appréciation externe\n\`\`\`\n`
    expect(checkEditorSource(source, official)).toEqual([])
  })

  test('encodage, caractères de contrôle et taille', () => {
    expect(checkEditorSource(42, official)).toHaveLength(1)
    expect(checkEditorSource(`${official}\ud800`, official)[0]).toContain('UTF-8')
    expect(checkEditorSource(`${official}\u0000`, official)[0]).toContain('contrôle')
    expect(checkEditorSource('x'.repeat(maxSourceBytes(official) + 1), official)[0]).toContain('limite')
    expect(maxSourceBytes('x')).toBe(EDITOR_LIMITS.minBytes)
    expect(maxSourceBytes('x'.repeat(EDITOR_LIMITS.maxBytes))).toBe(EDITOR_LIMITS.maxBytes)
  })
})

describe('scénario', () => {
  test('formulaire du noyau IR, valeurs reprises d’un test', () => {
    const form = scenarioForm(official, 'CalculImpôtRevenu')
    expect(form.unsupported).toBeNull()
    expect(form.fields.map((f) => [f.name, f.kind, f.value])).toEqual([
      ['revenu_net_imposable', 'argent', '0'],
      ['situation_familiale', 'énumération', 'Célibataire'],
      ['enfants_à_charge_exclusive_ou_principale', 'entier', '0'],
      ['appréciation_vit_seul', 'booléen', 'faux'],
      ['domicile_fiscal', 'énumération', 'Métropole'],
    ])
    expect(mainScope(official)).toBe('CalculImpôtRevenu')
  })

  test('entrée optionnelle et date (CSS D231-8)', () => {
    const form = scenarioForm(d2318Source)
    expect(form.scope).toBe('ÉligibilitéReprésentantsPersonnel')
    const optional = form.fields.find((f) => f.name === 'lecture_cumulant_les_organismes')
    expect(optional).toMatchObject({ kind: 'booléen', optional: true, value: '' })
    expect(form.fields.find((f) => f.name === 'date_d_application')?.value).toBe('2004-11-27')
    const block = scenarioBlock(form, { lecture_cumulant_les_organismes: 'vrai' })
    expect(block).toContain(`déclaration champ d'application ${SCENARIO_SCOPE}:`)
    expect(block).toContain(
      'définition calcul.lecture_cumulant_les_organismes égal à (Présent contenu (vrai))',
    )
    expect(block).toContain('définition calcul.date_d_application égal à |2004-11-27|')
  })

  test('littéraux contrôlés, sans injection possible', () => {
    const form = scenarioForm(official, 'CalculImpôtRevenu')
    const field = (name: string) => {
      const found = form.fields.find((f) => f.name === name)
      if (!found) throw new Error(name)
      return found
    }
    expect(formValueToLiteral(field('revenu_net_imposable'), '17 624,5')).toBe('17624,50€')
    expect(formValueToLiteral(field('situation_familiale'), 'Veuf')).toBe('SituationFamiliale.Veuf')
    for (const [name, value] of [
      ['revenu_net_imposable', '1€\n  assertion faux'],
      ['revenu_net_imposable', '1,234'],
      ['situation_familiale', 'Inconnu'],
      ['enfants_à_charge_exclusive_ou_principale', '1.5'],
      ['appréciation_vit_seul', 'oui'],
    ] as const)
      expect(() => formValueToLiteral(field(name), value)).toThrow()
    const date = scenarioForm(d2318Source).fields.find((f) => f.kind === 'date')
    if (!date) throw new Error('date')
    expect(() => formValueToLiteral(date, '2026-02-30')).toThrow()
    expect(literalToFormValue('17 624€', field('revenu_net_imposable'))).toBe('17624')
    expect(literalToFormValue('Noyau_ir.SituationFamiliale.Veuf', field('situation_familiale'))).toBe('Veuf')
  })
})

describe('sortie de la sandbox', () => {
  const lines = ['l0', 'l1', 'assertion c.x = 62€', 'ajout']
  const context = { fileName: 'f.catala_fr', lines, userLines: 3, oracleNames: new Set(['TestOracle_a']) }
  const json = (scopes: unknown[]) => JSON.stringify({ 'test-results': [{ tests: { scopes } }] })
  const loc = (line: number) => ({ file: '/work/f.catala_fr', range: { start: { line, character: 0 } } })

  test('tests, oracles, assertions et scénario', () => {
    const stdout = `${json([
      {
        scope_name: 'T',
        success: false,
        errors: [{ location: loc(2), message: 'Assertion failed: 0,00 € ≠ 62,00 €' }],
      },
      { scope_name: 'TestOracle_a', success: true, errors: [] },
    ])}\n\n@@BDL-RUN@@\n┌─[RESULT]─ S ─\n│ calcul =\n│   X {\n│     -- y: 1,0\n│   }\n└─\n`
    const parsed = parseSandboxOutput(stdout, context)
    expect(parsed.compiled).toBe(true)
    expect(parsed.tests).toEqual([
      {
        name: 'T',
        origin: 'test',
        passed: false,
        diagnostics: [
          {
            kind: 'assertion',
            message: 'Assertion failed: 0,00 € ≠ 62,00 €',
            line: 3,
            excerpt: 'assertion c.x = 62€',
            obtained: '0,00 €',
            expected: '62,00 €',
          },
        ],
      },
      { name: 'TestOracle_a', origin: 'oracle', passed: true, diagnostics: [] },
    ])
    expect(parsed.scenario?.outputs).toEqual([{ name: 'y', value: '1,0' }])
  })

  test('erreur de compilation dans la partie ajoutée', () => {
    const stdout = json([
      { scope_name: 'compilation', success: false, errors: [{ location: loc(3), message: 'Unknown field' }] },
    ])
    const parsed = parseSandboxOutput(`${stdout}\n@@BDL-RUN@@\n`, context)
    expect(parsed.compiled).toBe(false)
    expect(parsed.appendedBroken).toBe(true)
    expect(parsed.compileErrors[0]).toMatchObject({ kind: 'typage', line: null })
  })

  test('sortie illisible', () => {
    expect(() => parseSandboxOutput('boom', context)).toThrow()
  })
})

describe('débit et concurrence', () => {
  test('quota par adresse et par minute', () => {
    const limit = createEditorRateLimiter(2)
    expect(limit('1.2.3.4', 0)).toBeNull()
    expect(limit('1.2.3.4', 1)).toBeNull()
    expect(limit('1.2.3.4', 2)).toBe(60)
    expect(limit('5.6.7.8', 2)).toBeNull()
    expect(limit('1.2.3.4', 60_000)).toBeNull()
  })
  test('sémaphore', () => {
    const slots = createSemaphore(1)
    const release = slots.tryAcquire()
    expect(release).not.toBeNull()
    expect(slots.tryAcquire()).toBeNull()
    release?.()
    release?.()
    expect(slots.active).toBe(0)
  })
})

describe('runEditor (runner simulé)', () => {
  function fakeDeps(options: { available?: boolean; timedOut?: boolean; cleanupError?: string } = {}) {
    const calls: SandboxRunOptions[] = []
    const workdirs: string[] = []
    const stdout = `${JSON.stringify({ 'test-results': [{ tests: { scopes: [{ scope_name: 'T', success: true, errors: [] }] } }] })}\n\n@@BDL-RUN@@\n`
    const deps: EditorDeps = {
      root,
      officialCache: createEditorDeps().officialCache,
      runner: {
        available: async () => options.available ?? true,
        run: async (run): Promise<SandboxRunResult> => {
          calls.push(run)
          workdirs.push(run.workdir)
          expect(readdirSync(run.workdir)).toEqual([noyauFileName])
          return {
            exitCode: 0,
            stdout,
            stderr: '',
            durationMs: 5,
            timedOut: options.timedOut ?? false,
            ...(options.cleanupError ? { cleanupError: options.cleanupError } : {}),
          }
        },
      },
    }
    return { deps, calls, workdirs }
  }

  test('limites transmises, dossier supprimé, version officielle en cache', async () => {
    const { deps, calls, workdirs } = fakeDeps()
    const firstEdit = noyau.edits[0]
    if (!firstEdit) throw new Error('modification absente')
    const code = applyQuickEdit(official, firstEdit) ?? ''
    const first = await runEditor({ file: noyau.file, code, scenario: noyau.scenario }, deps)
    expect(first.ok).toBe(true)
    expect(calls).toHaveLength(2)
    expect(calls[0]).toMatchObject({
      timeoutMs: EDITOR_LIMITS.timeoutMs,
      memoryMb: EDITOR_LIMITS.memoryMb,
      cpus: 1,
      network: false,
    })
    expect(calls[0]?.command.slice(0, 2)).toEqual(['sh', '-c'])
    expect(calls[0]?.command.at(-1)).toBe(SCENARIO_SCOPE)
    for (const dir of workdirs) expect(existsSync(dir)).toBe(false)
    const second = await runEditor({ file: noyau.file, code, scenario: noyau.scenario }, deps)
    expect(second.ok && second.official.cached).toBe(true)
    expect(calls).toHaveLength(3)
  })

  test('version identique : une seule exécution', async () => {
    const { deps, calls } = fakeDeps()
    const result = await runEditor({ file: noyau.file, code: official, scenario: null }, deps)
    expect(result.ok && result.identical).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.command.at(-1)).toBe('-')
  })

  test('refus avant exécution, fichier inconnu, sandbox absente, délai dépassé', async () => {
    const { deps, calls } = fakeDeps()
    expect(
      await runEditor({ file: noyau.file, code: `> Inclusion: x\n${official}`, scenario: null }, deps),
    ).toMatchObject({
      ok: false,
      error: 'rejected',
    })
    expect(await runEditor({ file: '../../etc/passwd', code: official }, deps)).toMatchObject({
      error: 'invalid',
    })
    expect(
      await runEditor({ file: noyau.file, code: official, scenario: { revenu_net_imposable: 'abc' } }, deps),
    ).toMatchObject({ error: 'invalid' })
    expect(parseEditorPayload({ file: noyau.file, code: official, scenario: 'vrai' })).toMatchObject({
      ok: false,
    })
    expect(parseEditorPayload({ file: noyau.file, code: official, scenario: [] })).toMatchObject({
      ok: false,
    })
    expect(parseEditorPayload({ file: noyau.file, code: official, scenario: null })).toMatchObject({
      ok: true,
    })
    expect(await runEditor({ file: noyau.file, code: official, scenario: 'vrai' }, deps)).toMatchObject({
      error: 'invalid',
    })
    expect(calls).toHaveLength(0)
    expect(
      await runEditor({ file: noyau.file, code: official }, fakeDeps({ available: false }).deps),
    ).toMatchObject({ error: 'unavailable' })
    const slow = fakeDeps({ timedOut: true })
    expect(await runEditor({ file: noyau.file, code: official }, slow.deps)).toMatchObject({
      error: 'timeout',
    })
    for (const dir of slow.workdirs) expect(existsSync(dir)).toBe(false)

    const unconfirmed = fakeDeps({
      timedOut: true,
      cleanupError: 'podman rm a échoué (code 125)',
    })
    const unconfirmedRes = await runEditor({ file: noyau.file, code: official }, unconfirmed.deps)
    expect(unconfirmedRes).toMatchObject({ ok: false, error: 'failed' })
    if (!unconfirmedRes.ok) {
      expect(unconfirmedRes.messages[0]).toContain('suppression du conteneur')
      expect(unconfirmedRes.messages[0]).toContain('code 125')
    }
  })

  test('nettoyage Podman après timeout : confirmation, code d’erreur, délai dépassé et exception', async () => {
    const calls: { command: string; args: string[]; timeoutMs: number }[] = []
    const ok = await removeTimedOutContainer(
      'bugdeloi-catala-test',
      async (command, args, timeoutMs) => {
        calls.push({ command, args, timeoutMs })
        return { exitCode: 0, stdout: '', stderr: '', durationMs: 2, timedOut: false }
      },
      3_000,
    )
    expect(ok).toBeNull()
    expect(calls).toEqual([
      {
        command: 'podman',
        args: ['rm', '--force', '--time=0', '--ignore', 'bugdeloi-catala-test'],
        timeoutMs: 3_000,
      },
    ])

    const nonZero = await removeTimedOutContainer(
      'bugdeloi-catala-test',
      async () => ({
        exitCode: 125,
        stdout: '',
        stderr: 'permission denied',
        durationMs: 2,
        timedOut: false,
      }),
      3_000,
    )
    expect(nonZero).toContain('code 125')
    expect(nonZero).toContain('permission denied')

    const timedOut = await removeTimedOutContainer(
      'bugdeloi-catala-test',
      async () => ({ exitCode: 1, stdout: '', stderr: '', durationMs: 3_000, timedOut: true }),
      3_000,
    )
    expect(timedOut).toContain('3 s')

    const rejected = await removeTimedOutContainer(
      'bugdeloi-catala-test',
      async () => {
        throw new Error('ENOENT')
      },
      3_000,
    )
    expect(rejected).toContain('ENOENT')
  })

  test('file asynchrone : TTL, borne mémoire et libération différée du créneau', async () => {
    let clock = 1_000
    const queue = createEditorJobQueue({ ttlMs: 5_000, maxJobs: 2, now: () => clock })
    const deferred = Promise.withResolvers<Awaited<ReturnType<typeof runEditor>>>()
    let settled = false

    const jobId = queue.submit(
      () => deferred.promise,
      () => {
        settled = true
      },
    )
    expect(JOB_ID_PATTERN.test(jobId)).toBe(true)
    expect(queue.get(jobId)?.status).toBe('pending')
    expect(settled).toBe(false)

    deferred.resolve({ ok: false, error: 'timeout', messages: ['délai'] })
    await Bun.sleep(10)
    expect(settled).toBe(true)
    expect(queue.get(jobId)).toMatchObject({ status: 'done', result: { ok: false, error: 'timeout' } })

    clock += 1_000
    const job2 = queue.submit(async () => ({ ok: false, error: 'failed', messages: ['e2'] }))
    const job3 = queue.submit(async () => ({ ok: false, error: 'failed', messages: ['e3'] }))
    await Bun.sleep(10)
    expect(queue.size).toBeLessThanOrEqual(2)
    expect(queue.get(jobId)).toBeNull()
    expect(queue.get(job2)).not.toBeNull()
    expect(queue.get(job3)).not.toBeNull()

    clock += 6_000
    expect(queue.get(job2)).toBeNull()
    expect(queue.get(job3)).toBeNull()
  })

  test('API /editeur/api : POST 202 + GET ?job=…, 400/404, 503 unavailable/busy et libération après exécution', async () => {
    const stdout = `${JSON.stringify({ 'test-results': [{ tests: { scopes: [{ scope_name: 'T', success: true, errors: [] }] } }] })}\n\n@@BDL-RUN@@\n`
    const runStarted = Promise.withResolvers<void>()
    const finishRun = Promise.withResolvers<void>()
    const deps: EditorDeps = {
      root,
      officialCache: createEditorDeps().officialCache,
      runner: {
        available: async () => true,
        run: async (): Promise<SandboxRunResult> => {
          runStarted.resolve()
          await finishRun.promise
          return { exitCode: 0, stdout, stderr: '', durationMs: 5, timedOut: false }
        },
      },
    }
    const { POST, GET, slots } = _createEditorHandlers(deps, { concurrency: 1, perMinute: 10 })
    const makePost = (payload: unknown) =>
      POST({
        request: new Request('http://localhost/editeur/api', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        }),
        getClientAddress: () => '127.0.0.1',
      } as Parameters<typeof POST>[0])
    const makeGet = (query: string) =>
      GET({
        url: new URL(`http://localhost/editeur/api${query}`),
      } as Parameters<typeof GET>[0])

    const res = await makePost({ file: noyau.file, code: official, scenario: null })
    expect(res.status).toBe(202)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const accepted = (await res.json()) as { ok: true; status: 'pending'; jobId: string }
    expect(accepted.ok).toBe(true)
    expect(accepted.status).toBe('pending')
    expect(JOB_ID_PATTERN.test(accepted.jobId)).toBe(true)
    expect(slots.active).toBe(1)

    const busyRes = await makePost({ file: noyau.file, code: official, scenario: null })
    expect(busyRes.status).toBe(503)
    expect(busyRes.headers.get('retry-after')).toBe('5')
    expect(await busyRes.json()).toMatchObject({ ok: false, error: 'busy' })

    const pendingRes = await makeGet(`?job=${accepted.jobId}`)
    expect(pendingRes.status).toBe(200)
    expect(pendingRes.headers.get('cache-control')).toBe('no-store')
    expect(await pendingRes.json()).toEqual({ ok: true, status: 'pending' })

    const invalidIdRes = await makeGet('?job=not-a-valid-id')
    expect(invalidIdRes.status).toBe(400)
    expect(invalidIdRes.headers.get('cache-control')).toBe('no-store')

    const unknownIdRes = await makeGet(`?job=${'a'.repeat(32)}`)
    expect(unknownIdRes.status).toBe(404)
    expect(unknownIdRes.headers.get('cache-control')).toBe('no-store')

    await runStarted.promise
    finishRun.resolve()
    for (let i = 0; i < 50 && slots.active > 0; i++) await Bun.sleep(10)
    expect(slots.active).toBe(0)

    const doneRes = await makeGet(`?job=${accepted.jobId}`)
    expect(doneRes.status).toBe(200)
    expect(doneRes.headers.get('cache-control')).toBe('no-store')
    expect(await doneRes.json()).toMatchObject({ ok: true, identical: true })

    // Sandbox indisponible : 503 unavailable sans lancer de job ni prendre de créneau
    const unavailableHandlers = _createEditorHandlers(fakeDeps({ available: false }).deps, { concurrency: 1 })
    const unavailRes = await unavailableHandlers.POST({
      request: new Request('http://localhost/editeur/api', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ file: noyau.file, code: official, scenario: null }),
      }),
      getClientAddress: () => '127.0.0.1',
    } as Parameters<typeof POST>[0])
    expect(unavailRes.status).toBe(503)
    expect(await unavailRes.json()).toMatchObject({ ok: false, error: 'unavailable' })
    expect(unavailableHandlers.slots.active).toBe(0)
    expect(unavailableHandlers.jobs.size).toBe(0)
  })

  test('commentaires HTML éditoriaux exclus de la citation LEGI (y compris multi-lignes)', () => {
    const sample = [
      '#### Article D861-7|LEGIARTI000038879999',
      '',
      'Texte officiel de loi.',
      '<!-- Commentaire éditorial',
      '     sur deux lignes -->',
      'Interface `Demo@v1`.',
    ].join('\n')
    const [sec] = officialText(sample)
    expect(sec?.paragraphs).toEqual(['Texte officiel de loi.'])
    expect(sec?.notes).toEqual(['Interface `Demo@v1`.'])
  })

  test('budget strict de 2 exécutions même si l’annexe officielle échoue à cache froid', async () => {
    const calls: SandboxRunOptions[] = []
    const officialLines = official.split('\n').length
    const appendixErrorLine = officialLines + 5
    const brokenAppendixStdout = `${JSON.stringify({
      'test-results': [
        {
          tests: {
            scopes: [
              {
                scope_name: 'compilation',
                success: false,
                errors: [
                  {
                    location: {
                      file: `/work/${noyauFileName}`,
                      range: { start: { line: appendixErrorLine, character: 0 } },
                    },
                    message: 'Unknown field',
                  },
                ],
              },
            ],
          },
        },
      ],
    })}\n\n@@BDL-RUN@@\n`
    const okStdout = `${JSON.stringify({ 'test-results': [{ tests: { scopes: [{ scope_name: 'T', success: true, errors: [] }] } }] })}\n\n@@BDL-RUN@@\n`
    const deps: EditorDeps = {
      root,
      officialCache: createEditorDeps().officialCache,
      runner: {
        available: async () => true,
        run: async (run): Promise<SandboxRunResult> => {
          calls.push(run)
          return {
            exitCode: 0,
            stdout: calls.length === 1 ? brokenAppendixStdout : okStdout,
            stderr: '',
            durationMs: 5,
            timedOut: false,
          }
        },
      },
    }
    const firstEdit = noyau.edits[0]
    if (!firstEdit) throw new Error('modification absente')
    const code = applyQuickEdit(official, firstEdit) ?? ''
    const result = await runEditor({ file: noyau.file, code, scenario: noyau.scenario }, deps)
    expect(result.ok).toBe(true)
    expect(calls).toHaveLength(2)
    if (result.ok) {
      expect(result.official.appendedSkipped).toBe(true)
      expect(result.modified.compiled).toBe(false)
      expect(result.modified.compileErrors[0]?.message).toContain('budget de deux exécutions')
    }
  })
})

describe('service local bugdeloi-sandbox (HTTP réel en mémoire)', () => {
  const servers: SandboxServerHandle[] = []

  afterEach(async () => {
    while (servers.length > 0) {
      const server = servers.pop()
      if (server) await server.stop(true)
    }
  })

  function startFakeSandbox(options: Parameters<typeof startSandboxServer>[0] = {}) {
    const server = startSandboxServer({
      host: '127.0.0.1',
      port: 0,
      readCatalaVersion: async () => '1.3.2',
      checkPodman: async () => true,
      ...options,
    })
    servers.push(server)
    return server
  }

  test('validation de BUGDELOI_SANDBOX_URL : boucle locale uniquement', () => {
    expect(resolveSandboxServiceUrl(undefined)).toBeNull()
    expect(resolveSandboxServiceUrl('')).toBeNull()
    expect(resolveSandboxServiceUrl('   ')).toBeNull()
    expect(resolveSandboxServiceUrl('http://127.0.0.1:19071/')).toBe('http://127.0.0.1:19071')
    expect(resolveSandboxServiceUrl('http://localhost:19071')).toBe('http://localhost:19071')
    expect(resolveSandboxServiceUrl('http://[::1]:19071')).toBe('http://[::1]:19071')

    for (const invalid of [
      'http://0.0.0.0:19071',
      'http://example.com:19071',
      'https://192.168.1.10:19071',
      'http://user:pass@127.0.0.1:19071',
      'ftp://127.0.0.1:19071',
      'pas-une-url',
    ]) {
      expect(() => resolveSandboxServiceUrl(invalid)).toThrow(SandboxServiceError)
      expect(() => sandboxServiceRunner(invalid)).toThrow(SandboxServiceError)
    }
  })

  test('succès complet via HTTP : /health + POST /run en mode editor avec scénario et cache officiel', async () => {
    const commands: string[][] = []
    const okStdout = `${JSON.stringify({
      'test-results': [{ tests: { scopes: [{ scope_name: 'TestUn', success: true, errors: [] }] } }],
    })}\n\n@@BDL-RUN@@\n┌─[RESULT]─ ${SCENARIO_SCOPE} ─\n│ calcul =\n│   X {\n│     -- impôt_mis_en_recouvrement: 66,00 €\n│   }\n└─\n`
    const modifiedStdout = `${JSON.stringify({
      'test-results': [
        {
          tests: {
            scopes: [
              {
                scope_name: 'TestUn',
                success: false,
                errors: [{ message: 'Assertion failed: 0,00 € ≠ 66,00 €' }],
              },
            ],
          },
        },
      ],
    })}\n\n@@BDL-RUN@@\n┌─[RESULT]─ ${SCENARIO_SCOPE} ─\n│ calcul =\n│   X {\n│     -- impôt_mis_en_recouvrement: 0,00 €\n│   }\n└─\n`

    const server = startFakeSandbox({
      runInSandbox: async (opts) => {
        commands.push(opts.command)
        return {
          exitCode: 0,
          stdout: commands.length === 1 ? okStdout : modifiedStdout,
          stderr: '',
          durationMs: 12,
          timedOut: false,
        }
      },
    })

    const deps = createEditorDeps({ sandboxUrl: server.url.toString(), root })
    const firstEdit = noyau.edits[0]
    if (!firstEdit) throw new Error('modification absente')
    const code = applyQuickEdit(official, firstEdit) ?? ''

    const res = await runEditor({ file: noyau.file, code, scenario: noyau.scenario }, deps)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.official.compiled).toBe(true)
      expect(res.modified.compiled).toBe(true)
      expect(res.comparison.tests).toHaveLength(1)
      expect(res.comparison.tests[0]?.change).toBe('cassé')
      expect(res.comparison.outputs).toEqual([
        {
          name: 'impôt_mis_en_recouvrement',
          before: '66,00 €',
          after: '0,00 €',
          changed: true,
          status: 'modifiée',
        },
      ])
    }
    expect(commands).toHaveLength(2)
    expect(commands[0]?.slice(0, 2)).toEqual(['sh', '-c'])
    expect(commands[0]?.at(-2)).toBe(noyauFileName)
    expect(commands[0]?.at(-1)).toBe(SCENARIO_SCOPE)

    // Second appel : version officielle servie depuis le cache (1 seul POST /run)
    const second = await runEditor({ file: noyau.file, code, scenario: noyau.scenario }, deps)
    expect(second.ok && second.official.cached).toBe(true)
    expect(commands).toHaveLength(3)
  })

  test('erreur de compilation renvoyée par la sandbox HTTP', async () => {
    const compileErrStdout = `${JSON.stringify({
      'test-results': [
        {
          tests: {
            scopes: [
              {
                scope_name: 'compilation',
                success: false,
                errors: [
                  {
                    location: {
                      file: `/work/${noyauFileName}`,
                      range: { start: { line: 4, character: 0 } },
                    },
                    message: 'Syntax error: unexpected token',
                  },
                ],
              },
            ],
          },
        },
      ],
    })}\n\n@@BDL-RUN@@\n`

    const server = startFakeSandbox({
      runInSandbox: async () => ({
        exitCode: 1,
        stdout: compileErrStdout,
        stderr: '',
        durationMs: 8,
        timedOut: false,
      }),
    })

    const deps = createEditorDeps({ sandboxUrl: server.url.toString(), root })
    const res = await runEditor({ file: noyau.file, code: official, scenario: null }, deps)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.modified.compiled).toBe(false)
      expect(res.modified.compileErrors).toHaveLength(1)
      expect(res.modified.compileErrors[0]).toMatchObject({ kind: 'syntaxe', line: 5 })
    }
  })

  test('timeout conteneur, timeout réseau et annulation AbortSignal', async () => {
    // 1. Timeout signalé par le runner dans le conteneur
    const timedOutServer = startFakeSandbox({
      runInSandbox: async () => ({
        exitCode: 137,
        stdout: '',
        stderr: '',
        durationMs: EDITOR_LIMITS.timeoutMs,
        timedOut: true,
      }),
    })
    const timedOutDeps = createEditorDeps({ sandboxUrl: timedOutServer.url.toString(), root })
    const timedOutRes = await runEditor({ file: noyau.file, code: official, scenario: null }, timedOutDeps)
    expect(timedOutRes).toMatchObject({ ok: false, error: 'timeout' })

    // 2. Annulation par AbortSignal en cours d'exécution HTTP
    const started = Promise.withResolvers<void>()
    let unblock: (() => void) | undefined
    const slowServer = startFakeSandbox({
      runInSandbox: async (opts) => {
        started.resolve()
        await new Promise<void>((resolve) => {
          unblock = resolve
          opts.signal?.addEventListener('abort', () => resolve(), { once: true })
        })
        return { exitCode: 0, stdout: '', stderr: '', durationMs: 50, timedOut: false }
      },
    })

    const controller = new AbortController()
    const abortDeps = createEditorDeps({ sandboxUrl: slowServer.url.toString(), root })
    const runPromise = runEditor({ file: noyau.file, code: official, scenario: null }, abortDeps, {
      signal: controller.signal,
    })
    await started.promise
    controller.abort()
    const abortRes = await runPromise
    unblock?.()
    expect(abortRes).toMatchObject({ ok: false, error: 'timeout' })
    if (!abortRes.ok) {
      expect(abortRes.messages[0]).toContain('annulée')
    }

    // 3. Timeout réseau côté client HTTP
    let unblockNet: (() => void) | undefined
    const netSlowServer = startFakeSandbox({
      runInSandbox: async (opts) => {
        await new Promise<void>((resolve) => {
          unblockNet = resolve
          opts.signal?.addEventListener('abort', () => resolve(), { once: true })
        })
        return { exitCode: 0, stdout: '', stderr: '', durationMs: 50, timedOut: false }
      },
    })
    const netDeps: EditorDeps = {
      root,
      officialCache: createEditorDeps({ root, sandboxUrl: null }).officialCache,
      runner: sandboxServiceRunner(netSlowServer.url.toString(), { networkTimeoutMs: 50 }),
    }
    const netRes = await runEditor({ file: noyau.file, code: official, scenario: null }, netDeps)
    unblockNet?.()
    expect(netRes).toMatchObject({ ok: false, error: 'timeout' })
  })

  test('indisponibilité du service (podman: false, serveur arrêté, erreur 500 sans fuite interne)', async () => {
    // 1. /health répond podman: false -> unavailable avant tout /run
    let runCalled = false
    const noPodmanServer = startFakeSandbox({
      checkPodman: async () => false,
      runInSandbox: async () => {
        runCalled = true
        return { exitCode: 0, stdout: '', stderr: '', durationMs: 1, timedOut: false }
      },
    })
    const noPodmanDeps = createEditorDeps({ sandboxUrl: noPodmanServer.url.toString(), root })
    const noPodmanRes = await runEditor({ file: noyau.file, code: official, scenario: null }, noPodmanDeps)
    expect(noPodmanRes).toMatchObject({ ok: false, error: 'unavailable' })
    expect(runCalled).toBe(false)

    // 2. Serveur arrêté -> available() === false et executePreparedEditorRun mappe en unavailable sans fuite d'URL
    const stoppedUrl = noPodmanServer.url.toString()
    await noPodmanServer.stop(true)
    const stoppedDeps = createEditorDeps({ sandboxUrl: stoppedUrl, root })
    expect(await stoppedDeps.runner.available()).toBe(false)
    const stoppedRun = await executePreparedEditorRun(
      { file: noyau.file, fileName: noyauFileName, official, code: official, scenario: null },
      stoppedDeps,
    )
    expect(stoppedRun).toMatchObject({ ok: false, error: 'unavailable' })
    if (!stoppedRun.ok) {
      expect(stoppedRun.messages[0]).not.toContain('127.0.0.1')
      expect(stoppedRun.messages[0]).not.toContain('http://')
    }

    // 3. Erreur interne 500 -> failed avec message générique en français sans fuite
    const failingServer = startFakeSandbox({
      runInSandbox: async () => {
        throw new Error('SECRET_INTERNAL_STACK_TRACE')
      },
    })
    const failingDeps = createEditorDeps({ sandboxUrl: failingServer.url.toString(), root })
    const failingRes = await runEditor({ file: noyau.file, code: official, scenario: null }, failingDeps)
    expect(failingRes).toMatchObject({ ok: false, error: 'failed' })
    if (!failingRes.ok) {
      expect(failingRes.messages[0]).not.toContain('SECRET_INTERNAL_STACK_TRACE')
      expect(failingRes.messages[0]).not.toContain('HTTP 500')
    }
  })

  test('createEditorDeps({ sandboxUrl: null }) désactive le service HTTP même si BUGDELOI_SANDBOX_URL est défini', () => {
    const prev = process.env.BUGDELOI_SANDBOX_URL
    process.env.BUGDELOI_SANDBOX_URL = 'http://127.0.0.1:19071'
    try {
      const envDeps = createEditorDeps({ root })
      expect(typeof envDeps.runner.runEditor).toBe('function')

      const disabledDeps = createEditorDeps({ sandboxUrl: null, root })
      expect(disabledDeps.runner.runEditor).toBeUndefined()
    } finally {
      if (prev === undefined) delete process.env.BUGDELOI_SANDBOX_URL
      else process.env.BUGDELOI_SANDBOX_URL = prev
    }
  })
})

test('une commande dont un enfant garde la sortie ouverte rend quand même sa réponse', async () => {
  const debut = performance.now()
  const r = await execAsync('sh', ['-c', 'echo ok; sleep 20 &'], 10_000)
  expect(r).toMatchObject({ exitCode: 0, stdout: 'ok\n', timedOut: false })
  expect(performance.now() - debut).toBeLessThan(5_000)
})

const podman = await podmanRunner(root).available()

test.skipIf(!podman)(
  'sandbox réelle : le seuil de 61 € porté à 100 € casse deux tests et annule le recouvrement du scénario',
  async () => {
    const edit = noyau.edits.find((e) => e.id === 'seuil-recouvrement-100')
    if (!edit) throw new Error('modification absente')
    const result = await runEditor(
      { file: noyau.file, code: applyQuickEdit(official, edit), scenario: noyau.scenario },
      createEditorDeps(),
    )
    if (!result.ok) throw new Error(result.messages.join('\n'))
    expect(
      result.comparison.tests
        .filter((t) => t.change === 'cassé')
        .map((t) => t.name)
        .sort(),
    ).toEqual(['TestFranchissementSeuilRecouvrement', 'TestSeuilRecouvrementInclus'])
    expect(result.modified.tests.some((t) => t.origin === 'oracle')).toBe(true)
    expect(result.comparison.outputs.find((o) => o.name === 'impôt_mis_en_recouvrement')).toEqual({
      name: 'impôt_mis_en_recouvrement',
      before: '66,00 €',
      after: '0,00 €',
      changed: true,
      status: 'modifiée',
    })
  },
  60_000,
)
