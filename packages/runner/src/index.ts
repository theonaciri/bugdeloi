import { randomUUID } from 'node:crypto'
import { realpath, stat } from 'node:fs/promises'
import { arch, type } from 'node:os'

export interface SandboxOptions {
  workdir: string
  command: string[]
  timeoutMs: number
  memoryMb: number
  cpus: number
  network: false
  signal?: AbortSignal
}

export interface SandboxResult {
  exitCode: number
  stdout: string
  stderr: string
  durationMs: number
  timedOut: boolean
}

/** Seule une exécution locale fournit la référence résolue par Podman. */
export interface SandboxExecution extends SandboxResult {
  imageRef: string
}

const lockFile = new URL('../../../infra/catala/image.lock.json', import.meta.url)
const digestPattern = /^sha256:[a-f0-9]{64}$/
const outputLimit = 16 * 1024 * 1024
/** Budget global (ms) pour la préparation Podman (`podman info` + `podman image inspect`). */
export const SANDBOX_PREP_BUDGET_MS = 5_000
/** Délai maximal (ms) accordé à `podman rm --force` lors du nettoyage après timeout ou annulation. */
export const SANDBOX_CLEANUP_TIMEOUT_MS = 3_000

async function runPodmanCommand(
  args: string[],
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ exitCode: number; stdout: string; stderr: string; timedOut: boolean; aborted: boolean }> {
  if (signal?.aborted) {
    return { exitCode: -1, stdout: '', stderr: '', timedOut: false, aborted: true }
  }
  let child: ReturnType<typeof Bun.spawn>
  try {
    child = Bun.spawn(['podman', ...args], {
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { exitCode: -1, stdout: '', stderr: message, timedOut: false, aborted: false }
  }

  let timedOut = false
  let aborted = false
  const killChild = () => {
    try {
      child.kill('SIGKILL')
    } catch {
      // Le processus peut déjà être terminé.
    }
  }
  const onAbort = () => {
    aborted = true
    killChild()
  }
  signal?.addEventListener('abort', onAbort, { once: true })
  const timer = setTimeout(() => {
    timedOut = true
    killChild()
  }, timeoutMs)

  try {
    const [exitCode, stdout, stderr] = await Promise.all([
      child.exited,
      child.stdout instanceof ReadableStream ? new Response(child.stdout).text() : Promise.resolve(''),
      child.stderr instanceof ReadableStream ? new Response(child.stderr).text() : Promise.resolve(''),
    ])
    return { exitCode, stdout, stderr, timedOut, aborted }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

export async function readImageLock() {
  const value = await Bun.file(lockFile).json()
  if (
    !value ||
    typeof value.catala !== 'string' ||
    !/^\d+\.\d+\.\d+$/.test(value.catala) ||
    value.image !== `localhost/bugdeloi-catala:${value.catala}` ||
    typeof value.digest !== 'string' ||
    !digestPattern.test(value.digest) ||
    !['arm64', 'amd64'].includes(value.arch)
  ) {
    throw new Error('Verrou de l’image Catala invalide.')
  }
  const { catala, image, digest, arch: architecture } = value
  return { catala, image, digest, arch: architecture } as {
    catala: string
    image: string
    digest: string
    arch: 'arm64' | 'amd64'
  }
}

async function resolveSandboxImageInfo(
  options: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<{ id: string; imageRef: string }> {
  const budgetMs =
    typeof options.timeoutMs === 'number' && Number.isSafeInteger(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : SANDBOX_PREP_BUDGET_MS
  const deadline = performance.now() + budgetMs
  const remainingMs = (stage: string) => {
    const remaining = Math.floor(deadline - performance.now())
    if (remaining <= 0) {
      throw new Error(`Podman rootless indisponible (délai dépassé${stage}).`)
    }
    return remaining
  }
  const { image, digest, arch: architecture } = await readImageLock()
  const nativeArch = arch() === 'x64' ? 'amd64' : arch()
  if (type() !== 'Linux' || architecture !== nativeArch) {
    throw new Error(`L’image verrouillée requiert Linux ${architecture}.`)
  }
  const rootless = await runPodmanCommand(
    ['info', '--format', '{{.Host.Security.Rootless}}'],
    remainingMs(''),
    options.signal,
  )
  if (rootless.aborted) {
    throw new DOMException('Vérification Podman annulée.', 'AbortError')
  }
  if (rootless.timedOut) {
    throw new Error('Podman rootless indisponible (délai dépassé).')
  }
  if (rootless.exitCode !== 0 || rootless.stdout.trim() !== 'true') {
    throw new Error(`Podman rootless indisponible. ${rootless.stderr.trim()}`)
  }
  const inspectFormat = '{{.Digest}} {{.Id}} {{.Architecture}}'
  // Podman peut indexer une image locale construite par tag seulement. Dans ce
  // cas, comparer le digest du manifeste puis exécuter par ID immuable.
  const imageRef = `${image.split(':')[0]}@${digest}`
  for (const reference of [imageRef, image]) {
    const info = await runPodmanCommand(
      ['image', 'inspect', '--format', inspectFormat, reference],
      remainingMs(' lors de l’inspection de l’image'),
      options.signal,
    )
    if (info.aborted) {
      throw new DOMException('Inspection de l’image Podman annulée.', 'AbortError')
    }
    if (info.timedOut) {
      throw new Error('Podman rootless indisponible (délai dépassé lors de l’inspection de l’image).')
    }
    const [actualDigest, id, actualArch] = info.stdout.trim().split(' ')
    if (
      info.exitCode === 0 &&
      actualDigest === digest &&
      actualArch === architecture &&
      id &&
      /^[a-f0-9]{64}$/.test(id)
    ) {
      return { id, imageRef }
    }
  }
  throw new Error(`Image locale Catala introuvable pour le digest ${digest}.`)
}

export async function resolveSandboxImage(
  options: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<string> {
  return (await resolveSandboxImageInfo(options)).id
}

async function readOutput(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0
  let truncated = false
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const remaining = outputLimit - bytes
    text += decoder.decode(value.subarray(0, remaining), { stream: true })
    bytes += Math.min(remaining, value.length)
    truncated ||= value.length > remaining
  }
  return text + decoder.decode() + (truncated ? '\n[Sortie tronquée à 16 Mio]\n' : '')
}

export async function runInSandbox(options: SandboxOptions): Promise<SandboxExecution> {
  const { workdir, command, timeoutMs, memoryMb, cpus, network } = options
  if (
    typeof workdir !== 'string' ||
    workdir.length === 0 ||
    /[\0,\r\n]/.test(workdir) ||
    !Array.isArray(command) ||
    typeof command[0] !== 'string' ||
    command[0].length === 0 ||
    command[0].startsWith('-') ||
    Array.from(command).some((arg) => typeof arg !== 'string' || arg.includes('\0')) ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs <= 0 ||
    timeoutMs > 2_147_483_647 ||
    !Number.isSafeInteger(memoryMb) ||
    memoryMb <= 0 ||
    !Number.isFinite(cpus) ||
    cpus < 0.01 ||
    network !== false
  ) {
    throw new TypeError('Paramètres de sandbox invalides.')
  }
  const source = await realpath(workdir)
  if (/[\0,\r\n]/.test(source) || !(await stat(source)).isDirectory()) {
    throw new TypeError('Le dossier de travail est invalide.')
  }
  if (options.signal?.aborted) {
    throw new DOMException('Exécution annulée.', 'AbortError')
  }
  const { id: image, imageRef } = await resolveSandboxImageInfo({ signal: options.signal })
  if (options.signal?.aborted) {
    throw new DOMException('Exécution annulée.', 'AbortError')
  }
  const name = `bugdeloi-catala-${randomUUID()}`
  const started = performance.now()
  const child = Bun.spawn(
    [
      'podman',
      'run',
      '--rm',
      '--name',
      name,
      '--pull=never',
      '--network=none',
      '--read-only',
      '--read-only-tmpfs=false',
      '--security-opt=no-new-privileges',
      '--cap-drop=ALL',
      '--http-proxy=false',
      '--log-driver=none',
      '--ipc=private',
      '--user=65534:65534',
      '--tmpfs=/tmp:rw,nodev,nosuid,size=128m,mode=1777',
      '--tmpfs=/build:rw,nodev,nosuid,exec,size=1g,mode=1777',
      `--memory=${memoryMb}m`,
      `--memory-swap=${memoryMb}m`,
      `--cpus=${cpus}`,
      '--pids-limit=128',
      `--timeout=${Math.ceil(timeoutMs / 1000) + 1}`,
      '--env=CLERK_BUILD_DIR=/build',
      '--env=CLERK_TARGET_DIR=/build/targets',
      '--workdir=/work',
      '--mount',
      `type=bind,src=${source},dst=/work,ro,bind-nonrecursive`,
      image,
      ...command,
    ],
    { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
  )
  let timedOut = false
  let aborted = false
  const killChild = () => {
    try {
      child.kill('SIGKILL')
    } catch {
      // Le processus peut déjà être terminé.
    }
  }
  const onAbort = () => {
    aborted = true
    killChild()
  }
  options.signal?.addEventListener('abort', onAbort, { once: true })
  if (options.signal?.aborted) {
    onAbort()
  }
  const timer = setTimeout(() => {
    timedOut = true
    killChild()
  }, timeoutMs)
  const stopped = child.exited.then(async (exitCode) => {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
    if (timedOut || aborted) {
      const cleanup = await runPodmanCommand(
        ['rm', '--force', '--time=0', '--ignore', name],
        SANDBOX_CLEANUP_TIMEOUT_MS,
      )
      if (cleanup.timedOut) {
        throw new Error('Nettoyage de la sandbox impossible (délai dépassé).')
      }
      if (cleanup.exitCode !== 0) {
        throw new Error(`Nettoyage de la sandbox impossible. ${cleanup.stderr.trim()}`)
      }
    }
    return exitCode
  })
  const [exitCode, stdout, stderr] = await Promise.all([
    stopped,
    readOutput(child.stdout),
    readOutput(child.stderr),
  ])
  if (aborted && !timedOut) {
    throw new DOMException('Exécution annulée.', 'AbortError')
  }
  return { exitCode, stdout, stderr, durationMs: Math.round(performance.now() - started), timedOut, imageRef }
}
