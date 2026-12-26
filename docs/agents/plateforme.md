# Agents bâtisseurs (§9)

> Détail d’[AGENTS.md](../../AGENTS.md), qui fait foi pour les règles du §1. Les numéros de section sont les mêmes.

## 9. Agents bâtisseurs (plateforme)

### 9.1 Stack (versions épinglées au 25/11/2026)

TypeScript **7.0** strict · **Bun 1.4** (runtime, paquets, tests) · **SvelteKit 3.4 + Svelte 5.59** (runes :
`$state`, `$derived`, `$effect`, `$props` ; **pas** la syntaxe Svelte 4 `export let` / `$:`) · Vite 8 ·
Tailwind CSS 4.3 · **PostgreSQL 18** + **Drizzle 0.45** (driver `postgres` 4.x) · **pg-boss 12** ·
d3-hierarchy, Sigma.js 4 + graphology, Observable Plot · **Biome 2.6** (lint + format) · Podman rootless
pour la sandbox · GitHub Actions pour la vérification de référence.

### 9.2 Organisation

```
apps/web        SvelteKit : pages SSR, /api/*, SSE (/api/stream), /desk/*, /taches, /live ✔
apps/worker     pg-boss : ingestion LEGI/BOFiP, pré-check sandbox, oracles, agrégats  (prévu)
packages/core   échelle de preuve, types de findings, normalisation/empreinte LEGI   ✔
packages/db     schéma Drizzle (contrat partagé), client, migrations               ✔
packages/ingest stock + incréments LEGI → Postgres (reprise et date de projection par code) ✔
packages/runner exécution Catala sandboxée (Podman rootless, image par digest)      ✔
packages/cli    bdl (setup, next, check, submit ; replay prévu)                    ✔
infra/          image Catala (infra/catala, verrou image.lock.json), systemd       ✔
replications/   rejeux de référence : c0.1 (bun replications/c0.1/run.ts)          ✔
docs/           PLAN.md, STATUS.md (avancement vivant), décisions                   ✔
```

Service : un process web sur **`127.0.0.1:19069`** (jamais `0.0.0.0`), exposé par Cloudflare Tunnel
(tunnel géré à distance, route `bugdeloi.theonaciri.fr` déjà configurée).

### 9.2 bis Commandes et environnement

```bash
bun install                 # dépendances de tout le monorepo
bun run verify              # typecheck + lint + tests : OBLIGATOIRE avant chaque commit ; une seule à la fois par machine
bun run check               # typecheck de tous les paquets (tsc 7)
bun run lint                # Biome (bun run format pour corriger)
bun test                    # tests
bun run db:generate         # après modification de packages/db/src/schema.ts
bun run db:migrate          # applique les migrations
bun run --filter @bugdeloi/web dev      # site en dev sur 127.0.0.1:19070
bun run --filter @bugdeloi/web seed:dev # données FICTIVES, base bugdeloi_webdev uniquement
bun packages/ingest/src/cli.ts legi --incremental   # applique les nouveaux lots DILA
bun packages/sweep/src/cli.ts run          # balayage mécanique C0.2 (candidats non qualifiés)
bun packages/sweep/src/cli.ts dossier --status reproduced [--type …]   # dossier pour un humain (non versionné)
bun packages/sweep/src/cli.ts qualify qualifications/verdicts/<date>-<handle>.yaml [--dry-run]
bun packages/sweep/src/cli.ts publish <id…>   # consigne une mise en avant dès reproduced
scripts/deploy.sh [ref]     # mise en production (127.0.0.1:19069), retour arrière automatique
```

- **Base** : `bugdeloi` (et `bugdeloi_test` pour les tests) sur le cluster Postgres 18 `main` (port 5432),
  connexion par **socket Unix en authentification peer** (rôle `ubuntu`) : aucun mot de passe.
  URL par défaut : `postgres://ubuntu@localhost:5432/bugdeloi?host=/var/run/postgresql`
  (surchargable par `DATABASE_URL`). Extensions : `ltree`, `pg_trgm`, `unaccent`.
- **« En vigueur »** : une seule règle, `isInForce` (`@bugdeloi/core/legi`) et son équivalent SQL
  `articleInForce()` (`@bugdeloi/db/predicates`). Ne jamais filtrer sur `etat = 'VIGUEUR'` seul.
- **Schéma** : `packages/db/src/schema.ts` est le contrat entre ingestion, worker et web. On ne le
  modifie que par migration générée (`db:generate`), jamais à la main en SQL.
- **Hôte** : aarch64, 4 cœurs, ~14 Go RAM libres partagés avec d'autres services. Pas de build qui
  monopolise toute la machine sans `nice`.

### 9.3 Règles de code

