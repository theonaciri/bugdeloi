import { expect, test } from 'bun:test'
import { resolveSandboxImage } from '../packages/runner/src/index.ts'
import { testSafeguards } from './test-safeguards.ts'

// Sans image Catala (CI GitHub), le mutant qui modifie une valeur d'oracle n'est pas exécuté ici.
const withSandbox = await resolveSandboxImage().then(
  () => true,
  () => false,
)

test('les garde-fous du corpus rejettent chaque mutant', async () => {
  const result = await testSafeguards({ withSandbox })
  expect(result.survivors).toEqual([])
  expect(result.rejected).toBe(result.total)
  expect(result.skipped).toBe(withSandbox ? 0 : 1)
}, 600_000)
