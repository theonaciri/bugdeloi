#!/usr/bin/env bun
/**
 * Score de mutation du noyau IR actuel : chaque mutant modifie une règle du fichier Catala, puis
 * les `#[test]` du fichier sont exécutés dans l'image épinglée. Un compte, pas une probabilité.
 * Rejeu : `nice bun replications/c0.10-dgfip/mutation.ts`.
 */
import { chmod, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runInSandbox } from '../../packages/runner/src/index.ts'

const root = resolve(import.meta.dir, '../..')
const sourcePath = 'corpus/cgi/livre1/partie1/titre1/chapitre1/section5/noyau_ir.catala_fr'
const source = await Bun.file(join(root, sourcePath)).text()
const workdir = await mkdtemp(join(tmpdir(), 'bdl-mutation-'))
try {
  await chmod(workdir, 0o755)
  await Bun.write(join(workdir, 'noyau_ir.catala_fr'), source)
  await Bun.write(join(workdir, 'run.py'), await Bun.file(join(import.meta.dir, 'mutation.py')).text())
  for (const file of ['noyau_ir.catala_fr', 'run.py']) {
    await chmod(join(workdir, file), 0o644)
  }
  const run = await runInSandbox({
    workdir,
    command: ['nice', 'python3', '/work/run.py'],
    timeoutMs: 900_000,
    memoryMb: 1536,
    cpus: 1,
    network: false,
  })
  if (run.exitCode !== 0 || run.timedOut) throw new Error(`${run.stderr}\n${run.stdout}`)
  const result = {
    catalaImage: run.imageRef,
    catalaSource: sourcePath,
    catalaSourceSha256: new Bun.CryptoHasher('sha256').update(source).digest('hex'),
    ...(JSON.parse(run.stdout) as { killScorePct: number; meetsN4Threshold: boolean }),
  }
  await Bun.write(join(import.meta.dir, 'mutation-summary.json'), `${JSON.stringify(result, null, 2)}\n`)
  console.log(JSON.stringify(result))
  if (!result.meetsN4Threshold) process.exitCode = 1
} finally {
  await rm(workdir, { recursive: true, force: true })
}
