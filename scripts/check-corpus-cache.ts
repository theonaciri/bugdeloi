import { lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, sep } from 'node:path'

// Le cache local ne porte que sur le contrôle global. N4 et les fiches demandées restent rejoués.
const sources = [
  'scripts/check-corpus-pr.ts',
  'scripts/check-corpus-cache.ts',
  'scripts/corpus-interface-migration.ts',
  'scripts/corpus-oracle-rebinding.ts',
  'scripts/corpus-sheet.ts',
  'scripts/catala-test-assertions.ts',
  'scripts/check-inputs.ts',
  'packages/core/src/legi.ts',
  'packages/core/src/oracles.ts',
]

export function corpusSnapshot(root = '.') {
  try {
    const hash = new Bun.CryptoHasher('sha256').update(Bun.version)
    const contents = new Map<string, string>()
    const paths = Array.from(new Bun.Glob('corpus/**/*').scanSync({ cwd: root, dot: true, onlyFiles: false }))
      .map((path) => path.replaceAll(sep, '/'))
      .sort()
    // Le contrôle global ne consulte une v1 que si une traduction la cite.
    // Les fiches v2+ sont toujours contrôlées, même sans traduction.
    const references = new Set<string>()
    const translations = paths.filter((path) => path.endsWith('.catala_fr'))
    const rest = paths.filter((path) => !path.endsWith('.catala_fr'))
    for (const path of [...sources, ...translations, ...rest]) {
      const full = join(root, path)
      const stat = lstatSync(full)
      if (stat.isDirectory()) {
        // L’index des fiches utilise readdir, qui voit aussi les dossiers.
        if (/^corpus\/analyses\/LEGIARTI\d{12}(?:\.v\d+)?\.md$/.test(path)) return null
        continue
      }
      if (!stat.isFile()) return null
      const v1 = /^corpus\/analyses\/(LEGIARTI\d{12})\.md$/.exec(path)?.[1]
      if (v1 && !references.has(v1)) continue
      const bytes = readFileSync(full)
      if (path.startsWith('corpus/')) {
        const text = bytes.toString()
        contents.set(path, text)
        if (path.endsWith('.catala_fr')) {
          for (const id of text.match(/LEGIARTI\d{12}/g) ?? []) references.add(id)
        }
      }
      hash.update(JSON.stringify([path, bytes.length, stat.mode & 0o111])).update(bytes)
    }
    // Aucune relecture du disque en cas de défaut de cache, même pour les listes de fichiers.
    return {
      key: hash.digest('hex'),
      read(path: string) {
        const text = contents.get(path.replaceAll('\\', '/'))
        if (text === undefined) throw new Error(`Fichier absent de l’instantané : ${path}`)
        return text
      },
      scan(pattern: string) {
        const glob = new Bun.Glob(pattern)
        return Array.from(contents.keys(), (path) => path.slice('corpus/'.length)).filter(
          (path) => !/(^|\/)\./.test(path) && glob.match(path),
        )
      },
    }
  } catch {
    return null
  }
}

const cache = '.bdl/corpus.sha256'
export function cached(key: string) {
  try {
    if (!lstatSync('.bdl').isDirectory() || !lstatSync(cache).isFile()) return false
    return readFileSync(cache, 'utf8') === key
  } catch {
    return false
  }
}

export function remember(key: string) {
  try {
    mkdirSync('.bdl', { recursive: true })
    if (!lstatSync('.bdl').isDirectory()) return
    const tmp = `${cache}.${crypto.randomUUID()}`
    writeFileSync(tmp, key, { flag: 'wx', mode: 0o600 })
    renameSync(tmp, cache)
  } catch {
    // Un cache indisponible ne change pas le résultat.
  }
}
