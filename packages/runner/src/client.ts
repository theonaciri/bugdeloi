import { SANDBOX_CLEANUP_TIMEOUT_MS, SANDBOX_PREP_BUDGET_MS, type SandboxResult } from './index.ts'
import { SANDBOX_DEFAULTS, type SandboxHealthResponse, type SandboxRunPayload } from './server.ts'

export type { SandboxHealthResponse, SandboxResult, SandboxRunPayload }

export type SandboxServiceErrorCode = 'unavailable' | 'timeout' | 'busy' | 'invalid' | 'failed'

export interface SandboxServiceErrorOptions {
  code: SandboxServiceErrorCode
  status?: number
  messages?: string[]
  retryAfterSec?: number
  cause?: unknown
}

export class SandboxServiceError extends Error {
  readonly code: SandboxServiceErrorCode
  readonly status?: number
  readonly messages: string[]
  readonly retryAfterSec?: number

  constructor(message: string, options: SandboxServiceErrorOptions) {
    super(message, { cause: options.cause })
    this.name = 'SandboxServiceError'
    this.code = options.code
    this.status = options.status
    this.messages = options.messages ?? [message]
    this.retryAfterSec = options.retryAfterSec
  }
}

export interface SandboxClientOptions {
  /** Délai réseau maximal côté client (ms). Par défaut : `timeoutMs + SANDBOX_PREP_BUDGET_MS + SANDBOX_CLEANUP_TIMEOUT_MS + 2000` (ou `SANDBOX_PREP_BUDGET_MS + 2000` ms pour `/health`). */
  networkTimeoutMs?: number
  /** Fonction `fetch` injectable pour les tests. */
  fetch?: typeof fetch
}

const HTTP_MARGIN_MS = 2_000
const MAX_TIMEOUT_MS = 2_147_483_647

function resolveNetworkTimeoutMs(value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > MAX_TIMEOUT_MS) {
    throw new SandboxServiceError('Délai réseau invalide pour bugdeloi-sandbox.', { code: 'invalid' })
  }
  return Math.ceil(value)
}

function buildEndpointUrl(baseUrl: string, pathname: '/run' | '/health'): string {
  let parsed: URL
  try {
    parsed = new URL(baseUrl)
  } catch (cause) {
    throw new SandboxServiceError(`URL du service sandbox invalide : « ${baseUrl} ».`, {
      code: 'invalid',
      cause,
    })
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SandboxServiceError('Le protocole du service sandbox doit être http ou https.', {
      code: 'invalid',
    })
  }
  parsed.pathname = pathname
  parsed.search = ''
  parsed.hash = ''
  return parsed.toString()
}

function parseMessages(body: unknown): string[] {
  if (body && typeof body === 'object' && Array.isArray((body as { messages?: unknown }).messages)) {
    return (body as { messages: unknown[] }).messages.filter(
      (item): item is string => typeof item === 'string' && item.length > 0,
    )
  }
  return []
}

function isSandboxResult(value: unknown): value is SandboxResult {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    typeof v.exitCode === 'number' &&
    typeof v.stdout === 'string' &&
    typeof v.stderr === 'string' &&
    typeof v.durationMs === 'number' &&
    typeof v.timedOut === 'boolean'
  )
}

function isAbortOrTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return error.name === 'TimeoutError' || error.name === 'AbortError'
}

