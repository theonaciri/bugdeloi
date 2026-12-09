/**
 * Exécution du harnais `harness.py` dans la sandbox Catala épinglée (`@bugdeloi/runner` :
 * réseau coupé, lecture seule, limites de ressources). Les résultats sont mis en cache par
 * empreinte du fichier, de ses dépendances, du harnais, de l'image et des paramètres : un
 * balayage ne relance que les traductions nouvelles ou modifiées.
 */
import { createHash } from 'node:crypto'
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readImageLock, runInSandbox } from '@bugdeloi/runner'

export interface FuzzPosition {
  line: number
  column: number
  end_line: number
  end_column: number
}

export interface FuzzError {
  kind: string
  positions: FuzzPosition[]
  count: number
  input: Record<string, unknown>
}

/** Sortie argent qui varie de plus de 1 € quand une entrée argent augmente de 1 € (centimes). */
export interface FuzzCliff {
  input_field: string
  output_field: string
  count: number
  delta: number
  input_before: number
  output_before: number
  output_after: number
  /** Sortie avec l'entrée augmentée de 2 €. */
  output_after2: number
  input: Record<string, unknown>
}

export interface FuzzRecord {
  file: string
  scope?: string
  status: 'ok' | 'aucun_champ' | 'scope_introuvable' | 'echec' | 'fin'
  stats?: Record<string, number | string>
  errors?: FuzzError[]
  cliffs?: FuzzCliff[]
  error?: string
}

export interface FileResult {
  /** Chemin relatif au dossier `corpus/`. */
  file: string
  source: string
  /** Empreinte du fichier et des modules qu'il utilise. */
  sha256: string
  records: FuzzRecord[]
  cached: boolean
}

export interface FuzzRun {
  results: FileResult[]
  harnessSha256: string
  imageDigest: string
  samples: number
  seed: string
}

export interface FuzzOptions {
  samples: number
  seed: string
  /** Fichiers à balayer (relatifs à `corpus/`) ; par défaut toutes les traductions. */
  files?: string[]
  /** Filtre appliqué à la liste par défaut (p. ex. fichiers qui citent un LEGIARTI). */
  filter?: (file: string, source: string) => boolean
  /** Ignore le cache en lecture (rejeu). */
  fresh?: boolean
  corpusDir?: string
  cacheDir?: string
  batchSize?: number
  log?: (message: string) => void
}

export const DEFAULT_CORPUS = fileURLToPath(new URL('../../../../corpus', import.meta.url))
const HARNESS = fileURLToPath(new URL('./harness.py', import.meta.url))
const defaultCacheDir = () =>
  join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'bugdeloi', 'catala-defauts')

/** Une sonde de falaise a échoué hors erreur Catala : le parcours n'est pas réutilisable. */
export function probeFailed(records: readonly FuzzRecord[]): boolean {
  return records.some((r) => Number(r.stats?.sonde_echecs ?? 0) > 0)
}

/**
 * Entrée de cache réutilisable, ou null. Une entrée écrite avant le contrôle des sondes peut contenir un
 * échec de sonde : elle n'est pas réutilisée, et la traduction est réexécutée.
 */
export async function readCache(cacheDir: string, key: string): Promise<FuzzRecord[] | null> {
  const cached = Bun.file(join(cacheDir, `${key}.json`))
  if (!(await cached.exists())) return null
  const records = (await cached.json()) as FuzzRecord[]
  return probeFailed(records) ? null : records
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

async function walk(dir: string, root: string, out: string[]) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) await walk(path, root, out)
    else if (entry.name.endsWith('.catala_fr')) out.push(relative(root, path))
  }
  return out
}

const MODULE_RE = /^>\s*Module\s+([A-Za-z0-9_]+)/m
const USAGE_RE = /^>\s*Usage de\s+([A-Za-z0-9_]+)/gm

const STATUSES: readonly string[] = ['ok', 'aucun_champ', 'scope_introuvable', 'echec', 'fin']

/**
 * Lignes `@@FZ <json>` produites par le harnais ; le reste de la sortie est ignoré. Une ligne
 * illisible (sortie tronquée par une interruption) est écartée : le fichier concerné n'a alors pas
 * son marqueur `fin` et il est retenté, sans interrompre le balayage.
 */
export function parseHarnessOutput(stdout: string): FuzzRecord[] {
  const records: FuzzRecord[] = []
  for (const line of stdout.split('\n')) {
    if (!line.startsWith('@@FZ ')) continue
    let value: FuzzRecord
    try {
      value = JSON.parse(line.slice(5)) as FuzzRecord
    } catch {
      continue
    }
    if (typeof value?.file === 'string' && STATUSES.includes(value.status)) records.push(value)
  }
  return records
}

