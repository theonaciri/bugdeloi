#!/usr/bin/env bun
/**
 * Script CLI d'ingestion ciblée des décrets et arrêtés non codifiés (LEGI TNC_en_vigueur).
 *
 * Exemples :
 *   nice bun scripts/ingest-tnc.ts --dry-run
 *   nice bun scripts/ingest-tnc.ts --archive ~/.cache/bugdeloi/dila/Freemium_legi_global_20261108-140000.tar.gz --dry-run --json
 *   nice bun scripts/ingest-tnc.ts --codes CGI,CSS,CCH --date 2026-12-09
 */
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { schema } from '@bugdeloi/db'
import { eq } from 'drizzle-orm'
import { CODES } from '../packages/core/src/legi.ts'
import {
  type Archive,
  archiveFromName,
  type Code,
  listArchives,
  openArchive,
} from '../packages/ingest/src/archive.ts'
import {
  applyTnc,
  journalTncArchive,
  readTncArchive,
  TNC_CORPUS_TEXT_ID,
  withTncDatabase,
} from '../packages/ingest/src/tnc.ts'
import { parseDate } from '../packages/ingest/src/xml.ts'

const CACHE_DIR = join(homedir(), '.cache', 'bugdeloi', 'dila')
const ALL_CODES = Object.keys(CODES) as Code[]

const USAGE = `Usage : bun scripts/ingest-tnc.ts [options]

Ingère les décrets et arrêtés non codifiés (TNC_en_vigueur) en vigueur qui citent ou
appliquent les codes ingérés (CGI, CSS, CCH).

Options :
  --archive <chemin>   Archive LEGI locale (.tar.gz). Par défaut : dernier stock global en cache, sinon catalogue DILA.
  --codes <liste>      Codes ciblés séparés par des virgules (défaut : ${ALL_CODES.join(',')}).
  --date <AAAA-MM-JJ>  Date de projection (défaut : date UTC du jour).
  --incremental        Applique aussi les incréments postérieurs au stock global (depuis le cache ou DILA).
  --dry-run            Mesure le volume et la durée sans écrire en base Postgres.
  --json               Sortie JSON structurée.
  -h, --help           Affiche cette aide.
`

function parseCodes(raw: string | undefined): Code[] {
  if (!raw) return ALL_CODES
  const out: Code[] = []
  for (const part of raw.split(',')) {
    const code = part.trim().toUpperCase()
    if (!code) continue
    if (!(code in CODES)) {
      throw new Error(`Code inconnu : ${code} (attendus : ${ALL_CODES.join(', ')})`)
    }
    if (!out.includes(code as Code)) out.push(code as Code)
  }
  if (out.length === 0) throw new Error('Aucun code sélectionné.')
  return out
}

async function cachedArchives(): Promise<Archive[]> {
  const names = await readdir(CACHE_DIR).catch(() => [] as string[])
  const archives: Archive[] = []
  for (const name of names) {
    if (!name.endsWith('.tar.gz')) continue
    try {
      // Ne pas renseigner `path` : openArchive résout le cache et vérifie le fichier .sha256.
      archives.push(archiveFromName(name))
    } catch {
      // Ignore les autres fichiers du cache.
    }
  }
  return archives.sort((a, b) => a.stamp.localeCompare(b.stamp))
}

async function resolvePlan(archiveArg: string | undefined, incremental: boolean): Promise<Archive[]> {
  if (archiveArg) {
    const base = { ...archiveFromName(archiveArg), path: archiveArg }
    if (!incremental || base.kind === 'increment') return [base]
    const available = await listArchives()
    const newest = [...available].reverse().find((a) => a.kind === 'global')
    if (newest && base.stamp < newest.stamp) {
      throw new Error(
        `Les incréments de ce stock ont quitté le catalogue DILA ; stock disponible : ${newest.name}`,
      )
    }
    return [base, ...available.filter((a) => a.kind === 'increment' && a.stamp > base.stamp)]
  }
  if (!incremental) {
    const cached = await cachedArchives()
    const latestGlobal = [...cached].reverse().find((a) => a.kind === 'global')
    if (latestGlobal) return [latestGlobal]
  }
  const remote = await listArchives()
  const remoteGlobal = [...remote].reverse().find((a) => a.kind === 'global')
  if (!remoteGlobal) throw new Error('Aucun stock global LEGI trouvé dans le cache ni au catalogue DILA.')
  if (!incremental) return [remoteGlobal]
  return [remoteGlobal, ...remote.filter((a) => a.kind === 'increment' && a.stamp > remoteGlobal.stamp)]
}

