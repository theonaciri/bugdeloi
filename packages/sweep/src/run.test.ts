import { expect, test } from 'bun:test'
import { certificateScope, coveredSource } from './run.ts'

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

test("le champ du certificat doit avoir été exécuté, pas seulement un autre champ de l'article", () => {
  const none = new Set<string>()
  const covered = new Set(['A', 'A#Calcul'])
  expect(coveredSource('A', none, covered, 'Calcul')).toBe(true)
  // Le champ du finding est devenu `#[test]` ou a été renommé ; un autre champ de l'article tourne encore.
  expect(coveredSource('A', none, covered, 'Ancien')).toBe(false)
  // Sans liste déclarée, le champ n'est pas exigé.
  expect(coveredSource('A', none, undefined, 'Ancien')).toBe(true)
  expect(certificateScope({ proof: { translation: { scope: 'Calcul' } } })).toBe('Calcul')
  expect(certificateScope({ proof: {} })).toBeUndefined()
})
