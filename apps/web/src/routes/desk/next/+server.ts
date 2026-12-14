import { json } from '@sveltejs/kit'
import { deskDb } from '#lib/server/db.ts'
import { claimTasks } from '#lib/server/desk.ts'
import { clientAddress, deskError, deskTaskBudget } from '#lib/server/desk-http.ts'
import { parseDeskNextInput } from '#lib/server/desk-input.ts'
import { notifyDeskUpdate } from '#lib/server/stream.ts'
import type { RequestHandler } from './$types'

export const trailingSlash = 'ignore'

export const GET: RequestHandler = async ({ url, getClientAddress }) => {
  const input = parseDeskNextInput(url.searchParams)
  if (!input) return deskError(400, 'invalid_parameters')

  const address = clientAddress(getClientAddress)
  const granted = deskTaskBudget.take(address, input.limit)
  if (granted === 0)
    return deskError(429, 'task_budget_exhausted', { 'retry-after': String(deskTaskBudget.retryAfter()) })
  let claims: Awaited<ReturnType<typeof claimTasks>> = []
  try {
    claims = await claimTasks(deskDb(), { ...input, limit: granted })
  } finally {
    deskTaskBudget.refund(address, granted - claims.length)
  }
  if (claims.length === 0) return new Response(null, { status: 204 })

  notifyDeskUpdate()
  if (claims.length === 1 && claims[0]) {
    return json({ ...claims[0], count: 1, tasks: claims })
  }
  return json({ count: claims.length, tasks: claims })
}

// SvelteKit appelle normalement GET pour HEAD. HEAD ne doit jamais prendre de bail.
export const HEAD: RequestHandler = () => new Response(null, { headers: { allow: 'GET, HEAD' } })
