# Architecture cible : un compilateur à preuve vérifiable

Décision du mainteneur du 26/12/2026. Elle fixe la direction ; les capacités grandissent par étapes. Le prototype reste gelé jusqu'au
bilan de [l'épreuve](../replications/compilateur-pilote/EPREUVE.md). Rien ici n'active quoi que ce soit en production.

## Principes

1. **La loi est la source.** Le registre contient des hypothèses formalisées et leurs preuves. Il n'est jamais une source juridique.
2. **Le modèle propose, le noyau vérifie.** Aucun modèle ne décide qu'une preuve est valide. Le système doit rester fiable avec de mauvais
   modèles : ils peuvent faire baisser la couverture, pas la justesse des preuves.
3. **Une représentation canonique.** Fiches, Catala, simulateurs et pages sont engendrés. Aucun n'est édité à part.
4. **Un seul noyau, une seule voie d'admission.** Les agents réparent des règles, jamais le noyau pour faire passer leurs productions.
5. **S'abstenir est un résultat.** Une règle non comprise reste visible et ne conclut rien. Un modèle incomplet ne prouve jamais une lacune
   de la loi : on écrit « non couvert par la formalisation ».

## Ce qu'un certificat dit, en trois parties séparées

| Partie          | Contenu                                                                              | Nature                        |
| --------------- | ------------------------------------------------------------------------------------ | ----------------------------- |
| **Provenance**  | version LEGI, citations, constantes, dates, renvois                                  | vérifiée sans IA              |
| **Propriétés**  | exclusivité, couverture, bornes, cohérence des dates, réponses malgré les inconnues   | prouvées sur la formalisation |
| **Fidélité**    | questions aveugles d'une autre famille, cas réservés, valeurs officielles si elles existent | **indices**, jamais une preuve |

Une règle admise peut être juridiquement fausse. La troisième partie le dit à chaque affichage, avec les familles et les cas utilisés.

## Écart avec l'existant, au 26/12/2026

| Sujet                         | Aujourd'hui                                                                                      | Cible |
| ----------------------------- | ------------------------------------------------------------------------------------------------ | ----- |
| Noyaux                        | **deux** : `packages/noyau` (138 certificats sur 37 860 articles) et `packages/compilateur`       | un seul format, un seul vérificateur |
| Contradictions                | entre règles d'un même article, si l'effet cite le même passage                                  | entre règles liées de plusieurs articles |
| Concepts                      | rapprochés par les mots cités                                                                    | registre typé, contextualisé, daté |
| Calculs                       | `+ - × min max`, dates ; ni liste, ni somme sur plusieurs éléments                                | barème par tranches, sommes, listes |
| File                          | persistante, clé par empreinte, reprise sans doublon                                             | gardée, dans un seul service Bun et PostgreSQL |
| Corpus sur GitHub             | trains de PR                                                                                     | registre en base, instantané signé chaque jour |

## Précisions nécessaires à la construction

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
- **Résultats historiques.** Séparés des résultats certifiés, dans les données comme à l'écran. Aucun n'est converti.

## Ordre de construction

1. **Épreuve du prototype gelé.** Son bilan est publié tel quel.
2. **Format canonique unique**, qui réunit les deux noyaux. Critère : les 138 certificats sont régénérés sans changer de réponse.
3. **Impôt sur le revenu en ombre.** Ajouter d'abord barème, sommes et listes : sans eux, ce domaine ne se calcule pas. Critère : écarts avec
   le calcul officiel expliqués un par un, sur des foyers réservés.
4. **Registre des concepts et contradictions entre articles**, sur ce même domaine.
5. **Lot aveugle neuf** contre l'ancien circuit : plus de réponses justes, coût total inférieur, erreurs non augmentées.
6. **Migration par domaine**, puis retrait des trains, des fiches écrites à la main et des compteurs de volume. Un domaine sans calcul,
   avec des obligations et des renvois, passe avant toute généralisation.

## Mesures

Règles utiles admises par heure, coût par réponse juste reprises comprises, couverture utile, taux d'erreur sur échantillon aveugle avec
pièges et intervalle, délai du texte au certificat. Le nombre de dépôts et la vitesse de rédaction ne sont pas des objectifs.
