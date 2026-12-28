# Assiette IR sur les revenus 2025

Depuis la racine, avec le binaire du protocole v2 dans `.compare/mlang/dgfip-m-presence`
(construction par `infra/mlang/build.sh`, verrou `infra/mlang/presence.lock.json`, arm64 seulement à ce jour) et l’image Catala 1.3.2 du dépôt :

```sh
bun test replications/ir-assiette
nice bun replications/ir-assiette/compare.ts
nice bun replications/ir-assiette/compare.ts --catala --strict --out .compare/ir-assiette-replay.json
```

Le pont compile les trois sources de **la même copie de travail** : `Assiette_ir`,
`Noyau_ir` et la traduction existante du CGI 83 (module temporaire `Article_83`, texte/règles inchangés).
Les sources copiées et leurs empreintes sont relevées. Le pont exécute réellement le CGI 83
pour les rémunérations synthétiques ; toutes les cotisations supplémentaires sont supposées nulles.
Il transmet son net en entrée au nouveau contrat, mais jamais un montant dont le statut est non qualifié.
Les situations de paie réelle et les autres charges et catégories de revenus ne sont pas couvertes.

Le nouveau lot reprend les 10 240 foyers historiques et ajoute un témoin pour deux demi-abattements.
Il compare les six montants, le solde avant abattements, le déficit, le montant exact du rattachement
et les états de qualification. L'attendu du contrat est calculé séparément de l'ancienne référence
exacte. Le mode `--strict` échoue si un écart M n'est pas classé, une grandeur M requise n'est pas définie, une valeur Catala diverge du
contrat ou une abstention prévue n'est pas respectée. Le lot contient notamment un foyer sans revenu, dont M calcule réellement les zéros. Il ne représente pas un niveau de preuve
ni une équivalence globale à M. Les comparaisons à M et à l'attendu du contrat restent distinctes.

La commande écrit un artefact JSON : identifiants des cas, déclarations M, résultats bruts,
catégories, valeurs Catala, qualifications, version du mapping, verrou M et empreintes des sources.
Conserver cet artefact avec le SHA du commit pour pouvoir rejouer. Si l'exécution échoue avant
de disposer des résultats, aucune réussite n'est revendiquée.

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

0DN compte les abattements entiers, 0DP les moitiés. Couples historiques de compteurs
(0,0), (2,0), (1,1) ; le lot corrigé ajoute (1,2). Les montants nuls hors frais sont omis.
Dans l’ordre des sorties de l’interface et des tableaux du rapport :

| Sortie                  | M                  |
| ----------------------- | ------------------ |
| salaires_nets           | TSNV + TSNC + TSN1 |
| pensions_nettes         | PRNV + PRNC + PRN1 |
| revenu_global_net       | RNG                |
| abattement_rattachement | ABMAR              |
| abattement_157_bis      | ABVIE              |
| revenu_net_imposable    | RNI                |

Le pont C refuse un nom de variable inconnu. Le protocole historique de C0.10 écrit 0 pour une variable que M n'a pas définie ; il reste celui des certificats C0.10. Cette comparaison lit le protocole v2, qui écrit alors `NA` : « non définie », « zéro calculé » et « autre valeur » restent trois états jusqu'au rapport. Une grandeur requise non définie donne la classe « indéterminé » ; un zéro calculé se compare comme toute valeur. Sont toujours requis le revenu net global et le revenu imposable, et les revenus ou abattements des catégories déclarées. Les autres grandeurs non définies sont relevées dans l'artefact (`absentesM`) et comptent pour zéro dans les totaux. Les contrôles synthétiques positifs, exécutés avant le lot, doivent retrouver chaque sortie non nulle sur une déclaration appropriée. Les cas ciblés
précèdent le tirage (graine 20251223), sauf le témoin supplémentaire ajouté à la fin, pour conserver les indices historiques. Les seuils de revenu net sont construits
en ajoutant puis retranchant 5 000 € de frais. Les entrées synthétiques ne
modélisent ni les justificatifs ni la plausibilité de chaque combinaison de revenus.

## Mutations à essayer sur les deux modules

Changer une règle à la fois (les quatre premières relèvent de CGI 83 et non d'Assiette_ir), compiler et comparer les sorties, y compris les états, au module intact.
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

## Rejeu historique M du 23 décembre 2026 (avant correction)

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

Le relevé historique ne couvre pas le témoin supplémentaire, les nouveaux états ou le module corrigé. Il doit être rejoué avec le nouvel artefact ; aucun nouveau résultat de comparaison à M ni de mutation n'est annoncé ici. Les tests Catala du module couvrent séparément les centimes près des seuils 157 bis, non représentables par ce mapping M en euros entiers.

### Contrôles locaux du 25 décembre 2026

Le compilateur Catala 1.3.2 et son runtime Python proviennent du blob OCI AMD64 vérifié par SHA-256. La cible Python générée a exécuté 46 tests de l'assiette, 23 du noyau IR et 32 du CGI 83. Le harnais a rendu les six montants et états attendus par le contrat corrigé sur 10 241 foyers (0 divergence). Ce contrôle d'intégration ne constitue ni une comparaison indépendante de la loi ni un rejeu M : le binaire Mlang verrouillé n'était pas disponible localement.

### Rejeu M du 28 décembre 2026 (protocole v2, arm64)

`compare.ts --catala --strict` réussit sur les 10 241 foyers : 1 736 identiques, 7 344 arrondis, 383 frais, 756 imputations, 22 cumuls,
aucun résidu, aucun indéterminé. Les différences brutes par sortie sont celles du rejeu historique (5 832, 4 559, 7 593, 2 022, 225, 7 522).
Catala suit l'attendu du contrat partout (0 écart, 0 abstention). Il diffère de M sur 8 251 foyers : ce sont les classes ci-dessus, à instruire, pas des erreurs établies d'un côté ou de l'autre.

- Les dix sorties sont définies par M sur tous les foyers : les zéros que l'ancien pont laissait indéterminés étaient des zéros calculés. Le
  binaire distingue bien les états : pour un célibataire sans revenu, la case `1AJ` lue en sortie donne `NA` si elle est omise et `0` si elle est saisie à zéro.
- Le binaire historique n'a pas pu être reconstruit ici à l'empreinte de son verrou, avec les sources de `main` comme avec celles-ci (`f97d994a…` dans les
  deux cas). L'écart, déjà noté dans C0.10, n'est pas expliqué. Ce binaire et celui du protocole v2 donnent les mêmes nombres sur les
  10 241 foyers et les 4 contrôles.
- Le binaire v2 a la même empreinte dans trois constructions sur la même machine. Il redonne les 36 valeurs M consignées dans les trois certificats C0.10, produites par
  le binaire verrouillé.
- Le protocole v2 n'est ni construit ni verrouillé pour amd64.
