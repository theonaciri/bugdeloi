import { chmod, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { catalaImage, corpusHead, git } from '../../packages/compare/src/engines.ts'
import { runInSandbox } from '../../packages/runner/src/index.ts'

export const sourceFile = 'noyau_ir.catala_fr'
const corpusPath = `corpus/cgi/livre1/partie1/titre1/chapitre1/section5/${sourceFile}`

export async function replayCatala<T>(script: string, input: unknown = null) {
  const corpusCommit = corpusHead()
  const source = git(['show', `${corpusCommit}:${corpusPath}`])
  if (source.exitCode !== 0) throw new Error(source.stderr.toString())
  const pins = {
    corpusCommit,
    catalaImage: await catalaImage(),
    catalaSourceSha256: new Bun.CryptoHasher('sha256').update(source.stdout).digest('hex'),
  }
  const workdir = await mkdtemp(join(tmpdir(), 'bdl-c06-'))
  try {
    await chmod(workdir, 0o755)
    await Bun.write(join(workdir, sourceFile), source.stdout)
    await Bun.write(join(workdir, 'run.py'), script)
    await Bun.write(join(workdir, 'input.json'), JSON.stringify(input))
    for (const file of [sourceFile, 'run.py', 'input.json']) {
      await chmod(join(workdir, file), 0o644)
    }
    const result = await runInSandbox({
      workdir,
      command: ['nice', 'python3', '/work/run.py'],
      timeoutMs: 120_000,
      memoryMb: 768,
      cpus: 1,
      network: false,
    })
    if (result.timedOut) {
      const details = `${result.stderr}\n${result.stdout}`.trim()
      throw new Error(
        details ? `Délai dépassé lors du rejeu Catala.\n${details}` : 'Délai dépassé lors du rejeu Catala.',
      )
    }
    if (result.exitCode !== 0) throw new Error(`${result.stderr}\n${result.stdout}`)
    return { ...pins, ...(JSON.parse(result.stdout) as T) }
  } finally {
    await rm(workdir, { recursive: true, force: true })
  }
}
