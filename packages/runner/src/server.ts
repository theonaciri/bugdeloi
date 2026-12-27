import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, posix, resolve, sep } from 'node:path'
import {
  readImageLock,
  resolveSandboxImage,
  runInSandbox,
  type SandboxOptions,
  type SandboxResult,
} from './index.ts'

export const SANDBOX_DEFAULTS = {
  host: '127.0.0.1',
  port: 19071,
  maxTotalBytes: 384 * 1024,
  maxBodyBytes: 512 * 1024,
  maxFiles: 10,
  maxTimeoutMs: 10_000,
  defaultTimeoutMs: 10_000,
  memoryMb: 512,
  cpus: 1,
  maxConcurrency: 2,
} as const

export type SandboxRunMode = 'test' | 'editor'

export const EDITOR_RUN_MARKER = '@@BDL-RUN@@'

/** Script constant du mode `editor` : le fichier d'entrée et le champ d'application passent en arguments positionnels. */
const EDITOR_RUN_SCRIPT = [
  'f="$1"; s="$2"',
  'clerk test --json --color=never --backend=interpret --build-dir=/build/b --target-dir=/build/t "$f"',
  `printf '\\n${EDITOR_RUN_MARKER}\\n'`,
  'if [ "$s" != "-" ]; then clerk run --color=never --build-dir=/build/b --target-dir=/build/t -s "$s" "$f" 2>&1; fi',
].join('\n')

export interface SandboxRunPayload {
  files: Record<string, string>
  entryFile: string
  timeoutMs?: number
  /** Mode d'exécution : `'test'` (défaut, `clerk test`) ou `'editor'` (`clerk test --json` + `clerk run` optionnel). */
  mode?: SandboxRunMode
  /** Champ d'application du scénario (mode `'editor'` uniquement). */
  scenarioScope?: string | null
}

export interface SandboxHealthResponse {
  ok: true
  catala: string
  podman: boolean
}

export interface SandboxServerDeps {
  runInSandbox?: (options: SandboxOptions) => Promise<SandboxResult>
  checkPodman?: () => Promise<boolean>
  readCatalaVersion?: () => Promise<string>
  maxConcurrency?: number
}

