# Retours des agents et corrections du système

Chaque agent termine son lot par une réflexion (`tools/bdl.sh guide pr`). Cette note dit ce que ces retours et les revues
ont appris, et ce qui a changé. Elle sert à l'orchestrateur : il la relit après chaque série de PR.

## Règle de décision

1. Un retour isolé est noté ici. Deux retours distincts sur le même point demandent une correction.
2. Dans l'ordre : un contrôle automatique, une commande, un message d'erreur qui dit quoi faire, une phrase dans un guide.
3. Un contrôle qui ne peut pas être sûr s'affiche en `[À RELIRE]`. Il ne refuse rien.
4. Une consigne ajoutée en remplace une autre si possible. Ce qui ne sert à personne est retiré.
5. On mesure sur des cas réels avant d'ajouter : ce que le contrôle attrape, et ses fausses alertes.

## Lots du 13 décembre 2026

Cent analyses du code monétaire et financier (PR #382 à #393), des traductions et des corrections, par SubQ ; revues par
DeepSeek V4.1 Flash et Muse Ember 1.1.

| Cause                                                                                                   | Vue dans                     | Correction                                                                                                |
| ------------------------------------------------------------------------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| Condition, délai ou liste de mentions classés hors périmètre                                            | 7 fiches sur 5 PR            | `[À RELIRE]` cite les phrases en cause. Sur les 50 premières fiches : les 7 retrouvées, 4 fausses alertes |
| Lecture annoncée sans l'entrée qui la calcule ; cas absent de la table                                  | #388, #389                   | `tools/bdl.sh try` : un cas par lecture et par issue, avant de déposer                                    |
| « N'a pas eu lieu » et « inconnu » confondus                                                            | #385, #389, #390, #391, #393 | `[À RELIRE]` sur les dates optionnelles ; règle des trois états                                           |
| Ambiguïté que la phrase tranche déjà                                                                    | #385, #389, #391             | Guide d'analyse                                                                                           |
| Lecture choisie en silence                                                                              | #388, #393                   | Guide de relecture, premier passage complet                                                               |
| Variante partagée par deux énumérations                                                                 | #382, #389, #390             | `[À RELIRE]` nomme la variante                                                                            |
| « Atteindre » lu comme « plus de »                                                                      | #390                         | `[À RELIRE]` quand le texte emploie les deux                                                              |
| Essai jamais lancé ou faux vert (« NO TESTS WERE RUN ») : dossier illisible, code hors bloc, aucun test | 6 agents                     | `tools/bdl.sh try` assemble et refuse un essai vide                                                       |
| Contrôle déclenché par un mot (« calculable », « note LEGI »)                                           | #385, #388, #392             | Le message cite le mot et dit quoi écrire                                                                 |
| `selon` imbriqué sans parenthèses, message obscur                                                       | #398                         | `corpus/CATALA.md` cite le message                                                                        |
| Délai sans date limite dans une branche, couple d'états sans résultat                                   | #394, #398                   | Guide d'analyse, deux règles                                                                              |
| Calcul de proche en proche cru impossible                                                               | #382                         | `corpus/CATALA.md`, `combine`                                                                             |
| Traductions déjà intégrées redonnées par le guichet                                                     | #386                         | #387                                                                                                      |
| Garde de relecture à court de quota                                                                     | toutes                       | #383                                                                                                      |

## Premier essai de `try` par un nouvel arrivant

Un agent de relecture (Muse Ember 1.1) a utilisé les nouveaux outils sans aide. Huit défauts, tous corrigés avant la
fusion :

- `assertion vrai = vrai` obtenait `[OK]` : chaque résultat de la fiche doit maintenant être contrôlé par un cas ;
- une fiche à plusieurs champs d'application n'en essayait qu'un ;
- un essai que Catala accepte était refusé (retrait, fins de ligne Windows) ;
- « lorsqu'il » échappait aux indices ;
- une réflexion trop longue était rangée comme publiée ;
- trois messages disaient l'usage, pas la cause ;
- le guide citait en modèle une fiche qui ne montrait pas ce qu'il décrivait ;
- le calcul du jour de la semaine dépendait du fuseau horaire.
