import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { checkSandboxServiceHealth, runViaSandboxService, SandboxServiceError } from './client.ts'
import type { SandboxExecution, SandboxOptions } from './index.ts'
import {
  checkCatalaWhitelist,
  isLoopbackHost,
  isValidRelativePath,
  SANDBOX_DEFAULTS,
  startSandboxServer,
  validateRunPayload,
} from './server.ts'

const TEST_IMAGE = `localhost/test@sha256:${'a'.repeat(64)}`
const VALID_CATALA = [
  '#### Article 1|LEGIARTI000000000001',
  '',
  '```catala',
  "#[test] déclaration champ d'application Essai:",
  '  résultat valeur contenu entier',
  '',
  "champ d'application Essai:",
  '  définition valeur égal à 42',
  '  assertion valeur = 42',
  '```',
  '',
].join('\n')

const runningServers: Array<ReturnType<typeof startSandboxServer>> = []

afterEach(async () => {
  while (runningServers.length > 0) {
    const server = runningServers.pop()
    if (server) await server.stop(true)
  }
})

function startTestServer(options: Parameters<typeof startSandboxServer>[0] = {}) {
  const server = startSandboxServer({
    host: '127.0.0.1',
    port: 0,
    readCatalaVersion: async () => '1.3.2',
    checkPodman: async () => true,
    ...options,
  })
  runningServers.push(server)
  return server
}

describe('contrôle de boucle locale et chemins', () => {
  test('refuse toute adresse hors boucle locale', () => {
    expect(isLoopbackHost('127.0.0.1')).toBe(true)
    expect(isLoopbackHost('::1')).toBe(true)
    expect(isLoopbackHost('[::1]')).toBe(true)
    expect(isLoopbackHost('localhost')).toBe(true)
    expect(isLoopbackHost('0.0.0.0')).toBe(false)
    expect(isLoopbackHost('::')).toBe(false)
    expect(isLoopbackHost('192.168.1.10')).toBe(false)
    expect(isLoopbackHost('bugdeloi.theonaciri.fr')).toBe(false)
    expect(() => startSandboxServer({ host: '0.0.0.0', port: 0 })).toThrow(/boucle locale/u)
  })

  test('valide les chemins relatifs stricts et rejette les traversées', () => {
    expect(isValidRelativePath('article_197.catala_fr')).toBe(true)
    expect(isValidRelativePath('cgi/titre1/article_197.catala_fr')).toBe(true)
    expect(isValidRelativePath('Smoke.catala_en')).toBe(true)

    expect(isValidRelativePath('../secret.catala_fr')).toBe(false)
    expect(isValidRelativePath('cgi/../../etc/passwd.catala_fr')).toBe(false)
    expect(isValidRelativePath('/etc/passwd.catala_fr')).toBe(false)
    expect(isValidRelativePath('cgi\\article.catala_fr')).toBe(false)
    expect(isValidRelativePath('./article.catala_fr')).toBe(false)
    expect(isValidRelativePath('-flag.catala_fr')).toBe(false)
    expect(isValidRelativePath('clerk.toml')).toBe(false)
    expect(isValidRelativePath('script.sh')).toBe(false)
    expect(isValidRelativePath('')).toBe(false)
  })
})

