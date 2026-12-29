/**
 * Chemins du front-end et empreinte des chemins et des contenus du front-end dans la copie de travail.
 * Un commit ou une mise en index n'affecte pas l'empreinte.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path, { join } from 'node:path'

const UI_FILE = /^apps\/web\/src\/.+\.(svelte|css|ts|html)$/

/** Chemin du fichier dans le dépôt avec des « / », ou null hors du front-end. */
export function frontendFile(root: string, file: string, system: path.PlatformPath = path): string | null {
  const rel = system.relative(root, file).replaceAll(system.sep, '/')
  return UI_FILE.test(rel) ? rel : null
}

/** Route SvelteKit d'un `+page.svelte`. Sous Windows, Bun.Glob renvoie des « \ ». */
export function routePattern(file: string): string {
  const pattern = `/${file.replaceAll('\\', '/')}`
  return pattern.replace(/\/\+page\.svelte$/, '').replace(/\/\([^/]+\)/g, '') || '/'
}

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
  'corpus/doctrine/bofip-index.json',
  'docs/DESIGN.md',
  'package.json',
  'packages/core',
  'packages/db',
  'packages/parlement',
  'packages/sociofiscal',
  'replications/c0.3',
  'replications/c0.4',
  'replications/c0.6',
  'replications/c0.7',
  'replications/c0.8-openfisca',
  'replications/lisnard-2027/fact-check.json',
  'replications/lisnard-2027/programme.json',
  'replications/lisnard-2027/contexte.json',
  'replications/lisnard-2027/rejeu.ts',
  'replications/lisnard-2027/publication.ts',
  'replications/lisnard-2027/scenarios/results.json',
  'replications/lisnard-2027/scenarios/quotient.json',
  'scripts/impeccable-fixtures.ts',
  'scripts/impeccable-hook.ts',
  'scripts/impeccable-pages.ts',
  'scripts/impeccable-stamp.ts',
  'scripts/smoke-web.ts',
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