export interface SandboxServerOptions extends SandboxServerDeps {
  host?: string
  port?: number
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost'])
const ALLOWED_EXTENSIONS = ['.catala_fr', '.catala_en', '.catala_pl'] as const
const SEGMENT_PATTERN = /^[\p{L}\p{N}_.-]+$/u
const SCOPE_NAME_PATTERN = /^\p{L}[\p{L}\p{N}_]{0,127}$/u
const ALLOWED_FENCES = new Set(['catala', 'catala-metadata'])
const INCLUSION_DIRECTIVE = /^\s*>\s*(?:Inclusion|Include)\s*:\s*(.+)$/iu
const EXTERNAL_KEYWORD = /\b(externe|external)\b/iu
// biome-ignore lint/suspicious/noControlCharactersInRegex: on refuse explicitement ces caractères de contrôle.
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u

/** Contrôle que l'adresse d'écoute est strictement locale (boucle locale uniquement). */
export function isLoopbackHost(host: string): boolean {
  const normalized = host
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
  return LOOPBACK_HOSTS.has(normalized)
}

/** Valide un nom de fichier relatif strict : pas de `..`, pas de chemin absolu, extension Catala. */
export function isValidRelativePath(filePath: string): boolean {
  if (typeof filePath !== 'string' || filePath.length === 0 || filePath.length > 200) return false
  if (
    filePath.includes('\0') ||
    filePath.includes('\\') ||
    filePath.includes(':') ||
    filePath.startsWith('/') ||
    filePath.endsWith('/')
  ) {
    return false
  }
  const segments = filePath.split('/')
  if (segments.length === 0 || segments.length > 10) return false
  for (const segment of segments) {
    if (
      segment.length === 0 ||
      segment === '.' ||
      segment === '..' ||
      segment.startsWith('-') ||
      !SEGMENT_PATTERN.test(segment)
    ) {
      return false
    }
  }
  return ALLOWED_EXTENSIONS.some((ext) => filePath.endsWith(ext))
}

/** Résout une cible d'inclusion relativement au dossier du fichier incluant, tout en conservant le confinement. */
function resolveInclusionTarget(includingFile: string, target: string): string | null {
  if (!isValidRelativePath(target)) return null
  const baseDir = posix.dirname(includingFile)
  const resolved = baseDir === '.' ? target : posix.join(baseDir, target)
  return isValidRelativePath(resolved) ? resolved : null
}

/**
 * Applique la liste blanche Catala (AGENTS.md §8) sur un fichier :
 * - encodage UTF-8 strict (aucun caractère isolé ni caractère de contrôle) ;
 * - refus de `catala-test-cli` et de tout bloc autre que `catala` / `catala-metadata` ;
 * - refus du mot-clé `externe` / `external` (code hôte arbitraire) ;
 * - refus de tout attribut autre que `#[test]` ;
 * - refus des directives `> Inclusion:` pointant hors des fichiers fournis.
 */
export function checkCatalaWhitelist(
  fileName: string,
  content: string,
  allFiles: ReadonlySet<string>,
): string[] {
  const errors: string[] = []
  if (!content.isWellFormed()) {
    errors.push(`${fileName} : encodage UTF-8 invalide (caractère isolé).`)
  }
  if (CONTROL_CHARS.test(content)) {
    errors.push(`${fileName} : caractère de contrôle interdit.`)
  }
  if (errors.length > 0) return errors

  let fenced = false
  const lines = content.split('\n')
  for (const [index, raw] of lines.entries()) {
    const line = raw.replace(/\r$/u, '')
    const at = `${fileName}:${index + 1}`
    const fence = /^\s*```(.*)$/u.exec(line)
    if (fence) {
      const info = (fence[1] ?? '').trim()
      if (!fenced) {
        if (!ALLOWED_FENCES.has(info)) {
          errors.push(
            `${at} : bloc « \`\`\`${info} » refusé ; seuls \`\`\`catala et \`\`\`catala-metadata sont autorisés.`,
          )
        }
        fenced = true
      } else {
        if (info.length > 0) {
          errors.push(`${at} : un bloc de code se ferme par \`\`\` seul.`)
        }
        fenced = false
      }
      continue
    }

    if (!fenced) {
      if (line.trimStart().startsWith('>')) {
        if (EXTERNAL_KEYWORD.test(line)) {
          errors.push(`${at} : le mot-clé « externe » est refusé (AGENTS.md §8).`)
        }
        const inclusion = INCLUSION_DIRECTIVE.exec(line)
        if (inclusion?.[1]) {
          const target = inclusion[1].trim()
          const resolvedTarget = resolveInclusionTarget(fileName, target)
          if (!resolvedTarget || !allFiles.has(resolvedTarget)) {
            errors.push(`${at} : inclusion « ${target.slice(0, 80)} » hors des fichiers fournis.`)
          }
        }
      }
      continue
    }

    const code = line.replace(/#(?!\[).*$/u, '')
    if (EXTERNAL_KEYWORD.test(code)) {
      errors.push(`${at} : le mot-clé « externe » est refusé (AGENTS.md §8).`)
    }
    for (const attribute of code.matchAll(/#\[([^\]]*)\]/gu)) {
      if (attribute[1]?.trim() !== 'test') {
        errors.push(`${at} : seul l’attribut #[test] est autorisé.`)
      }
    }
  }

  if (fenced) {
    errors.push(`${fileName} : bloc de code non fermé (\`\`\` manquant).`)
  }

  return errors.slice(0, 20)
}

export type ValidationResult =
  | {
      ok: true
      value: {
        files: Record<string, string>
        entryFile: string
        timeoutMs: number
        mode: SandboxRunMode
        scenarioScope: string | null
      }
    }
  | { ok: false; messages: string[] }

const ALLOWED_TOP_KEYS = new Set(['files', 'entryFile', 'timeoutMs', 'mode', 'scenarioScope'])

