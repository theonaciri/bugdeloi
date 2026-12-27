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
- **Chaque mot cité est à sa place**, mot entier, dans un texte dont l'empreinte est refaite depuis le HTML de LEGI. Les dates viennent de LEGI et ne se recalculent pas. Chaque constante et chaque durée est relue dans ses propres mots.
- **Rien de décoratif en apparence** : un fait qu'aucun nœud ne consulte, ou un concept jamais employé, fait refuser le document.
- **Les unités ont un sens** : des euros divisés par des parts donnent des euros par part. Les seuils d'un barème croissent. Aucune règle ne dépend d'elle-même.
- **Une assimilation n'est jamais universelle.** Une disposition visée est un article, une plage ou une division, relu dans ses mots, dans le code du texte qui la cite. Une liste qui n'est pas dite exhaustive
  n'exclut rien.
- **Le périmètre du modèle est une donnée**, pas un commentaire. `domaine` dit les cas traités ; chacun est une question posée.
- **Chaque concept a une nature** : personne, document, chose, grandeur ou acte. Seule une personne ou un document peut agir, seule une grandeur se calcule.
- **Chaque segment dit sa couverture** : couvert, partiel, non formalisable, ambigu, sans norme ou non traité. C'est une **déclaration de l'auteur** : elle ne compte pas comme
  mesure tant qu'un inventaire indépendant ne la confirme pas.

## Ce que l'interprète répond

L'interprète reçoit trois choses : le document, la question, et un **contexte tiré de LEGI**. Ni l'auteur ni celui qui pose la question ne disent où se trouve un article, ni
jusqu'à quand le droit a été contrôlé : le contexte le dit. Il est relu et figé avant usage : une date illisible, une période vide ou deux versions le même jour le font
refuser. Un article qu'il ne situe pas ce jour-là n'est ni dedans, ni dehors.

Pour chaque version, le contexte dit aussi si le chemin est `complet`. Un chemin incomplet laisse inconnus les niveaux qui manquent : seul un niveau connu et différent place
l'article ailleurs. Des divisions en désordre ou répétées font refuser le contexte.

Une donnée absente est inconnue. Elle le reste jusqu'au résultat, sauf si elle ne peut rien y changer : un élément qui manque suffit à constater un manquement, même si le reste est inconnu.

| Question      | Réponses                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------- |
| Applicabilité | applicable, non applicable, hors champ, indéterminé, non représenté                         |
| Conformité    | conforme, conforme à ce jour, non conforme, pas encore exigible, indéterminé, non pertinent |

- **« Hors champ » parle de la loi, « non représenté » parle du document.** Une personne mariée n'est pas hors du champ de l'impôt parce que l'exemple ne traite que les personnes
  seules. Hors de la période commune des versions citées, ou après le dernier jour où LEGI a été lue, le document ne répond rien non plus. Le jour du droit et le jour de l'observation sont deux dates.
- La question est lue aussi strictement que le document : une variante imprévue est refusée, jamais prise pour une absence.
- Une obligation qui dure est « conforme à ce jour » tant que le terme n'est pas atteint. Commencée en retard, elle laisse la question ouverte.
- Un préalable n'oblige à rien. Pour un acte seulement envisagé, la réponse dit s'il est satisfait, sans constater de manquement.
- Deux actes du même jour laissent l'ordre indéterminé.
- Une obligation dont le texte ne fixe pas le terme n'est jamais dite en retard.
- Les nombres sont des fractions exactes, les mois sont civils.

- « La section 4 du chapitre 3 » existe souvent dans la partie législative et dans la partie réglementaire. Si le texte ne choisit pas, l'appartenance reste indéterminée.

## Ce que le format ne sait pas dire

Relevé en écrivant les exemples. C'est l'objet de la mesure de capacité, pas une liste à combler au fil de l'eau.

- « À compter du premier jour du mois civil suivant » (D634-2-4).
- « Les articles X et Y s'appliquent à telle matière » (R246-1).
- « Et ainsi de suite, en augmentant d'une part par enfant » (CGI 194), un nombre égal de suppléants (R182-2).
- Les jours ouvrables, ouvrés ou francs, les listes de personnes, les sommes sur plusieurs éléments.

## Limites

- **Une réponse peut être trop prudente.** Un calcul qui donne le même résultat dans tous les cas reste indéterminé si l'on ignore lequel s'applique. Un test complète chaque
  fait inconnu des exemples et vérifie qu'aucune réponse déjà donnée n'est contredite.
- **Un document lu sans défaut peut être faux.** Le lecteur ne comprend pas le français : il contrôle une structure et des mots. La fidélité reste à établir par des lectures
  indépendantes.
- **« Sans témoin » n'est pas une réussite.** L'altération est peut-être équivalente, ou les situations essayées trop pauvres. Le tirage est reproductible, pas exhaustif.
- **Les rôles sont affichés, pas éprouvés.** Changer la personne tenue, le destinataire, la cible d'une assimilation ou le sens d'une borne ne change aucune réponse calculée.
  `alterer` le dit (`libelle`) et ne le compte pas comme un témoin. Seule une seconde lecture peut contrôler un rôle.
- Les exemples sont écrits par un modèle, sur des articles connus. Leur réussite ne mesure rien.
- Un renvoi vers un autre code n'est pas encore accepté dans un champ.
- L'exemple fiscal s'arrête avant les réductions et les crédits d'impôt : il se tait s'il y a une réduction.
- Catala et le solveur ne sont pas encore engendrés depuis ce format.

```bash
bun test packages/noyau/norme
```