/** Exécute `clerk test` via le service local `bugdeloi-sandbox` (`POST /run`). */
export async function runViaSandboxService(
  url: string,
  payload: SandboxRunPayload,
  options: SandboxClientOptions = {},
): Promise<SandboxResult> {
  const endpoint = buildEndpointUrl(url, '/run')
  const requestedTimeout =
    typeof payload.timeoutMs === 'number' && Number.isFinite(payload.timeoutMs) && payload.timeoutMs > 0
      ? Math.min(payload.timeoutMs, SANDBOX_DEFAULTS.maxTimeoutMs)
      : SANDBOX_DEFAULTS.defaultTimeoutMs
  const networkTimeoutMs = resolveNetworkTimeoutMs(
    options.networkTimeoutMs,
    requestedTimeout + SANDBOX_PREP_BUDGET_MS + SANDBOX_CLEANUP_TIMEOUT_MS + HTTP_MARGIN_MS,
  )
  const fetchFn = options.fetch ?? globalThis.fetch

  const signal = AbortSignal.timeout(networkTimeoutMs)
  let response: Response
  try {
    response = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
      signal,
    })
  } catch (error) {
    if (signal.aborted || isAbortOrTimeout(error)) {
      throw new SandboxServiceError('Délai réseau dépassé lors de l’appel à bugdeloi-sandbox.', {
        code: 'timeout',
        cause: error,
      })
    }
    throw new SandboxServiceError('Le service local bugdeloi-sandbox est indisponible.', {
      code: 'unavailable',
      cause: error,
    })
  }

  if (response.ok) {
    let body: unknown
    try {
      body = await response.json()
    } catch (error) {
      if (signal.aborted || isAbortOrTimeout(error)) {
        throw new SandboxServiceError('Délai réseau dépassé lors de la lecture de bugdeloi-sandbox.', {
          code: 'timeout',
          cause: error,
        })
      }
      throw new SandboxServiceError(`Réponse JSON invalide de bugdeloi-sandbox (HTTP ${response.status}).`, {
        code: 'failed',
        status: response.status,
        cause: error,
      })
    }
    if (!isSandboxResult(body)) {
      throw new SandboxServiceError('Format de résultat inattendu de bugdeloi-sandbox.', {
        code: 'failed',
        status: response.status,
      })
    }
    return body
  }

  let body: unknown = null
  try {
    body = await response.json()
  } catch (error) {
    if (signal.aborted || isAbortOrTimeout(error)) {
      throw new SandboxServiceError('Délai réseau dépassé lors de la lecture de bugdeloi-sandbox.', {
        code: 'timeout',
        cause: error,
      })
    }
  }

  const messages = parseMessages(body)
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get('retry-after'))
    throw new SandboxServiceError(
      messages[0] ?? 'La sandbox est momentanément saturée ; réessayez dans un instant.',
      {
        code: 'busy',
        status: 429,
        messages,
        retryAfterSec: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
      },
    )
  }
  if (response.status === 400 || response.status === 413) {
    throw new SandboxServiceError(messages[0] ?? 'Requête refusée par la sandbox.', {
      code: 'invalid',
      status: response.status,
      messages,
    })
  }
  if (response.status === 503) {
    throw new SandboxServiceError(messages[0] ?? 'La sandbox Catala est indisponible.', {
      code: 'unavailable',
      status: 503,
      messages,
    })
  }

  throw new SandboxServiceError(messages[0] ?? `Erreur de la sandbox Catala (HTTP ${response.status}).`, {
    code: 'failed',
    status: response.status,
    messages,
  })
}

/** Interroge `GET /health` du service local `bugdeloi-sandbox`. */
export async function checkSandboxServiceHealth(
  url: string,
  options: SandboxClientOptions = {},
): Promise<SandboxHealthResponse> {
  const endpoint = buildEndpointUrl(url, '/health')
  const networkTimeoutMs = resolveNetworkTimeoutMs(
    options.networkTimeoutMs,
    SANDBOX_PREP_BUDGET_MS + HTTP_MARGIN_MS,
  )
  const fetchFn = options.fetch ?? globalThis.fetch

  const signal = AbortSignal.timeout(networkTimeoutMs)
  let response: Response
  try {
    response = await fetchFn(endpoint, {
      method: 'GET',
      signal,
    })
  } catch (error) {
    if (signal.aborted || isAbortOrTimeout(error)) {
      throw new SandboxServiceError('Délai dépassé lors du contrôle de santé de bugdeloi-sandbox.', {
        code: 'timeout',
        cause: error,
      })
    }
    throw new SandboxServiceError('Le service local bugdeloi-sandbox est indisponible.', {
      code: 'unavailable',
      cause: error,
    })
  }

  if (!response.ok) {
    throw new SandboxServiceError(`Contrôle de santé en échec (HTTP ${response.status}).`, {
      code: response.status === 503 ? 'unavailable' : 'failed',
      status: response.status,
    })
  }

  let body: unknown
  try {
    body = await response.json()
  } catch (error) {
    if (signal.aborted || isAbortOrTimeout(error)) {
      throw new SandboxServiceError('Délai dépassé lors du contrôle de santé de bugdeloi-sandbox.', {
        code: 'timeout',
        cause: error,
      })
    }
    throw new SandboxServiceError('Réponse /health invalide.', {
      code: 'failed',
      status: response.status,
      cause: error,
    })
  }

  if (
    !body ||
    typeof body !== 'object' ||
    (body as { ok?: unknown }).ok !== true ||
    typeof (body as { catala?: unknown }).catala !== 'string' ||
    typeof (body as { podman?: unknown }).podman !== 'boolean'
  ) {
    throw new SandboxServiceError('Format /health inattendu.', {
      code: 'failed',
      status: response.status,
    })
  }

  return body as SandboxHealthResponse
}
