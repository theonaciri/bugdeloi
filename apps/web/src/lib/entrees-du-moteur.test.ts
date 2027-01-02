/**
 * Chaque entrée du moteur doit arriver jusqu'au bout : l'API, le MCP et le lien du simulateur. Le type `Complet`
 * oblige à ajouter ici tout nouveau champ de `SituationFoyer`, sans quoi `bun run check` échoue. Ce type garantit la
 * présence d'un champ, pas son effet : un champ dont un autre masque l'effet demande son propre foyer.
 */
import { describe, expect, test } from 'bun:test'
import { calculerSituation, type SituationFoyer } from '@bugdeloi/sociofiscal'
import * as calcul from '../routes/api/v2/calcul/+server.ts'
import { lienSimulateur, lireLien } from './foyer.ts'
import { handleMcpPost } from './server/mcp.ts'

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

/** Sans invalidité, qui masquerait la demi-part de l'ancien combattant (CGI, art. 195). */
const combattant: SituationFoyer = {
  revenuNetImposableEuros: 40_000,
  situationFamiliale: 'Célibataire',
  enfantsAChargeExclusiveOuPrincipale: 0,
  appreciationVitSeul: true,
  domicileFiscal: 'Métropole',
  ancienCombattantPlus74: true,
}

/** Hors métropole, où seul l'impôt est modélisé. */
const outreMer: SituationFoyer = {
  ...combattant,
  ancienCombattantPlus74: false,
  domicileFiscal: 'GuyaneMayotte',
}

const origine = 'https://exemple.test'
const requete = (corps: unknown) =>
  new Request(origine, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corps),
  })

async function parHttp(situation: SituationFoyer) {
  const evenement = { getClientAddress: () => '192.0.2.200', request: requete({ situation }) }
  return (await calcul.POST(evenement as never)).json()
}

async function parMcp(situation: SituationFoyer) {
  const params = { name: 'simuler_situation', arguments: { situation } }
  const reponse = await handleMcpPost(
    requete({ jsonrpc: '2.0', id: 1, method: 'tools/call', params }),
    origine,
  )
  return (await reponse.json()).result.structuredContent
}

describe('entrées du moteur', () => {
  for (const [nom, foyer] of Object.entries({ couple, parentSeul, combattant, outreMer })) {
    test(`${nom} : l’API et le MCP rendent les montants du moteur`, async () => {
      const { revenuDisponible, impot, nombreDeParts } = calculerSituation(foyer)
      for (const recu of [await parHttp(foyer), await parMcp(foyer)])
        expect(recu).toMatchObject({ revenuDisponible, impot, nombreDeParts })
    })

    test(`${nom} : le lien du simulateur rend chaque champ et le même calcul`, () => {
      const relu = lireLien(new URL(lienSimulateur(foyer), origine).searchParams)
      expect(relu).toMatchObject(foyer)
      expect(relu && calculerSituation(relu)).toEqual(calculerSituation(foyer))
    })
  }
})
