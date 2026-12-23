import { chmod, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInSandbox } from '../../packages/runner/src/index.ts'
import { buildPythonHarness } from '../../scripts/lib/catala-python.ts'
import type { Foyer } from './reference.ts'

export async function catala(rows: Foyer[], path = 'Assiette_ir.catala_fr'): Promise<number[][]> {
  const file = Bun.file(path)
  if (!(await file.exists())) throw new Error(`Module Assiette_ir absent : ${path}`)
  const source = await file.text()
  const dir = await mkdtemp(join(tmpdir(), 'assiette-'))
  try {
    await chmod(dir, 0o755)
    await Bun.write(join(dir, 'source.catala_fr'), source)
    const harness = buildPythonHarness(
      'source.catala_fr',
      'Assiette_ir',
      /^> Module Assiette_ir\b/m.test(source),
      '/work',
    )
    await Bun.write(
      join(dir, 'run.py'),
      `${harness}\n${await Bun.file(join(import.meta.dir, 'catala.py')).text()}`,
    )
    await Bun.write(join(dir, 'input.json'), JSON.stringify(rows))
    const result = await runInSandbox({
      workdir: dir,
      command: ['nice', 'python3', '/work/run.py'],
      timeoutMs: 120000,
      memoryMb: 768,
      cpus: 1,
      network: false,
    })
    if (result.exitCode !== 0 || result.timedOut) throw new Error(result.stderr + result.stdout)
    const values = JSON.parse(result.stdout)
    if (
      !Array.isArray(values) ||
      values.length !== rows.length ||
      values.some((v) => !Array.isArray(v) || v.length !== 6 || !v.every(Number.isFinite))
    )
      throw new Error('Sorties Catala invalides')
    return values
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
