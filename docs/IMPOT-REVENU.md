# Impôt sur le revenu : le premier périmètre fini

Décision du mainteneur du 23/12/2026 : finir un domaine avant d'élargir. Ce fichier dit ce qui est dedans, ce qui reste et quand un lot
est fini. Le chapitre « Impôt sur le revenu » du CGI compte 500 articles en vigueur ; 55 forment ce
périmètre : ceux qui servent au calcul d'un foyer courant, chacun selon sa situation.

## Ce que l'on vise

Un foyer domicilié en France entre ses revenus déclarés de 2025 et sa situation de famille. Le programme rend l'impôt de 2026, étape par
étape, chaque montant rattaché à son alinéa. Une situation hors du périmètre est refusée, jamais calculée à peu près.

## Les cinq lots

État relevé dans LEGI et `article_status` le 23/12/2026. « Traduit » : N2 à N4. « Référence » : ★, formalisé par l'Inria ou la DGFiP.

| Lot                          | Articles du CGI                                                                                      | Nombre | Traduits | Référence | Restent |
| ---------------------------- | ---------------------------------------------------------------------------------------------------- | -----: | -------: | --------: | ------: |
| 1. Salaires et pensions      | 1 A, 4 A, 4 B, 6, 12, 13, 79, 80, 81, 82, 83, 154 quinquies, 156, 157 bis, 158                       |     15 |        4 |         4 |       7 |
| 2. Famille, barème, impôt dû | 193, 193 ter, 194, 195, 196, 196 A bis, 196 B, 196 bis, 197, 1657                                    |     10 |        6 |         2 |       2 |
| 3. Avantages fiscaux         | 163 quatervicies, 199 quater C, 199 quater F, 199 septies, 199 sexdecies, 200, 200 quater B, 200-0 A |      8 |        0 |         0 |       8 |
| 4. Épargne et foncier        | 14, 28, 29, 31, 32, 117 quater, 125 A, 150-0 A, 150-0 D, 200 A, 223 sexies                           |     11 |        3 |         0 |       8 |
| 5. Prélèvement à la source   | 204 A, B, C, E, F, G, H, I, J, M, N                                                                  |     11 |        0 |         1 |      10 |
| **Total**                    |                                                                                                      | **55** |   **13** |     **7** |  **35** |

**Ce que l'on demande à l'appelant.** Les revenus sont donnés pour leur part imposable, comme sur la déclaration préremplie. Le calcul des
exonérations n'est donc pas dans le périmètre : heures supplémentaires (81 quater), indemnités, participation. Chaque module le rappelle
dans la définition de son entrée.

**L'ordre des lots n'est pas l'ordre du calcul.** L'épargne retraite (163 quatervicies, lot 3) se déduit du revenu global, donc avant le barème
du lot 2. Les réductions et crédits viennent après. L'assemblage suit la loi : revenus nets, déductions, quotient et barème, décote,
réductions, crédits, retenue déjà payée.

Les articles longs (31, 150-0 D, 81, 158) ne sont lus que pour les alinéas utiles au foyer courant. Chaque module liste les alinéas qu'il ne
traite pas. Le lot 2 comprend une reprise du noyau existant : les demi-parts de l'article 195 et la résidence alternée n'y sont pas.

## Un lot est fini quand

1. chaque règle est traduite, avec ses alinéas écartés et la liste des versions et renvois utilisés ;
2. les **étapes intermédiaires**, et pas seulement l'impôt final, sont comparées au **code M de la DGFiP**
   ([C0.10](../replications/c0.10-dgfip/REPORT.md)) sur au moins 10 000 foyers, dont chaque seuil à ± 1 €, sans écart inexpliqué ;
3. des tests montrent qu'une situation hors du périmètre est refusée ;
4. les foyers, le code M, l'image Catala et le commit du corpus sont épinglés : chaque écart se rejoue ;
5. une famille de modèles différente de l'auteur a relu, en exécutant des contre-exemples ;
6. le simulateur `/experiences/impot-revenu` l'utilise.

Dix mille foyers peuvent partager la même erreur. Cette comparaison ne vaut pas preuve : une règle que le [noyau](NOYAU.md) sait certifier
l'est en plus, et les autres sont annoncées comme testées, pas comme prouvées.

Le code M est l'implémentation de l'administration, pas la loi. Un écart se tranche par le texte, et peut devenir un constat.

## Ordre

Lot 1, puis 2 : ils donnent l'impôt d'un foyer de salariés ou de retraités sans avantage fiscal. Un changement de situation en cours d'année suit
l'article 196 bis : naissance, mariage et séparation y sont testés. Puis 3, 4 et 5. L'avancement se lit dans
[STATUS.md](STATUS.md).
