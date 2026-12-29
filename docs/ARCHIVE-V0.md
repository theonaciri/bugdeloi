# Archive BugDeLoi v0

**Gel du 29/12/2026.** Le point de référence est le commit
[`a0080cc794a08d01fa5e20aeba29e8cdeef8fd5c`](https://github.com/theonaciri/bugdeloi/tree/a0080cc794a08d01fa5e20aeba29e8cdeef8fd5c),
base de `v2/reconstruction`. L’historique Git conserve le corpus, les moteurs,
les certificats et les expériences. Le gel est acté dans cette documentation.
Les fichiers restent présents dans le dépôt pendant la transition.

## Inventaire au point de gel

| Élément                         | Décompte et périmètre                                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Historique Git                  | 1 869 commits accessibles depuis le point de référence.                                                                                                      |
| Fiches N1                       | 15 358 fichiers Markdown suivis sous `corpus/analyses/`, toutes versions comprises.                                                                          |
| Traductions N2                  | 3 816 fichiers `.catala_fr` suivis sous `corpus/`. Le compte est par fichier.                                                                                |
| Certificats de `packages/noyau` | Le dossier de reprise en recense 139. Le snapshot contient 138 fichiers `certificat.json`, comme l’indique son [bilan versionné](../certificats/bilan.json). |
| Prototypes                      | [`packages/compilateur`](../packages/compilateur/README.md) et `packages/noyau/norme`.                                                                       |

Les repères N1 et N2 décrivent le classement historique des artefacts. Retrouver
leurs critères, ainsi que ceux des niveaux N3, N4 et des certificats, dans les
[définitions v0](agents/preuves.md) et l’[ancienne charte](https://github.com/theonaciri/bugdeloi/blob/a0080cc794a08d01fa5e20aeba29e8cdeef8fd5c/AGENTS.md).

## Audits et raisons du gel

- [#1680](https://github.com/theonaciri/bugdeloi/pull/1680) a tiré 100 traductions.
  Le [rapport](../replications/audit-traductions/README.md) relève dans le tirage cinq
  fichiers dont le code s’écarte du texte cité, ainsi que des limites de datation.
- [#1707](https://github.com/theonaciri/bugdeloi/pull/1707) a tiré 200 autres
  traductions. Le [rapport final](../replications/audit-traductions-2/README.md)
  compte 19 défauts, 15 abstentions et 166 cas sans défaut relevé. Les 975 essais
  d’origine ont réussi. Ces comptes portent sur les échantillons audités.

La production horizontale couvrait une population de 37 860 articles sur huit
codes. Les audits ont montré le coût de la reprise sémantique malgré la
compilation et les essais. Le travail de formalisation se concentre désormais
sur les modules socio-fiscaux et leurs comparaisons indépendantes.

- [`packages/noyau`](../packages/noyau/README.md) conserve le fragment de règles
  reconnu par sa grammaire et le rejeu de ses certificats. Sa couverture reste
  celle du fragment accepté.
- `packages/compilateur` conserve le prototype de compilation isolée et ses lots
  expérimentaux. L’admission d’une règle décrit le résultat de ses contrôles
  d’entrée et d’exécution, dans le périmètre du prototype.
- `packages/noyau/norme` conserve un prototype de représentation typée de normes
  et son interpréteur. La chaîne socio-fiscale emploie Catala comme représentation
  exécutable commune.

Les programmes et artefacts v0 restent consultables et rejouables. Les badges
2.0 s’appliquent après les contrôles de la nouvelle chaîne sur un périmètre défini.

## Rejouer depuis Git

Depuis un clone qui contient le commit de référence, crée un worktree détaché.

```bash
git worktree add --detach ../bugdeloi-archive-v0 a0080cc794a08d01fa5e20aeba29e8cdeef8fd5c
cd ../bugdeloi-archive-v0
bun install --frozen-lockfile
bun scripts/noyau.ts verifier
bun test packages/noyau/norme
```

Le rejeu du noyau recalcule les certificats à partir des textes embarqués,
sans base ni réseau. [Mode d’emploi du noyau](NOYAU.md)

Pour les lots du compilateur, utilise le commit et la version du prototype
prescrits par le lot. La procédure de la version 21 donne le worktree et la
commande `verifier`. [Protocole du compilateur](COMPILATEUR.md)

Pour refaire les tirages et les comparaisons d’audit, suis les commandes des
rapports ci-dessus. Ils épinglent les populations, les archives LEGI ou leurs
empreintes et, pour les essais exécutés, Catala 1.3.2. Les données LEGI requises
pour les comparaisons se reconstituent selon les instructions du premier audit.
