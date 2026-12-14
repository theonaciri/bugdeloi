import { readFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'

function revision(file: string) {
  try {
    const value = readFileSync(file, 'utf8').trim()
    return /^[0-9a-f]{40}$/.test(value) ? value : null
  } catch {
    return null
  }
}

/** Le service s'exécute dans releases/<12 premiers caractères du SHA>/apps/web (scripts/deploy.sh). Aucun chemin local n'est publié. */
export function deployment(cwd = process.cwd()) {
  const release = resolve(cwd, '../..')
  const served = revision(resolve(release, 'REVISION'))
  if (!served || basename(release) !== served.slice(0, 12) || basename(dirname(release)) !== 'releases')
    return null
  const promoted = revision(resolve(release, '../../promoted-revision'))
  return { served, promoted }
}