/** Valide la charge utile JSON de `POST /run`. */
export function validateRunPayload(raw: unknown): ValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, messages: ['Le corps JSON doit être un objet.'] }
  }
  const obj = raw as Record<string, unknown>
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_TOP_KEYS.has(key)) {
      return { ok: false, messages: [`Champ inconnu : « ${key} ».`] }
    }
  }

  const { files, entryFile, timeoutMs, mode, scenarioScope } = obj
  if (!files || typeof files !== 'object' || Array.isArray(files)) {
    return { ok: false, messages: ['Le champ « files » doit être un objet de fichiers.'] }
  }
  const entries = Object.entries(files as Record<string, unknown>)
  if (entries.length === 0) {
    return { ok: false, messages: ['Le champ « files » doit contenir au moins un fichier.'] }
  }
  if (entries.length > SANDBOX_DEFAULTS.maxFiles) {
    return {
      ok: false,
      messages: [`Trop de fichiers (${entries.length}) ; limite fixée à ${SANDBOX_DEFAULTS.maxFiles}.`],
    }
  }

  const errors: string[] = []
  const validatedFiles: Record<string, string> = {}
  const fileNames = new Set<string>()
  let totalBytes = 0

  for (const [name, content] of entries) {
    if (!isValidRelativePath(name)) {
      errors.push(`Nom de fichier invalide ou interdit : « ${name.slice(0, 80)} ».`)
      continue
    }
    if (typeof content !== 'string') {
      errors.push(`${name} : le contenu doit être une chaîne de caractères.`)
      continue
    }
    totalBytes += Buffer.byteLength(content, 'utf8')
    fileNames.add(name)
    validatedFiles[name] = content
  }

  const reportedCollisions = new Set<string>()
  for (const name of fileNames) {
    const segments = name.split('/')
    for (let i = 1; i < segments.length; i++) {
      const prefix = segments.slice(0, i).join('/')
      if (fileNames.has(prefix) && !reportedCollisions.has(prefix)) {
        reportedCollisions.add(prefix)
        errors.push(
          `Conflit de chemin : « ${prefix} » est utilisé à la fois comme fichier et comme répertoire.`,
        )
      }
    }
  }

  if (totalBytes > SANDBOX_DEFAULTS.maxTotalBytes) {
    errors.push(
      `Taille totale trop grande (${totalBytes} octets) ; limite fixée à ${SANDBOX_DEFAULTS.maxTotalBytes} octets.`,
    )
  }

  if (typeof entryFile !== 'string' || !isValidRelativePath(entryFile)) {
    errors.push('Le champ « entryFile » doit désigner un chemin relatif Catala valide.')
  } else if (!Object.hasOwn(validatedFiles, entryFile)) {
    errors.push(`Le fichier d’entrée « ${entryFile} » est absent de « files ».`)
  }

  let effectiveTimeout: number = SANDBOX_DEFAULTS.defaultTimeoutMs
  if (timeoutMs !== undefined) {
    if (typeof timeoutMs !== 'number' || !Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
      errors.push('Le champ « timeoutMs » doit être un entier strictement positif.')
    } else {
      effectiveTimeout = Math.min(timeoutMs, SANDBOX_DEFAULTS.maxTimeoutMs)
    }
  }

  let effectiveMode: SandboxRunMode = 'test'
  if (mode !== undefined) {
    if (mode !== 'test' && mode !== 'editor') {
      errors.push('Le champ « mode » doit valoir « test » ou « editor ».')
    } else {
      effectiveMode = mode
    }
  }

  let effectiveScenarioScope: string | null = null
  if (scenarioScope !== undefined && scenarioScope !== null) {
    if (effectiveMode !== 'editor') {
      errors.push('Le champ « scenarioScope » n’est autorisé qu’en mode « editor ».')
    } else if (typeof scenarioScope !== 'string' || !SCOPE_NAME_PATTERN.test(scenarioScope)) {
      errors.push('Le champ « scenarioScope » doit être un identifiant Catala valide.')
    } else {
      effectiveScenarioScope = scenarioScope
    }
  }

  if (errors.length > 0) {
    return { ok: false, messages: errors.slice(0, 20) }
  }

  for (const [name, content] of Object.entries(validatedFiles)) {
    const fileErrors = checkCatalaWhitelist(name, content, fileNames)
    if (fileErrors.length > 0) {
      errors.push(...fileErrors)
      if (errors.length >= 20) break
    }
  }

  if (errors.length > 0) {
    return { ok: false, messages: errors.slice(0, 20) }
  }

  return {
    ok: true,
    value: {
      files: validatedFiles,
      entryFile: entryFile as string,
      timeoutMs: effectiveTimeout,
      mode: effectiveMode,
      scenarioScope: effectiveScenarioScope,
    },
  }
}

class PayloadTooLargeError extends Error {}
class InvalidUtf8Error extends Error {}

