/**
 * Empreinte des chemins et des contenus du front-end dans la copie de travail.
 * Un commit ou une mise en index n'affecte pas l'empreinte.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const frontendInputs = [
  'apps/web/src',
  'apps/web/static',
  'apps/web/.impeccable/config.json',
  'apps/web/.impeccable/design.json',
  'apps/web/package.json',
  'apps/web/tsconfig.json',
  'apps/web/vite.config.ts',
  'assets',
  'bun.lock',
  'docs/DESIGN.md',
  'package.json',
  'tsconfig.base.json',
]

export async function repositoryFiles(root: string, paths: string[]): Promise<string[]> {
  const proc = Bun.spawn(
    ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...paths],
    { cwd: root, stdout: 'pipe', stderr: 'inherit' },
  )
  const out = await new Response(proc.stdout).text()
  if ((await proc.exited) !== 0) throw new Error('Impossible de lister les fichiers du front-end.')
  return [...new Set(out.split('\0').filter(Boolean))].sort()
}

export async function frontendFingerprint(root: string, files?: string[]): Promise<string> {
  const hash = createHash('sha256')
  for (const file of files ?? (await repositoryFiles(root, frontendInputs))) {
    try {
      const contents = readFileSync(join(root, file))
      hash.update(`${file}\0${contents.length}\0`).update(contents)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  return hash.digest('hex')
}
