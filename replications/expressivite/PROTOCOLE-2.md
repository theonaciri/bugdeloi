# Rapprocher par le sens : protocole de la version 2

**État : proposition du 29/12/2026, rien n'est exécuté.** Elle remplace la seule règle de rapprochement de la [version 1](PROTOCOLE.md), dont le
[résultat](BILAN-1.md) reste publié. Les seuils ne changent pas : 80 % des effets et 60 % par catégorie.

## Ce que la mesure pourra autoriser

**Un essai du format unique hors fiscalité, rien d'autre.** Elle ne mesure ni la fidélité à la loi, ni le volet fiscal, ni la qualité du corpus.

- Le barème, les parts, la décote et le plafonnement ne se trouvent ensemble que dans des articles déjà connus. Le volet fiscal reste donc un
  **diagnostic** : aucune migration fiscale ne peut s'appuyer sur lui.
- Les cinq cas structurants sont connus eux aussi. Le lot inédit contient deux analogues de chacun (ordre, terme, champ, préalable, actes distincts).
  Tous leurs effets doivent être complets.

## Ce qui est comparé

Toutes les paires d'effets d'un même article, une lecture de chaque famille, y compris celles que la version 1 acceptait. Des mots communs ne suffisent
jamais. Pour chaque paire, un juge remplit une grille fermée, élément par élément :

> personne, acte, « peut » ou « doit », déclencheur, condition, exception, objet, délai ou valeur, renvois

Chaque élément est `identique`, `en plus à gauche`, `en plus à droite`, `opposé`, `absent des deux` ou `ne sait pas`, avec les mots du texte. La réponse
s'en déduit par programme ; le juge ne la choisit pas.

| Réponse       | Quand                                                   |
| ------------- | ------------------------------------------------------- |
| `même`        | Tout est identique ou absent des deux                   |
| `contient`    | Des éléments en plus d'un seul côté, le reste identique |
| `contredit`   | Un élément opposé, personne, acte et objet identiques   |
| `différent`   | Personne, acte ou objet différents                      |
| `ne sait pas` | Tout autre cas, ou un élément laissé sans réponse       |

### Nombres et renvois

Le programme ramène les nombres à une forme commune : « une demi-part » et « 0,5 part », « trois mois » et « 3 mois ». Chaque nombre garde sa source et son rôle
donné par le juge : taux, base, plafond, délai, etc.

- Même rôle, même objet et valeurs incompatibles : `même` est refusé.
- Même valeur, mais rôle ou objet différent : ce n'est pas un accord.
- Nombre présent d'un seul côté, ou rôle incertain : `ne sait pas`. Une différence d'écriture n'est jamais un refus à elle seule.

## Compter

Le programme relie deux effets dès qu'**un** juge répond `même`, `contient` ou `ne sait pas`. Les effets reliés, directement ou non, forment un groupe. Les groupes
sont disjoints, et chaque effet des deux lectures est dans un seul groupe.

| Groupe                                                                                                                                       | Compté                         |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Un effet de chaque lecture, `même` pour les deux juges                                                                                       | 1 effet, confirmé              |
| Un effet large et n effets fins : `contient` pour les deux juges et chaque fin, fins `différents` entre eux, aucun élément du large sans fin | n effets, confirmés            |
| Tout autre groupe                                                                                                                            | tous ses effets, non confirmés |

Aucune consolidation n'est choisie parce qu'elle donne un meilleur taux. Exemples figés comme essais du programme :

- Une lecture dit X et Y ; l'autre dit X, puis Z. Y reste sans équivalent : 3 effets, 0 confirmé.
- Une lecture dit X et Y ; l'autre dit X, puis Y : 2 effets confirmés.
- Un effet fin a deux effets larges possibles : tout le groupe est non confirmé.
- Une lecture pose deux fois la même règle : tout le groupe est non confirmé.

## Qui fait quoi

