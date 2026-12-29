# Rapprocher par le sens : protocole de la version 2

**État : proposition, rien n'est exécuté.** Elle remplace la règle de rapprochement de la [version 1](PROTOCOLE.md), dont le [résultat](BILAN-1.md) reste
publié. Les seuils ne changent pas : 80 % des effets et 60 % par catégorie.

## Ce que la mesure pourra autoriser

**Un essai du format unique hors fiscalité, rien d'autre.** Elle ne mesure ni la fidélité à la loi, ni la qualité du corpus.

Deux ensembles sont déjà connus et restent des **conditions nécessaires**, jamais des preuves : les cinq cas structurants et le volet fiscal. Le lot inédit ne contient pas
d'analogue choisi : personne ne sait les reconnaître par une règle sûre. Le rapport dira donc que ordre, terme, champ, préalable et actes distincts ne sont pas
éprouvés sur du texte inédit, sauf s'ils s'y trouvent par hasard, avec leur nombre.

## Un effet, une seule règle

La version 1 a échoué sur le découpage. La version 2 le règle avant la lecture, pas après. La consigne d'inventaire devient :

- un effet par personne, acte et sens (« doit », « peut », « ne doit pas ») ;
- une énumération de personnes ou d'actes donne un effet par élément ;
- condition, exception, délai et montant restent dans l'effet qu'ils limitent ;
- l'énoncé dit tout cela en une phrase, sans pronom ni renvoi à un autre énoncé.

Un programme refuse un inventaire dont un énoncé répète un autre énoncé de la même lecture.

## Ce qui est comparé, et la seule confirmation possible

Toutes les paires d'un même article, une lecture de chaque famille. Pour chaque paire, un juge remplit une grille fermée :

> personne, acte, sens, déclencheur, condition, exception, objet, délai ou valeur, renvois

Chaque élément est `identique`, `différent`, `absent des deux` ou `ne sait pas`. Un élément présent d'un seul côté est `différent`. La réponse se déduit par programme :
`même` si tout est identique ou absent des deux, `ne sait pas` si un élément l'est et qu'aucun n'est différent, `différent` sinon. Le juge ne la choisit pas.

**Un effet est confirmé seulement si, pour les deux juges, il est `même` avec un effet de l'autre lecture et un seul, et réciproquement.**

Il n'existe aucune confirmation par inclusion ou par regroupement. « Tout salarié reçoit la prime » n'est jamais confirmé par « le salarié en métropole » et « le salarié
en Guadeloupe ». Un découpage différent coûte des points : c'est voulu, une règle plus souple pourrait se tromper sans que cela se voie.

### Nombres

Le programme ramène les nombres à une forme commune : « une demi-part » et « 0,5 part ». Le juge dit le rôle de chacun (taux, base, plafond, délai). Même rôle, même objet et
valeurs incompatibles : `différent`. Rôle incertain : `ne sait pas`. Une différence d'écriture seule ne compte pas.

## Compter

Dénominateur : les effets confirmés, comptés une fois, plus **tous** les effets non confirmés de chaque lecture.

| Cas figé comme essai                           | Compte               |
| ---------------------------------------------- | -------------------- |
| X d'un côté, X de l'autre                      | 1 effet, 1 confirmé  |
| X et Y réunis d'un côté ; X, puis Z de l'autre | 3 effets, 0 confirmé |
| X et Y réunis d'un côté ; X, puis Y de l'autre | 3 effets, 0 confirmé |
| X d'un côté ; X deux fois de l'autre           | inventaire refusé    |
| X `même` que deux effets de l'autre lecture    | 3 effets, 0 confirmé |
| Un juge dit `même`, l'autre `ne sait pas`      | 2 effets, 0 confirmé |

## Qui fait quoi

| Rôle                     | Famille                                                                     |
| ------------------------ | --------------------------------------------------------------------------- |
| Deux inventaires scellés | Anthropic et OpenAI                                                         |
| Témoins                  | Écrits par l'une, relus par l'autre, scellés avant tout jugement            |
| Deux juges               | Deux familles qui n'ont fait ni inventaire ni témoin : Google, et une autre |

