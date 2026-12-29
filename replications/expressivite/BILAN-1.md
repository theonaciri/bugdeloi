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
ne sait pas reconnaître une règle commune.

- Les 101 effets non confirmés ont tous la même cause, `granularite` : l'autre lecture cite aussi ces mots, mais en regroupe ou en découpe
  autrement la citation. Aucun n'est `absent`.
- Le programme compare les **mots cités**, pas la règle énoncée. Dans CMF L512-5, les deux lectures écrivent que les statuts ne sont modifiés qu'après
  l'agrément de l'organe central. Leurs citations n'ont pas la même étendue : le manifeste compte deux effets divergents au lieu d'un effet
  confirmé. CSS R182-2 en donne plusieurs autres exemples.
- Un même désaccord compte alors deux fois, une par lecture, ce qui baisse encore le taux.

**Le taux de 56,8 % n'est pas non plus une bonne estimation de l'accord réel.** La règle se trompe dans les deux sens. Elle accepte des
rapprochements faux, relevés par la relecture d'OpenAI :

- `CGI-197.14` réunit le plafond du quotient familial, 1 807 €, et la réduction de 1 801 € de l'article 195 ;
- `CGI-1657.13` réunit une cotisation non recouvrée au profit de l'État et une allocation en non-valeurs au profit d'un autre budget.

Des mots communs ne prouvent pas une règle commune. La part des erreurs dans chaque sens n'est pas mesurée. Ce résultat reste donc ce qu'il
est : l'issue mécanique de la règle figée, qui arrête la mesure.

## Suite

La règle qui remplacera ce rapprochement est écrite et relue dans une PR séparée, avant toute exécution. Le lot actuel est connu : il ne sert plus qu'au
diagnostic. Le format unique du noyau, toute migration du corpus et toute nouvelle production de traductions attendent un résultat favorable
sur un lot inédit.

## Refaire le calcul

```bash
bun replications/expressivite/rapprocher.ts replications/expressivite/inventaire-anthropic.json replications/expressivite/inventaire-openai.json --verifier
bun replications/expressivite/plafond.ts --verifier
```
