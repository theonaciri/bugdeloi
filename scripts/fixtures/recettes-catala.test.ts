import { expect, test } from 'bun:test'
import { chmod, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveSandboxImage, runInSandbox } from '../../packages/runner/src/index.ts'
import { fixtureRecettesCatala } from './recettes-catala.ts'

const disponible = await resolveSandboxImage().then(
  () => true,
  () => false,
)

test.skipIf(!disponible)(
  'les recettes transmises aux agents passent le vrai Catala épinglé',
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'bugdeloi-recettes-'))
    try {
      await chmod(dir, 0o755)
      await Bun.write(join(dir, 'Recettes.catala_fr'), fixtureRecettesCatala())
      const resultat = await runInSandbox({
        workdir: dir,
        command: ['clerk', 'test', '--json', '--color=never', '--backend=interpret', 'Recettes.catala_fr'],
        timeoutMs: 30_000,
        memoryMb: 512,
        cpus: 1,
        network: false,
      })
      expect(resultat.exitCode).toBe(0)
      const rapport = JSON.parse(resultat.stdout) as {
        'test-results': { tests: { scopes: { success: boolean }[] } }[]
      }
      const scopes = rapport['test-results'].flatMap((f) => f.tests.scopes)
      expect(scopes).toHaveLength(3)
      expect(scopes.every((s) => s.success)).toBe(true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
  60_000,
)