Session neuve, sans outil ni accès au dépôt. Réponses scellées avant tout rapprochement. S'il manque une famille, la mesure est un **diagnostic** et n'autorise rien.

## Épreuve des juges

Comme `même` est la seule voie vers une confirmation, elle est la seule à éprouver.

- **149 paires fausses**, une par article hors des lots : neuf défauts, un par élément de la grille, dont l'inclusion (une condition en plus d'un seul côté) et le même
  nombre sur un autre objet.
- **60 paires vraies**, une par article : mots, ordre, étendue de citation et écriture des nombres différents.
- Chaque témoin est présenté dans un article complet, avec d'autres effets, comme une vraie section.

| Condition pour garder un juge | Valeur                    |
| ----------------------------- | ------------------------- |
| Paires fausses jugées `même`  | **0 sur 149**             |
| Paires vraies jugées `même`   | 48 sur 60 au moins (80 %) |
| Paires sans réponse           | 0 après une relance       |

Zéro sur 149 donne une borne haute de 1,99 % à 95 %, **si** les témoins sont indépendants et ressemblent aux vraies paires. Rien ne le garantit : la borne est publiée avec
cette réserve. Elle vaut pour un juge et une paire, pas pour le taux final. Un juge qui échoue est écarté, son résultat est publié, et la mesure est « non concluante ».

## Tirer le lot inédit

Figé dans le dépôt **avant** que la graine existe :

1. `population.json` : articles en vigueur des codes suivis, hors CGI, lus dans une liste épinglée d'archives LEGI.
2. `exclusions.json` : articles déjà vus par une épreuve, un exemple, un inventaire ou un témoin, avec la raison.
3. Un classement par mots du texte, sans modèle, en cinq strates. Un article de plusieurs strates va dans la plus rare. Une strate de moins de 12 articles arrête le tirage.
4. L'ordre : SHA-256 de `graine|LEGIARTI`, 12 articles par strate, 60 en tout.
5. La graine : SHA-256 de la première archive LEGI que la DILA publie après la fusion de ces fichiers.

Les strates servent **seulement** au tirage. Les catégories évaluées sont celles que les lecteurs donnent à chaque effet ; une catégorie de moins de 10 effets est publiée
« effectif trop faible » et la mesure ne peut pas réussir.

**Aucun remplacement.** Un article illisible est écarté par une règle du programme, avant toute lecture. Un article qu'une session dit avoir déjà vu reste dans le lot,
« contaminé », et ses effets comptent comme non confirmés.

## Appels et arrêt

Un appel contient le texte une seule fois, les énoncés numérotés et toutes les paires demandées, 40 au plus. La réponse est indexée par paire. Une relance ne porte que sur les
paires sans réponse. Le lot connu donne la mesure : 58 articles, 1 025 paires, dont 240 pour un seul article, soit 72 appels par juge.

| Poste                                          | Appels             |
| ---------------------------------------------- | ------------------ |
| Lot connu, diagnostic, deux juges              | 144                |
| Témoins, quatre articles par appel, deux juges | 106                |
| Lot inédit, deux inventaires                   | 120                |
| Lot inédit, deux juges, à densité égale        | 150                |
| Relances                                       | 80                 |
| **Plafond**                                    | **600**, 72 heures |

Le diagnostic passe en premier. S'il montre que le reste dépasserait le plafond, on s'arrête avant l'épreuve des juges. Plafond atteint : « non concluant ». Un critère
manqué ou devenu inatteignable arrête avant l'étape suivante. Aucun seuil ne baisse. Aucun second tirage sans une nouvelle version de ce fichier.

Tant que le lot inédit n'a pas réussi : pas de format unique, pas de migration, pas de nouvelle production de traductions.

## Publié à chaque fois

Grilles et réponses des deux juges, témoins, comptes par catégorie avec leurs effectifs, accord entre juges, nombre d'appels et durée, résultats des deux versions côte à côte.
