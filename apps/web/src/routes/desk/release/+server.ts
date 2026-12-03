import { deskDb } from '#lib/server/db.ts'
import { updateLease } from '#lib/server/desk.ts'
import { deskError } from '#lib/server/desk-http.ts'
import { deskInput, parseDeskInput } from '#lib/server/desk-input.ts'
import { notifyDeskUpdate } from '#lib/server/stream.ts'
import type { RequestHandler } from './$types'

export const trailingSlash = 'ignore'

export const POST: RequestHandler = async ({ url }) => {
  const input = parseDeskInput(url.searchParams, deskInput.release)
  if (!input) return deskError(400, 'invalid_parameters')

  const lease = await updateLease(deskDb(), input.lease, input.reason)
  if (lease) notifyDeskUpdate()
  return lease ? new Response(null, { status: 204 }) : deskError(410, 'lease_gone')
}
