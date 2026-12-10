import type { EditorApiResponse, EditorResponse } from '#lib/editor-presets.ts'
import {
  createEditorDeps,
  createEditorJobQueue,
  createEditorRateLimiter,
  createSemaphore,
  EDITOR_LIMITS,
  type EditorDeps,
  executePreparedEditorRun,
  JOB_ID_PATTERN,
  parseEditorPayload,
  prepareEditorRun,
} from '#lib/server/editor-sandbox.ts'
import { CACHE } from '#lib/server/http.ts'
import type { RequestHandler } from './$types'

/** Corps JSON au plus : plafond du fichier soumis, échappements compris, et scénario. */
const MAX_BODY = EDITOR_LIMITS.maxBytes * 2 + 16 * 1024

function reply(body: EditorApiResponse, status: number, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { 'cache-control': CACHE.none, ...headers } })
}

function statusForResult(result: EditorResponse): number {
  if (result.ok) return 200
  return {
    rejected: 422,
    invalid: 400,
    unavailable: 503,
    busy: 503,
    rate_limited: 429,
    timeout: 504,
    failed: 500,
  }[result.error]
}

/** Fabrique testable des gestionnaires `POST` (mise en file `202`) et `GET ?job=…`. */
export function _createEditorHandlers(
  deps: EditorDeps,
  options: { concurrency?: number; perMinute?: number; ttlMs?: number; maxJobs?: number } = {},
) {
  const limit = createEditorRateLimiter(options.perMinute ?? EDITOR_LIMITS.perMinute)
  const slots = createSemaphore(options.concurrency ?? EDITOR_LIMITS.concurrency)
  const jobs = createEditorJobQueue({ ttlMs: options.ttlMs, maxJobs: options.maxJobs })

  const post: RequestHandler = async ({ request, getClientAddress }) => {
    if (!(request.headers.get('content-type') ?? '').startsWith('application/json'))
      return reply({ ok: false, error: 'invalid', messages: ['Corps JSON attendu.'] }, 415)
    const declared = Number(request.headers.get('content-length') ?? '0')
    if (declared > MAX_BODY)
      return reply({ ok: false, error: 'rejected', messages: ['Requête trop volumineuse.'] }, 413)

    let address = ''
    try {
      address = getClientAddress()
    } catch {
      // Sans adresse fournie par l'adaptateur, les requêtes partagent le même quota.
    }
    const retry = limit(address)
    if (retry !== null)
      return reply(
        {
          ok: false,
          error: 'rate_limited',
          messages: ['Trop d’essais en une minute. Réessayez dans un instant.'],
        },
        429,
        { 'retry-after': String(retry) },
      )

    const text = await request.text()
    if (text.length > MAX_BODY)
      return reply({ ok: false, error: 'rejected', messages: ['Requête trop volumineuse.'] }, 413)
    let body: unknown
    try {
      body = JSON.parse(text)
    } catch {
      return reply({ ok: false, error: 'invalid', messages: ['JSON illisible.'] }, 400)
    }
    const parsed = parseEditorPayload(body)
    if (!parsed.ok) return reply({ ok: false, error: 'invalid', messages: parsed.messages }, 400)

    const prepared = await prepareEditorRun(parsed.value, deps, { signal: request.signal })
    if (!prepared.ok) return reply(prepared.response, statusForResult(prepared.response))

    const release = slots.tryAcquire()
    if (!release)
      return reply(
        {
          ok: false,
          error: 'busy',
          messages: ['La sandbox est occupée par d’autres essais. Réessayez dans quelques secondes.'],
        },
        503,
        { 'retry-after': '5' },
      )

    const jobId = jobs.submit(() => executePreparedEditorRun(prepared.prepared, deps), release)
    return reply({ ok: true, status: 'pending', jobId }, 202)
  }

  const get: RequestHandler = async ({ url }) => {
    const jobId = url.searchParams.get('job') ?? ''
    if (!JOB_ID_PATTERN.test(jobId)) {
      return reply({ ok: false, error: 'invalid', messages: ['Identifiant d’essai invalide.'] }, 400)
    }
    const entry = jobs.get(jobId)
    if (!entry) {
      return reply({ ok: false, error: 'invalid', messages: ['Essai inconnu ou expiré.'] }, 404)
    }
    if (entry.status === 'pending') {
      return reply({ ok: true, status: 'pending' }, 200)
    }
    return reply(entry.result, statusForResult(entry.result))
  }

  return { POST: post, GET: get, slots, jobs }
}

const handlers = _createEditorHandlers(createEditorDeps())

/**
 * Valide et met en file un essai d'une version modifiée d'un fichier du corpus contre la version
 * officielle (`202 Accepted` + `jobId`). Le code soumis n'est ni stocké ni journalisé.
 */
export const POST: RequestHandler = handlers.POST

/** Retourne l'état (`pending`) ou le résultat final d'un essai mis en file (`?job=<jobId>`). */
export const GET: RequestHandler = handlers.GET
