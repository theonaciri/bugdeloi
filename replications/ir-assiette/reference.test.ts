import { expect, test } from 'bun:test'
import { lireSortiesM } from '../../packages/compare/src/dgfip.ts'
import { catala } from './catala.ts'
import { cases, checkMapping, controls, ensureChecks, outputs, report } from './compare.ts'
import { calcul, expectedCatala, foyer, generate, personne, reference } from './reference.ts'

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

test('deux demi-abattements et témoin de composition', () => {
  const x = { ...foyer(personne(60000)), entier: 1, moitie: 2 }
  expect(generate()).toContainEqual(x)
  expect(reference(x)[3]).toBe(13710)
  expect(calcul(x, { arrondi: true, arrondiParPersonne: true })[3]).toBe(13711)
  expect(expectedCatala(x).values[3]).toBe(13711)
  expect(expectedCatala(x).exactAttachment).toBe(13710)
})
test('abstention au centime si le seuil change avec son arrondi', () => {
  // salaire de 19 633 € → salaire net 17 669,70 € ; aucune ambiguïté de tranche.
  expect(expectedCatala({ ...foyer(personne(19633)), ages: 1 }).ageBoundaryUnqualified).toBe(false)
  // salaire de 19 634 € → 17 670,60 € ; la tranche supérieure est acquise.
  expect(expectedCatala({ ...foyer(personne(19634)), ages: 1 }).values[4]).toBe(1411)
  // seuil 28 430 € : 31 589 € × 90 % = 28 430,10 € ; l'arrondi changerait la tranche.
  const x = expectedCatala({ ...foyer(personne(31589)), ages: 1 })
  expect(x.ageBoundaryUnqualified).toBe(true)
  expect(x.values[4]).toBeNull()
  expect(x.values[5]).toBeNull()
})
test('le mode strict ne peut pas réussir sur une matrice fausse ou un état faux', () => {
  const x = foyer(personne(10000))
  const m = Object.fromEntries(outputs.map((v) => [v, v === 'TSNV' || v === 'RNG' || v === 'RNI' ? 9000 : 0]))
  const expected = expectedCatala(x)
  expect(() => ensureChecks(report([x], [m], [expected]), true)).not.toThrow()
  const zeros = { ...expected, values: [0, 0, 0, 0, 0, 0] }
  expect(() => ensureChecks(report([x], [m], [zeros]), true)).toThrow('Échec strict')
  expect(() => ensureChecks(report([x], [m], [{ ...expected, salaryUnqualified: true }]), true)).toThrow(
    'Échec strict',
  )
  expect(() =>
    ensureChecks(report([x], [m], [{ ...expected, values: [null, 0, 0, 0, 0, 0] }]), true),
  ).toThrow('Échec strict')
  expect(() => ensureChecks(report([x], [m]), true)).toThrow('Échec strict')
  expect(() => report([x], [{ ...m, TSNV: Number.NaN }])).toThrow('Résultat M absent')
})
test('contrôles positifs du mapping : sorties manquantes ou nulles refusées', () => {
  const rows = controls.map(({ expected }) => ({
    ...Object.fromEntries(outputs.map((v) => [v, 0])),
    ...expected,
  }))
  expect(() => checkMapping(rows)).not.toThrow()
  expect(() => checkMapping(rows.map((r, i) => (i === 0 ? { ...r, TSN1: 0 } : r)))).toThrow('TSN1')
  expect(() =>
    checkMapping(
      rows.map((row, i) => {
        if (i !== 1) return row
        const { ABMAR: _unused, ...missing } = row
        return missing
      }),
    ),
  ).toThrow('Résultat M absent')
})

test('trois états de M, du pont au rapport : non définie, zéro calculé, valeur', () => {
  const x = foyer(personne())
  const lire = (rng: string, protocole: 1 | 2 = 2) =>
    lireSortiesM(`${outputs.map((v) => (v === 'RNG' ? rng : '0')).join('\t')}\n`, 1, [...outputs], protocole)
  const juger = (rng: string) => report([x], lire(rng), [expectedCatala(x)])
  // Requise et non définie : indéterminé, et le mode strict échoue.
  const absente = juger('NA')
  expect(absente.stats).toEqual({ indéterminé: 1 })
  expect(absente.records[0]?.rawM.RNG).toBeNull()
  expect(absente.records[0]?.absentesMRequises).toEqual(['RNG'])
  expect(() => ensureChecks(absente, false)).not.toThrow()
  expect(() => ensureChecks(absente, true)).toThrow('sortie M requise non définie')
  // Vrai zéro : comparé comme toute autre valeur.
  const zero = juger('0')
  expect(zero.stats).toEqual({ identique: 1 })
  expect(zero.records[0]?.absentesMRequises).toEqual([])
  expect(() => ensureChecks(zero, true)).not.toThrow()
  expect(juger('7').stats).toEqual({ résidu: 1 })
  // Le protocole historique refuse le mot du v2, au lieu de le lire comme zéro.
  expect(() => lire('NA', 1)).toThrow('Sorties DGFiP invalides')
  for (const v of ['', 'na', 'nan', 'inf', '1,5']) expect(() => lire(v)).toThrow('Sorties DGFiP invalides')
  expect(() => lireSortiesM('0\t0\n', 1, [...outputs], 2)).toThrow('Sorties DGFiP invalides')
  expect(() => lireSortiesM('0\n0\n', 1, ['RNG'], 2)).toThrow('Nombre de sorties')
})
test('une sortie facultative non définie est relevée sans rendre le foyer indéterminé', () => {
  const x = foyer(personne(10000))
  const m = Object.fromEntries(
    outputs.map((v) => [v, v === 'TSNV' || v === 'RNG' || v === 'RNI' ? 9000 : null]),
  )
  const r = report([x], [m], [expectedCatala(x)])
  expect(r.stats).toEqual({ identique: 1 })
  expect(r.records[0]?.absentesM).toEqual(['TSNC', 'TSN1', 'PRNV', 'PRNC', 'PRN1', 'ABMAR', 'ABVIE'])
  expect(report([x], [{ ...m, TSNV: null }]).stats).toEqual({ indéterminé: 1 })
})
