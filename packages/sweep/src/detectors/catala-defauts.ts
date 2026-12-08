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
import { scanFuzzRun } from '../catala/candidates.ts'
import { type FuzzRun, fuzzCorpus } from '../catala/fuzz.ts'
import type { Detector, ScanOptions, ScanResult, SweepContext } from '../types.ts'

export const NAME = 'catala-defauts'
export const VERSION = '1.0.0'
export const SAMPLES = 1000
export const SEED = 'bugdeloi-catala-defauts-1'

async function prepare(_ctx: SweepContext, options: ScanOptions = {}): Promise<FuzzRun> {
  const only = options.only
  return fuzzCorpus({
    samples: SAMPLES,
    seed: SEED,
    fresh: options.fresh,
    filter: only ? (_file, source) => [...only].some((id) => source.includes(`|${id}`)) : undefined,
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
  types: ['CONFLIT', 'VIDE'],
  describe:
    "Conflits d'exceptions et cas non couverts levés par les traductions Catala du corpus sur des entrées générées (sandbox, à la demande).",
  onDemand: true,
  prepare,
  scan,
}
