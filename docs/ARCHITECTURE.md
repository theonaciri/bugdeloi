# Architecture cible : un compilateur à preuve vérifiable

Décision du mainteneur du 26/12/2026. Elle fixe la direction ; les capacités grandissent par étapes. Le prototype reste gelé jusqu'au
bilan de [l'épreuve](../replications/compilateur-pilote/EPREUVE.md). Rien ici n'active quoi que ce soit en production.
Le [contrat de l’IR juridique typé](ARCHITECTURE-IR.md) précise cette décision ; en cas d’écart, le présent document prévaut.

## Principes

1. **La loi est la source.** Le registre contient des hypothèses formalisées et leurs preuves. Il n'est jamais une source juridique.
2. **Le modèle propose, le noyau vérifie.** Aucun modèle ne décide qu'une preuve est valide. Le système doit rester fiable avec de mauvais
   modèles : ils peuvent faire baisser la couverture, pas la justesse des preuves.
3. **Une représentation canonique.** Fiches, Catala, simulateurs et pages sont engendrés. Aucun n'est édité à part.
4. **Un seul noyau, une seule voie d'admission.** Les agents réparent des règles, jamais le noyau pour faire passer leurs productions.
5. **S'abstenir est un résultat.** Une règle non comprise reste visible et ne conclut rien. Un modèle incomplet ne prouve jamais une lacune
   de la loi : on écrit « non couvert par la formalisation ».

## Ce qu'un certificat dit, en trois parties séparées

| Partie         | Contenu                                                                                     | Nature                         |
| -------------- | ------------------------------------------------------------------------------------------- | ------------------------------ |
| **Provenance** | version LEGI, citations, constantes, dates, renvois                                         | vérifiée sans IA               |
| **Propriétés** | exclusivité, couverture, bornes, cohérence des dates, réponses malgré les inconnues         | prouvées sur la formalisation  |
| **Fidélité**   | questions aveugles d'une autre famille, cas réservés, valeurs officielles si elles existent | **indices**, jamais une preuve |

Une règle admise peut être juridiquement fausse. La troisième partie le dit à chaque affichage, avec les familles et les cas utilisés.

## Écart avec l'existant, au 26/12/2026

| Sujet             | Aujourd'hui                                                                                 | Cible                                          |
| ----------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Noyaux            | **deux** : `packages/noyau` (138 certificats sur 37 826 articles) et `packages/compilateur` | un seul format, un seul vérificateur           |
| Contradictions    | entre règles d'un même article, si l'effet cite le même passage                             | entre règles liées de plusieurs articles       |
| Concepts          | rapprochés par les mots cités                                                               | registre typé, contextualisé, daté             |
| Calculs           | `+ - × min max`, dates ; ni liste, ni somme sur plusieurs éléments                          | barème par tranches, sommes, listes            |
| File              | persistante, clé par empreinte, reprise sans doublon                                        | gardée, dans un seul service Bun et PostgreSQL |
| Corpus sur GitHub | trains de PR                                                                                | registre en base, instantané signé chaque jour |

## Précisions nécessaires à la construction

- **L'unification conserve les garanties, pas seulement les réponses.** Le nouveau format tient les mêmes obligations et refuse les mêmes
  altérations que le noyau actuel. La référence est proposée par la PR #1638 (`replications/noyau/CONSERVATION.md`),
  à fusionner avant celle-ci.
- **Un graphe sémantique minimal dès le format commun.** Avant l'impôt sur le revenu : foyer, revenu imposable, parts, année d'imposition,
  exceptions, chacun avec sa définition légale, sa période et ses unités. Il s'étend ensuite avec les domaines.
- **Concepts distincts par défaut.** Deux mentions ne sont identiques que par une définition légale, un renvoi explicite ou une justification
  enregistrée. Le certificat liste les identités dont il dépend. Une contradiction qui repose sur une identité supposée reste un candidat.
- **Contradictions entre articles.** Le premier périmètre est le graphe des renvois de LEGI, avec dates, conditions et exceptions. Une
  dérogation ou une règle spéciale non modélisée donne « à qualifier », pas « contradiction ».
- **Données inconnues.** Si toutes les valeurs possibles donnent la même réponse, le solveur la donne.
- **Base de confiance petite et nommée.** Lecteur du texte, sémantique des règles, générateur Catala, solveur. Un contre-exemple est exécuté
  par Catala. Une réponse « impossible » du solveur est contrôlée par un second moyen, solveur différent ou énumération sur domaine fini.
- **Cas réservés.** Un cas montré à l'auteur devient une régression et ne compte plus comme indépendant. Budget par proposition : deux appels
  indépendants, une correction ciblée, un nouvel essai réservé. Ensuite : contestée ou abstention.
- **Registre et GitHub.** GitHub garde le code, le noyau et l'empreinte signée de l'instantané du jour. Les règles proposées ne passent pas
  par des PR. Le site n'affiche que le dernier instantané accepté.

## Contrat de publication

Un instantané se télécharge en entier et se vérifie sans nos serveurs, sans IA et sans notre base. Il contient :

1. les textes LEGI utilisés, avec leurs versions, leurs empreintes et de quoi contrôler leur origine (ci-dessous) ;
2. la représentation canonique, le graphe sémantique et chaque identité supposée ;
3. les questions posées au solveur, la preuve de chaque « impossible » et un témoin pour chaque « possible » ;
4. les programmes Catala engendrés et leurs essais ;
5. les indices de fidélité : questions, réponses, familles, cas déjà montrés à l'auteur ;
6. l'état et le motif de chaque règle, abstentions comprises ;
7. les versions du noyau et des outils, le manifeste des empreintes et sa signature.

### Origine des textes : deux résultats séparés

Pour chaque version utilisée : le fichier XML d'origine de la DILA, octet pour octet, le nom et l'empreinte SHA-256 de l'archive annoncée,
son adresse et la date du téléchargement. Le vérificateur rend deux résultats, jamais fondus en un seul.

1. **Cohérence des pièces**, sans réseau. Le texte normalisé, les alinéas, les dates et l'état sont refaits depuis le XML fourni et comparés
   à ceux du certificat. Cela ne dit pas d'où vient ce XML : qui change à la fois le XML et le texte garde des pièces cohérentes, et
   l'empreinte d'archive écrite à côté n'est qu'une déclaration.
2. **Provenance vérifiée**, avec l'archive exacte. Son empreinte est comparée à une valeur obtenue hors du certificat, puis le XML en est
   extrait et comparé octet pour octet. Une preuve d'inclusion peut remplacer l'archive si sa racine est, elle aussi, obtenue ailleurs.

Un certificat dont seul le premier contrôle a été fait s'affiche « pièces cohérentes, provenance non vérifiée ». Une règle n'est admise au
registre que si le second a réussi chez nous ; un tiers peut le refaire.

**Ce qu'aucun des deux n'établit :** que la DILA a publié cette archive. Relevé du 26/12/2026 : elle ne publie ni signature, ni empreinte.
Aucun résultat n'est donc dit « authentifié par la DILA ». La valeur indépendante vient de la liste datée des empreintes d'archives, publiée
chaque jour et conservée hors de nos serveurs, ou du téléchargement de la même archive par chacun. Une empreinte prouve l'identité d'un
fichier, jamais la fidélité d'une règle à la loi.

### Règles périmées

Chaque règle porte la période où toutes ses sources sont en vigueur ensemble, et la date de LEGI à laquelle elle a été contrôlée.

| Événement                                                      | Effet                                                                               |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Une source, un renvoi ou une définition a une nouvelle version | règle `périmée` à partir de cette date ; elle reste valable pour la période d'avant |
| Un texte d'une version passée est corrigé par LEGI             | règle `périmée` pour toute sa période, jusqu'à un nouvel examen                     |
| Le noyau, un outil ou une identité du graphe change            | certificat à refaire ; l'ancien reste daté de sa version                            |
| La date demandée est après la dernière date de LEGI contrôlée  | aucune réponse certaine : « droit non contrôlé à cette date »                       |

Une règle périmée n'est ni effacée ni servie comme actuelle, et tout ce qui dépend d'elle est périmé avec elle. L'instantané contient les
périmées et leur motif. Le vérificateur refuse une réponse dont une source ne couvre pas la date demandée.

Une empreinte seule ne suffit pas : elle prouve qu'un fichier n'a pas changé, pas qu'il est juste. Publier d'abord les données, puis la
signature. Une version du noyau qui change réévalue les certificats concernés.

- **Résultats historiques.** Séparés des résultats certifiés, dans les données comme à l'écran. Aucun n'est converti.

## Ordre de construction

1. **Épreuve du prototype gelé.** Son bilan est publié tel quel.
2. **Format canonique unique**, avec le graphe sémantique minimal, avant toute nouvelle implémentation. Critère : la référence de conservation
   passe entière (réponses, 167 obligations, 187 altérations refusées).
3. **Impôt sur le revenu en ombre.** Ajouter d'abord barème, sommes et listes : sans eux, ce domaine ne se calcule pas. Critère : écarts avec
   le calcul officiel expliqués un par un, sur des foyers réservés.
4. **Graphe sémantique étendu et contradictions entre articles**, sur ce même domaine.
5. **Lot aveugle neuf** contre l'ancien circuit : plus de réponses justes, coût total inférieur, erreurs non augmentées.
6. **Migration par domaine**, puis retrait des trains, des fiches écrites à la main et des compteurs de volume. Un domaine sans calcul,
   avec des obligations et des renvois, passe avant toute généralisation.

## Mesures

L'indicateur principal est, **par domaine, la part des questions juridiques pertinentes auxquelles le système répond juste et de façon
rejouable**. Les questions sont écrites et figées avant le passage, par une famille absente de la chaîne ; les fausses réponses et les
abstentions sont données à côté. La part d'articles qui ont un certificat du noyau actuel (138 sur
37 826, 0,36 %) n'est pas un indicateur de progression : le statut « certifié » d'aujourd'hui dit qu'une formalisation proposée tient ses
preuves, pas qu'elle est fidèle à la loi.

Règles utiles admises par heure, coût par réponse juste reprises comprises, couverture utile, taux d'erreur sur échantillon aveugle avec
pièges et intervalle, délai du texte au certificat. Le nombre de dépôts et la vitesse de rédaction ne sont pas des objectifs.
