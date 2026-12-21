import { travailDb } from '#lib/server/db.ts'
import { guardDesk } from '#lib/server/desk-http.ts'
import { CACHE } from '#lib/server/http.ts'
import { mcpOriginAllowed, serveMcp } from '#lib/server/mcp.ts'
import { notifyDeskUpdate } from '#lib/server/stream.ts'
import { travailSurface } from '#lib/server/travail-mcp.ts'
import type { RequestHandler } from './$types'

const headers = { 'cache-control': CACHE.none }

/** Guichet MCP. Aucune limite de débit : une flotte entière peut partager une adresse. */
export const POST: RequestHandler = async ({ request, url }) => {
  if (!mcpOriginAllowed(request, url.origin)) return new Response(null, { status: 403, headers })
  return guardDesk() ?? serveMcp(request, url.origin, travailSurface(travailDb, notifyDeskUpdate), true)
}

/** Pas de flux serveur : le transport HTTP sans session répond 405, comme le prévoit le protocole. */
export const GET: RequestHandler = () =>
  new Response(null, { status: 405, headers: { ...headers, allow: 'POST' } })
