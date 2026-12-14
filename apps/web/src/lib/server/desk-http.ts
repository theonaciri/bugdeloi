import { isIP } from 'node:net'
import { json } from '@sveltejs/kit'

const WINDOW_MS = 60_000
/** Débit par adresse et par minute des routes publiques qui partagent ce limiteur (/controle, /api/mcp). */
export const DEFAULT_MAX_REQUESTS = 30
/** Débit par adresse et par minute du guichet (/desk/*) seul. Une meute de cent agents enchaîne prises,
 *  battements groupés et remises : 600 laisse de la marge sans relever les autres routes. */
export const DESK_MAX_REQUESTS = 600
/** Tâches qu'une même adresse peut réserver par heure, tous pseudos confondus (proposition à ajuster).
 *  Un pseudo se choisit librement : ce plafond par adresse empêche d'accaparer le catalogue en changeant
 *  de pseudo. 2 000 permet un lot de 1 000 et son réapprovisionnement dans l'heure. */
export const DESK_TASKS_PER_HOUR = 2000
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

const limitDesk = createDeskRateLimiter(DESK_MAX_REQUESTS)

/**
 * Budget de tâches par adresse sur une fenêtre glissante d'une heure, en mémoire comme le limiteur de débit.
 * `take` accorde au plus ce qui reste ; `refund` rend la part non attribuée (catalogue épuisé, plafond du
 * pseudo atteint), pour ne décompter que les baux réellement donnés.
 */
export function createDeskTaskBudget(maxTasks = DESK_TASKS_PER_HOUR, windowMs = 3_600_000) {
  const used = new Map<string, number>()
  let windowEnd = 0
  function roll(now: number) {
    if (now >= windowEnd) {
      used.clear()
      windowEnd = now + windowMs
    }
  }
  return {
    take(address: string, requested: number, now = Date.now()) {
      roll(now)
      const ip = isIP(address) ? address : ''
      const current = used.get(ip) ?? 0
      if (current === 0 && !used.has(ip) && used.size >= MAX_CLIENTS) return 0
      const granted = Math.max(0, Math.min(requested, maxTasks - current))
      used.set(ip, current + granted)
      return granted
    },
    refund(address: string, unused: number, now = Date.now()) {
      roll(now)
      const ip = isIP(address) ? address : ''
      const current = used.get(ip)
      if (current !== undefined && unused > 0) used.set(ip, Math.max(0, current - unused))
    },
    retryAfter(now = Date.now()) {
      return Math.max(1, Math.ceil((windowEnd - now) / 1000))
    },
  }
}

export const deskTaskBudget = createDeskTaskBudget()

/** Adresse du client, ou chaîne vide quand l'adaptateur n'en fournit pas (quota partagé). */
export function clientAddress(getClientAddress: () => string) {
  try {
    return getClientAddress()
  } catch {
    return ''
  }
}

export function guardDesk(getClientAddress: () => string) {
  if (deskUnavailable()) return deskError(503, 'desk_unavailable')

  let address = ''
  try {
    address = getClientAddress()
  } catch {
    // Sans adresse fournie par l'adaptateur, les requêtes partagent le même quota.
  }
  return limitDesk(address)
}
