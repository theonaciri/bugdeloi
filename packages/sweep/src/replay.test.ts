import { expect, test } from 'bun:test'
import { hashOf } from './certificate.ts'
import { compareProofs, isProjectionDateAdvance } from './replay.ts'

test('au-delà de 25 chemins, la preuve recalculée complète garde le saut', () => {
  // 30 différences dans cliff.input précèdent cliff.jump_cents dans l'ordre de parcours.
  const input = (shift: number) =>
    Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`e${i}`, i + shift]))
  const stored = { cliff: { input: input(0), jump_cents: 100 } }
  const proof = { cliff: { input: input(1), jump_cents: 250 } }
  const r = compareProofs(stored, 'empreinte-stockée', proof)
  expect(r.same).toBe(false)
  expect(r.dateAdvanced).toBe(false)
  expect(r.changes).toHaveLength(25)
  expect(r.changes.some((c) => c.path === 'cliff.jump_cents')).toBe(false)
  expect((r.recomputedProof as typeof proof).cliff.jump_cents).toBe(250)
})

test('une preuve identique ne renvoie ni chemin ni preuve', () => {
  const proof = { cliff: { jump_cents: 100 } }
  const first = compareProofs(proof, 'x', proof)
  const r = compareProofs(proof, first.recomputed, proof)
  expect(r.same).toBe(true)
  expect(r.dateAdvanced).toBe(false)
  expect(r.changes).toEqual([])
  expect(r.recomputedProof).toBeNull()
})

test('date de projection avancée seule (avec même fait et même détecteur)', () => {
  const stored = {
    method: 'numero-reutilise@1.1.2',
    projection_date: '2026-12-26',
    source: { id: 'LEGIARTI000018521588', text_sha256: 'abc' },
    target: { id: 'LEGIARTI000006748457', text_sha256: 'def' },
    reemploi: '2020-01-01',
  }
  const proof = { ...stored, projection_date: '2026-12-28' }
  const r = compareProofs(stored, hashOf(stored), proof)
  expect(r.same).toBe(false)
  expect(r.dateAdvanced).toBe(true)
  expect(r.changes.map((c) => c.path)).toEqual(['projection_date'])
  expect(r.recomputedProof).toEqual(proof)
})

test('date de projection avancée avec expired_days cohérent', () => {
  const stored = {
    method: 'caduc@1.1.0',
    projection_date: '2026-12-11',
    latest_expiry: '2018-12-31',
    expired_since: '2018-12-31',
    expired_days: 2902,
    source: { id: 'LEGIARTI000006237502', text_sha256: 'abc' },
  }
  const proof = { ...stored, projection_date: '2026-12-28', expired_days: 2919 }
  expect(isProjectionDateAdvance(stored, proof)).toBe(true)
  const r = compareProofs(stored, hashOf(stored), proof)
  expect(r.dateAdvanced).toBe(true)
})

test('date de projection avancée avec broken_days cohérent', () => {
  const stored = {
    method: 'ref-morte-liens@1.0.0',
    projection_date: '2026-12-20',
    broken_since: '2026-12-15',
    broken_days: 5,
  }
  const proof = { ...stored, projection_date: '2026-12-28', broken_days: 13 }
  expect(isProjectionDateAdvance(stored, proof)).toBe(true)
})