| Rôle                     | Famille                                                                     |
| ------------------------ | --------------------------------------------------------------------------- |
| Deux inventaires scellés | Anthropic et OpenAI                                                         |
| Témoins                  | Fabriqués par programme, relus par Anthropic et OpenAI, scellés             |
| Deux juges               | Deux familles qui n'ont fait ni inventaire ni témoin : Google, et une autre |

Chaque juge travaille dans une session neuve, sans outil ni accès au dépôt. Il voit le texte et deux énoncés, sans auteur, dans un ordre tiré au sort. Ses réponses
sont scellées avant tout rapprochement. S'il manque une des deux familles, la mesure est un **diagnostic** et n'autorise rien.

## Épreuve des juges

Les témoins sont mêlés aux vraies paires. Ils viennent d'articles hors des deux lots, un seul par article.

- **149 paires fausses**, réparties entre neuf défauts, un par élément de la grille. S'y ajoutent des nombres égaux sur un mauvais objet.
- **60 paires vraies** : mots, ordre, étendue de citation et écriture des nombres différents.

| Condition pour garder un juge | Valeur                    |
| ----------------------------- | ------------------------- |
| Paires fausses jugées `même`  | **0 sur 149**             |
| Paires vraies jugées `même`   | 48 sur 60 au moins (80 %) |
| Réponses hors de la grille    | 0 après une relance       |

Zéro erreur sur 149 donne une borne haute de 1,99 % à 95 %, **si** les témoins sont indépendants et ressemblent aux vraies paires. Rien ne le garantit : la borne
est publiée avec cette réserve. Les 80 % sont un simple seuil de passage. `CGI-197.14` et `CGI-1657.13` sont publics : ce sont des essais du programme et
de la consigne, pas des témoins.

Un juge qui échoue est écarté, son résultat est publié, et la mesure est « non concluante ». Aucun témoin ne sort après coup.

## Tirer le lot inédit

Tout ceci est figé dans le dépôt **avant** que la graine existe :

1. `population.json` : tous les articles en vigueur des codes suivis, hors CGI, lus dans une liste épinglée d'archives LEGI.
2. `exclusions.json` : articles déjà vus par une épreuve, un exemple du noyau, un inventaire ou un témoin, avec la raison.
3. Le classement par mots du texte, sans modèle. Un article de plusieurs catégories va dans la plus rare de la population.
4. Le tirage : ordre des SHA-256 de `graine|LEGIARTI`, 12 articles par catégorie, plus les dix analogues.
5. La graine : SHA-256 de la première archive LEGI que la DILA publie après la fusion de ces fichiers.

**Aucun remplacement.** Un article vide ou illisible est écarté par une règle du programme, avant toute lecture. Un article qu'une session dit avoir déjà vu reste
dans le lot : il est publié « contaminé », et ses effets comptent comme non confirmés.

## Coût et arrêt

| Plafond pour tout le protocole | Valeur                                        |
| ------------------------------ | --------------------------------------------- |
| Appels de modèles              | 600, relances comprises                       |
| Texte lu et écrit              | 4 millions et 1 million d'unités (« tokens ») |
| Durée                          | 72 heures                                     |

- Plafond atteint : « non concluant ».
- Un critère manqué, ou devenu inatteignable, arrête avant l'étape suivante.
- Aucun seuil ne baisse. Aucun second tirage sans une nouvelle version de ce fichier.
- Une réussite ne s'étend à aucun autre domaine.

Le lot connu de 58 articles sert d'abord à essayer la consigne et le programme. Son taux est publié comme diagnostic. La consigne est ensuite figée, avant l'épreuve
des juges.

Tant que le lot inédit n'a pas réussi : pas de format unique, pas de migration, pas de nouvelle production de traductions.

## Publié à chaque fois

Grilles et réponses des deux juges, témoins, groupes, comptes par catégorie avec leurs effectifs, accord entre juges, coût et durée, résultats des deux
versions côte à côte.
