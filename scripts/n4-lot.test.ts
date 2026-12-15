import { expect, test } from 'bun:test'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readImageLock } from '../packages/runner/src/index.ts'

test.skipIf(process.platform === 'win32')(
  'n4-lot : le CLI ignore une réservation concurrente et réessaie après une panne',
  async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'bdl-n4-lot-test-'))
    const id = 'LEGIARTI000000000111'
    const article = join(cwd, 'corpus', 'article.catala_fr')
    const spec = join(cwd, 'replications', 'n4', `${id.toLowerCase()}.py`)
    const original = '# Article témoin\r\n\r\n'
    const cli = join(import.meta.dir, 'n4-lot.ts')
    const bin = join(cwd, 'bin')
    try {
      for (const dir of ['corpus', 'replications/n4', 'lot', 'bin']) {
        mkdirSync(join(cwd, dir), { recursive: true })
      }
      writeFileSync(article, original)
      writeFileSync(
        join(cwd, 'lot', 'work.json'),
        JSON.stringify({ r_x: { file: 'article.catala_fr', id, num: 'x' } }),
      )
      writeFileSync(join(cwd, 'lot', 'ref_x.py'), 'def r_x(i):\n    return {}\n')
      const { arch } = await readImageLock()
      const payload = JSON.stringify({
        diff: { unexplainedDivergences: 0, totalCases: 10000, samples: [] },
        bloc: '\nTémoin généré.\n',
        mutants: 1,
      })
      writeFileSync(
        join(bin, 'engine'),
        `#!/bin/sh
case "$1" in
  version) exit 0 ;;
  image) printf 'mock-image ${arch}\\n' ;;
  run)
    if [ "$MOCK_PHASE" = invalid ]; then
      printf 'JSON incomplet'
    elif [ "$MOCK_PHASE" = insufficient ]; then
      printf '%s' '{"diff":{"unexplainedDivergences":1,"totalCases":10000,"samples":[]},"bloc":"","mutants":1}'
    else
      printf '%s' '${JSON.stringify(JSON.parse(payload))}'
    fi ;;
  *) exit 2 ;;
esac
`,
      )
      writeFileSync(join(bin, 'bun'), '#!/bin/sh\n[ "$MOCK_PHASE" = ok ]\n')
      chmodSync(join(bin, 'engine'), 0o755)
      chmodSync(join(bin, 'bun'), 0o755)
      async function run(phase: string) {
        const proc = Bun.spawn([process.execPath, cli, 'lot', '1'], {
          cwd,
          env: {
            ...process.env,
            PATH: `${bin}:${process.env.PATH}`,
            BDL_CONTAINER_ENGINE: join(bin, 'engine'),
            MOCK_PHASE: phase,
          },
          stdout: 'pipe',
          stderr: 'pipe',
        })
        const [code, stdout, stderr] = await Promise.all([
          proc.exited,
          new Response(proc.stdout).text(),
          new Response(proc.stderr).text(),
        ])
        expect({ code, stderr }).toEqual({ code: 0, stderr: '' })
        return stdout
      }
      // Un lien symbolique pendant fait échouer open(wx) avec EEXIST sans passer existsSync :
      // reproduit de manière déterministe le conflit entre contrôle et réservation.
      const target = join(cwd, 'spec-absente.py')
      symlinkSync(target, spec)
      expect(existsSync(spec)).toBe(false)
      expect(await run('ok')).not.toContain('x erreur')
      expect(existsSync(join(cwd, 'lot', 'resultats.json'))).toBe(false)
      expect(readlinkSync(spec)).toBe(target)
      expect(existsSync(target)).toBe(false)
      expect(readFileSync(article, 'utf8')).toBe(original)
      rmSync(spec)

      for (const [phase, expected] of [
        ['invalid', 'erreur'],
        ['insufficient', 'ecart'],
        ['mutation', 'mutation'],
      ]) {
        expect(await run(phase as string)).toContain(`x ${expected}`)
        expect(existsSync(spec)).toBe(false)
        expect(readFileSync(article, 'utf8')).toBe(original)
      }
      expect(await run('ok')).toContain('x ok')
      expect(existsSync(spec)).toBe(true)
      expect(readFileSync(article, 'utf8')).toContain('Témoin généré.')
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  },
)
