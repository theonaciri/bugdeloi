import { expect, test } from 'bun:test'
import { compareProofs } from './replay.ts'

test('au-delà de 25 chemins, la preuve recalculée complète garde le saut', () => {
  // 30 différences dans cliff.input précèdent cliff.jump_cents dans l'ordre de parcours.
  const input = (shift: number) =>
    Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`e${i}`, i + shift]))
  const stored = { cliff: { input: input(0), jump_cents: 100 } }
  const proof = { cliff: { input: input(1), jump_cents: 250 } }
  const r = compareProofs(stored, 'empreinte-stockée', proof)
  expect(r.same).toBe(false)
  expect(r.changes).toHaveLength(25)
  expect(r.changes.some((c) => c.path === 'cliff.jump_cents')).toBe(false)
  expect((r.recomputedProof as typeof proof).cliff.jump_cents).toBe(250)
})

test('une preuve identique ne renvoie ni chemin ni preuve', () => {
  const proof = { cliff: { jump_cents: 100 } }
  const first = compareProofs(proof, 'x', proof)
  const r = compareProofs(proof, first.recomputed, proof)
  expect(r.same).toBe(true)
  expect(r.changes).toEqual([])
  expect(r.recomputedProof).toBeNull()
})
