import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createDb, finding } from '@bugdeloi/db'
import { hashOf } from '@bugdeloi/sweep'
import { eq } from 'drizzle-orm'
import { type Certificate, candidates, compare, replay, type Simulator } from './compare.ts'
import { dgfipEngine } from './dgfip.ts'
import { assertPythonLock, catalaImage, corpusHead, engines, parseScenario, pythonLock } from './engines.ts'
import { listMappings, loadMapping, mappingId, record } from './mapping.ts'
import { hostArch, pinsForPlatform } from './platform.ts'
import { report, type Summary, summarize } from './report.ts'
import { persistCandidates, proofLevels } from './storage.ts'

const resultsDir = '.compare'
const replication = (engine: Simulator) =>
  engine === 'dgfip_m' ? 'replications/c0.10-dgfip' : 'replications/c0.9-compare'
const reportFile = (engine: Simulator) => join(replication(engine), 'REPORT.md')
const compareEngines = { ...engines, dgfip_m: dgfipEngine }

async function run(ids: string[], write: boolean, engine: Simulator) {
  await assertPythonLock()
  const { db, sql } = createDb()
  try {
    const summaries: Summary[] = []
    const corpusCommit = corpusHead()
    const image = await catalaImage()
    const lock = await pythonLock()
    const mappings = await Promise.all(ids.map(loadMapping))
    await mkdir(resultsDir, { recursive: true })
    for (const mapping of mappings) {
      const levels = await proofLevels(db, mapping)
      const outcome = await compare(compareEngines, mapping, corpusCommit, undefined, engine)
      const pins = {
        catala_image: image,
        corpus_commit: corpusCommit,
        oracle_versions: outcome.versions,
        python_lock_sha256: lock,
        mapping_sha256: hashOf(mapping),
        dgfip_mapping_sha256: engine === 'dgfip_m' ? hashOf(dgfipEngine.mapping) : undefined,
      }
      const found = candidates(mapping, pins, outcome.households, engine)
      for (const certificate of found) {
        await Bun.write(
          join(resultsDir, `${certificate.id}.json`),
          `${JSON.stringify(certificate, null, 2)}\n`,
        )
      }
      if (write) console.log('Identifiants en base', await persistCandidates(db, found, mapping))
      const summary = summarize(mapping, pins, levels, outcome, found)
      summaries.push(summary)
      console.log(JSON.stringify(summary))
    }
    await Bun.write(
      join(resultsDir, engine === 'dgfip_m' ? 'summary-dgfip-m.json' : 'summary.json'),
      `${JSON.stringify(summaries, null, 2)}\n`,
    )
    await Bun.write(reportFile(engine), report(summaries, engine))
  } finally {
    await sql.end()
  }
}

async function readCertificate(ref: string): Promise<unknown> {
  if (/^C(?:09|10)-[a-f0-9]{12}$/.test(ref)) {
    const local = Bun.file(join(resultsDir, `${ref}.json`))
    if (await local.exists()) return local.json()
    return Bun.file(
      join(replication(ref.startsWith('C10-') ? 'dgfip_m' : 'openfisca'), 'certificates', `${ref}.json`),
    ).json()
  }
  if (!/^F-\d{4}-\d{4,}$/.test(ref)) return Bun.file(ref).json()
  const { db, sql } = createDb()
  try {
    const [row] = await db
      .select({ certificate: finding.certificate })
      .from(finding)
      .where(eq(finding.id, ref))
    if (!row) throw new Error(`Certificat ${ref} introuvable.`)
    return row.certificate
  } finally {
    await sql.end()
  }
}

async function replayFile(ref: string) {
  await assertPythonLock()
  const data = record(await readCertificate(ref), 'certificat')
  if (data.schema !== 'bugdeloi/comparateur-certificate@1' || typeof data.mapping !== 'string') {
    throw new Error('Format de certificat inconnu.')
  }
  const pinned = record(data.pinned, 'pinned')
  if (typeof pinned.corpus_commit !== 'string' || !/^[a-f0-9]{40}$/.test(pinned.corpus_commit)) {
    throw new Error('Commit du corpus invalide.')
  }
  const recorded = Object.fromEntries(
    Object.entries(record(pinned.oracle_versions, 'oracle_versions')).map(([name, v]) => {
      if (typeof v !== 'string') throw new Error(`Version invalide : ${name}.`)
      return [name, v]
    }),
  )
  const evidence = record(data.evidence, 'evidence')
  const platform = await pinsForPlatform({
    ...(pinned as unknown as Certificate['pinned']),
    oracle_versions: recorded,
  })
  if (platform.from && platform.from !== hostArch()) {
    console.error(
      `Certificat établi sur ${platform.from}, rejoué sur ${hostArch()} : image Catala et binaire DGFiP du verrou local, mesures exigées à l’identique.`,
    )
  }
  const certificate = {
    ...data,
    pinned: platform.pinned,
    evidence: {
      ...evidence,
      inputs_a: parseScenario(evidence.inputs_a),
      inputs_b: parseScenario(evidence.inputs_b),
    },
  } as unknown as Certificate
  const mapping = await loadMapping(data.mapping)
  const results = await replay(
    compareEngines,
    mapping,
    {
      catala_image: await catalaImage(),
      corpus_commit: pinned.corpus_commit,
      oracle_versions: platform.pinned.oracle_versions,
      python_lock_sha256: await pythonLock(),
      mapping_sha256: hashOf(mapping),
      dgfip_mapping_sha256: certificate.engine === 'dgfip_m' ? hashOf(dgfipEngine.mapping) : undefined,
    },
    certificate,
  )
  console.log(JSON.stringify(results, null, 2))
}

if (import.meta.main) {
  try {
    const [command, ...args] = process.argv.slice(2)
    const engine = args.includes('--dgfip-m') ? 'dgfip_m' : 'openfisca'
    if (
      command === 'run' &&
      args.every((a) => a === '--write' || a === '--dgfip-m' || a === '--all' || mappingId.test(a))
    ) {
      const ids = args.includes('--all')
        ? listMappings()
        : [...new Set(args.filter((a) => mappingId.test(a)))]
      await run(ids.length ? ids : ['LEGIARTI000053542636.v1'], args.includes('--write'), engine)
    } else if (command === 'replay' && args.length === 1 && args[0]) {
      await replayFile(args[0])
    } else if (command === 'report' && args.every((a) => a === '--dgfip-m')) {
      console.log(await Bun.file(reportFile(engine)).text())
    } else {
      throw new Error(
        'Usage : compare run [LEGIARTI….vN …] [--all] [--dgfip-m] [--write] | replay <certificat.json|C09/C10-empreinte|F-AAAA-NNNN> | report [--dgfip-m]',
      )
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
