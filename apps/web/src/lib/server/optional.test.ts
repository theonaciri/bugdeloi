import { describe, expect, test } from 'bun:test'
import { optional } from './optional.ts'

describe('optional', () => {
  test('renvoie le résultat quand la requête répond à temps', async () => {
    expect(await optional(Promise.resolve(3), 0, 'test', 50)).toBe(3)
  })
  test('renvoie le repli sur erreur', async () => {
    expect(await optional(Promise.reject(new Error('x')), 0, 'test', 50)).toBe(0)
  })
  test('renvoie le repli quand la requête est trop lente', async () => {
    const slow = new Promise<number>((r) => setTimeout(() => r(3), 200))
    expect(await optional(slow, 0, 'test', 20)).toBe(0)
  })
})