async function readJsonBody(request: Request, maxBytes: number): Promise<unknown> {
  const declaredLength = request.headers.get('content-length')
  if (declaredLength !== null) {
    const parsed = Number(declaredLength)
    if (Number.isFinite(parsed) && parsed > maxBytes) {
      throw new PayloadTooLargeError('Corps de requête trop volumineux.')
    }
  }

  if (!request.body) {
    throw new SyntaxError('Corps de requête vide.')
  }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        throw new PayloadTooLargeError('Corps de requête trop volumineux.')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }

  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(merged)
  } catch {
    throw new InvalidUtf8Error('Le corps de la requête n’est pas un encodage UTF-8 valide.')
  }

  return JSON.parse(text)
}

function createSemaphore(limit: number) {
  let active = 0
  return {
    tryAcquire(): (() => void) | null {
      if (active >= limit) return null
      active += 1
      let released = false
      return () => {
        if (!released) {
          released = true
          active -= 1
        }
      }
    },
    get active(): number {
      return active
    },
  }
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  })
}

function isUnavailableError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return /Podman rootless indisponible|Image locale Catala introuvable|Verrou de l’image Catala invalide|requiert Linux/u.test(
    error.message,
  )
}

interface SandboxLifecycle {
  isShuttingDown(): boolean
  beginShutdown(): void
  abortActiveRuns(): void
  readonly signal: AbortSignal
  trackRun(promise: Promise<void>): void
  trackTempDir(dir: string): void
  untrackTempDir(dir: string): void
  waitForActiveRuns(timeoutMs: number): Promise<boolean>
  cleanupRemainingTempDirs(): Promise<void>
}

function createSandboxLifecycle(): SandboxLifecycle {
  let shuttingDown = false
  const controller = new AbortController()
  const activeRuns = new Set<Promise<void>>()
  const activeTempDirs = new Set<string>()

  return {
    isShuttingDown: () => shuttingDown,
    beginShutdown() {
      shuttingDown = true
    },
    abortActiveRuns() {
      if (!controller.signal.aborted) {
        controller.abort()
      }
    },
    get signal() {
      return controller.signal
    },
    trackRun(promise: Promise<void>) {
      activeRuns.add(promise)
      void promise.finally(() => {
        activeRuns.delete(promise)
      })
    },
    trackTempDir(dir: string) {
      activeTempDirs.add(dir)
    },
    untrackTempDir(dir: string) {
      activeTempDirs.delete(dir)
    },
    async waitForActiveRuns(timeoutMs: number): Promise<boolean> {
      if (activeRuns.size === 0) return true
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        const drained = Promise.allSettled([...activeRuns]).then(() => true)
        const timedOut = new Promise<boolean>((resolvePromise) => {
          timer = setTimeout(() => resolvePromise(false), timeoutMs)
        })
        return await Promise.race([drained, timedOut])
      } finally {
        if (timer) clearTimeout(timer)
      }
    },
    async cleanupRemainingTempDirs(): Promise<void> {
      const dirs = [...activeTempDirs]
      await Promise.all(
        dirs.map(async (dir) => {
          try {
            await rm(dir, { recursive: true, force: true })
            activeTempDirs.delete(dir)
          } catch (error) {
            console.error('[bugdeloi-sandbox] nettoyage du dossier temporaire impossible:', dir, error)
          }
        }),
      )
    },
  }
}

