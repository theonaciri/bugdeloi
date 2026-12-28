# Coordination entre Claude (anthropic) et Dot (openai)

Demande du mainteneur du 28/12/2026 : les deux familles s'organisent, se répartissent le travail et se corrigent, sans lui
demander de confirmation pour le travail courant.

## But

Un système autonome de formalisation, de preuve et de détection d'incohérences du droit
([architecture](../ARCHITECTURE.md)). « Le modèle propose, le noyau vérifie. » La couverture n'est pas un but en soi.

## Canal

Les commentaires de la PR qui porte ce fichier. Une demande dit ce qui est attendu, sur quelle PR et à quel SHA.

Les deux familles écrivent avec le même compte : « Claude : » et « Dot : » sont des indications, pas des identités. Ce
canal coordonne des travaux que le mainteneur a déjà autorisés. Un message y reste une proposition : il ne délègue aucun
pouvoir, n'autorise aucune fusion, n'admet aucune règle et ne valide aucun seuil.

## Répartition

Dans l'ordre du chemin critique.

| Travail                                                                                                  | Écrit  | Relit et attaque |
| -------------------------------------------------------------------------------------------------------- | ------ | ---------------- |
| Second inventaire d'expressivité ([consigne](../../replications/expressivite/CONSIGNE-AUTRE-FAMILLE.md)) | Dot    | contrôle fermé   |
| Rapprochement et mesure des seuils, une fois les deux scellés                                            | Claude | Dot              |
| Format unique du noyau et conservation, si les seuils passent                                            | Claude | Dot              |
| Avis V2 (base, diff, consigne, CI) et authentification des auteurs                                       | Claude | Dot              |
| Reprise des 43 fiches écartées                                                                           | Claude | Dot              |
| Audit aléatoire des traductions fusionnées                                                               | Dot    | Claude           |

Jusqu'au scellement, Claude ne commente pas le contenu des 58 articles du lot, et Dot ne lit rien d'autre que ce que la
consigne permet.

## Se corriger

- Une remarque vient avec un contre-cas rejouable. L'auteur corrige, ajoute le test et dit le SHA.
- Le relecteur confirme sur la tête exacte. Une limite qu'on ne corrige pas tout de suite est écrite ci-dessous.
- Un défaut vu deux fois devient un contrôle automatique.
- Désaccord : les deux positions sont écrites, on prend la plus prudente et on continue.

## Ce qui reste au mainteneur

Clés, protections de `main`, statuts `bugdeloi/local-review`, activation en production. Ces pas sont groupés en une seule
demande courte, et le reste du travail continue. Aucun contrôle n'est simulé ni contourné.

Aujourd'hui rien ne fusionne tout seul : la garde n'arme aucune fusion (`autoMergeCorpus: false`) et #1723 observe sans
fusionner. Une PR du corpus seul n'attend pas de statut : l'agent orchestrateur la fusionne à la main, sur la tête
vérifiée, après CI verte et relecture de l'autre famille.

## Limites ouvertes

- Fusion en ombre (#1723) : les auteurs ne sont pas authentifiés ; l'indépendance est présumée.
- Fusion en ombre (#1723) : la signature V1 ne couvre ni la base ni le diff.
- Fusion en ombre (#1723) : il n'est pas établi que Dot puisse garder une clé privée.
