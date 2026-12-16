# David Lisnard : propositions, contradictions et simulations

Ce dossier d’expérimentation accompagne la page `/experiences/lisnard-2027`.
Il n’engage ni le candidat ni le mouvement Nouvelle Énergie. Il ne s’agit pas
d’un programme reconstruit, d’un conseil juridique ou d’un chiffrage macroéconomique.
Une source politique établit qu’une position a été publiée ; elle ne prouve pas ses effets.

## Reprendre l’étude

| Donnée                             | Ce qu’elle permet de contrôler                                                         |
| ---------------------------------- | -------------------------------------------------------------------------------------- |
| [programme.json](programme.json)   | Inventaire arrêté à une date, avec sources, positions et arguments séparés             |
| [fact-check.json](fact-check.json) | Cas du Livre noir, textes applicables, faits manquants et cas extérieur de comparaison |
| [rejeu.ts](rejeu.ts)               | Cas minimaux sur les champs d’application et les renvois ; logique explicite et testée |
| [scenarios/](scenarios/)           | Textes simplifiés, modèles Catala, cas d’essai et résultats versionnés                 |
| [contexte.json](contexte.json)     | Données observées Insee et DGFiP, jamais combinées aux ménages fictifs                 |

`bun test replications/lisnard-2027` vérifie les invariants des données publiques et
les cas minimaux. Le rejeu Catala des montants suit la commande de
[scenarios/](scenarios/) ; ce test d’intégration ne relit pas à lui seul les textes.

Les cas minimaux sur les planchers et les commandes testent une conjonction et un
champ d’application, pas la conformité d’un bâtiment. Le cas du renvoi R843-6
compare des versions de textes : il ne donne pas une décision CAF. Les simulations
de prélèvements comparent un ensemble fixe d’entrées ; elles ne prédisent pas
les comportements, les interactions non modélisées ou les recettes de l’État.

## Répliquer avec un autre candidat

Conserver les trois jeux de données séparés ; identifier le document, la version et
la section, et expliquer chaque paramètre non publié. Un cas non calculable reste dans
l’inventaire, sans valeur implicite. Une ambiguïté n’est pas une contradiction ;
une erreur du modèle n’est pas une erreur de droit. Les modèles contrefactuels ne vont
jamais dans `corpus/`, ni dans le décompte des constats du dépôt.
