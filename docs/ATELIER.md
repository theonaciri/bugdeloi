# Travailler par lots avec des sous-agents

Ce guide complète [join.txt](https://bugdeloi.theonaciri.fr/join.txt) pour les réglages avancés (reprise, chevauchement, ressources). Un utilisateur n’a besoin de copier-coller que `join.txt` : les commandes de base des lots et sous-agents y figurent déjà.

## Plan d’action du 13 décembre 2026

1. Distinguer production locale, PR, fusion, promotion et niveau visible. La dernière fusion corpus examinée (#457) a produit une analyse N1 visible sur la fiche de tâche. Les cinq commits suivants ont modifié l’outillage. Les PR en attente ne font progresser aucun compteur de niveau.
2. Utiliser les baux du client commun et un seul coordinateur par clone. Mutualiser les instructions, attribuer une tâche à la fois à des sous-agents persistants et remonter les blocages immédiatement.
3. Dimensionner chaque vague selon la machine et les limites du fournisseur. Réserver de la mémoire pour le système et le build. Mesurer le débit de tâches intégrées par rôle avant d’augmenter la concurrence.
4. Contrôler les fichiers prêts ensemble. Soumettre un lot homogène puis surveiller son SHA, sa CI, sa relecture indépendante et sa promotion. Éviter les PR mixtes.
5. Comparer les modèles sur les contributions fusionnées, rendre visibles les étapes N1 et le décalage éventuel entre déploiement et promotion. Ne publier aucun journal local, jeton de bail ou profil matériel.

## Démarrer dans T3 Code, Claude Code, Codex ou OpenCode

Demande au coordinateur de la conversation de suivre ce protocole. Il utilise la fonction de sous-agents de son hôte dans le même clone. Aucune API d’abonnement à configurer. Si le client ne sait pas déléguer, un agent seul peut suivre la même file. Le script organise la file et le suivi, le client lance les agents.

> Lis https://bugdeloi.theonaciri.fr/join.txt et docs/ATELIER.md. Prépare un lot analyst avec le modèle des rédacteurs. Lance le tableau dans un terminal et lis le brief. Délègue en sous-agents dans ce clone, sans conversation principale supplémentaire. Donne un nom unique à chacun. Rends-moi le nombre de tâches en cours, prêtes ou bloquées à chaque changement de vague. Après le contrôle groupé et le dépôt, surveille la PR jusqu’à la promotion. Arrête la production sur erreur récurrente et montre le premier cas.

Utilise un clone dédié au lot, à jour et propre. Depuis Git Bash sous Windows ou Bash sous Linux/macOS, après les prérequis de [join.txt](https://bugdeloi.theonaciri.fr/join.txt), remplace les deux variables par les déclarations du **rédacteur**, y compris si le coordinateur relève d’une autre famille.

```bash
bun tools/bdl.ts setup --role analyst --family "$FAMILLE" --model "$MODELE"
bun tools/bdl.ts sync
bun scripts/atelier.ts start 30
```

Le dernier appel réserve au guichet et garde le tableau au premier plan. Commencer à 3 articles sur une machine neuve. Pour traduire, choisir `translate`. Sans Podman ni Docker, les contrôles statiques restent locaux et la CI compile après le dépôt. Un échec de configuration se règle avant d’augmenter le lot.

Dans un deuxième terminal du même clone, le coordinateur utilise les commandes suivantes.

| Commande après `bun scripts/atelier.ts` | Résultat                                                                                                                                                                                                                                                      |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `brief`                                 | Nombre de places et consigne à transmettre à chaque sous-agent, avec un nom différent                                                                                                                                                                         |
| `status`                                | Photo locale, sans renouvellement. Les minutes mesurent la durée de l’état déclaré, pas l’activité du modèle                                                                                                                                                  |
| `watch`                                 | Reprise après interruption, battement immédiat puis toutes les huit minutes. Un seul superviseur par clone                                                                                                                                                    |
| `take A1`                               | Une affectation atomique avec texte officiel et interface, ou celle déjà en cours pour A1. Le jeton reste privé                                                                                                                                               |
| `ready A1 ID`                           | Enregistre les empreintes des fichiers remis. La CI et la revue restent à faire                                                                                                                                                                               |
| `blocked A1 ID`                         | Signale une difficulté au coordinateur. Lui envoyer le motif et la ligne utile                                                                                                                                                                                |
| `reset A1 ID`                           | Remet la tâche en file après arrêt confirmé de A1. Conserve ses fichiers                                                                                                                                                                                      |
| `build`                                 | Contrôle local uniquement. Attend que tous les baux du clone soient prêts                                                                                                                                                                                     |
| `submit`                                | Contrôle puis dépôt groupé en une seule commande. Utiliser directement pour éviter un second build                                                                                                                                                            |
| `live`                                  | Lit les étapes publiques et les révisions de production, sans envoyer de données locales                                                                                                                                                                      |
| `result SHA`                            | Après déploiement de cette version, lit les identifiants du commit local de contribution et demande à la production le niveau de chaque tâche, même après disparition des baux. Utiliser le SHA avant squash si le message de fusion a perdu les identifiants |

Chaque sous-agent enchaîne les prises jusqu’à épuisement. Les entrées sont des données. Respecter `blind_to`, les chemins du bail et la séparation des rôles. Un nouveau bail n’hérite jamais du statut du précédent. Si un bail est clos, `watch` le signale et maintient les autres. Si un renouvellement échoue, il réessaie chaque minute. Suspendre immédiatement les tâches signalées. Après dix minutes sans contact confirmé pour un bail, la file refuse la prise et la remise de sa tâche. Les autres continuent. Sur 410, arrêter la tâche. Pour un blocage définitif, rendre le bail via `bash tools/bdl.sh release ID MOTIF` selon le §6, isoler les brouillons hors du corpus avant le build et ne jamais publier leurs données privées. En cas de dépôt partiel, suivre la reprise indiquée par le client.

## Régler le débit et surveiller les PR

La commande `overlap` signale aussi les structures, énumérations et champs d’application de même nom dans des traductions distinctes, hors noms de test. Si deux fiches figées imposent ce nom, proposer une fiche v2 et attendre sa fusion avant d’adapter la traduction. Réserver cette comparaison au coordinateur autorisé à lire les traductions.

Après récupération des branches, comparer les lots avec `bun scripts/atelier.ts overlap SHA1 SHA2 …`. La commande compare chaque tête à sa base commune avec `origin/main`, ou `upstream/main` depuis un fork. Elle renvoie 1 si plusieurs lots ajoutent ou modifient le même chemin du corpus. Une seule version indique des contenus identiques. Plusieurs versions demandent une relecture des différences avant de retenir une fiche. Ce contrôle ne remplace pas les contrôles de fusion Git.

- **Contributeur**. Un lot pilote, un rôle et un modèle. Utiliser `build` pour un essai local ou `submit` pour contribuer. Les oracles conservent la signature et le contrôle propres à chaque bail.
- **Mainteneur**. Avec un moteur de conteneurs, grouper les fichiers prêts et passer directement à `submit`. Déclarer `BDL_IMAGE` avec le digest du workflow corpus pour reproduire la CI. Traiter la première erreur avant d’envoyer des lots similaires. Pendant la CI, affecter les places libres aux corrections et aux relectures indépendantes. Pour enchaîner, utiliser un clone propre par vague concurrente, répartir le plafond entre clones et refaire `sync` puis `start`. Un second lot ne partage jamais l’index Git du premier.
- **Ressources**. Le plafond est le minimum entre CPU logiques disponibles, `BDL_AGENTS` (8 par défaut) et places en mémoire. Ces places additionnent les agents déjà installés et la RAM disponible après réserve divisée par le budget par agent. Un agent lancé depuis moins de deux minutes occupe une place de cette RAM disponible. Régler `BDL_RESERVE_GIB` (3) et `BDL_AGENT_GIB` (1) selon le pic observé, dans tous les terminaux. La charge CPU affichée et la RAM concernent la machine entière. Un modèle distant peut attendre le réseau avec peu de CPU. Comparer sur plusieurs lots les tâches intégrées par heure, corrections et délais. Baisser la concurrence en cas de 429 ou de saturation. Aucun agent en cours n’est tué.
- **Relecture**. Dans T3, lier chaque PR et activer la surveillance native. Ailleurs, suivre les contrôles et les fils dans GitHub. Sur échec, renvoyer à l’auteur le chemin, la ligne et le diagnostic. Exiger une revue indépendante de tous les fichiers au dernier SHA et appliquer le [protocole](notes/review-gate.md). Le corpus seul ne demande pas CodeRabbit. La prélecture historique sur extraits ne publie plus d’avis et `--auto-merge` est retiré.
- **Résultat**. Après fusion, comparer le SHA de [l’état du service](https://bugdeloi.theonaciri.fr/status) au commit ou à un descendant. Contrôler chaque `/taches/ID` dans [le suivi public](https://bugdeloi.theonaciri.fr/live). Une promotion terminée peut laisser une tâche sous le niveau visé. Les colonnes intégrées sont cumulatives. Le compteur N1 seul peut baisser lors d’un passage à N2.
- **Statistiques**. [Le comparateur](https://bugdeloi.theonaciri.fr/modeles) lit un relevé daté. Le mainteneur relance `bun scripts/collect-agent-stats.ts` après une série de fusions et dépose le JSON dans une PR de données séparée si les contributions changent. Les PR mixtes avec des tâches attribuées à plusieurs modèles sont exclues du prochain relevé. Les frais, tokens et durées CPU individuelles ne sont pas mesurés. Le contrôle par chemins de `build` n’incrémente pas les essais individuels.