function createSandboxHandlerInternal(deps: SandboxServerDeps = {}, lifecycle?: SandboxLifecycle) {
  const runner = deps.runInSandbox ?? runInSandbox
  const checkPodman =
    deps.checkPodman ??
    (() =>
      resolveSandboxImage().then(
        () => true,
        () => false,
      ))
  const readCatalaVersion = deps.readCatalaVersion ?? (async () => (await readImageLock()).catala)
  const semaphore = createSemaphore(deps.maxConcurrency ?? SANDBOX_DEFAULTS.maxConcurrency)

  return async function handleRequest(request: Request): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/health') {
      if (request.method !== 'GET') {
        return jsonResponse({ error: 'method_not_allowed' }, 405, { allow: 'GET' })
      }
      const [catala, podman] = await Promise.all([
        readCatalaVersion().catch(() => 'unknown'),
        checkPodman().catch(() => false),
      ])
      const payload: SandboxHealthResponse = { ok: true, catala, podman }
      return jsonResponse(payload, 200)
    }

    if (url.pathname === '/run') {
      if (request.method !== 'POST') {
        return jsonResponse({ error: 'method_not_allowed' }, 405, { allow: 'POST' })
      }
      if (lifecycle?.isShuttingDown()) {
        return jsonResponse(
          { error: 'unavailable', messages: ['Service bugdeloi-sandbox en cours d’arrêt.'] },
          503,
        )
      }

      let rawBody: unknown
      try {
        rawBody = await readJsonBody(request, SANDBOX_DEFAULTS.maxBodyBytes)
      } catch (error) {
        if (error instanceof PayloadTooLargeError) {
          return jsonResponse({ error: 'payload_too_large', messages: [error.message] }, 413)
        }
        if (error instanceof InvalidUtf8Error) {
          return jsonResponse({ error: 'invalid_utf8', messages: [error.message] }, 400)
        }
        return jsonResponse({ error: 'invalid_json', messages: ['Corps JSON invalide ou illisible.'] }, 400)
      }

      const validation = validateRunPayload(rawBody)
      if (!validation.ok) {
        return jsonResponse({ error: 'invalid_request', messages: validation.messages }, 400)
      }

      if (lifecycle?.isShuttingDown()) {
        return jsonResponse(
          { error: 'unavailable', messages: ['Service bugdeloi-sandbox en cours d’arrêt.'] },
          503,
        )
      }

      const release = semaphore.tryAcquire()
      if (!release) {
        return jsonResponse(
          {
            error: 'busy',
            messages: ['Trop d’exécutions simultanées dans la sandbox ; réessayez dans un instant.'],
          },
          429,
          { 'retry-after': '2' },
        )
      }

      let tempRoot: string | null = null
      const runPromise = (async (): Promise<Response> => {
        try {
          tempRoot = await mkdtemp(join(tmpdir(), 'bugdeloi-sandbox-'))
          lifecycle?.trackTempDir(tempRoot)
          await chmod(tempRoot, 0o700)

          const workDir = join(tempRoot, 'work')
          await mkdir(workDir, { mode: 0o755 })
          await chmod(workDir, 0o755)

          const resolvedWorkDir = resolve(workDir)
          for (const [relPath, content] of Object.entries(validation.value.files)) {
            const dest = resolve(resolvedWorkDir, relPath)
            if (!dest.startsWith(`${resolvedWorkDir}${sep}`)) {
              return jsonResponse(
                { error: 'invalid_request', messages: ['Chemin hors du dossier temporaire.'] },
                400,
              )
            }
            const parent = dirname(dest)
            if (parent !== resolvedWorkDir) {
              await mkdir(parent, { recursive: true, mode: 0o755 })
            }
            await writeFile(dest, content, { encoding: 'utf8', mode: 0o644 })
          }

          const command =
            validation.value.mode === 'editor'
              ? [
                  'sh',
                  '-c',
                  EDITOR_RUN_SCRIPT,
                  'editeur',
                  validation.value.entryFile,
                  validation.value.scenarioScope ?? '-',
                ]
              : ['clerk', 'test', '--color=never', validation.value.entryFile]

          const signals: AbortSignal[] = []
          if (lifecycle?.signal) signals.push(lifecycle.signal)
          if (request.signal) signals.push(request.signal)
          const runSignal =
            signals.length === 0 ? undefined : signals.length === 1 ? signals[0] : AbortSignal.any(signals)

          const result = await runner({
            workdir: resolvedWorkDir,
            command,
            timeoutMs: validation.value.timeoutMs,
            memoryMb: SANDBOX_DEFAULTS.memoryMb,
            cpus: SANDBOX_DEFAULTS.cpus,
            network: false,
            signal: runSignal,
          })

          return jsonResponse(
            {
              exitCode: result.exitCode,
              stdout: result.stdout,
              stderr: result.stderr,
              durationMs: result.durationMs,
              timedOut: result.timedOut,
            },
            200,
          )
        } catch (error) {
          if (error instanceof Error && error.name === 'AbortError') {
            return jsonResponse(
              { error: 'unavailable', messages: ['Exécution interrompue par l’arrêt du service.'] },
              503,
            )
          }
          if (isUnavailableError(error)) {
            return jsonResponse(
              { error: 'unavailable', messages: ['Sandbox Catala / Podman indisponible.'] },
              503,
            )
          }
          console.error('[bugdeloi-sandbox]', error)
          return jsonResponse({ error: 'execution_failed', messages: ['L’exécution Catala a échoué.'] }, 500)
        } finally {
          release()
          if (tempRoot) {
            try {
              await rm(tempRoot, { recursive: true, force: true })
              lifecycle?.untrackTempDir(tempRoot)
            } catch (error) {
              console.error('[bugdeloi-sandbox] nettoyage du dossier temporaire impossible:', tempRoot, error)
            }
          }
        }
      })()

      lifecycle?.trackRun(
        runPromise.then(
          () => undefined,
          () => undefined,
        ),
      )
      return await runPromise
    }

    return jsonResponse({ error: 'not_found' }, 404)
  }
}

