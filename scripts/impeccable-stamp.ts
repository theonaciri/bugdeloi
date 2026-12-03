/**
 * Empreinte des chemins et des contenus du front-end dans la copie de travail.
 * Un commit ou une mise en index n'affecte pas l'empreinte.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export async function frontendFingerprint(root: string): Promise<string> {
  const proc = Bun.spawn(
    ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'apps/web/src'],
    { cwd: root, stdout: 'pipe', stderr: 'inherit' },
  )
  const out = await new Response(proc.stdout).text()
  if ((await proc.exited) !== 0) throw new Error('Impossible de lister les fichiers du front-end.')
  const hash = createHash('sha256')
  for (const file of [...new Set(out.split('\0').filter(Boolean))].sort()) {
    try {
      const contents = readFileSync(join(root, file))
      hash.update(`${file}\0${contents.length}\0`).update(contents)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  return hash.digest('hex')
}
