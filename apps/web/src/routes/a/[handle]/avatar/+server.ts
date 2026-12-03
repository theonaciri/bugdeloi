import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { handleInitials, handleTone } from '#lib/authors.ts'
import { isKnownContributor } from '#lib/server/queries.ts'
import type { RequestHandler } from './$types'

/**
 * Avatar d'un contributeur, servi depuis `'self'` (CSP `img-src 'self'`).
 *
 * Garde-fous : seuls les pseudos ayant une tâche au guichet déclenchent un téléchargement GitHub
 * (le cache est donc borné par le nombre de contributeurs) ; un seul téléchargement par pseudo à la
 * fois et au plus `MAX_INFLIGHT` en parallèle ; délai et taille contrôlés pendant la lecture du corps ;
 * seuls PNG, JPEG, WebP et GIF sont acceptés ; écriture atomique (fichier temporaire puis `rename`).
 * Dans tous les autres cas : monogramme SVG déterministe, sans appel réseau.
 */
const HANDLE_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/
const CACHE_DIR = join(tmpdir(), 'bugdeloi-avatars')
const TTL_MS = 7 * 24 * 60 * 60 * 1000
const FETCH_TIMEOUT_MS = 2200
const MAX_BYTES = 256_000
const MAX_INFLIGHT = 4
const RASTER = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])

const TONE_HEX: Record<string, string> = {
  emerald: '#0d7a56',
  sky: '#0369a1',
  amber: '#9a5504',
  coral: '#b3123f',
  indigo: '#1f2937',
  gold: '#8a5a08',
}

const inflight = new Map<string, Promise<{ body: Uint8Array<ArrayBuffer>; type: string } | null>>()

function fallbackSvg(handle: string): string {
  const bg = TONE_HEX[handleTone(handle)] ?? '#0d7a56'
  const initials = handleInitials(handle).replace(/[^A-Z0-9?]/g, '') || '?'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96" role="img" aria-label="${initials}"><rect width="96" height="96" rx="48" fill="${bg}"/><text x="48" y="56" text-anchor="middle" fill="#ffffff" font-family="system-ui,-apple-system,sans-serif" font-size="34" font-weight="800">${initials}</text></svg>`
}

function svgResponse(handle: string, cache = 'public, max-age=86400') {
  return new Response(fallbackSvg(handle), {
    status: 200,
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': cache,
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
      'x-content-type-options': 'nosniff',
    },
  })
}

function imageResponse(body: Uint8Array<ArrayBuffer>, type: string) {
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': type,
      'cache-control': 'public, max-age=86400',
      'content-security-policy': "default-src 'none'",
      'x-content-type-options': 'nosniff',
    },
  })
}

/** Lit le corps en flux : abandon dès que la taille ou le délai sont dépassés. */
async function readCapped(res: Response, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer> | null> {
  const reader = res.body?.getReader()
  if (!reader) return null
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      if (signal.aborted) return null
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BYTES) return null
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  if (size === 0) return null
  const out = new Uint8Array(size)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.byteLength
  }
  return out
}

async function download(handle: string, cachePath: string) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(`https://github.com/${encodeURIComponent(handle)}.png?size=96`, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { accept: 'image/png,image/jpeg,image/webp,image/gif' },
    })
    // Redirections : seulement vers les domaines d'avatars de GitHub.
    const host = new URL(res.url).hostname
    if (host !== 'github.com' && !host.endsWith('.githubusercontent.com')) return null
    const type = (res.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
    if (!res.ok || !RASTER.has(type)) return null
    const body = await readCapped(res, controller.signal)
    if (!body) return null
    if (type === 'image/png') {
      const tmp = `${cachePath}.${randomUUID()}.tmp`
      await mkdir(CACHE_DIR, { recursive: true })
      await writeFile(tmp, body)
      await rename(tmp, cachePath).catch(() => unlink(tmp).catch(() => {}))
    }
    return { body, type }
  } catch {
    return null
  } finally {
    // Ferme le transfert distant s'il est encore ouvert (rejet avant lecture du corps), puis le délai.
    controller.abort()
    clearTimeout(timer)
  }
}

export const GET: RequestHandler = async ({ params }) => {
  const handle = params.handle.trim()
  if (!HANDLE_RE.test(handle)) return svgResponse('?')

  const key = handle.toLowerCase()
  const cachePath = join(CACHE_DIR, `${key}.png`)

  try {
    const info = await stat(cachePath)
    if (Date.now() - info.mtimeMs < TTL_MS && info.size > 0) {
      return imageResponse(new Uint8Array(await readFile(cachePath)), 'image/png')
    }
  } catch {
    // Pas encore en cache disque.
  }

  let pending = inflight.get(key)
  if (!pending) {
    // Saturation passagère : monogramme non mis en cache, l'avatar réel sera servi à la prochaine visite.
    if (inflight.size >= MAX_INFLIGHT) return svgResponse(handle, 'no-store')
    pending = (async () => {
      const known = await isKnownContributor(handle).catch(() => false)
      return known ? download(handle, cachePath) : null
    })().finally(() => inflight.delete(key))
    inflight.set(key, pending)
  }
  const got = await pending
  return got ? imageResponse(got.body, got.type) : svgResponse(handle)
}
