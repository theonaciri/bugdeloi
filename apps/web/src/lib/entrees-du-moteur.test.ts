/**
 * Chaque entrée du moteur doit arriver jusqu'au bout : l'interface, le MCP et le lien du simulateur. Le type
 * `Complet` oblige à ajouter ici tout nouveau champ de `SituationFoyer`, sans quoi `bun run check` échoue.
 */
import { describe, expect, test } from 'bun:test'
import { calculerSituation, type SituationFoyer } from '@bugdeloi/sociofiscal'
import { lienSimulateur, lireLien } from './foyer.ts'
import { executerSimulation } from './server/sociofiscal-api.ts'

/** Tous les champs, à tous les niveaux, deviennent obligatoires. */
type Complet<T> = { [K in keyof T]-?: Complet<NonNullable<T[K]>> }

/** Un couple avec résidence alternée et invalidité : le plus de champs non neutres à la fois. */
const couple: Complet<SituationFoyer> = {
  revenuNetImposableEuros: 21_500,
  situationFamiliale: 'ImpositionCommune',
  enfantsAChargeExclusiveOuPrincipale: 2,
  enfantsEnResidenceAlternee: 1,
  appreciationVitSeul: false,
  domicileFiscal: 'Métropole',
  adultesInvalides: 2,
  ancienCombattantPlus74: true,
  enfantsOuvrantMajoration: 0,
  logement: { zone: 1, loyerMensuelEuros: 812.34 },
  activite: {
    deuxRevenus: true,
    appreciationIsoleMajore: false,
    appreciationCompterEnfantsAlternes: true,
  },
}

/** Un parent seul avec majoration pour âge : les champs qui s'excluent avec les précédents. */
const parentSeul: Complet<SituationFoyer> = {
  ...couple,
  revenuNetImposableEuros: 4_200.5,
  situationFamiliale: 'Divorcé',
  enfantsEnResidenceAlternee: 0,
  appreciationVitSeul: true,
  adultesInvalides: 1,
  ancienCombattantPlus74: false,
  enfantsOuvrantMajoration: 2,
  activite: {
    deuxRevenus: false,
    appreciationIsoleMajore: true,
    appreciationCompterEnfantsAlternes: false,
  },
}

describe('entrées du moteur', () => {
  for (const [nom, foyer] of Object.entries({ couple, parentSeul })) {
    test(`${nom} : l’interface accepte chaque champ et rend les montants du moteur`, () => {
      const { trace, statutsPostes, ...montants } = calculerSituation(foyer)
      expect(executerSimulation({ situation: foyer })).toMatchObject(montants)
    })

    test(`${nom} : le lien du simulateur rouvre le même calcul`, () => {
      const relu = lireLien(new URL(lienSimulateur(foyer), 'https://exemple.test').searchParams)
      expect(relu && calculerSituation(relu)).toEqual(calculerSituation(foyer))
    })
  }
})
