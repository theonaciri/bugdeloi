import { describe, expect, test } from 'bun:test'
import type { SituationFoyer } from '../../packages/sociofiscal/src/engine.ts'
import { comparer, ECARTS_CONNUS, NON_EXPLIQUE, type Valeurs } from './comparaison.ts'

const foyer: SituationFoyer = {
  revenuNetImposableEuros: 12_000,
  situationFamiliale: 'Célibataire',
  enfantsAChargeExclusiveOuPrincipale: 0,
  appreciationVitSeul: true,
  domicileFiscal: 'Métropole',
  activite: {},
}
const montants = { nombreDeParts: 1, impot: 0, allocationsFamiliales: 0, primeActivite: 100, rsa: 0 }
const causes = (situation: SituationFoyer, a: Valeurs, b: Valeurs) =>
  comparer([situation], [a], [b]).ecarts.map((e) => e.cause)

describe('comparaison avec OpenFisca', () => {
  test('ne compare que ce que le moteur calcule pour le foyer', () => {
    const { comptes, ecarts } = comparer([foyer], [montants], [montants])
    expect(comptes.aideLogement.compares).toBe(0)
    expect(comptes.primeActivite.compares).toBe(1)
    expect(ecarts).toEqual([])
  })

  test('un montant absent est une erreur, pas un accord', () => {
    const { rsa: _, ...sansRsa } = montants
    expect(() => comparer([foyer], [montants], [sansRsa])).toThrow('rsa manquant')
  })

  test('un écart non constaté reste non expliqué, même petit ou près du seuil', () => {
    for (const impot of [2, 5, 20, 62]) {
      expect(causes(foyer, montants, { ...montants, impot })).toEqual([NON_EXPLIQUE])
    }
  })

  test('un écart constaté n’est expliqué que pour ses montants exacts', () => {
    for (const { situation, poste, moteur, openfisca, cause, verifie } of ECARTS_CONNUS) {
      const complet = { ...montants, aideLogement: 0 }
      const etats = verifie ? { rsaHistoriquePositif: 0, rsaHistoriqueNul: openfisca } : {}
      const a = { ...complet, [poste]: moteur }
      expect(causes(situation, a, { ...complet, ...etats, [poste]: openfisca })).toEqual([cause])
      expect(causes(situation, a, { ...complet, ...etats, [poste]: openfisca + 2 })).toEqual([NON_EXPLIQUE])
      // La cause du RSA tient à ce qu'OpenFisca montre sous les deux passés, pas au seul montant.
      if (verifie) {
        expect(causes(situation, a, { ...complet, [poste]: openfisca })).toEqual([NON_EXPLIQUE])
      }
    }
  })
})
