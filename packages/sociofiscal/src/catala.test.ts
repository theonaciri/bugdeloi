import { describe, expect, test } from 'bun:test'
import { calculerAvecCatala, imageDisponible, lancerClerkTest, type ResultatCatala } from './catala.ts'
import { calculerSituation } from './engine.ts'
import { situations } from './foyers-essai.ts'
import { FOYERS_TYPES } from './reforms.ts'

const disponible = imageDisponible()
if (!disponible) console.warn('Image Catala absente : essais Catala et différentiel non exécutés.')

describe.skipIf(!disponible)('Programmes Catala 1.3.2', () => {
  test('tous les essais Catala réussissent', async () => {
    expect(await lancerClerkTest()).toEqual({ code: 0, echecs: 0, reussites: 30, total: 30 })
  }, 240_000)

  test('le moteur donne les mêmes montants que Catala, au centime', async () => {
    const cas = situations()
    const catala = await calculerAvecCatala(cas)
    expect(catala).toHaveLength(cas.length)
    const ecarts = cas.flatMap((situation, i) => {
      const attendu = catala[i] as ResultatCatala
      const obtenu = calculerSituation(situation)
      return (Object.keys(attendu) as (keyof ResultatCatala)[])
        .filter((cle) => obtenu[cle] !== attendu[cle])
        .map((cle) => ({ situation, cle, moteur: obtenu[cle], catala: attendu[cle] }))
    })
    expect(ecarts).toEqual([])
    // Le tirage doit traverser chaque règle, sinon l'égalité ne dit rien.
    const compter = (f: (r: ResultatCatala) => boolean) => catala.filter(f).length
    expect(compter((r) => r.rsa > 0)).toBeGreaterThan(50)
    expect(compter((r) => r.rsaAplIndetermine)).toBeGreaterThan(0)
    expect(compter((r) => r.primeActivite > 0)).toBeGreaterThan(200)
    expect(compter((r) => r.aideLogement > 0)).toBeGreaterThan(200)
    expect(compter((r) => r.impot === 0 && r.impotBrutAvant1657 > 0)).toBeGreaterThan(0)
    expect(new Set(catala.map((r) => r.trancheAF)).size).toBe(5)
  }, 240_000)

  test('Catala refuse un revenu ou un nombre d’enfants négatif', async () => {
    const base = (FOYERS_TYPES[3] as (typeof FOYERS_TYPES)[number]).situation
    for (const invalide of [
      { ...base, revenuNetImposableEuros: -1 },
      { ...base, enfantsAChargeExclusiveOuPrincipale: -1 },
      { ...base, enfantsEnResidenceAlternee: -1 },
    ]) {
      await expect(calculerAvecCatala([invalide])).rejects.toThrow(/[Aa]ssertion/)
      expect(() => calculerSituation(invalide)).toThrow(RangeError)
    }
  }, 240_000)
})
