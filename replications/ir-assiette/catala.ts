import { chmod, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { runInSandbox } from '../../packages/runner/src/index.ts'
import { buildPythonHarness } from '../../scripts/lib/catala-python.ts'
import type { CatalaObservation, Foyer } from './reference.ts'

export const MODULE = 'corpus/cgi/livre1/partie1/titre1/chapitre1/section5/assiette_ir.catala_fr'
const sha256 = (source: string) => new Bun.CryptoHasher('sha256').update(source).digest('hex')

export async function catala(rows: Foyer[], path = MODULE) {
  const file = Bun.file(path)
  if (!(await file.exists())) throw new Error(`Module Assiette_ir absent : ${path}`)
  const source = await file.text()
  if (!/^> Module Assiette_ir\s*$/m.test(source)) throw new Error('Déclaration du module Assiette_ir absente')
  const noyau = await Bun.file(join(dirname(path), 'noyau_ir.catala_fr')).text()
  const article83 = await Bun.file(
    join(dirname(path), '../section2/sous-section1/v/2/article_83.catala_fr'),
  ).text()
  if (!/^> Module Noyau_ir\s*$/m.test(noyau)) throw new Error('Déclaration du module Noyau_ir absente')
  if (/^> Module\b/m.test(article83))
    throw new Error('Le pont doit être adapté à la déclaration de module du CGI 83')
  const fingerprints = {
    Assiette_ir: sha256(source),
    Noyau_ir: sha256(noyau),
    Article_83: sha256(article83),
  }
  const dir = await mkdtemp(join(tmpdir(), 'assiette-'))
  try {
    await chmod(dir, 0o755)
    await Bun.write(join(dir, 'source.catala_fr'), source)
    // buildPythonHarness préfixe les modules additionnels : ne pas doubler la déclaration officielle.
    await Bun.write(join(dir, 'Noyau_ir-source.catala_fr'), noyau.replace(/^> Module Noyau_ir[^\n]*\n/m, ''))
    await Bun.write(join(dir, 'Article_83-source.catala_fr'), article83)
    const harness = buildPythonHarness('source.catala_fr', 'Assiette_ir', true, '/work', [
      { path: 'Noyau_ir-source.catala_fr', name: 'Noyau_ir' },
      { path: 'Article_83-source.catala_fr', name: 'Article_83' },
    ])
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
    const values: unknown = JSON.parse(result.stdout)
    const money = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v))
    if (
      !Array.isArray(values) ||
      values.length !== rows.length ||
      values.some(
        (v) =>
          !v ||
          !Array.isArray(v.values) ||
          v.values.length !== 6 ||
          !v.values.every(money) ||
          typeof v.salaryUnqualified !== 'boolean' ||
          typeof v.pensionConflict !== 'boolean' ||
          typeof v.ageBoundaryUnqualified !== 'boolean' ||
          !money(v.balance) ||
          !money(v.deficit) ||
          typeof v.exactAttachment !== 'number' ||
          !Number.isFinite(v.exactAttachment),
      )
    )
      throw new Error('Sorties Catala invalides')
    return { values: values as CatalaObservation[], fingerprints }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
