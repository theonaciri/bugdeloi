import { lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Le cache local ne porte que sur le contrôle global. N4 et les fiches demandées restent rejoués.
const sources = [
  'scripts/check-corpus-pr.ts',
  'scripts/check-corpus-cache.ts',
  'scripts/corpus-sheet.ts',
  'scripts/catala-test-assertions.ts',
  'packages/core/src/legi.ts',
  'packages/core/src/oracles.ts',
]

export function corpusKey(root = '.'): string | null {
  try {
    const hash = new Bun.CryptoHasher('sha256').update(Bun.version)
    const paths = Array.from(
      new Bun.Glob('corpus/**/*').scanSync({ cwd: root, dot: true, onlyFiles: false }),
    ).sort()
    // Le contrôle global ne consulte une v1 que si une traduction la cite.
    // Les fiches v2+ sont toujours contrôlées, même sans traduction.
    const references = new Set<string>()
    const translations = paths.filter((path) => path.endsWith('.catala_fr'))
    const rest = paths.filter((path) => !path.endsWith('.catala_fr'))
    for (const path of [...sources, ...translations, ...rest]) {
      const full = join(root, path)
      const stat = lstatSync(full)
      if (stat.isDirectory()) continue
      if (!stat.isFile()) return null
      const v1 = /^corpus\/analyses\/(LEGIARTI\d{12})\.md$/.exec(path)?.[1]
      if (v1 && !references.has(v1)) continue
      const bytes = readFileSync(full)
      if (path.endsWith('.catala_fr')) {
        for (const id of bytes.toString().match(/LEGIARTI\d{12}/g) ?? []) references.add(id)
      }
      hash.update(JSON.stringify([path, bytes.length])).update(bytes)
    }
    return hash.digest('hex')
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
    if (key !== corpusKey()) return
    mkdirSync('.bdl', { recursive: true })
    if (!lstatSync('.bdl').isDirectory()) return
    const tmp = `${cache}.${crypto.randomUUID()}`
    writeFileSync(tmp, key, { flag: 'wx', mode: 0o600 })
    renameSync(tmp, cache)
  } catch {
    // Un cache indisponible ne change pas le résultat.
  }
}
