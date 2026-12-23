# Assiette IR sur les revenus 2025

Depuis la racine, avec le binaire verrouillé de C0.10 dans `.compare/mlang/dgfip-m`
(construction par `infra/mlang/build.sh`) et l’image Catala 1.3.2 du dépôt :

```sh
bun test replications/ir-assiette
nice bun replications/ir-assiette/compare.ts
nice bun replications/ir-assiette/compare.ts --catala /chemin/Assiette_ir.catala_fr
```

Le dernier appel attend un module autonome. Il compile avec Clerk dans le bac à sable,
compare ses six sorties à M et à la référence exacte et compte séparément les foyers
en écart. Sans chemin, il cherche Assiette_ir.catala_fr dans le répertoire courant.
La maquette à six sorties nulles a servi à tester le pont. Aucun résultat du futur
module, aucun niveau N3 ou N4, aucune mesure de mutation à ce stade.

## Référence indépendante

Projection LEGI locale, table legal_article. Identifiants et dates de début imposés
pour cette expérience, sans extrapolation aux autres millésimes.

- LEGIARTI000054373766@2026-07-01, CGI 83, 3°, alinéas sur le forfait
  (10 %, maximum 14 555 €), le minimum individuel (509 € limité au salaire)
  et les frais justifiés. La présence de frais vaut option explicite, même défavorable.
- LEGIARTI000054373673@2026-07-01, CGI 158, 5 a, al. 2 et 3. Par pensionné,
  10 % avec minimum de 454 € limité à sa pension, puis plafond de 4 439 € sur le foyer.
  La priorité de ce plafond en cas de concurrence avec les minima est une lecture.
- LEGIARTI000054373677@2026-07-01, CGI 157 bis, al. 1 à 4. Sur le net avant
  rattachement, 2 822 € jusqu’à 17 670 € inclus, 1 411 € ensuite jusqu’à 28 430 €
  inclus, doublement pour deux époux éligibles. À la jonction de 17 670 €, priorité
  à la première tranche explicite. L’entrée d’éligibilité est acquise.
- LEGIARTI000053542632@2026-02-21, CGI 196 B, phrases 2 et 3. Par personne
  éligible, 6 855 € ou la moitié (3 427,50 €).

Les deux abattements sont nominaux. Le plancher de zéro du résultat final est une
convention pour ce périmètre sans déficit. Ces quatre articles ne fixent pas à eux
seuls toutes les règles d’imputation, d’arrondi ou de choix automatique des frais.
Le calcul en dixièmes d’euro conserve exactement les fractions sur entrées entières.

## Passage à Mlang

Année ANREV et V_MILLESIME 2025, ANCSDED 2026, REGCO 1, 0AC ou 0AM.
0DA et 0DB valent 1950 pour les éligibles par âge, 1985 sinon. Pas de test
spécifique de l’invalidité. Un mineur éventuel (0CF = 1, 0F0 = 2015) a ses
propres revenus. Les rattachés sans revenus sont distincts du mineur.

| Entrée                   | Déclarant | Conjoint | Mineur |
| ------------------------ | --------- | -------- | ------ |
| Salaire s                | 1AJ       | 1BJ      | 1CJ    |
| Frais f, omis si absents | 1AK       | 1BK      | 1CK    |
| Pension p                | 1AS       | 1BS      | 1CS    |

0DN compte les abattements entiers, 0DP les moitiés. Couples de compteurs
(0,0), (2,0), (1,1). Les montants nuls hors frais sont omis.
Dans l’ordre des sorties de l’interface et des tableaux du rapport :

| Sortie                  | M                  |
| ----------------------- | ------------------ |
| salaires_nets           | TSNV + TSNC + TSN1 |
| pensions_nettes         | PRNV + PRNC + PRN1 |
| revenu_global_net       | RNG                |
| abattement_rattachement | ABMAR              |
| abattement_157_bis      | ABVIE              |
| revenu_net_imposable    | RNI                |

Le pont C de C0.10 lit les variables indéfinies comme zéro. Les cas ciblés
précèdent le tirage (graine 20251223). Les seuils de revenu net sont construits
en ajoutant puis retranchant 5 000 € de frais. Les entrées synthétiques ne
modélisent ni les justificatifs ni la plausibilité de chaque combinaison de revenus.

## Mutations à essayer sur le futur module

Changer une règle à la fois, compiler et comparer les six sorties au module intact.
Un échec de compilation ne compte pas comme détection. Témoins en euros.

| Mutation                                           | Témoin                                          |
| -------------------------------------------------- | ----------------------------------------------- |
| Omettre la limite au salaire du minimum            | salaire 508                                     |
| Supprimer le minimum salarial                      | salaire 5 089                                   |
| Supprimer le maximum salarial                      | salaire 145 551 et tirages supérieurs           |
| Toujours appliquer le forfait                      | salaire 10 000, frais 1 001                     |
| Omettre la limite à la pension du minimum          | pension 453                                     |
| Appliquer le minimum de pension une fois par foyer | deux petites pensions                           |
| Plafonner par pensionné                            | pensions 22 000 et 22 391 et tirages supérieurs |
| Exclure la première borne haute                    | net 17 670                                      |
| Exclure la seconde borne haute                     | net 28 430                                      |
| Oublier le doublement                              | deux éligibles, net 17 669                      |
| Soustraire 196 B avant le test de tranche          | net 28 431, deux rattachés                      |
| Compter une moitié comme un entier                 | 0DN et 0DP à 1                                  |

## Rejeu M du 23 décembre 2026

10 240 déclarations distinctes, un compte, pas une probabilité. Temps M sur arm64
environ 107 s. Sur les six sorties dans l’ordre du tableau, respectivement
5 832, 4 559, 7 593, 2 022, 225 et 7 522 différences brutes.

Le classement exige l’égalité exacte du vecteur complet. On essaie dans l’ordre
la référence, puis les arrondis seuls, puis les arrondis avec frais favorables,
avec imputation seule, enfin avec les deux effets. Chaque opération arrondie
(10 % individuel, montant de rattachement) admet au plus 0,50 € avant propagation,
demi-euro vers le haut. On recalcule les seuils sur le net obtenu, sans marge globale.
Un résidu fait échouer la commande. Les indices commencent à zéro.

| Classe exclusive | Foyers | Exemple, référence puis M                                                                                    |
| ---------------- | -----: | ------------------------------------------------------------------------------------------------------------ |
| Identique        |  1 735 | nº 0, six zéros                                                                                              |
| Arrondis seuls   |  7 344 | nº 3, salaire 145 549 €, net 130 994,10 € puis 130 994 €                                                     |
| Frais favorables |    383 | nº 12, salaire 10 000 €, frais 999 €, net 9 001 € puis 9 000 €                                               |
| Imputation       |    756 | nº 9, net 17 669 €, deux éligibles, après 5 644 € d’abattement, rattachement de 13 710 € puis 12 025 €       |
| Cumul            |     22 | nº 129, frais 477 € sur 1 433 €, net global 14 319,70 € puis 14 288 €, rattachement 10 282,50 € puis 8 644 € |
| Résidu           |      0 |                                                                                                              |

Les 1 161 cas au-delà des seuls arrondis restent à instruire. M semble retenir
le meilleur du forfait et des frais réels et afficher les montants consommés,
en imputant 157 bis avant 196 B. Ces hypothèses reproduisent les observations.
Elles ne découlent pas explicitement des seuls passages retenus et ne changent
aucune valeur de la référence. Une différence de présentation peut laisser le
revenu imposable intact, comme au nº 9 où il vaut zéro des deux côtés.
