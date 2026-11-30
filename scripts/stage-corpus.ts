/** Copie contrôlée du corpus : voir `tools/stage-corpus.sh` (dossiers à tiret écartés par clerk 1.3.2). */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix } from 'node:path'

const script = join(import.meta.dir, '..', 'tools', 'stage-corpus.sh')

/** Chemin d'un fichier dans la copie : tirets des dossiers remplacés, nom du fichier conservé. */
export function stagedPath(file: string): string {
  const dir = posix.dirname(file)
  return dir === '.' ? file : posix.join(dir.replaceAll('-', '_'), posix.basename(file))
}

/** Copie `source` dans un dossier temporaire, passé à `use` puis supprimé. */
export async function withStagedCorpus<T>(source: string, use: (dir: string) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'bugdeloi-corpus-'))
  try {
    const copy = Bun.spawnSync([script, source, dir])
    if (copy.exitCode !== 0) throw new Error(`Copie du corpus impossible : ${copy.stderr.toString().trim()}`)
    return await use(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