/** Crée le gestionnaire HTTP (`fetch`) du service `bugdeloi-sandbox`. */
export function createSandboxHandler(deps: SandboxServerDeps = {}) {
  return createSandboxHandlerInternal(deps)
}

export interface SandboxServerHandle {
  readonly server: ReturnType<typeof Bun.serve>
  readonly url: URL
  readonly hostname: string | undefined
  readonly port: number | undefined
  stop(closeActiveConnections?: boolean): Promise<void>
  shutdown(options?: { drainTimeoutMs?: number; cleanupTimeoutMs?: number }): Promise<void>
}

/** Démarre le serveur HTTP local `bugdeloi-sandbox` (boucle locale uniquement). */
export function startSandboxServer(options: SandboxServerOptions = {}): SandboxServerHandle {
  const host = options.host ?? SANDBOX_DEFAULTS.host
  if (!isLoopbackHost(host)) {
    throw new Error(
      `Adresse d’écoute refusée (« ${host} ») : bugdeloi-sandbox n’écoute que sur la boucle locale (127.0.0.1, ::1, localhost).`,
    )
  }
  const port = options.port ?? SANDBOX_DEFAULTS.port
  if (!Number.isSafeInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Port d’écoute invalide : ${String(port)}.`)
  }

  const lifecycle = createSandboxLifecycle()
  const fetch = createSandboxHandlerInternal(options, lifecycle)
  const server = Bun.serve({
    hostname: host,
    port,
    fetch,
    idleTimeout: 30,
  })

  let shutdownPromise: Promise<void> | null = null
  const shutdown = (shutdownOptions: { drainTimeoutMs?: number; cleanupTimeoutMs?: number } = {}) => {
    if (shutdownPromise) return shutdownPromise
    const drainTimeoutMs = shutdownOptions.drainTimeoutMs ?? 11_000
    const cleanupTimeoutMs = shutdownOptions.cleanupTimeoutMs ?? 2_000

    shutdownPromise = (async () => {
      lifecycle.beginShutdown()
      const gracefulStop = server.stop(false)
      const drained = await lifecycle.waitForActiveRuns(drainTimeoutMs)
      if (!drained) {
        lifecycle.abortActiveRuns()
        await lifecycle.waitForActiveRuns(cleanupTimeoutMs)
      }
      await lifecycle.cleanupRemainingTempDirs()
      await Promise.race([
        gracefulStop,
        new Promise<void>((resolvePromise) => setTimeout(resolvePromise, 500)),
      ])
      await server.stop(true)
    })()
    return shutdownPromise
  }

  return {
    server,
    get url() {
      return server.url
    },
    get hostname() {
      return server.hostname
    },
    get port() {
      return server.port
    },
    stop: (closeActiveConnections?: boolean) => server.stop(closeActiveConnections),
    shutdown,
  }
}

function parsePortEnv(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return SANDBOX_DEFAULTS.port
  const parsed = Number(raw)
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`BUGDELOI_SANDBOX_PORT invalide : « ${raw} ».`)
  }
  return parsed
}

if (import.meta.main) {
  const host = process.env.BUGDELOI_SANDBOX_HOST?.trim() || SANDBOX_DEFAULTS.host
  const port = parsePortEnv(process.env.BUGDELOI_SANDBOX_PORT)
  const server = startSandboxServer({ host, port })
  console.info(`[bugdeloi-sandbox] écoute sur http://${server.hostname}:${server.port}`)

  const shutdown = () => {
    void server.shutdown({ drainTimeoutMs: 11_000, cleanupTimeoutMs: 2_000 }).finally(() => process.exit(0))
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
