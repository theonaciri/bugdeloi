import { expect, test } from 'bun:test'
import { catala } from './catala.ts'
import { cases } from './compare.ts'
import { calcul, foyer, generate, personne, reference } from './reference.ts'

test('tirage stable et bornes du 157 bis avant rattachement', () => {
  const rows = generate()
  expect(rows).toEqual(generate())
  expect(rows.length).toBeGreaterThanOrEqual(10000)
  expect(new Set(rows.map((x) => JSON.stringify(cases(x)))).size).toBe(rows.length)
  for (const [net, age] of [
    [17669, 2822],
    [17670, 2822],
    [17671, 1411],
    [28429, 1411],
    [28430, 1411],
    [28431, 0],
  ] as const) {
    const x = { ...foyer(personne(net + 5000, 0, 5000), personne()), ages: 2, entier: 2 }
    expect(reference(x)[4]).toBe(age * 2)
    expect(rows).toContainEqual(x)
  }
})
test('planchers individuels, plafond collectif et option explicite', () => {
  expect(reference(foyer(personne(500, 400), personne(1000, 1000)))).toEqual([491, 546, 1037, 0, 0, 1037])
  expect(reference(foyer(personne(200000, 30000), personne(10000, 30000, 200)))).toEqual([
    195245, 55561, 250806, 0, 0, 250806,
  ])
  expect(reference(foyer(personne(10000, 0, 0)))[0]).toBe(10000)
})
test('cases de la personne à charge distinctes du conjoint', () => {
  expect(cases({ ...foyer(personne(100)), enfant: personne(123, 456, 78) })).toMatchObject({
    '1AJ': 100,
    '1CJ': 123,
    '1CS': 456,
    '1CK': 78,
    '0CF': 1,
  })
})
test('module absent', async () => {
  await expect(catala([], '/absent/Assiette_ir.catala_fr')).rejects.toThrow('Module Assiette_ir absent')
})
test('les conventions M ne modifient pas la référence exacte', () => {
  const x = { ...foyer(personne(10000, 0, 999)), ages: 1, entier: 2 }
  expect(reference(x)).toEqual([9001, 0, 9001, 13710, 2822, 0])
  expect(calcul(x, { arrondi: true, favorable: true, impute: true })).toEqual([9000, 0, 9000, 6178, 2822, 0])
  const y = { ...foyer(personne(50005)), entier: 1, moitie: 1 }
  expect(reference(y)).toEqual([45004.5, 0, 45004.5, 10282.5, 0, 34722])
  expect(calcul(y, { arrondi: true })).toEqual([45004, 0, 45004, 10283, 0, 34721])
})
