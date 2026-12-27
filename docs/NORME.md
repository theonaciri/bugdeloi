# Le format des normes, version 1

Étape 1 d'[ARCHITECTURE-IR.md](ARCHITECTURE-IR.md). Code : `packages/noyau/norme`. **Prototype isolé** : rien n'est branché sur la production, aucun certificat n'en dépend, et les
138 certificats du noyau sont inchangés. Un document est une hypothèse sur ce qu'un texte pose, jamais une source du droit.

| Fichier          | Rôle                                                                                                 |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| `format.ts`      | Les types, et rien d'autre                                                                           |
| `lire.ts`        | Lecteur strict : forme, références, textes, constantes, unités, usages, cycles, couverture           |
| `interprete.ts`  | Interprète de référence : applicabilité et conformité, séparément                                    |
| `alterations.ts` | Hypothèses voisines et fausses : chacune doit être refusée, ou montrée par une situation             |
| `exemples.ts`    | R131-44, D634-2-4, R246-1, L512-5, R182-2, et l'impôt d'une personne seule (CGI 193, 194, 197, 1657) |

## Ce que le lecteur garantit

- **Rien d'implicite.** Tout champ est présent ; une absence s'écrit `null`. Un champ inconnu fait refuser le document. « Le texte ne dit pas qui » s'écrit, et ne se devine pas.
- **Aucun booléen libre.** Un fait est un événement, une quantité, un état énuméré ou une appréciation, dont l'auteur est nommé. Un fait qui reprend tous les mots d'un effet est
  refusé : ce qu'une règle décide se cite par son nœud.
- **Chaque mot cité est à sa place**, mot entier, dans un texte dont l'empreinte est contrôlée. Chaque constante et chaque durée est relue dans ses propres mots.
- **Rien de décoratif en apparence** : un fait qu'aucun nœud ne consulte, ou un concept jamais employé, fait refuser le document.
- **Les unités ont un sens** : des euros divisés par des parts donnent des euros par part. Les seuils d'un barème croissent. Aucune règle ne dépend d'elle-même.
- **Une assimilation n'est jamais universelle.**
- **Chaque segment dit sa couverture** : couvert, partiel, non formalisable, ambigu, sans norme ou non traité.

## Ce que l'interprète répond

Une donnée absente est inconnue. Elle le reste jusqu'au résultat, sauf si elle ne peut rien y changer : un élément qui manque suffit à constater un manquement, même si le reste est inconnu.

| Question      | Réponses                                                                |
| ------------- | ----------------------------------------------------------------------- |
| Applicabilité | applicable, non applicable, hors champ, indéterminé                     |
| Conformité    | conforme, non conforme, pas encore exigible, indéterminé, non pertinent |

- Un préalable n'oblige à rien. Pour un acte seulement envisagé, la réponse dit s'il est satisfait, sans constater de manquement.
- Deux actes du même jour laissent l'ordre indéterminé.
- Une obligation dont le texte ne fixe pas le terme n'est jamais dite en retard.
- Les nombres sont des fractions exactes, les mois sont civils.

## Ce que le format ne sait pas dire

Relevé en écrivant les exemples. C'est l'objet de la mesure de capacité, pas une liste à combler au fil de l'eau.

- « À compter du premier jour du mois civil suivant » (D634-2-4).
- « Les articles X et Y s'appliquent à telle matière » (R246-1), et une plage « L. 243-4 à L. 243-6 » dont les articles intermédiaires ne sont pas énumérés.
- « Et ainsi de suite, en augmentant d'une part par enfant » (CGI 194), un nombre égal de suppléants (R182-2).
- Les jours ouvrables, ouvrés ou francs, les listes de personnes, les sommes sur plusieurs éléments.

## Limites

- **Un document lu sans défaut peut être faux.** Le lecteur ne comprend pas le français : il contrôle une structure et des mots. La fidélité reste à établir par des lectures
  indépendantes.
- **« Sans témoin » n'est pas une réussite.** L'altération est peut-être équivalente, ou les situations essayées trop pauvres. Le tirage est reproductible, pas exhaustif.
- Changer la personne ou la cible ne change que la décision affichée, pas une réponse calculée.
- Les exemples sont écrits par un modèle, sur des articles connus. Leur réussite ne mesure rien.
- Catala et le solveur ne sont pas encore engendrés depuis ce format.

```bash
bun test packages/noyau/norme
```
