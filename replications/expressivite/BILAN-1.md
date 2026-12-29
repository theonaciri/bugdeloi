# Première mesure d'expressivité : manquée dès le rapprochement

29/12/2026. **La mesure s'arrête ici.** Les deux inventaires scellés sont rapprochés et le manifeste est figé. Même deux encodages parfaits ne
pourraient plus atteindre les seuils. Aucun encodage n'a donc été demandé.

## Résultat

Un effet que les deux lectures ne confirment pas ne peut jamais être compté complet ([protocole](PROTOCOLE.md)). La part des effets confirmés est
donc un plafond. `plafond.ts` le calcule depuis le manifeste.

| Critère                | Seuil | Effets confirmés | Meilleur résultat possible |
| ---------------------- | ----: | ---------------: | -------------------------: |
| Articles connus        |  80 % |       91 sur 160 |                 **56,8 %** |
| Calcul                 |  60 % |         4 sur 10 |                   **40 %** |
| Condition ou exception |  60 % |        29 sur 43 |                     67,4 % |
| Temporalité            |  60 % |        20 sur 30 |                     66,6 % |
| Portée ou renvoi       |  60 % |        25 sur 36 |                     69,4 % |
| Modalité d'un acte     |  60 % |        39 sur 67 |                 **58,2 %** |
| Cinq cas structurants  | 100 % |   un seul entier |         **quatre manqués** |
| Volet fiscal           |  80 % |        31 sur 63 |                 **49,2 %** |
| Capacité « décote »    | 1 cas |                0 |                      **0** |

Un seul critère manqué arrête la mesure. Les seuils et les règles n'ont pas été changés.

## Ce que ce résultat dit, et ne dit pas

**Il ne dit rien du format des normes.** Personne ne l'a encore essayé sur ce lot. Il dit que la règle qui rapproche les deux lectures
ne reconnaît pas assez d'effets communs.

- Les 101 effets non confirmés ont tous la même cause, `granularite` : l'autre lecture cite aussi ces mots, mais en regroupe ou en découpe
  autrement la citation. Aucun n'est `absent`.
- Le programme compare les **mots cités**, pas la règle énoncée. Dans CMF L512-5, les deux lectures écrivent que les statuts ne sont modifiés qu'après
  l'agrément de l'organe central. Leurs citations n'ont pas la même étendue : le manifeste compte deux effets divergents au lieu d'un effet
  confirmé. CSS R182-2 en donne plusieurs autres exemples.
- Un même désaccord compte alors deux fois, une par lecture, ce qui baisse encore le taux.

Cette explication vient de la lecture d'exemples. La part exacte des désaccords de pure forme n'est pas mesurée.

## Suite proposée, à attaquer avant tout nouveau calcul

ARCHITECTURE-IR prévoit une nouvelle version de la mesure, sur le même lot et avec les mêmes seuils. Le résultat étant connu, toute règle choisie
maintenant peut l'être pour réussir. D'où ces conditions :

1. Les seuils, le lot et les deux inventaires scellés ne changent pas. Cette première mesure reste publiée.
2. La nouvelle règle est écrite, relue par l'autre famille et figée **avant** d'être appliquée. Elle doit aussi refuser des paires fausses,
   préparées à l'avance : même phrase citée mais acte, personne, délai ou condition différents.
3. Piste : pour chaque effet non confirmé, chaque famille dit séparément, sans voir la réponse de l'autre, quel effet de l'autre lecture énonce la même
   règle. Seul un accord des deux compte. Un désaccord reste au dénominateur.
4. Le rapport publie les deux résultats côte à côte, avec chaque rapprochement ajouté.

Le format unique du noyau attend ce résultat. Aucun encodage ni aucune migration ne commence avant.

## Refaire le calcul

```bash
bun replications/expressivite/rapprocher.ts replications/expressivite/inventaire-anthropic.json replications/expressivite/inventaire-openai.json --verifier
bun replications/expressivite/plafond.ts --verifier
```
