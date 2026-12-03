/**
 * Empreinte de l'état du front-end dans la copie de travail : différences suivies par Git et fichiers
 * non suivis sous `apps/web/src`, avec leur contenu. Sert à savoir si la dernière vérification Impeccable
 * des pages rendues porte encore sur l'état actuel (voir `impeccable-hook.ts`).
 * Renvoie une chaîne vide quand le front-end n'a aucun changement local.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

async function git(root: string, args: string[]): Promise<string> {
  const proc = Bun.spawn(['git', ...args], { cwd: root, stdout: 'pipe', stderr: 'ignore' })
  const out = await new Response(proc.stdout).text()
  await proc.exited
  return out
}

export async function frontendFingerprint(root: string): Promise<string> {
  const diff = await git(root, ['diff', 'HEAD', '--', 'apps/web/src'])
  const untracked = (await git(root, ['ls-files', '--others', '--exclude-standard', '--', 'apps/web/src']))
    .split('\n')
    .filter(Boolean)
    .sort()
  if (!diff && untracked.length === 0) return ''
  const hash = createHash('sha256').update(diff)
  for (const file of untracked) {
    hash.update(`\0${file}\0`)
    try {
      hash.update(readFileSync(join(root, file)))
    } catch {
      // fichier disparu entre-temps : son nom suffit
    }
  }
  return hash.digest('hex')
}
