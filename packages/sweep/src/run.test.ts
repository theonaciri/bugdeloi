import { expect, test } from 'bun:test'
import { coveredSource } from './run.ts'

test('une disparition ne vaut correction que pour une source couverte', () => {
  const none = new Set<string>()
  // Détecteur qui lit toutes les versions en vigueur : pas de liste, toute source est couverte.
  expect(coveredSource('A', none, undefined)).toBe(true)
  // Source incomplète : jamais réconciliée.
  expect(coveredSource('A', new Set(['A']), undefined)).toBe(false)
  // Détecteur qui déclare ses sources (traductions Catala) : seule une source exécutée est réconciliée.
  expect(coveredSource('A', none, new Set(['A']))).toBe(true)
  expect(coveredSource('B', none, new Set(['A']))).toBe(false)
  // Certificat sans source : réconcilié seulement sans liste déclarée.
  expect(coveredSource(undefined, none, undefined)).toBe(true)
  expect(coveredSource(undefined, none, new Set(['A']))).toBe(false)
})