async function main() {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      archive: { type: 'string' },
      codes: { type: 'string' },
      date: { type: 'string' },
      incremental: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
    strict: true,
    allowPositionals: false,
  })

  if (values.help) {
    process.stdout.write(USAGE)
    return
  }

  const codes = parseCodes(values.codes)
  const asOf = values.date ? (parseDate(values.date) ?? '') : new Date().toISOString().slice(0, 10)
  const dryRun = Boolean(values['dry-run'])
  const jsonOut = Boolean(values.json)
  if (!dryRun && ALL_CODES.some((c) => !codes.includes(c))) {
    throw new Error(
      `L’écriture en base TNC exige tous les codes (${ALL_CODES.join(',')}) ; utilisez --dry-run pour un sous-ensemble.`,
    )
  }
  const log = (msg: string) => {
    if (!jsonOut) process.stderr.write(`${msg}\n`)
  }

  const plan = await resolvePlan(values.archive, Boolean(values.incremental))
  log(`Ingestion TNC (${dryRun ? 'à blanc' : 'Postgres'}) — codes=${codes.join(',')} asOf=${asOf}`)
  log(`Archives (${plan.length}) : ${plan.map((a) => a.name).join(', ')}`)

  const reports: Array<Record<string, unknown>> = []

  if (dryRun) {
    for (const archive of plan) {
      log(`Lecture de ${archive.name}…`)
      const { path, sha256 } = await openArchive(archive)
      const data = await readTncArchive(path, { codes, asOf, progress: log })
      reports.push({
        archive: archive.name,
        sha256,
        kind: archive.kind,
        asOf,
        codes,
        dryRun: true,
        stats: data.stats,
      })
      log(
        `  ✔ ${data.stats.textsMatched} textes (${JSON.stringify(data.stats.byNature)}), ${data.stats.visasMatched} visas, ${data.stats.articlesMatched} articles, ${data.stats.linksMatched} liens en ${(data.stats.durationMs / 1000).toFixed(1)} s`,
      )
    }
  } else {
    const scope = [TNC_CORPUS_TEXT_ID, ...codes.map((c) => CODES[c].id)]
    await withTncDatabase(async (db) => {
      const [state] = await db
        .select()
        .from(schema.legiState)
        .where(eq(schema.legiState.textId, TNC_CORPUS_TEXT_ID))
      let effectivePlan = plan
      let rebuild = false
      if (state) {
        const stateStamp = archiveFromName(state.archive).stamp
        const maxPlan = plan.at(-1)
        if (maxPlan && maxPlan.stamp < stateStamp) {
          throw new Error(
            `Plan TNC antérieur au lot déjà appliqué (${maxPlan.name} < ${state.archive}) : impossible de faire reculer l’état.`,
          )
        }
        if (state.asOf !== asOf) {
          if (plan[0]?.kind !== 'global') {
            throw new Error(
              `Pour changer la date de projection TNC (${state.asOf} -> ${asOf}), rejouez le stock global et les incréments nécessaires.`,
            )
          }
          rebuild = true
        } else if (plan.length > 1) {
          const pending = plan.filter((a) => a.stamp > stateStamp)
          effectivePlan = pending.length > 0 ? pending : maxPlan ? [maxPlan] : plan
        }
      }

      for (const [index, archive] of effectivePlan.entries()) {
        const stageDir = await mkdtemp(join(tmpdir(), 'bugdeloi-tnc-stage-'))
        try {
          const outcome = await journalTncArchive(
            db,
            { archive, asOf, scope },
            async (runId, recordHash, finalizeSuccessInTx) => {
              log(`Lecture de ${archive.name}…`)
              const { path, sha256 } = await openArchive(archive)
              await recordHash(sha256)
              const data = await readTncArchive(path, { codes, asOf, stageDir, progress: log })
              let runStats: Record<string, number> = {}
              const summary = await applyTnc(
                db,
                data,
                { archive, sha256, asOf, rebuild: rebuild && index === 0 },
                runId,
                async (tx, applied) => {
                  runStats = {
                    textsMatched: data.stats.textsMatched,
                    visasMatched: data.stats.visasMatched,
                    articlesMatched: data.stats.articlesMatched,
                    linksMatched: data.stats.linksMatched,
                    articlesUpserted: applied.articlesUpserted,
                    articlesRemoved: applied.articlesRemoved,
                    durationMs: data.stats.durationMs,
                  }
                  await finalizeSuccessInTx(tx, runStats)
                },
              )
              return {
                stats: runStats,
                result: { sha256, scan: data.stats, apply: summary },
                finalizedInTx: true,
              }
            },
          )
          reports.push({
            archive: archive.name,
            kind: archive.kind,
            asOf,
            codes,
            dryRun: false,
            ...outcome,
          })
          log(
            `  ✔ ${archive.name} : ${outcome.apply.skipped ? 'déjà appliqué' : `${outcome.apply.articlesUpserted} articles, ${outcome.apply.linksInserted} liens`}`,
          )
        } finally {
          await rm(stageDir, { recursive: true, force: true })
        }
      }
    })
  }

  if (jsonOut) {
    process.stdout.write(`${JSON.stringify(reports, null, 2)}\n`)
  }
}

main().catch((error) => {
  process.stderr.write(`Erreur : ${error instanceof Error ? error.message : error}\n`)
  process.exit(1)
})