- Pas de nouvelle dépendance sans justification dans la PR (taille, maintenance, licence compatible AGPL).
- Toute entrée externe (HTTP, XML DILA, YAML d'oracle, webhook) est validée par un schéma.
- SQL via Drizzle ; migrations versionnées ; jamais de SQL construit par concaténation.
- Baux et files : `SELECT … FOR UPDATE SKIP LOCKED` / pg-boss ; aucune tâche longue dans une requête HTTP.
- Le journal `event` est **append-only** ; on ne supprime ni ne réécrit l'historique public.
- Chaque nombre affiché au public est calculé par une requête documentée et accompagné d'un lien vers
  sa méthode. Aucun chiffre en dur dans l'UI.
- Temps réel : SSE coalescé (≤ 1 message/s par flux), battement toutes les 15 s, repli en polling.
- Les pages publiques doivent être cachables à l'edge (`Cache-Control` explicite) ; seuls `/desk/*`,
  `/api/stream` et les actions authentifiées touchent l'origine.

### 9.4 Sécurité

- **Aucune clé API utilisateur côté serveur, jamais.** Le BYOK navigateur (plus tard) garde la clé en
  mémoire ou `sessionStorage` et appelle le fournisseur directement.
- Sandbox Catala : `--network=none --read-only`, tmpfs, limites CPU / mémoire / PIDs / durée / taille.
- Webhooks GitHub : signature vérifiée ; GitHub App aux permissions minimales.
- CSP stricte, pas de script tiers hors liste (Cloudflare Web Analytics).
- Secrets uniquement dans l'environnement systemd (`EnvironmentFile`, droits 600), jamais dans Git.
- Données personnelles minimales : handles GitHub publics ; e-mails des donateurs chez le prestataire
  de paiement uniquement.

### 9.5 Interface et rédaction

Voir [les principes de conception et de rédaction](../DESIGN.md).

- Français d'abord, phrases courtes, sans jargon non défini ; chaque terme technique renvoie au glossaire.
- Accessibilité **RGAA / WCAG 2.2 AA** : contraste, clavier, alternatives textuelles des graphiques.
- Couleurs de niveaux de preuve **toujours doublées d'un texte ou d'un motif** (daltonisme).
- **Pas de DSFR, pas de Marianne, rien qui imite un site de l'État.** Bandeau permanent : « Site citoyen
  indépendant · pas un service officiel · pas un conseil juridique ».
- Les compteurs disent ce qu'ils comptent (« 14 articles au niveau N3 ou plus »), jamais « 14 articles prouvés ».

### 9.6 Définition de « fait »

Tests verts (`bun test`), typecheck vert, lint vert, migration testée sur une base vide, aucune
régression de performance sur les pages publiques, documentation mise à jour si le comportement visible
change, et pour toute page qui affiche des niveaux de preuve : relecture contre le §4 ([preuves.md](preuves.md)).

**Toute modification du front-end passe par Impeccable**, y compris les ressources statiques :

1. `bun run impeccable` (analyse des sources, incluse dans `bun run verify`) ;
2. `bun run impeccable:pages --build` construit une copie du site puis contrôle les pages publiques dans un
   navigateur (longueur des lignes, contrastes, cartes imbriquées, palette…). Zéro constat bloquant
   exigé. La CI lance cette commande avec `--fixtures` dans sa base de test à chaque PR, et son résultat fait foi.
   La lancer en local est facultatif ;
3. relecture de la rédaction contre le _craft floor_ d'Impeccable : pas de slogan (« X, la Y en Z »),
   pas de surtitre, titres qui disent ce que contient la section, verbes d'action sur les boutons.

Pour un contrôle local facultatif avec des données synthétiques, créez une base avec les extensions du §9.2 bis
et migrez-la avec un rôle autorisé à y créer des schémas :

```bash
export TEST_DATABASE_URL='postgres://ubuntu@localhost:5432/bugdeloi_impeccable_local?host=/var/run/postgresql'
DATABASE_URL="$TEST_DATABASE_URL" bun run db:migrate
bun run impeccable:pages --build --fixtures
```

Claude Code analyse les fichiers `.svelte`, `.css`, `.ts` et `.html` sous `apps/web/src` après une
édition ou une écriture directe. Aucun hook ne bloque la fin d'une session : la CI contrôle les pages
rendues avant la fusion (décision du mainteneur du 13/12/2026). Un constat ne s'ignore que par `impeccable hooks ignore-value`, avec sa raison.

### 9.7 Git

Une PR = un sujet. Messages de commit à l'impératif, en anglais ou en français, avec le pourquoi. Pas
de force-push sur `main`. Ne jamais committer de secrets, d'archives LEGI ni de données générées
volumineuses (elles se régénèrent).
