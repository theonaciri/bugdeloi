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

/**
 * Découpe des traductions en essais qui ne touchent pas plus de `maximum` dossiers : clerk répète chaque dossier
 * du projet dans une seule commande, limitée à 131 072 octets.
 */
export function lotsParDossiers(files: readonly string[], maximum = 500): string[][] {
  const lots: string[][] = []
  const dossiers = new Set<string>()
  for (const file of files.toSorted()) {
    const dir = posix.dirname(file)
    if (!lots.length || (!dossiers.has(dir) && dossiers.size === maximum)) {
      lots.push([])
      dossiers.clear()
    }
    dossiers.add(dir)
    lots.at(-1)?.push(file)
  }
  return lots
}

/**
 * Pourquoi un essai de `clerk test` ne vaut pas réussite, ou `null`. clerk rend 0 quand il ne trouve aucun essai : un lot doit en annoncer, sauf s'il
 * ne contient que des modules d'`interfaces/`, qui n'en portent pas. Même règle que `essaye` dans check-corpus-ci.sh.
 */
export function echecEssais(
  lot: readonly string[],
  { exitCode, stdout, stderr }: { exitCode: number; stdout: string; stderr: string },
): string | null {
  if (exitCode !== 0) return `clerk test a échoué (code ${exitCode})`
  if (lot.length && lot.every((file) => file.startsWith('interfaces/'))) return null
  return /ALL TESTS PASSED/.test(`${stdout}\n${stderr}`)
    ? null
    : `aucun essai exécuté sur ${lot.length} fichier(s), dont ${lot[0] ?? 'aucun'}`
}

/**
 * Copie `source` dans un dossier temporaire, passé à `use` puis supprimé. Avec `files`, la copie ne garde que leurs
 * dossiers, ceux des modules et ceux des inclusions.
 */
export async function withStagedCorpus<T>(
  source: string,
  use: (dir: string) => Promise<T>,
  files: readonly string[] = [],
): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'bugdeloi-corpus-'))
  try {
    const copy = Bun.spawnSync([script, source, dir, ...files])
    if (copy.exitCode !== 0) throw new Error(`Copie du corpus impossible : ${copy.stderr.toString().trim()}`)
    return await use(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
