import { expect, test } from 'bun:test'
import { join } from 'node:path'

// Le mutateur est en Python : sans cette passerelle, ni `bun test` ni la CI ne lancent ses tests.
test.skipIf(!Bun.which('python3'))(
  'différentiel et mutateur communs des dossiers N4 (test_commun.py)',
  () => {
    const run = Bun.spawnSync(['python3', join(import.meta.dir, 'test_commun.py')], { stderr: 'pipe' })
    expect(run.stderr.toString()).toContain('OK')
    expect(run.exitCode).toBe(0)
  },
)