export async function fuzzCorpus(options: FuzzOptions): Promise<FuzzRun> {
  const corpusDir = options.corpusDir ?? DEFAULT_CORPUS
  const cacheDir = options.cacheDir ?? defaultCacheDir()
  const log = options.log ?? (() => {})
  const all = (await walk(corpusDir, corpusDir, [])).sort()
  const sources = new Map<string, string>()
  for (const f of all) sources.set(f, await readFile(join(corpusDir, f), 'utf8'))
  const modules = new Map<string, string>()
  for (const [f, src] of sources) {
    const m = MODULE_RE.exec(src.slice(0, 400))
    if (m?.[1] && !modules.has(m[1])) modules.set(m[1], f)
  }
  const harness = await readFile(HARNESS, 'utf8')
  const harnessSha256 = sha256(harness)
  const { digest } = await readImageLock()
  const files = (options.files ?? all.filter((f) => !f.startsWith('interfaces/'))).filter(
    (f) => sources.has(f) && (!options.filter || options.filter(f, sources.get(f) ?? '')),
  )

  const keyOf = (f: string) => {
    const src = sources.get(f) ?? ''
    const deps = [...src.matchAll(USAGE_RE)]
      .map((m) => modules.get(m[1] ?? ''))
      .filter((d): d is string => !!d)
      .map((d) => [d, sources.get(d) ?? ''])
    const fileSha = sha256(JSON.stringify([f, src, deps]))
    const key = sha256(JSON.stringify([harnessSha256, digest, options.samples, options.seed, fileSha]))
    return { fileSha, key }
  }

  const results = new Map<string, FileResult>()
  const pending: string[] = []
  await mkdir(cacheDir, { recursive: true })
  for (const f of files) {
    const { fileSha, key } = keyOf(f)
    if (!options.fresh) {
      const records = await readCache(cacheDir, key)
      if (records) {
        results.set(f, { file: f, source: sources.get(f) ?? '', sha256: fileSha, records, cached: true })
        continue
      }
    }
    pending.push(f)
  }
  log(`${files.length} traductions, ${files.length - pending.length} en cache, ${pending.length} à exécuter`)

  if (pending.length > 0) {
    const workdir = await mkdtemp(join(tmpdir(), 'bdl-catala-defauts-'))
    try {
      await chmod(workdir, 0o755)
      for (const f of all) {
        const dest = join(workdir, 'corpus', f)
        await mkdir(dirname(dest), { recursive: true })
        await cp(join(corpusDir, f), dest)
      }
      await cp(HARNESS, join(workdir, 'harness.py'))
      await Bun.$`chmod -R a+rX ${workdir}`.quiet()
      const batchSize = options.batchSize ?? 10
      for (let i = 0; i < pending.length; i += batchSize) {
        const batch = pending.slice(i, i + batchSize)
        const run = await runInSandbox({
          workdir,
          command: [
            'python3',
            '/work/harness.py',
            '/work/corpus',
            String(options.samples),
            options.seed,
            ...batch,
          ],
          timeoutMs: 20 * 60_000,
          memoryMb: 2048,
          cpus: 1,
          network: false,
        })
        const records = parseHarnessOutput(run.stdout)
        if (run.exitCode !== 0 || run.timedOut)
          log(`lot ${i / batchSize + 1} : sortie ${run.exitCode}${run.timedOut ? ' (délai dépassé)' : ''}`)
        for (const f of batch) {
          const own = records.filter((r) => r.file === f)
          // Seul un parcours terminé (marqueur `fin`), sans échec ni échec de sonde, va en cache ; sinon le
          // fichier est retenté au passage suivant, et les résultats partiels restent visibles dans les notes.
          const finished = own.some((r) => r.status === 'fin')
          const complete = finished && !own.some((r) => r.status === 'echec') && !probeFailed(own)
          const recs: FuzzRecord[] = finished
            ? own
            : [
                ...own,
                {
                  file: f,
                  status: 'echec',
                  error: `parcours incomplet${run.timedOut ? ' (délai dépassé)' : ''} : ${run.stderr.slice(-400)}`,
                },
              ]
          const { fileSha, key } = keyOf(f)
          if (complete) await writeFile(join(cacheDir, `${key}.json`), JSON.stringify(recs))
          results.set(f, {
            file: f,
            source: sources.get(f) ?? '',
            sha256: fileSha,
            records: recs,
            cached: false,
          })
        }
        log(`${Math.min(i + batchSize, pending.length)}/${pending.length} traductions exécutées`)
      }
    } finally {
      await rm(workdir, { recursive: true, force: true })
    }
  }
  return {
    results: files.map((f) => results.get(f)).filter((r): r is FileResult => !!r),
    harnessSha256,
    imageDigest: digest,
    samples: options.samples,
    seed: options.seed,
  }
}
