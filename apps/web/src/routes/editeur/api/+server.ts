import type { EditorResponse } from '#lib/editor-presets.ts'
import {
  createEditorDeps,
  createEditorRateLimiter,
  createSemaphore,
  EDITOR_LIMITS,
  runEditor,
} from '#lib/server/editor-sandbox.ts'
import { CACHE } from '#lib/server/http.ts'
import type { RequestHandler } from './$types'

const deps = createEditorDeps()
const limit = createEditorRateLimiter()
const slots = createSemaphore(EDITOR_LIMITS.concurrency)
/** Corps JSON au plus : plafond du fichier soumis, échappements compris, et scénario. */
const MAX_BODY = EDITOR_LIMITS.maxBytes * 2 + 16 * 1024

function reply(body: EditorResponse, status: number, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { 'cache-control': CACHE.none, ...headers } })
}

/**
 * Teste une version modifiée d'un fichier du corpus contre la version officielle. Le code soumis
 * n'est ni stocké ni journalisé ; il est exécuté dans la sandbox Catala puis supprimé.
 */
export const POST: RequestHandler = async ({ request, getClientAddress }) => {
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
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return reply({ ok: false, error: 'invalid', messages: ['Objet JSON attendu.'] }, 400)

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
  try {
    const { file, code, scenario } = body as Record<string, unknown>
    const result = await runEditor({ file, code, scenario }, deps)
    const status = result.ok
      ? 200
      : {
          rejected: 422,
          invalid: 400,
          unavailable: 503,
          busy: 503,
          rate_limited: 429,
          timeout: 504,
          failed: 500,
        }[result.error]
    return reply(result, status)
  } finally {
    release()
  }
}
