import { createHash } from 'node:crypto'
import { lstatSync, readFileSync } from 'node:fs'

export type SheetRef = { path: string; version: number }
export type SheetIndex = Map<string, Map<number, SheetRef>>

export function indexSheets(paths: Iterable<string>): SheetIndex {
  const index: SheetIndex = new Map()
  for (const path of paths) {
    const m = /^corpus\/analyses\/(LEGIARTI\d{12})(?:\.v([1-9]\d*))?\.md$/.exec(path)
    if (!m?.[1] || m[2] === '1') continue
    const version = m[2] ? Number(m[2]) : 1
    if (!Number.isSafeInteger(version)) continue
    const versions = index.get(m[1]) ?? new Map()
    versions.set(version, { path, version })
    index.set(m[1], versions)
  }
  return index
}

function latest(versions: Map<number, SheetRef> | undefined): SheetRef | undefined {
  return [...(versions?.values() ?? [])].sort((a, b) => b.version - a.version)[0]
}

/** Le caller fournit les versions localement visibles et celles de la base de comparaison (jamais supposée vide). */
export function interfaceTarget(args: {
  current: Map<number, SheetRef> | undefined
  base: Map<number, SheetRef> | undefined
  cites: number | null
  translationUnchanged: boolean
  sameSheet: (path: string) => boolean
}): { target?: SheetRef; pending?: SheetRef; failure?: string } {
  const current = latest(args.current)
  const base = latest(args.base)
  if (base && (!current || current.version < base.version)) {
    return { failure: `retrait de la dernière fiche approuvée v${base.version}.` }
  }
  if (!current) return {}
  if (!args.translationUnchanged) {
    if (!base || base.version !== current.version || !args.sameSheet(base.path)) {
      return {
        failure: `la traduction doit suivre la dernière fiche N1 déjà fusionnée et intacte (${base?.path ?? 'aucune sur la base'} ; ${current.path} dans le contrôle). Déposer la fiche séparément.`,
      }
    }
    if (args.cites !== null && args.cites !== current.version) {
      return {
        failure: `la traduction modifiée cite v${args.cites}, pas la dernière interface déjà fusionnée v${current.version}.`,
      }
    }
    return { target: current }
  }

  if (args.cites !== null && args.cites < current.version) {
    const pinned = args.base?.get(args.cites)
    if (!pinned || !args.current?.has(args.cites) || !args.sameSheet(pinned.path)) {
      return {
        failure: `la fiche historique épinglée v${args.cites} doit exister et être intacte depuis la base.`,
      }
    }
    // N1 d'abord : ni la traduction ni son contrat actif n'ont changé. N2/N3 restent vérifiés
    // contre le contrat actif ; la dernière fiche est visible mais n'est pas encore traduite.
    return { target: pinned, pending: current }
  }
  return { target: current }
}

function git(args: string[]): string {
  const result = Bun.spawnSync(['git', ...args], { env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } })
  if (result.exitCode !== 0) throw new Error(result.stderr.toString().trim() || args.join(' '))
  return result.stdout.toString()
}

export function readCorpusBase(argv: string[], env: NodeJS.ProcessEnv = process.env) {
  const flag = argv.indexOf('--base')
  const explicit = flag >= 0 ? argv[flag + 1] : undefined
  if (
    (flag >= 0 && (!explicit || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(explicit))) ||
    (flag < 0 && env.CI && ['pull_request', 'push'].includes(env.GITHUB_EVENT_NAME ?? ''))
  ) {
    throw new Error('Un SHA de base complet est requis (--base) ; aucun contrôle sans base fiable.')
  }
  // Usage local par défaut : compare au HEAD du checkout. Pour reproduire une PR, préciser sa vraie base.
  const sha = git(['rev-parse', '--verify', `${explicit ?? 'HEAD'}^{commit}`]).trim()
  const objectFormat = git(['rev-parse', '--show-object-format']).trim()
  if (objectFormat !== 'sha1' && objectFormat !== 'sha256') throw new Error('Format Git non pris en charge.')
  const entries = new Map<string, { mode: string; hash: string }>()
  for (const record of git(['ls-tree', '-r', '-z', sha, '--', 'corpus']).split('\0')) {
    const entry = /^(\d+) blob ([a-f0-9]+)\t([\s\S]+)$/.exec(record)
    if (entry?.[1] && entry[2] && entry[3]) entries.set(entry[3], { mode: entry[1], hash: entry[2] })
  }
  return {
    sha,
    sheets: indexSheets(entries.keys()),
    translationPaths: [...entries.keys()].filter(
      (path) => path.endsWith('.catala_fr') && !path.startsWith('corpus/interfaces/'),
    ),
    oraclePaths: [...entries.keys()].filter((path) => /^corpus\/oracles\/.+\.yaml$/.test(path)),
    /** Le fichier existe-t-il dans la base ? Sans lire son contenu. */
    has: (path: string) => entries.has(path),
    read(path: string) {
      return entries.has(path) ? git(['show', `${sha}:${path}`]) : null
    },
    matches(path: string) {
      const entry = entries.get(path)
      if (entry?.mode !== '100644') return false
      const stat = lstatSync(path, { throwIfNoEntry: false })
      if (!stat?.isFile() || (stat.mode & 0o111) !== 0) return false
      const bytes = readFileSync(path)
      return (
        createHash(objectFormat).update(`blob ${bytes.length}\0`).update(bytes).digest('hex') === entry.hash
      )
    },
  }
}
