import { readdir, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'

/** Au plus ce nombre d'avatars sur disque ; au-delà, les plus anciens sont retirés. */
export const AVATAR_CACHE_MAX_FILES = 2000
/** Un fichier temporaire plus vieux que ce délai vient d'une écriture interrompue. */
export const AVATAR_TMP_MAX_AGE_MS = 10 * 60 * 1000

/**
 * Purge du cache disque des avatars (issue #112) : PNG expirés (plus vieux que `ttlMs`), fichiers
 * temporaires orphelins, puis les plus anciens au-delà de `maxFiles`. Renvoie le nombre de fichiers
 * retirés. Ne lève jamais : un cache est facultatif.
 */
export async function purgeAvatarCache(
  dir: string,
  now: number,
  ttlMs: number,
  maxFiles = AVATAR_CACHE_MAX_FILES,
): Promise<number> {
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return 0
  }
  const remove = (path: string) =>
    unlink(path).then(
      () => 1,
      () => 0,
    )
  const kept: { path: string; mtime: number }[] = []
  let removed = 0
  for (const name of names) {
    const path = join(dir, name)
    const info = await stat(path).catch(() => null)
    if (!info?.isFile()) continue
    const age = now - info.mtimeMs
    if (name.endsWith('.tmp')) {
      if (age > AVATAR_TMP_MAX_AGE_MS) removed += await remove(path)
    } else if (name.endsWith('.png')) {
      if (age > ttlMs) removed += await remove(path)
      else kept.push({ path, mtime: info.mtimeMs })
    }
  }
  if (kept.length > maxFiles) {
    kept.sort((a, b) => a.mtime - b.mtime)
    for (const { path } of kept.slice(0, kept.length - maxFiles)) removed += await remove(path)
  }
  return removed
}
