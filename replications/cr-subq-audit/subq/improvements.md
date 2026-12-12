# Améliorations du système (priorité 4)

Constats récurrents tirés des lots SubQ déjà arbitrés (écarts et mutations), avec la proposition
correspondante. Chaque point cite les articles qui l'ont montré ; rien n'est appliqué au dépôt.

## 1. Les sanctions sont rendues inconditionnellement (traduction)

Sur de nombreux articles, la traduction rend `classe_contravention`, points, suspension ou amende
comme des constantes alors que le texte les attache à l'infraction (ex. R413-7, R413-18, R413-19,
R414-1, R414-3, R414-17, R415-5, R415-8, R416-6, R417-4, R417-6, R418-1, L412-1).
Elles devraient être conditionnées par la même définition `sous condition` que le manquement.

- **AGENTS.md §7** : ajouter l'exemple « une peine n'est due que si l'infraction est établie ».
- **Contrôle automatique proposé** : un test de propriété qui vérifie qu'aucune sortie de type
  peine/classe/points n'est constante sur tout le domaine d'entrées quand une entrée d'infraction
  existe (mutant de type « sortie → constante » déjà détectable).
- **corpus/CATALA.md** : section « sanctions et conditions ».

## 2. Précédence et/ou de la référence Python

Plusieurs références fautives viennent de la précédence `et`/`ou` mal reproduite (R317-26, R317-15)
ou d'une entrée d'interface ignorée (R418-2, R433-2-2, R244-1, R312-15, R314-1, R316-6, L243-4).
- **Brief de génération des références** : imposer des parenthèses explicites autour de chaque
  `and`/`or` mixte, et un contrôle automatique « chaque entrée de l'interface est lue au moins une fois ;
  chaque résultat est affecté dans chaque branche ».

## 3. Vacuité et « non applicable » (convention)

De nombreuses divergences de convention viennent de l'encodage de « non applicable » (booléen faux vs
zéro vs None) et de la vérité vacuouse d'une exigence conditionnelle (R223-2, R224-22, R329-21,
R323-22, L213-2-1, L323-1, L329-37, R411-23, R431-1, L232-4, R245-3).
- **corpus/CATALA.md** : convention explicite « exigence conditionnelle : faux quand la condition est
  fausse (vacuose) ou vrai seulement si applicable », avec le choix consigné par `# TODO juridique`
  quand le texte ne tranche pas.
- **Interface** : préférer un type somme `Applicable | NonApplicable | Inconnu` aux booléens ambigus.

## 4. Mutations aveugles sur les chaînes booléennes

58 des 76 articles en échec de mutation ont un mutateur qui ne produit que des `et ↔ ou` refusés par
`clerk typecheck` (« Please add parentheses… ») : le score de mutation est muet, pas bon.
- **commun.py `mutants()`** : parenthéser l'expression mutée (ou la reparser) avant substitution ;
  ajouter des opérateurs manuels : constante vrai/faux, `non`, borne `>=`↔`>`, `+.`↔`-.`, suppression
  d'un opérande.
- **AGENTS.md §4** : un score de mutation n'est valable que si au moins N mutants compilables ont été
  exécutés ; « aucun mutant » est un état du harnais, jamais un succès. Ne jamais compter ces articles
  comme N4.

## 5. Écarts périmés

L121-1 divergeait encore dans le lot Sol alors que la traduction du dépôt était déjà corrigée
(commit 37daee7b). Les campagnes devraient être régénérées après chaque correction de traduction, ou
le rapport devrait marquer `stale` un écart dont le fichier courant ne reproduit plus la divergence.
- **n4-lot.ts / resultats.json** : enregistrer le SHA du fichier de traduction testé (`sha256`) et le
  comparer au fichier courant à la lecture.

## 6. Contrôler les tests existants avant de proposer un correctif

Sur 134 correctifs rejoués, 22 (16 %) corrigent bien le contre-exemple mais cassent un test d'origine
ou des témoins N4 indépendants (ex. R318-3, R223-1, R412-7, R313-19). Le plus souvent, le test
existait pour une autre lecture défendable du texte, ou une référence N4 indépendante retenait la
lecture opposée.
- **BRIEF-ECART.md** : exiger le rejeu de la suite d'origine avant de conclure `translation_error`.
- **Règle proposée (AGENTS.md §5, rôle judge)** : un correctif qui contredit des témoins N4
  indépendants ne peut pas rester `translation_error` ; reclasse en `legal_ambiguity` ou
  `reference_error` avec les deux lectures citées.
- **n4-lot.ts** : consigner le hash du fichier de tests et le verdict de la suite d'origine avec le
  différentiel.

## 7. Nommage des modules `#[test]` exécutés par clerk

`clerk test` n'exécute que les modules `#[test]` dont le nom reprend celui du module principal
(constat de verif-01) : un test nommé autrement passe silencieusement. C'est le même piège que le
`#[test]` sans assertion.
- **corpus/CATALA.md** : l'écrire.
- **check-corpus-pr.ts** : refuser un `#[test]` dont le nom ne correspond pas au module principal.