describe('validation de la charge utile et liste blanche §8', () => {
  test('accepte une charge utile valide et plafonne timeoutMs à 10 000 ms', () => {
    const res = validateRunPayload({
      files: { 'essai.catala_fr': VALID_CATALA },
      entryFile: 'essai.catala_fr',
      timeoutMs: 60_000,
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.value.timeoutMs).toBe(SANDBOX_DEFAULTS.maxTimeoutMs)
      expect(res.value.entryFile).toBe('essai.catala_fr')
    }
  })

  test('refuse le mot-clé externe dans le code et les directives', () => {
    const inCode = ['```catala', 'déclaration module Hôte externe', '```'].join('\n')
    const inDirective = '> Module Hôte externe\n\n```catala\n```'
    const inEnglish = '```catala\ndeclaration scope Foo external\n```'

    expect(checkCatalaWhitelist('a.catala_fr', inCode, new Set(['a.catala_fr']))).not.toEqual([])
    expect(checkCatalaWhitelist('a.catala_fr', inDirective, new Set(['a.catala_fr']))).not.toEqual([])
    expect(checkCatalaWhitelist('a.catala_fr', inEnglish, new Set(['a.catala_fr']))).not.toEqual([])
  })

  test('refuse les blocs catala-test-cli et les attributs autres que #[test]', () => {
    const cliBlock = '```catala-test-cli\n$ catala interpret foo.catala_fr\n```'
    expect(checkCatalaWhitelist('a.catala_fr', cliBlock, new Set(['a.catala_fr']))).not.toEqual([])

    const badAttr =
      "```catala\n#[unknown] déclaration champ d'application A:\n  résultat x contenu entier\n```"
    expect(checkCatalaWhitelist('a.catala_fr', badAttr, new Set(['a.catala_fr']))).not.toEqual([])
  })

  test('refuse les inclusions hors des fichiers fournis', () => {
    const badInclude = '> Inclusion: ../secret.catala_fr\n'
    expect(checkCatalaWhitelist('a.catala_fr', badInclude, new Set(['a.catala_fr']))).not.toEqual([])

    const missingInclude = '> Inclusion: manquant.catala_fr\n'
    expect(checkCatalaWhitelist('a.catala_fr', missingInclude, new Set(['a.catala_fr']))).not.toEqual([])

    const okInclude = '> Inclusion: lib.catala_fr\n'
    expect(checkCatalaWhitelist('a.catala_fr', okInclude, new Set(['a.catala_fr', 'lib.catala_fr']))).toEqual(
      [],
    )

    // Inclusion relative depuis un sous-dossier
    const subInclude = '> Inclusion: b.catala_fr\n'
    expect(
      checkCatalaWhitelist('cgi/a.catala_fr', subInclude, new Set(['cgi/a.catala_fr', 'cgi/b.catala_fr'])),
    ).toEqual([])
    expect(
      checkCatalaWhitelist('cgi/a.catala_fr', subInclude, new Set(['cgi/a.catala_fr', 'b.catala_fr'])),
    ).not.toEqual([])
    expect(
      checkCatalaWhitelist(
        'cgi/a.catala_fr',
        '> Inclusion: ../b.catala_fr\n',
        new Set(['cgi/a.catala_fr', 'b.catala_fr']),
      ),
    ).not.toEqual([])
  })

  test('refuse les collisions entre fichiers et répertoires quel que soit leur ordre', () => {
    expect(
      validateRunPayload({
        files: {
          'a.catala_fr': VALID_CATALA,
          'a.catala_fr/b.catala_fr': VALID_CATALA,
        },
        entryFile: 'a.catala_fr',
      }).ok,
    ).toBe(false)

    expect(
      validateRunPayload({
        files: {
          'a.catala_fr/b.catala_fr': VALID_CATALA,
          'a.catala_fr': VALID_CATALA,
        },
        entryFile: 'a.catala_fr',
      }).ok,
    ).toBe(false)

    // Plusieurs fichiers dans un même répertoire restent acceptés
    expect(
      validateRunPayload({
        files: {
          'cgi/a.catala_fr': VALID_CATALA,
          'cgi/b.catala_fr': VALID_CATALA,
        },
        entryFile: 'cgi/a.catala_fr',
      }).ok,
    ).toBe(true)
  })

  test('refuse UTF-8 mal formé et caractères de contrôle', () => {
    const loneSurrogate = '```catala\n# \uD800\n```'
    expect(checkCatalaWhitelist('a.catala_fr', loneSurrogate, new Set(['a.catala_fr']))).not.toEqual([])

    const withNul = '```catala\n# \u0000\n```'
    expect(checkCatalaWhitelist('a.catala_fr', withNul, new Set(['a.catala_fr']))).not.toEqual([])
  })

  test('refuse plus de 10 fichiers ou plus de 384 Kio au total', () => {
    const tooMany: Record<string, string> = {}
    for (let i = 0; i <= SANDBOX_DEFAULTS.maxFiles; i++) {
      tooMany[`f${i}.catala_fr`] = VALID_CATALA
    }
    const resMany = validateRunPayload({ files: tooMany, entryFile: 'f0.catala_fr' })
    expect(resMany.ok).toBe(false)

    const bigContent = `# ${'a'.repeat(SANDBOX_DEFAULTS.maxTotalBytes + 1)}\n`
    const resBig = validateRunPayload({
      files: { 'gros.catala_fr': bigContent },
      entryFile: 'gros.catala_fr',
    })
    expect(resBig.ok).toBe(false)
  })

  test('refuse entryFile absent de files ou champ inconnu', () => {
    expect(
      validateRunPayload({
        files: { 'a.catala_fr': VALID_CATALA },
        entryFile: 'b.catala_fr',
      }).ok,
    ).toBe(false)

    expect(
      validateRunPayload({
        files: { 'a.catala_fr': VALID_CATALA },
        entryFile: 'a.catala_fr',
        extra: true,
      }).ok,
    ).toBe(false)
  })
})

