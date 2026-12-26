/** Cette fixture synthétique ne fait pas partie du corpus légal et ne crée aucune fiche LEGI. */
import { RECETTES_CAT } from '../../apps/web/src/lib/server/travail-recettes-catala.ts'
import { decouper } from '../../packages/core/src/fiche.ts'
import {
  assembler,
  controlerTraduction,
  lireDeclaration,
  type TraductionForm,
} from '../../packages/core/src/traduction.ts'

export const DECLARATION_RECETTES = `déclaration champ d'application RecettesTechniques:
  entrée coefficients contenu liste de décimal
  entrée couples contenu liste de (entier, entier)
  entrée valeurs contenu liste de entier
  entrée premier contenu entier
  entrée dernier_exclu contenu entier
  entrée voix_diviseurs contenu liste de (entier, entier)
  résultat produit contenu décimal
  résultat tri_stable contenu liste de (entier, entier)
  résultat tri_clés contenu liste de (entier, entier)
  résultat cumuls contenu liste de entier
  résultat indices contenu liste de entier
  résultat quotients contenu liste de décimal`

const parsed = lireDeclaration(DECLARATION_RECETTES)
if (!parsed) throw new Error('Déclaration de fixture illisible')
const declaration = parsed

const source = 'Essai synthétique des constructions de listes, sans portée juridique.'
const regle = (nom: string, expression: string) => ({
  segments: ['A1'],
  sens: "Essai technique de la construction d'expression, sans portée juridique.",
  code: `définition ${nom} égal à\n  ${expression}`,
})
export const FORM_RECETTES: TraductionForm = {
  internes: [],
  regles: [
    regle('produit', RECETTES_CAT.produit),
    regle('tri_stable', RECETTES_CAT.triStable),
    regle('tri_clés', RECETTES_CAT.triCles),
    regle('cumuls', RECETTES_CAT.cumuls),
    regle('indices', RECETTES_CAT.indices),
    regle('quotients', RECETTES_CAT.quotients),
  ],
  tests: [
    {
      nom: 'Vide',
      sens: 'Entrées vides et intervalle nul : neutre du produit, toutes les listes restent vides.',
      mesures: [],
      entrees: {
        coefficients: '[]',
        couples: '[]',
        valeurs: '[]',
        premier: '3',
        dernier_exclu: '3',
        voix_diviseurs: '[]',
      },
      resultats: {
        produit: '1,0',
        tri_stable: '[]',
        tri_clés: '[]',
        cumuls: '[]',
        indices: '[]',
        quotients: '[]',
      },
    },
    {
      nom: 'Égalités',
      sens: 'Égalités des clés primaires, clés secondaires distinctes, cumul et quotient exact, fin non incluse.',
      mesures: [],
      entrees: {
        coefficients: '[1,1; 1,2]',
        couples: '[(2, 20); (1, 2); (1, 1); (1, 3)]',
        valeurs: '[2; -3; 5]',
        premier: '3',
        dernier_exclu: '6',
        voix_diviseurs: '[(100, 3); (200, 6); (73, 2)]',
      },
      resultats: {
        produit: '1,32',
        tri_stable: '[(1, 2); (1, 1); (1, 3); (2, 20)]',
        tri_clés: '[(1, 1); (1, 2); (1, 3); (2, 20)]',
        cumuls: '[2; -1; 4]',
        indices: '[3; 4; 5]',
        quotients: '[(100 / 3); (100 / 3); 36,5]',
      },
    },
    {
      nom: 'ZéroEtOrdre',
      sens: 'Facteur nul, ordre initial modifié, intervalle inversé, quotients entiers et cumul nul.',
      mesures: [],
      entrees: {
        coefficients: '[2,0; 0,0]',
        couples: '[(1, 3); (2, 20); (1, 1)]',
        valeurs: '[3; -3]',
        premier: '7',
        dernier_exclu: '5',
        voix_diviseurs: '[(2, 1); (6, 3); (0, 1)]',
      },
      resultats: {
        produit: '0,0',
        tri_stable: '[(1, 3); (1, 1); (2, 20)]',
        tri_clés: '[(1, 1); (1, 3); (2, 20)]',
        cumuls: '[3; 0]',
        indices: '[]',
        quotients: '[2,0; 2,0; 0,0]',
      },
    },
  ],
}

export function fixtureRecettesCatala(): string {
  const erreurs = controlerTraduction(FORM_RECETTES, declaration, decouper(`<p>${source}</p>`), [])
  if (erreurs.length) throw new Error(JSON.stringify(erreurs))
  return assembler(
    {
      num: 'FIXTURE-TECHNIQUE',
      legiarti: 'HORS_CORPUS',
      text: source,
      dateDebut: '2020-01-01',
      dateFin: null,
      interface: 'RecettesTechniques@v1',
    },
    declaration,
    FORM_RECETTES,
  )
}

if (import.meta.main) process.stdout.write(fixtureRecettesCatala())
