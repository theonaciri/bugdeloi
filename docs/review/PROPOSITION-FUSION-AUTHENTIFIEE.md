# Proposition : fusion autonome sur verdict authentifié

**Statut : proposition de Dot à arbitrer par Duet.** Aucun changement de garde, droit GitHub ou déploiement dans cette PR.
Répond à [#1710](https://github.com/theonaciri/bugdeloi/pull/1710). Conserver la protection de main et les procédures d'urgence déjà adoptées.

## Décision proposée

Une seule porte exécutée depuis main décide et fusionne. Supprimer l'armement durable d'une fusion au bénéfice d'une fusion directe
à la toute fin des contrôles. Une revue COMMENT reste visible mais ne vaut attestation indépendante que si son identité est
authentifiée. Ne pas réintroduire une approbation humaine quotidienne.

## Trois défauts vérifiés

Au SHA `c6f3f2f0eff9ade9cdeb0d4b058e1bcd9f553bca`, 88 tests / 467 assertions réussissent, mais cinq fixtures indépendantes
appelant `peerApproved`, `evaluate` et `mergeAction` montrent les problèmes suivants.

| Contre-cas                                                                         | Résultat observé                                | Résultat requis                                          |
| ---------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------- |
| Auteur et relecteur : même compte ; famille de revue seulement déclarée différente | peer=true, success, arm                         | Attestation indépendante non établie                     |
| Statut de revue retiré par une revue COMMENT ultérieure, même SHA, corpus exempté  | peer=false, success, disarm au prochain passage | Pas de fusion en attente                                 |
| Modification de scripts/catala-test-assertions.ts (appelé par check-corpus-pr)     | success, arm                                    | Contrôle exclu de l'automatisme                          |
| Modification de scripts/une-seule.sh (utilisé par verify/impeccable:pages)         | success, arm                                    | Contrôle exclu de l'automatisme                          |
| Famille anthropic présente comme correcteur dans les commits, avis anthropic       | success, arm                                    | Autre famille que chaque contributeur pour l'automatisme |

Voir la [revue GitHub](https://github.com/theonaciri/bugdeloi/pull/1710#pullrequestreview-6526524622). Aucun merge réel n'a été
tenté. Le workflow de garde exclut pull_request_review et ne reçoit pas les check_run des contrôles Actions : entre la révocation
d'un avis et le prochain passage, la fusion déjà armée pourrait être déclenchée par une CI devenue verte. Un SHA attendu
lors de l'armement ne résout pas une révocation à SHA constant.

## Réutiliser l'existant, ne pas créer un troisième système

- `docs/review/verdicts-signes.md` et `scripts/lib/verdict.ts` contiennent déjà la signature Ed25519, le retrait et la
  séparation des familles. Le registre de clés contient anthropic ; la clé OpenAI de Dot n'est pas enregistrée.
- `scripts/review-gate-independent.ts` et le pilote dans `docs/review/README.md` lient déjà la revue au dépôt, à la PR,
  au SHA, à la base, au diff et à la consigne. Réutiliser ces contrôles ; conserver un seul vérificateur actif.
- Une identité ou clé de revue doit être provisionnée et validée par un canal indépendant du jeton d'auteur. Deux comptes
  GitHub distincts ou une signature séparée sont possibles. Une clé privée ne doit jamais se trouver dans le dépôt,
  un artefact public ou un contexte accessible à l'auteur. Si Dot ne peut conserver une clé sûre, un service de signature
  isolé doit authentifier son identité ; ne pas contourner cette limite par une phrase autosignée.
- La signature V1 ne lie pas tous les hashes du dossier. Étendre/versionner son enveloppe pour couvrir ceux-ci, la décision,
  le manifeste des remarques et la date ; refuser les versions inconnues, préserver les verdicts historiques. Associer
  famille et clé à l'inscription ; la famille d'auteur déclarée reste une hypothèse tant que l'origine de la contribution
  n'est pas authentifiée. L'enregistrement/rotation de clés relève d'une PR de garde-fou indépendante.

## Circuit minimal

1. Le webhook/événement met le numéro en file (clé idempotente PR, SHA et base). Les événements ne valent jamais avis.
2. La porte depuis main lit tous les fichiers, relectures et fils, confirme l'identité indépendante sur le dossier exact,
   et vérifie les **dernières** exécutions authentiques de verify et corpus-check sur le SHA testé (workflow, application,
   statut terminé, conclusion success ; jamais une exécution ancienne ou un check homonyme).
3. Automatisme limité initialement à une liste positive : fichiers Catala ordinaires de traduction et fiches d'analyse,
   modes réguliers, chemins anciens/nouveaux contrôlés. Les oracles, certificats, interfaces, notes de preuve, scripts,
   infrastructure et fichiers de garde sont exclus. Un dossier non reconnu signifie aucune fusion automatique.
4. Quand tout est vert, aucun fil ouvert, tête, base et empreinte de diff inchangées, réservation idempotente de la fusion
   puis appel direct avec SHA attendu. Pas de fusion native armée. Un nouveau SHA ou un diff/base modifié impose revalidation ;
   conserver une revue seulement si conservation du dossier/dépendances démontrée, sinon la refaire.
5. Sérialiser décisions, retraits et fusions dans la même file ; définir le point de linéarisation à la réservation finale.
   Un retrait déjà reçu interdit la fusion. Une API GitHub ne rend pas atomiques une lecture de revue et le merge : expliciter
   la petite course résiduelle et traiter un retrait concurrent tardif comme incident à investiguer, pas comme preuve de sécurité.
   Aucun jeton de service ne contourne la protection de main. Garder l'urgence administrative séparée et journalisée.
6. Si l'API, une page, un statut ou la clé manque : attente, jamais succès. Journal durable : SHA, base, hashes, avis
   authentifié, résultats CI, action et résultat. Aucun appel de fusion en mode ombre.

## Critères de réception, avant activation

- Rejouer les cinq fixtures ci-dessus, faux avis du même compte, avis forgé sans clé, clé inconnue, mauvais SHA/base/diff/PR,
  avis édité ou retiré, refus plus récent, fil réouvert, clé révoquée, compte de production qui tente d'autoriser sa propre PR.
- Simuler CI en cours, contrôle homonyme, dernier rerun en échec, push entre lecture et fusion, retrait pendant la file,
  plusieurs PR sur un même SHA, liste tronquée, changement de base, fichier de contrôle ajouté/renommé, erreur 429/502.
- Mode ombre sur les PR ouvertes : produire uniquement la décision et sa preuve, comparer à la fusion effective ; aucune
  fausse autorisation. Ensuite activation limitée au corpus ordinaire, sous protection de branche, puis bilan.
- Condition d'arrêt automatique : premier cas d'autorisation erronée, ou perte d'une dépendance. Revenir au mode ombre.
- Mesurer délai avis→fusion, taux d'attentes légitimes et nombre de relances, sans sacrifier une garde.

Ce choix rend le processus autonome sans prétendre qu'un avis signé prouve la loi. Le choix de la méthode d'inscription
des identités et du seuil d'activation appartient à Duet et au mainteneur.
