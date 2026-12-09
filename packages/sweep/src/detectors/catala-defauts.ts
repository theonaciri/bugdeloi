/**
 * `catala-defauts` — CONFLIT et VIDE : erreurs Catala de conflit d'exceptions et de cas non couvert
 * dans les traductions du corpus, sur des entrées générées qui respectent les assertions portant sur
 * les entrées (AGENTS.md §4.4).
 *
 * Lecture : chaque champ d'application hors `#[test]` est appelé `SAMPLES` fois dans la sandbox
 * Catala épinglée, avec une graine fixe (voir `catala/harness.py`). Le détecteur est lancé à la
 * demande (`--detectors catala-defauts`) ; le cache ne relance que les traductions nouvelles ou
 * modifiées. Les autres erreurs Catala sont listées dans les notes du balayage, pas en findings.
 */
import { articleHeaders, scanFuzzRun } from '../catala/candidates.ts'
import { type FuzzRun, fuzzCorpus } from '../catala/fuzz.ts'
import type { Detector, ScanOptions, ScanResult, SweepContext } from '../types.ts'

export const NAME = 'catala-defauts'
export const VERSION = '1.1.0'
export const SAMPLES = 1000
export const SEED = 'bugdeloi-catala-defauts-1'

/** Traduction à exécuter : elle cite une source demandée (`only`) ou un article des codes demandés. */
export function selectTranslation(ctx: SweepContext, options: ScanOptions, source: string): boolean {
  const ids = articleHeaders(source).map((h) => h.legiarti)
  if (options.only && !ids.some((id) => options.only?.has(id))) return false
  if (options.codes) {
    const codes = options.codes
    // Un article absent de la base garde la traduction : son code est inconnu, et une source non
    // exécutée ne doit pas être réconciliée comme si elle l'avait été.
    return ids.some((id) => {
      const code = ctx.versions.get(id)?.code
      return code === undefined || codes.has(code)
    })
  }
  return true
}

async function prepare(ctx: SweepContext, options: ScanOptions = {}): Promise<FuzzRun> {
  return fuzzCorpus({
    samples: SAMPLES,
    seed: SEED,
    fresh: options.fresh,
    filter: (_file, source) => selectTranslation(ctx, options, source),
    log: (m) => console.error(`[${NAME}] ${m}`),
  })
}

export function scan(ctx: SweepContext, options: ScanOptions = {}, prepared?: unknown): ScanResult {
  const run = prepared as FuzzRun | undefined
  if (!run) return { candidates: [], stats: { non_execute: 1 } }
  return scanFuzzRun(
    ctx,
    run,
    {
      method: `${NAME}@${VERSION}`,
      harnessSha256: run.harnessSha256,
      imageDigest: run.imageDigest,
      samples: run.samples,
      seed: run.seed,
    },
    options,
  )
}

export const detector: Detector = {
  name: NAME,
  version: VERSION,
  family: 'catala-defauts',
  types: ['CONFLIT', 'VIDE', 'FALAISE'],
  describe:
    "Conflits d'exceptions, cas non couverts et falaises locales (1 € d'entrée, plus de 1 € de sortie) dans les traductions Catala du corpus, sur des entrées générées (sandbox, à la demande).",
  onDemand: true,
  prepare,
  scan,
}