describe('serveur HTTP et client bugdeloi-sandbox', () => {
  test('GET /health renvoie la version Catala et l’état Podman', async () => {
    const server = startTestServer({
      readCatalaVersion: async () => '1.3.2',
      checkPodman: async () => false,
    })

    const health = await checkSandboxServiceHealth(server.url.toString())
    expect(health).toEqual({ ok: true, catala: '1.3.2', podman: false })

    const wrongMethod = await fetch(new URL('/health', server.url), { method: 'POST' })
    expect(wrongMethod.status).toBe(405)
  })

  test('POST /run écrit dans un dossier temporaire isolé (0700), appelle le runner et nettoie ensuite', async () => {
    const captured: {
      options?: SandboxOptions
      content: string
      workdir: string
      parentDir: string
      parentMode: number
    } = {
      content: '',
      workdir: '',
      parentDir: '',
      parentMode: 0,
    }

    const server = startTestServer({
      runInSandbox: async (options) => {
        captured.options = options
        captured.workdir = options.workdir
        captured.parentDir = dirname(options.workdir)
        captured.parentMode = (await stat(captured.parentDir)).mode & 0o777
        captured.content = await readFile(join(options.workdir, 'cgi/essai.catala_fr'), 'utf8')
        return {
          imageRef: TEST_IMAGE,
          exitCode: 0,
          stdout: '1 test passed\n',
          stderr: '',
          durationMs: 42,
          timedOut: false,
        }
      },
    })

    const result = await runViaSandboxService(server.url.toString(), {
      files: { 'cgi/essai.catala_fr': VALID_CATALA },
      entryFile: 'cgi/essai.catala_fr',
      timeoutMs: 25_000,
    })

    expect(result).toEqual({
      exitCode: 0,
      stdout: '1 test passed\n',
      stderr: '',
      durationMs: 42,
      timedOut: false,
    })
    expect(captured.content).toBe(VALID_CATALA)
    expect(captured.parentMode).toBe(0o700)
    expect(captured.options).toBeDefined()
    expect(captured.options?.command).toEqual(['clerk', 'test', '--color=never', 'cgi/essai.catala_fr'])
    expect(captured.options?.timeoutMs).toBe(10_000)
    expect(captured.options?.memoryMb).toBe(512)
    expect(captured.options?.cpus).toBe(1)
    expect(captured.options?.network).toBe(false)
    // Le dossier parent et le sous-dossier de travail doivent avoir été supprimés dans le finally.
    expect(existsSync(captured.workdir)).toBe(false)
    expect(existsSync(captured.parentDir)).toBe(false)
  })

  test('POST /run rejette traversée de chemin, externe, taille excessive et UTF-8 invalide', async () => {
    const server = startTestServer({
      runInSandbox: async () => {
        throw new Error('ne doit pas être appelé')
      },
    })

    // Traversée de chemin
    await expect(
      runViaSandboxService(server.url.toString(), {
        files: { '../evil.catala_fr': VALID_CATALA },
        entryFile: '../evil.catala_fr',
      }),
    ).rejects.toMatchObject({ code: 'invalid', status: 400 })

    // Mot-clé externe
    await expect(
      runViaSandboxService(server.url.toString(), {
        files: { 'a.catala_fr': '```catala\nmodule Foo externe\n```' },
        entryFile: 'a.catala_fr',
      }),
    ).rejects.toMatchObject({ code: 'invalid', status: 400 })

    // Corps brut > 512 Kio -> 413
    const hugeResp = await fetch(new URL('/run', server.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        files: { 'a.catala_fr': `# ${'x'.repeat(SANDBOX_DEFAULTS.maxBodyBytes)}` },
        entryFile: 'a.catala_fr',
      }),
    })
    expect(hugeResp.status).toBe(413)

    // Octets UTF-8 invalides -> 400
    const badUtf8 = await fetch(new URL('/run', server.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]),
    })
    expect(badUtf8.status).toBe(400)
  })

  test('limite de concurrence : rejette la 3e exécution simultanée avec 429', async () => {
    const blockers: Array<() => void> = []
    let started = 0
    let allowMore = false

    const server = startTestServer({
      maxConcurrency: 2,
      runInSandbox: async (): Promise<SandboxExecution> => {
        started += 1
        if (!allowMore) {
          if (started > 2) {
            throw new Error('Une 3e exécution simultanée ne devrait pas entrer dans le runner.')
          }
          await new Promise<void>((resolve) => {
            blockers.push(resolve)
          })
        }
        return {
          imageRef: TEST_IMAGE,
          exitCode: 0,
          stdout: 'ok',
          stderr: '',
          durationMs: 10,
          timedOut: false,
        }
      },
    })

    const payload = { files: { 'a.catala_fr': VALID_CATALA }, entryFile: 'a.catala_fr' }
    const req1 = runViaSandboxService(server.url.toString(), payload)
    const req2 = runViaSandboxService(server.url.toString(), payload)

    try {
      // Attendre (de façon bornée) que les deux premières exécutions soient entrées dans le runner.
      const deadline = Date.now() + 2_000
      while (started < 2 && Date.now() < deadline) {
        await Bun.sleep(5)
      }
      expect(started).toBe(2)

      // La 3e requête doit être rejetée en 429 (code 'busy').
      let busyError: unknown = null
      try {
        await runViaSandboxService(server.url.toString(), payload)
      } catch (error) {
        busyError = error
      }
      expect(busyError).toBeInstanceOf(SandboxServiceError)
      expect((busyError as SandboxServiceError).code).toBe('busy')
      expect((busyError as SandboxServiceError).status).toBe(429)
      expect((busyError as SandboxServiceError).retryAfterSec).toBe(2)
    } finally {
      allowMore = true
      while (blockers.length > 0) {
        blockers.pop()?.()
      }
      await Promise.allSettled([req1, req2])
    }

    const [r1, r2] = await Promise.all([req1, req2])
    expect(r1.exitCode).toBe(0)
    expect(r2.exitCode).toBe(0)

    // Après libération, le serveur doit de nouveau accepter une exécution.
    const r3 = await runViaSandboxService(server.url.toString(), payload)
    expect(r3.exitCode).toBe(0)
  })

  test('renvoie 503 / unavailable quand Podman ou le service est indisponible', async () => {
    const server = startTestServer({
      runInSandbox: async () => {
        throw new Error('Podman rootless indisponible.')
      },
    })

    await expect(
      runViaSandboxService(server.url.toString(), {
        files: { 'a.catala_fr': VALID_CATALA },
        entryFile: 'a.catala_fr',
      }),
    ).rejects.toMatchObject({ code: 'unavailable', status: 503 })

    // Serveur arrêté -> erreur réseau typée 'unavailable'
    const stoppedUrl = server.url.toString()
    await server.stop(true)
    await expect(
      runViaSandboxService(stoppedUrl, {
        files: { 'a.catala_fr': VALID_CATALA },
        entryFile: 'a.catala_fr',
      }),
    ).rejects.toMatchObject({ code: 'unavailable' })
  })

  test('client : gère le timeout réseau proprement', async () => {
    const gate: { unblock?: () => void } = {}
    const server = startTestServer({
      runInSandbox: async () => {
        await new Promise<void>((resolve) => {
          gate.unblock = resolve
        })
        return { imageRef: TEST_IMAGE, exitCode: 0, stdout: '', stderr: '', durationMs: 500, timedOut: false }
      },
    })

    try {
      await expect(
        runViaSandboxService(
          server.url.toString(),
          { files: { 'a.catala_fr': VALID_CATALA }, entryFile: 'a.catala_fr' },
          { networkTimeoutMs: 50 },
        ),
      ).rejects.toMatchObject({ code: 'timeout' })
    } finally {
      gate.unblock?.()
    }
  })

  test('client : conserve le classement HTTP pour un corps d’erreur non JSON', async () => {
    const fetch429 = (async () =>
      new Response('Too Many Requests', {
        status: 429,
        headers: { 'retry-after': '2', 'content-type': 'text/plain' },
      })) as unknown as typeof fetch

    await expect(
      runViaSandboxService(
        'http://127.0.0.1:19071',
        { files: { 'a.catala_fr': VALID_CATALA }, entryFile: 'a.catala_fr' },
        { fetch: fetch429 },
      ),
    ).rejects.toMatchObject({ code: 'busy', status: 429, retryAfterSec: 2 })

    const fetch413 = (async () =>
      new Response('Payload Too Large', {
        status: 413,
        headers: { 'content-type': 'text/plain' },
      })) as unknown as typeof fetch

    await expect(
      runViaSandboxService(
        'http://127.0.0.1:19071',
        { files: { 'a.catala_fr': VALID_CATALA }, entryFile: 'a.catala_fr' },
        { fetch: fetch413 },
      ),
    ).rejects.toMatchObject({ code: 'invalid', status: 413 })
  })

  test('client : classe un délai dépassé pendant la lecture du corps (/run et /health) en timeout', async () => {
    const stallingFetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          init?.signal?.addEventListener(
            'abort',
            () => {
              controller.error(init.signal?.reason ?? new DOMException('Timed out', 'TimeoutError'))
            },
            { once: true },
          )
        },
      })
      return new Response(stream, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }) as unknown as typeof fetch

    await expect(
      runViaSandboxService(
        'http://127.0.0.1:19071',
        { files: { 'a.catala_fr': VALID_CATALA }, entryFile: 'a.catala_fr' },
        { fetch: stallingFetch, networkTimeoutMs: 40 },
      ),
    ).rejects.toMatchObject({ code: 'timeout' })

    await expect(
      checkSandboxServiceHealth('http://127.0.0.1:19071', {
        fetch: stallingFetch,
        networkTimeoutMs: 40,
      }),
    ).rejects.toMatchObject({ code: 'timeout' })

    // Un corps 200 complet mais JSON invalide reste classé en 'failed'.
    const badJsonFetch = (async () =>
      new Response('not-json', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as unknown as typeof fetch

    await expect(
      runViaSandboxService(
        'http://127.0.0.1:19071',
        { files: { 'a.catala_fr': VALID_CATALA }, entryFile: 'a.catala_fr' },
        { fetch: badJsonFetch },
      ),
    ).rejects.toMatchObject({ code: 'failed', status: 200 })

    await expect(
      checkSandboxServiceHealth('http://127.0.0.1:19071', { fetch: badJsonFetch }),
    ).rejects.toMatchObject({ code: 'failed', status: 200 })
  })

  test('arrêt gracieux : attend le nettoyage des exécutions actives et supprime le dossier temporaire', async () => {
    let entered = false
    let capturedParentDir = ''
    let aborted = false
    const gate: { unblock?: () => void } = {}

    const server = startTestServer({
      runInSandbox: async (options) => {
        entered = true
        capturedParentDir = dirname(options.workdir)
        await new Promise<void>((resolve, reject) => {
          gate.unblock = resolve
          options.signal?.addEventListener(
            'abort',
            () => {
              aborted = true
              reject(new DOMException('Annulé', 'AbortError'))
            },
            { once: true },
          )
        })
        return { imageRef: TEST_IMAGE, exitCode: 0, stdout: '', stderr: '', durationMs: 10, timedOut: false }
      },
    })

    const runPromise = runViaSandboxService(server.url.toString(), {
      files: { 'a.catala_fr': VALID_CATALA },
      entryFile: 'a.catala_fr',
    })
    const runOutcome = runPromise.then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    )

    try {
      const deadline = Date.now() + 2_000
      while (!entered && Date.now() < deadline) {
        await Bun.sleep(5)
      }
      expect(entered).toBe(true)
      expect(existsSync(capturedParentDir)).toBe(true)

      await server.shutdown({ drainTimeoutMs: 50, cleanupTimeoutMs: 500 })
      const outcome = await runOutcome
      expect(outcome.ok).toBe(false)
      if (!outcome.ok) {
        expect(outcome.error).toBeInstanceOf(SandboxServiceError)
        expect((outcome.error as SandboxServiceError).code).toBe('unavailable')
      }
      expect(aborted).toBe(true)
      expect(existsSync(capturedParentDir)).toBe(false)
    } finally {
      gate.unblock?.()
    }
  })

  test('client : rejette un networkTimeoutMs hors plage avec SandboxServiceError(invalid)', async () => {
    await expect(
      runViaSandboxService(
        'http://127.0.0.1:19071',
        { files: { 'a.catala_fr': VALID_CATALA }, entryFile: 'a.catala_fr' },
        { networkTimeoutMs: -1 },
      ),
    ).rejects.toMatchObject({ name: 'SandboxServiceError', code: 'invalid' })

    await expect(
      checkSandboxServiceHealth('http://127.0.0.1:19071', { networkTimeoutMs: 0 }),
    ).rejects.toMatchObject({ name: 'SandboxServiceError', code: 'invalid' })
  })

  test('client : refuse les URL hors boucle locale ou avec identifiants', async () => {
    for (const badUrl of [
      'http://example.com:19071',
      'http://0.0.0.0:19071',
      'https://192.168.1.5:19071',
      'http://user:pass@127.0.0.1:19071',
      'ftp://127.0.0.1:19071',
    ]) {
      await expect(
        runViaSandboxService(badUrl, { files: { 'a.catala_fr': VALID_CATALA }, entryFile: 'a.catala_fr' }),
      ).rejects.toMatchObject({ name: 'SandboxServiceError', code: 'invalid' })
      await expect(checkSandboxServiceHealth(badUrl)).rejects.toMatchObject({
        name: 'SandboxServiceError',
        code: 'invalid',
      })
    }
  })

  test('mode editor : valide scenarioScope et exécute clerk test --json + clerk run', async () => {
    let capturedCommand: string[] | undefined
    const server = startTestServer({
      runInSandbox: async (options) => {
        capturedCommand = options.command
        return {
          imageRef: TEST_IMAGE,
          exitCode: 0,
          stdout: '{"test-results":[]}\n@@BDL-RUN@@\n',
          stderr: '',
          durationMs: 5,
          timedOut: false,
        }
      },
    })

    const res = await runViaSandboxService(server.url.toString(), {
      files: { 'a.catala_fr': VALID_CATALA },
      entryFile: 'a.catala_fr',
      mode: 'editor',
      scenarioScope: 'ScénarioÉditeurBugDeLoi',
    })
    expect(res.exitCode).toBe(0)
    expect(capturedCommand?.slice(0, 2)).toEqual(['sh', '-c'])
    expect(capturedCommand?.slice(3)).toEqual(['editeur', 'a.catala_fr', 'ScénarioÉditeurBugDeLoi'])

    // scenarioScope invalide ou hors mode editor -> 400
    await expect(
      runViaSandboxService(server.url.toString(), {
        files: { 'a.catala_fr': VALID_CATALA },
        entryFile: 'a.catala_fr',
        mode: 'editor',
        scenarioScope: 'Bad;rm -rf /',
      }),
    ).rejects.toMatchObject({ code: 'invalid', status: 400 })

    await expect(
      runViaSandboxService(server.url.toString(), {
        files: { 'a.catala_fr': VALID_CATALA },
        entryFile: 'a.catala_fr',
        scenarioScope: 'MonScope',
      }),
    ).rejects.toMatchObject({ code: 'invalid', status: 400 })
  })

  test('client : propage AbortSignal et classe l’annulation en aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(
      runViaSandboxService(
        'http://127.0.0.1:19071',
        { files: { 'a.catala_fr': VALID_CATALA }, entryFile: 'a.catala_fr' },
        { signal: controller.signal },
      ),
    ).rejects.toMatchObject({ name: 'SandboxServiceError', code: 'aborted' })

    await expect(
      checkSandboxServiceHealth('http://127.0.0.1:19071', { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'SandboxServiceError', code: 'aborted' })
  })
})
