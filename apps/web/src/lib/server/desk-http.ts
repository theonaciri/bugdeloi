import { isIP } from 'node:net'
import { json } from '@sveltejs/kit'

const WINDOW_MS = 60_000
/** Débit par adresse et par minute des routes publiques qui partagent ce limiteur (/controle, /api/mcp). */
export const DEFAULT_MAX_REQUESTS = 30
const MAX_CLIENTS = 4096

export function deskError(status: number, error: string, headers?: HeadersInit) {
  return json({ error }, { status, headers })
}

export function deskUnavailable() {
  return process.env.DESK_ENABLED !== '1'
}

export function createDeskRateLimiter(maxRequests = DEFAULT_MAX_REQUESTS) {
  const requests = new Map<string, number>()
  let windowEnd = 0

  return (address: string, now = Date.now()) => {
    if (now >= windowEnd) {
      requests.clear()
      windowEnd = now + WINDOW_MS
    }
    const ip = isIP(address) ? address : ''
    const count = requests.get(ip)
    if ((count ?? 0) >= maxRequests || (count === undefined && requests.size >= MAX_CLIENTS)) {
      return deskError(429, 'rate_limited', { 'retry-after': String(Math.ceil((windowEnd - now) / 1000)) })
    }
    requests.set(ip, (count ?? 0) + 1)
    return null
  }
}

/** Le guichet n'impose ni débit ni budget de tâches : seule la disponibilité du service est contrôlée. */
export function guardDesk() {
  if (deskUnavailable()) return deskError(503, 'desk_unavailable')
  return null
}
