# Du guichet au compilateur : audit et bascule

Direction d'ensemble : [ARCHITECTURE.md](ARCHITECTURE.md), décision du 26/12/2026. En cas d'écart, elle prévaut sur ce plan.

Voir [l'architecture](COMPILATEUR.md) et [les résultats du pilote](COMPILATEUR-PILOTE.md).

## Où part le temps aujourd'hui

Relevé en lecture seule du 26/12/2026 vers 3 h UTC : table `work_submission` (9 405 dépôts depuis le 21/12), 250 dernières PR
fusionnées, 500 dernières exécutions de la CI.

| Mesure                                                | Valeur                                                   |
| ----------------------------------------------------- | -------------------------------------------------------- |
| Traductions en attente d'un essayeur                  | 2 274, dont l'attente médiane avant essai dépasse 1 h 30 |
| Textes retenus par le guichet, pas encore dans une PR | 1 460 (593 fiches, 867 traductions)                      |
| Dépôts intégrés les 25 et 26/12                       | 134 sur 7 850                                            |
| Dépôts par article intégré                            | 4,7 pour une fiche, 2,2 pour une traduction              |
| Durée d'une PR de train                               | médiane 10,8 min, 9e décile 117 min, pour 2 fichiers     |
| CI par PR de train                                    | environ 6 min de tests du site, plus 2 à 7 min de corpus |
| CI après chaque fusion                                | 13 min : tout le corpus est recompilé pour 2 fichiers    |
| Première cause de refus                               | objection d'un critique, 1 281 fois sur 529 fiches       |
| Coût des appels                                       | inconnu : **aucun** des 9 405 dépôts ne le porte         |

Le goulot n'est pas la rédaction. C'est la vérification, puis le passage par des PR de quatre fichiers au plus. Produire davantage
allonge la file. L'article entier attend dès qu'une seule de ses règles fait débat, et une objection finit dans un commentaire.

Deux constats annexes :

- Codex ne charge que 32 Ko de consignes. `AGENTS.md` en faisait 62 : la moitié n'était pas lue.
- 277 fiches sur 14 525 portent un classement lisible par un programme. Le reste est de la prose : elle se relit, elle ne se convertit pas.

## Ce qui reste, ce qui change, ce qui part

| Partie                                                 | Sort                                                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Ingestion LEGI, base, site, détecteurs, oracles N3, N4 | gardés                                                                                        |
| Noyau et ses certificats                               | gardé : seul chemin vers « certifié ». Le compilateur réutilise ses lecteurs de nombres et Z3 |
| Fiches et traductions actuelles                        | gardées avec leur niveau. `heriter` les lit pour prioriser, sans en admettre aucune           |
| Guichet MCP                                            | gardé comme porte d'entrée ; il distribuera les travaux de la file unique                     |
| Trains de PR, intégrateur, relecture par fichier       | retirés à l'étape 4                                                                           |
| `corpus-check` complet à chaque PR                     | remplacé par un contrôle par empreinte, plus un contrôle complet chaque nuit                  |

## Étapes

Chaque étape a son retour en arrière. Aucune ne supprime de données.

| Étape | Contenu                                                                                                  | Condition d'entrée                                                                                                                           | Retour en arrière           |
| ----- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| 0     | Prototype et pilote, base isolée                                                                         | —                                                                                                                                            | supprimer la base           |
| 1     | Ombre : schéma `compilateur` dans la base du site, 500 articles, rien de publié                          | revue adverse exécutée par une autre famille, défauts du pilote corrigés                                                                     | arrêter le service          |
| 2     | Lots sur GitHub dans `lots/`, une PR par jour, `verifier` en CI, revue sur un échantillon tiré au hasard | épreuve réussie, couverture comprise ; sur 300 règles tirées au hasard, erreurs sous le seuil fixé avant le tirage                           | fermer la PR, lot précédent |
| 3     | Le site montre les règles admises et leur état, à côté des niveaux actuels                               | deux semaines de lots rejoués sans écart, couverture utile maintenue                                                                         | masquer la section          |
| 4     | Le guichet ne sert plus que la file unique ; trains et intégrateur arrêtés                               | coût et temps par **réponse juste** meilleurs que l'ancien circuit, à erreurs égales ou moindres et couverture utile au moins égale au seuil | relancer la minuterie       |
| 5     | Suppression du code mort (trains, relecture par fichier, états en double)                                | un mois sans retour en arrière                                                                                                               | historique Git              |

**Couverture utile.** S'abstenir partout ne passe pas pour être fiable. Aux étapes 2 à 4, le compilateur répond juste à au moins la moitié
des questions auxquelles l'ancien circuit répond juste : c'est le critère d'[EPREUVE.md](../replications/compilateur-pilote/EPREUVE.md).
Un lot qui répond à 4 questions sur 48 ne remplace pas un lot qui répond à 40, même sans aucune faute et avec un rejeu parfait. Chaque
bilan donne, par catégorie (calcul, condition, exception, date, renvoi) : réponses justes, fausses, abstentions, coût et durée par
réponse juste. Un seuil plus haut se fixe avant le tirage suivant, jamais d'après l'épreuve en cours, et la couverture ne se gagne pas en
relâchant un contrôle.

Le seuil d'erreur de l'étape 2 se fixe **avant** de tirer l'échantillon. Un humain ou une famille absente de la chaîne le mesure.

## Ce qui garde une PR et une relecture indépendante

Le compilateur, le noyau, les contrôles, les consignes des agents, les critères d'admission et `VERSION`. Un lot est une donnée
engendrée : la CI le rejoue en entier depuis ses propres pièces et compare les textes à LEGI, comme pour les certificats du noyau.
