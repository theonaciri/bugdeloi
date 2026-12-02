import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { handleInitials, handleTone } from '#lib/authors.ts'
import type { RequestHandler } from './$types'

const HANDLE_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/
const CACHE_DIR = join(tmpdir(), 'bugdeloi-avatars')
const TTL_MS = 7 * 24 * 60 * 60 * 1000

const TONE_HEX: Record<string, string> = {
  emerald: '#0d7a56',
  sky: '#0369a1',
  amber: '#9a5504',
  coral: '#b3123f',
  indigo: '#1f2937',
  gold: '#8a5a08',
}

function fallbackSvg(handle: string): string {
  const bg = TONE_HEX[handleTone(handle)] ?? '#0d7a56'
  const initials = handleInitials(handle).replace(/[^A-Z0-9?]/g, '') || '?'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96" role="img" aria-label="${initials}"><rect width="96" height="96" rx="48" fill="${bg}"/><text x="48" y="56" text-anchor="middle" fill="#ffffff" font-family="system-ui,-apple-system,sans-serif" font-size="34" font-weight="800">${initials}</text></svg>`
}

function svgResponse(handle: string) {
  return new Response(fallbackSvg(handle), {
    status: 200,
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': 'public, max-age=86400',
      'x-content-type-options': 'nosniff',
    },
  })
}

export const GET: RequestHandler = async ({ params }) => {
  const handle = params.handle.trim()
  if (!HANDLE_RE.test(handle)) {
    return svgResponse('?')
  }

  const safeKey = handle.toLowerCase()
  const cachePath = join(CACHE_DIR, `${safeKey}.png`)

  try {
    const info = await stat(cachePath)
    if (Date.now() - info.mtimeMs < TTL_MS && info.size > 0) {
      const cached = await readFile(cachePath)
      return new Response(cached, {
        status: 200,
        headers: {
          'content-type': 'image/png',
          'cache-control': 'public, max-age=86400',
          'x-content-type-options': 'nosniff',
        },
      })
    }
  } catch {
    // Pas encore en cache disque.
  }

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2200)
    const res = await fetch(`https://github.com/${encodeURIComponent(handle)}.png?size=96`, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { accept: 'image/png,image/jpeg,image/webp,*/*' },
    }).finally(() => clearTimeout(timer))

    const ct = res.headers.get('content-type') ?? ''
    if (res.ok && ct.startsWith('image/')) {
      const buf = Buffer.from(await res.arrayBuffer())
      if (buf.byteLength > 0 && buf.byteLength < 256_000) {
        if (ct.includes('png')) {
          mkdir(CACHE_DIR, { recursive: true })
            .then(() => writeFile(cachePath, buf))
            .catch(() => {})
        }
        return new Response(buf, {
          status: 200,
          headers: {
            'content-type': ct.split(';')[0] ?? 'image/png',
            'cache-control': 'public, max-age=86400',
            'x-content-type-options': 'nosniff',
          },
        })
      }
    }
  } catch {
    // Repli déterministe sur le monogramme SVG en cas d'indisponibilité réseau.
  }

  return svgResponse(handle)
}
