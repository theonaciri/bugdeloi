import { describe, expect, test } from 'bun:test'
import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { purgeAvatarCache } from './avatar-cache.ts'

const DAY = 24 * 60 * 60 * 1000

async function file(dir: string, name: string, ageMs: number, now: number) {
  const path = join(dir, name)
  await writeFile(path, 'x')
  const t = new Date(now - ageMs)
  await utimes(path, t, t)
}

describe('purgeAvatarCache', () => {
  test('retire les PNG expirés et les fichiers temporaires orphelins, garde le reste', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'avatars-'))
    const now = Date.now()
    try {
      await file(dir, 'fresh.png', DAY, now)
      await file(dir, 'old.png', 8 * DAY, now)
      await file(dir, 'old.png.abc.tmp', 60 * 60 * 1000, now)
      await file(dir, 'writing.png.def.tmp', 1000, now)
      await file(dir, 'notes.txt', 30 * DAY, now)
      expect(await purgeAvatarCache(dir, now, 7 * DAY)).toBe(2)
      expect((await readdir(dir)).sort()).toEqual(['fresh.png', 'notes.txt', 'writing.png.def.tmp'])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test('applique le budget en retirant les plus anciens', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'avatars-'))
    const now = Date.now()
    try {
      await file(dir, 'a.png', 3000, now)
      await file(dir, 'b.png', 2000, now)
      await file(dir, 'c.png', 1000, now)
      expect(await purgeAvatarCache(dir, now, 7 * DAY, 2)).toBe(1)
      expect((await readdir(dir)).sort()).toEqual(['b.png', 'c.png'])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test('ne lève pas si le dossier est absent', async () => {
    expect(await purgeAvatarCache(join(tmpdir(), 'absent-avatars-xyz'), Date.now(), DAY)).toBe(0)
  })
})
