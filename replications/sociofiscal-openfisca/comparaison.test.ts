import { describe, expect, test } from 'bun:test'
import type { SituationFoyer } from '../../packages/sociofiscal/src/engine.ts'
import { comparer } from './comparaison.ts'

const foyer: SituationFoyer = {
  revenuNetImposableEuros: 12_000,
  situationFamiliale: 'Célibataire',
  enfantsAChargeExclusiveOuPrincipale: 0,
  appreciationVitSeul: true,
  domicileFiscal: 'Métropole',
  activite: {},
}
const montants = { nombreDeParts: 1, impot: 0, allocationsFamiliales: 0, primeActivite: 100, rsa: 0 }

describe('comparaison avec OpenFisca', () => {
  test('ne compare que ce que le moteur calcule pour le foyer', () => {
    const { comptes, ecarts } = comparer([foyer], [{ ...montants, rsaAplIndetermine: false }], [montants])
    expect(comptes.aideLogement.compares).toBe(0)
    expect(comptes.primeActivite.compares).toBe(1)
    expect(ecarts).toEqual([])
  })

  test('un montant absent est une erreur, pas un accord', () => {
    const { rsa: _, ...sansRsa } = montants
    expect(() => comparer([foyer], [{ ...montants, rsaAplIndetermine: false }], [sansRsa])).toThrow(
      'rsa manquant',
    )
  })

  test('un écart sans cause connue reste non expliqué', () => {
    const autre = { ...montants, primeActivite: 160 }
    const { ecarts } = comparer([foyer], [{ ...montants, rsaAplIndetermine: false }], [autre])
    expect(ecarts.map((e) => e.cause)).toEqual(['non expliqué'])
  })
})
