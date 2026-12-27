# Ce que l'unification des formats doit conserver

Référence du 26/12/2026 : [`conservation.json`](conservation.json), comparée par `bun replications/noyau/conservation.ts` (1 min), qui ne l'écrit jamais.

| Élément                                | Nombre |
| -------------------------------------- | -----: |
| Certificats                            |    138 |
| dont transcriptions d'une valeur       |    132 |
| dont règles prouvées                   |      6 |
| Obligations de preuve                  |    167 |
| Altérations d'une règle essayées       |    243 |
| refusées, avec l'obligation qui échoue |    187 |
| prouvées sans effet                    |     56 |
| indéterminées                          |      0 |
| manquées                               |      0 |

La référence ne recopie rien : chaque certificat est recalculé depuis son texte de loi épinglé, ses empreintes sont refaites, et les 167
obligations sont prouvées de nouveau, avec l'empreinte de la question posée. Une constante modifiée, même avec des empreintes réécrites,
ou une obligation qui ne tient plus arrête le contrôle (`conservation.test.ts`).

**Silence du solveur.** Z3 ne tranche pas toutes les questions dans son budget, et pas les mêmes selon la machine (relevé par OpenAI :
R224-5 du code de la sécurité sociale). Une altération n'est « refusée » que si une obligation échoue par une réponse contraire. Une première version
comptait un refus de trop, fondé sur un silence : les deux règles répondent toujours la même chose, ce que Z3 et cvc5 prouvent.
Code de sortie 1 : une garantie a changé. Code 2 : une issue n'a pas pu être retrouvée sur cette machine.
`--actualiser-reference` remplace la référence ; le changement se relit dans la PR.

Retrouver les mêmes réponses ne suffit pas : 132 certificats n'ont aucune règle à prouver. Un nouveau format est accepté s'il redonne les
mêmes représentations, dépendances et périmètres, tient les 167 obligations avec le même sens, et refuse les 187 altérations.
Un article sur lequel le noyau s'abstient aujourd'hui ne devient certifié que par une forme nouvelle, ajoutée et relue à part.

## Preuves vérifiées sans le noyau

Z3 répond « impossible » sans justification contrôlée. Deux autres programmes le confirment, à partir des seules questions :

- [cvc5 1.5.0](https://github.com/cvc5/cvc5/releases/tag/cvc5-1.5.0) donne la même réponse aux 167 questions et écrit une preuve des 97 « impossible » ;
- [Ethos 0.3.0](https://github.com/cvc5/ethos/releases/tag/ethos-0.3.0) vérifie chaque preuve contre la question d'origine : **97 sur 97**.

Aucune preuve ne contient d'étape admise. Le premier format essayé, Alethe, en contenait 7 237 : il a été écarté. Sur une preuve, 52
falsifications (étape retirée, conclusion changée) ont toutes été refusées.

```bash
bun replications/noyau/conservation.ts --smt questions   # dossier neuf, écrit une fois tout contrôlé
bun replications/noyau/preuves-independantes.ts questions <cvc5> <ethos> <cvc5-1.5.0>/proofs/eo/cpc/Cpc.eo preuves
```

Avant toute preuve, le nom, l'énoncé, la réponse attendue et l'empreinte de chaque question sont comparés à la référence. Une question absente,
en trop ou remplacée arrête le contrôle.

**Limites.** Cette vérification dit que la réponse à la question est juste. Elle ne dit pas que la question traduit bien la loi, ni que le
programme Catala engendré suit la règle. Les règles de calcul d'Ethos viennent du projet cvc5 : le contrôleur est distinct, pas le projet.
Pour les 70 réponses « possible », cvc5 confirme, sans témoin conservé pour l'instant.
