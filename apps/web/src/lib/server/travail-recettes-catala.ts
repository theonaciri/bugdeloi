import type { Declaration } from '@bugdeloi/core/traduction'

/**
 * Recettes de syntaxe, pas des règles juridiques. Chaque expression est rejouée dans la fixture
 * technique scripts/fixtures/recettes-catala.ts avec le harnais de traduction.
 * Sources et limites : docs/notes/recettes-catala.md (Catala 1.3.2).
 */
export const RECETTES_CAT = {
  produit: 'combine tout x parmi coefficients dans cumul initialement 1,0 avec cumul * x',
  triStable: 'trie tout x parmi couples par ordre croissant de x.1',
  triCles: 'trie tout x parmi couples par ordre croissant de x.1 puis x.2',
  cumuls:
    '(combine tout x parmi valeurs dans accu initialement (0, []) avec (accu.1 + x, accu.2 ++ [accu.1 + x])).2',
  indices: 'Liste.séquence de premier, dernier_exclu',
  quotients: 'transforme chaque x parmi voix_diviseurs en (x.1 / x.2)',
} as const

/** Le rappel reste court et réservé aux déclarations où des listes sont effectivement utilisables. */
export function recettesCatala(d: Declaration): string {
  if (
    !/\bliste\s+de\b/u.test(
      [d.types, ...d.entrees.map((e) => e.type), ...d.resultats.map((r) => r.type)].join('\n'),
    )
  )
    return ''

  return [
    'CATALA 1.3.2 — LISTES (recettes techniques validées, à adapter au texte, pas de règle juridique implicite) :',
    `- Pliage (fold), produit de décimaux : \`${RECETTES_CAT.produit}\`. Le 1,0 est le neutre mathématique, pas une présomption de droit ; distingue liste vide et donnée manquante.`,
    `- Tri stable sur clé : \`${RECETTES_CAT.triStable}\` ; clés successives : \`${RECETTES_CAT.triCles}\` (couples). Stabilité = ordre initial conservé à clés égales, jamais un départage juridique implicite.`,
    `- Indices : \`${RECETTES_CAT.indices}\` (fin EXCLUE). N'engendre une plage que si sa taille est bornée par la situation modélisée.`,
    `- Cumuls successifs (scan sans récursion), valeurs entières : \`${RECETTES_CAT.cumuls}\`. État = (cumul, historique) ; à réserver aux listes de taille maîtrisée.`,
    `- Plus forte moyenne : sur des couples (voix, diviseur strictement positif), \`${RECETTES_CAT.quotients}\` donne les quotients exacts, sans arrondi. Vérifie les diviseurs avant tout calcul. Il faut encore modéliser sièges, éligibilité, étapes et égalités selon le texte. Ne déduis aucune allocation de ce seul tri.`,
    '- Si des identités, dates, critères de départage ou étapes ne sont pas représentables, alerte_fiche (ou amendement d’interface). Une donnée dérivée doit expliciter sources, unités, méthode et version ; ne reçois pas le résultat légal à calculer.',
  ].join('\n')
}
