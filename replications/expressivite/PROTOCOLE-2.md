# Rapprocher par le sens : protocole de la version 2

**État : proposition du 29/12/2026, rien n'est exécuté.** Elle remplace la seule règle de rapprochement de la [version 1](PROTOCOLE.md), dont le
[résultat](BILAN-1.md) reste publié. Les seuils de réussite ne changent pas : 80 % des effets, 60 % par catégorie, 100 % des cas structurants,
80 % du volet fiscal et les cinq capacités de calcul.

## Ce qui est comparé

Toutes les paires d'effets d'un même article, une lecture de chaque famille. Aucune paire n'est écartée d'avance, et aucune n'est acceptée
parce que ses mots se ressemblent. Les accords de la version 1 sont donc rejugés eux aussi.

## Réponses possibles

| Réponse       | Sens                                                                                  |
| ------------- | ------------------------------------------------------------------------------------- |
| `même`        | Même personne, même acte, même condition, même délai ou montant                       |
| `contient`    | La première dit tout ce que dit la seconde, et davantage ; ou l'inverse, avec le sens |
| `contredit`   | Les deux portent sur la même situation et ne peuvent pas être vraies ensemble         |
| `différent`   | Deux règles distinctes, même si elles citent la même phrase                           |
| `ne sait pas` | Le texte ne permet pas de trancher                                                    |

## Qui juge

1. Deux juges de familles différentes. Chacun voit le texte de l'article et les deux énoncés, sans nom de famille, dans un ordre tiré au sort. Il ne voit
   ni la réponse de l'autre, ni le résultat de la version 1, ni le taux en cours.
2. Avant les juges, un contrôle sans modèle : si les deux énoncés citent des montants, des taux, des durées ou des articles différents, la réponse `même`
   est impossible.
3. Un effet est confirmé si les deux juges répondent `même`. Un effet large est confirmé par des effets fins seulement si les deux juges répondent
   `contient` pour **chacun**, et si, réunis, ils disent tout l'effet large. Tout le reste est non confirmé et **reste au dénominateur**.
4. Un effet sert à une seule confirmation. Aucun effet n'est supprimé ni ajouté.

Deux juges d'accord peuvent se tromper ensemble. Cette étape mesure un accord entre lectures, pas la fidélité au texte.

## Épreuve des juges, avant tout résultat

Un lot de paires témoins est mêlé aux vraies paires, sans être signalé. Il est fabriqué par programme, puis relu par les deux familles et figé.

- **Paires fausses**, 100 au moins : même phrase citée, mais une seule chose change (personne, acte, « peut » ou « doit », condition, exception, délai, montant,
  bénéficiaire). `CGI-197.14` et `CGI-1657.13` en font partie.
- **Paires vraies**, 50 au moins : même règle, mots et étendue de citation différents, dont celles de CMF L512-5 et CSS R182-2.

| Condition pour garder un juge     | Valeur                                       |
| --------------------------------- | -------------------------------------------- |
| Paires fausses acceptées          | 2 % au plus, et aucune des deux déjà connues |
| Paires vraies reconnues           | 80 % au moins                                |
| Réponses illisibles ou manquantes | 0 après une seule relance                    |

Un juge qui échoue est écarté avec son résultat publié. Sans deux juges admis, la mesure est « non concluante ». On ne corrige pas les témoins
après avoir vu les réponses.

## Deux lots, deux usages

1. **Lot connu, 58 articles : diagnostic seulement.** Il sert à trouver les défauts de ce protocole. Son taux est publié et n'autorise rien.
2. **Lot inédit, 60 articles : la décision.**
   - Tirage : articles en vigueur des codes suivis, sauf ceux déjà lus par une épreuve, un exemple du noyau ou un inventaire ; 12 par
     catégorie de calcul, condition, temporalité, renvoi et acte, reconnues par des mots du texte et sans modèle.
   - Graine : SHA-256 de la première archive LEGI publiée par la DILA **après** la fusion de ce protocole. Personne ne peut la connaître ni la choisir.
   - Deux inventaires scellés par deux familles, comme en version 1, puis les juges, puis les encodages si les seuils restent atteignables.
   - Si un article a déjà été lu par une session qui participe, elle le déclare et l'article est remplacé par le suivant du tirage.

Le volet fiscal n'a que quatre articles connus : il reste jugé à part et ne peut pas compenser le lot inédit.

## Publié à chaque fois

Paires, réponses des deux juges, témoins et leurs résultats, taux d'accord entre juges, coût et durée, effets confirmés par catégorie avec leurs effectifs,
et les résultats des deux versions côte à côte. Les petits effectifs ne permettent pas d'extrapoler.

## Ce qui arrête

Un critère manqué arrête avant l'étape suivante. Aucun seuil ne baisse, aucun témoin ne sort, aucun lot n'est tiré une seconde fois sans une
nouvelle version de ce fichier. Tant que le lot inédit n'a pas réussi : pas de format unique, pas de migration, pas de nouvelle production de traductions.

## Points à attaquer

- 100 paires fausses avec 2 % d'erreurs au plus : assez pour ce rôle ? Avec 2 erreurs sur 100, la borne haute à 95 % est de 6,2 %.
- Un effet large confirmé par des effets fins : comment établir qu'« ils disent tout », sinon par une troisième question aux juges ?
- Les juges sont de mêmes familles que les lecteurs. Une troisième famille est possible (Google) : la rendre obligatoire ?
