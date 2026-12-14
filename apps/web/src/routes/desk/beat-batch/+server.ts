import { json } from '@sveltejs/kit'
import { deskDb } from '#lib/server/db.ts'
import { renewLeases } from '#lib/server/desk.ts'
import { deskError } from '#lib/server/desk-http.ts'
import { parseBeatBatch } from '#lib/server/desk-input.ts'
import { notifyDeskUpdate } from '#lib/server/stream.ts'
import type { RequestHandler } from './$types'

export const trailingSlash = 'ignore'

export const POST: RequestHandler = async ({ request, url }) => {
  if (request.headers.get('origin') !== url.origin) return deskError(403, 'invalid_origin')
  const leases = parseBeatBatch(await request.json().catch(() => null))
  if (!leases) return deskError(400, 'invalid_parameters')
  const results = await renewLeases(deskDb(), leases)
  if (results.some((result) => result.status === 200)) notifyDeskUpdate()
  return json({ results })
}