test('refuse tout changement de fond même si projection_date avance', () => {
  const base = {
    method: 'renvoi-subdivision@1.0.6',
    projection_date: '2026-12-20',
    latest_expiry: '2018-12-31',
    expired_since: '2018-12-31',
    expired_days: 2911,
    source: { id: 'LEGIARTI000001', text_sha256: 'aaa' },
    subdivision_cited: ['3°'],
    reemploi: '2020-01-01',
  }
  const advanced = { ...base, projection_date: '2026-12-28', expired_days: 2919 }

  // Date reculée
  expect(isProjectionDateAdvance(base, { ...base, projection_date: '2026-12-19', expired_days: 2910 })).toBe(
    false,
  )
  // Texte modifié
  expect(
    isProjectionDateAdvance(base, { ...advanced, source: { id: 'LEGIARTI000001', text_sha256: 'bbb' } }),
  ).toBe(false)
  // Identifiant modifié
  expect(
    isProjectionDateAdvance(base, { ...advanced, source: { id: 'LEGIARTI000002', text_sha256: 'aaa' } }),
  ).toBe(false)
  // Subdivision modifiée
  expect(isProjectionDateAdvance(base, { ...advanced, subdivision_cited: ['4°'] })).toBe(false)
  // Borne modifiée
  expect(
    isProjectionDateAdvance(base, { ...advanced, latest_expiry: '2019-12-31', expired_since: '2019-12-31' }),
  ).toBe(false)
  // expired_days incohérent avec projection_date
  expect(isProjectionDateAdvance(base, { ...advanced, expired_days: 2920 })).toBe(false)
  // Version du détecteur modifiée
  expect(isProjectionDateAdvance(base, { ...advanced, method: 'renvoi-subdivision@1.0.9' })).toBe(false)
  // expired_since ajouté (ex. caduc@1.0.0 -> 1.1.0)
  const v1 = { method: 'caduc@1.0.0', projection_date: '2026-12-09', latest_expiry: '2016-01-01' }
  expect(
    isProjectionDateAdvance(v1, {
      ...v1,
      projection_date: '2026-12-28',
      expired_since: '2016-01-01',
      expired_days: 4014,
    }),
  ).toBe(false)
  // Date invalide
  expect(isProjectionDateAdvance(base, { ...advanced, projection_date: '2026-02-30' })).toBe(false)
  // Champ non autorisé modifié au-delà de 25 autres champs (aucune troncature ne doit masquer le changement)
  const extraStored = {
    projection_date: '2026-12-20',
    ...Object.fromEntries(Array.from({ length: 26 }, (_, i) => [`k${i}`, i])),
  }
  const extraProof = {
    projection_date: '2026-12-28',
    ...Object.fromEntries(Array.from({ length: 26 }, (_, i) => [`k${i}`, i + 1])),
  }
  expect(isProjectionDateAdvance(extraStored, extraProof)).toBe(false)
})

test('régressions Dot #1742 : compteur inchangé incohérent, clé absente vs null, empreinte invalide', () => {
  // 5081053451 : compteur resté identique (broken_days = 13 au lieu de 5 au 2026-12-20) -> refusé.
  const staleCounter = {
    method: 'ref-morte-liens@1.0.0',
    projection_date: '2026-12-20',
    broken_since: '2026-12-15',
    broken_days: 13,
  }
  const staleNext = { ...staleCounter, projection_date: '2026-12-28' }
  expect(compareProofs(staleCounter, hashOf(staleCounter), staleNext).dateAdvanced).toBe(false)

  // 5081053481 : champ null retiré (clé absente vs null) -> refusé et signalé dans changes.
  const withNulls = {
    method: 'ref-morte-liens@1.0.0',
    projection_date: '2026-12-20',
    broken_since: null,
    broken_days: null,
  }
  const withoutNulls = { method: withNulls.method, projection_date: '2026-12-28' }
  const nullDiff = compareProofs(withNulls, hashOf(withNulls), withoutNulls)
  expect(nullDiff.dateAdvanced).toBe(false)
  expect(nullDiff.changes.map((c) => c.path)).toContain('broken_since')
  expect(nullDiff.changes.map((c) => c.path)).toContain('broken_days')

  // 5081053490 : empreinte de certificat stockée invalide -> jamais dateAdvanced=true.
  const validA = { projection_date: '2026-12-20' }
  const validB = { projection_date: '2026-12-28' }
  expect(compareProofs(validA, 'invalid', validB).dateAdvanced).toBe(false)
  expect(compareProofs(validA, hashOf(validA), validB).dateAdvanced).toBe(true)
})
