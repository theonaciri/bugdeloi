# Éditeur de loi en ligne (`/editeur`)

Page qui permet de modifier une traduction Catala du corpus (taux, seuil, règle, exception, test) et de
comparer la version officielle et la version modifiée : tests `#[test]` de l'article, cas d'oracle
indépendants (`corpus/oracles/**`) et un scénario chiffré. Rien n'est enregistré ; un écart obtenu ici
n'est ni un niveau de preuve ni un constat publié.

Famille Anthropic, modèle déclaré `claude-opus-5-5` (09/12/2026).

## Architecture

| Élément          | Fichier                                                       | Rôle                                                                                                                                                                                                               |
| ---------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Page             | `apps/web/src/routes/editeur/+page.server.ts`, `+page.svelte` | Liste des fichiers, texte cité, éditeur, scénario, résultats. Page sans base de données, cachable (`CACHE.data`).                                                                                                  |
| API              | `apps/web/src/routes/editeur/api/+server.ts`                  | `POST` JSON `{ file, code, scenario }` → `202 Accepted` `{ ok: true, status: 'pending', jobId }`, puis `GET ?job=<jobId>`. Quota par IP, sémaphore, file en mémoire bornée (TTL 5 min), `Cache-Control: no-store`. |
| Logique serveur  | `apps/web/src/lib/server/editor-sandbox.ts`                   | Corpus, liste blanche, scénario typé, oracles, exécution et lecture des sorties de Clerk.                                                                                                                          |
| Logique partagée | `apps/web/src/lib/editor-presets.ts`                          | Préréglages, modifications rapides, écart textuel, classement des messages Catala, comparaison avant / après.                                                                                                      |

Déroulé d'un essai :

1. Le fichier demandé doit figurer dans la liste des traductions (`corpus/{cgi,css,cch}/**/*.catala_fr`
   contenant un bloc ` ```catala `). Aucun autre chemin n'est lu.
2. La liste blanche (AGENTS.md §8) s'applique avant toute exécution (voir plus bas).
3. Le scénario est construit à partir de l'interface **officielle** : chaque valeur saisie est validée
   selon le type déclaré (`argent`, `entier`, `décimal`, `booléen`, `date`, énumération sans contenu,
   `optionnel de …`, `condition`) puis convertie en littéral Catala. Aucun texte libre n'est recopié.
   Les valeurs initiales viennent du préréglage, sinon du premier test qui appelle ce champ d'application.
4. Les cas d'oracle indépendants (`author.role = oracle`) dont l'interface est déclarée dans le fichier et
   dont une `legal_units` vise un LEGIARTI du fichier sont générés par `generateOracleCatalaFile`
   (`@bugdeloi/core/oracles`) et ajoutés en fin de fichier, avec le champ d'application du scénario.
5. Un seul conteneur exécute `clerk test --json` puis, si un scénario est demandé, `clerk run -s` sur ce
   fichier. Le script shell est constant ; le nom de fichier et le champ d'application passent en
   arguments positionnels.
6. La version officielle est exécutée une fois puis gardée en mémoire (64 entrées, clé : empreinte du
   fichier, des oracles et du scénario). La version modifiée est exécutée à chaque essai, sauf si elle est
   identique.
7. Si l'appendice (oracles, scénario) ne compile plus avec la version modifiée, par exemple après le
   renommage d'une entrée, l'essai recommence sans appendice **dans la limite du budget de deux exécutions
   par requête**. À cache froid (version officielle non encore en mémoire : 1 exécution officielle + 1
   exécution modifiée), aucune troisième exécution n'est lancée ; un second clic réutilise le résultat
   officiel en cache et dispose alors du budget nécessaire pour la reprise sans appendice.

Diagnostics distingués à partir du JSON de `clerk test` (Catala 1.3.2) : erreur de syntaxe, erreur de
typage, **CONFLIT** (« conflict between multiple valid consequences »), **VIDE** (« no applicable rule
to define »), assertion non satisfaite (valeur calculée et valeur attendue), autre erreur. Chaque test
est classé : cassé, nouveau, réparé, retiré, échec inchangé, inchangé. Les numéros de ligne renvoient au
fichier soumis et sélectionnent la ligne dans l'éditeur.

En production (`BUGDELOI_SANDBOX_URL=http://127.0.0.1:19071`, défini dans
`infra/systemd/bugdeloi-web.service`), `apps/web/src/lib/server/editor-sandbox.ts` utilise
`sandboxServiceRunner` via `@bugdeloi/runner/client` pour déléguer `GET /health` et `POST /run`
(mode `'editor'`) au service utilisateur local `bugdeloi-sandbox`, sans appel Podman dans
`bugdeloi-web` (voir [`docs/notes/sandbox-service.md`](./sandbox-service.md)). En développement local,
lorsque `BUGDELOI_SANDBOX_URL` n'est pas défini, `podmanRunner` résout directement
`infra/catala/image.lock.json` depuis la racine du dépôt et lance Podman rootless de manière
strictement asynchrone (`spawn`, jamais `spawnSync`).

## Limites de sécurité

| Limite               | Valeur                                                                                                                                                                                                        | Où                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Sandbox              | Podman rootless, `--network=none`, `--read-only`, `--cap-drop=ALL`, `no-new-privileges`, utilisateur 65534, 128 processus, image épinglée par digest                                                          | `podmanRunner`, `apps/web/src/lib/server/editor-sandbox.ts` |
| Délai par exécution  | 10 s (conteneur tué par `podman rm --force` attendu 3 s au plus avant libération du créneau ; `504` si confirmé, `500` explicite sinon)                                                                       | `EDITOR_LIMITS.timeoutMs`, `cleanupTimeoutMs`               |
| Exécution asynchrone | `POST` valide la requête, la liste blanche §8 et `runner.available()`, met l'essai en file en mémoire (TTL 5 min, 128 entrées max) et répond `202` ; suivi par `GET ?job=<jobId>` (`Cache-Control: no-store`) | `api/+server.ts`, `createEditorJobQueue`                    |
| Budget par essai     | Au plus 2 exécutions sandbox par essai (20 s au plus, reprise sans annexe comprise) ; sonde Podman asynchrone bornée à 2,5 s                                                                                  | `EDITOR_LIMITS.maxRunsPerRequest`                           |
| Mémoire, CPU         | 512 Mio, 1 CPU                                                                                                                                                                                                | `EDITOR_LIMITS`                                             |
| Taille du fichier    | 64 Kio, ou taille officielle + 16 Kio pour les plus gros articles, plafond 256 Kio                                                                                                                            | `maxSourceBytes`                                            |
| Corps de requête     | 2 × plafond + 16 Kio, validé par schéma avant acquisition d'un créneau                                                                                                                                        | `api/+server.ts`                                            |
| Concurrence          | 2 essais simultanés sur l'hôte, sinon `503` et `Retry-After: 5`                                                                                                                                               | `createSemaphore`                                           |
| Débit                | 6 essais par IP et par minute (IP de `CF-Connecting-IP` en production), sinon `429`                                                                                                                           | `createEditorRateLimiter`                                   |
| Stockage             | aucun : dossier parent privé `0700` contenant le sous-dossier monté `0755`, supprimé dans un `finally`, rien en base ni dans les journaux                                                                     | `executeOnce`                                               |

Liste blanche appliquée avant exécution (`checkEditorSource`) :

- texte UTF-16 bien formé (pas de demi-paire isolée), sans caractère de contrôle autre que tabulation et
  fin de ligne ;
- aucune directive (`> Inclusion`, `> Usage de`, `> Module`…) qui ne figure pas à l'identique dans le
  fichier officiel, hors ou dans un bloc de code : seul `> Module Noyau_ir` est donc admis, pour le noyau ;
- seuls les blocs ` ```catala ` et ` ```catala-metadata ` ; un bloc ` ```catala-test-cli ` lancerait
  Catala avec des options arbitraires ;
- aucun mot-clé `externe` / `external` dans le code (hors commentaires) ;
- aucun attribut autre que `#[test]`.

## Temps mesurés (hôte aarch64, 09/12/2026)

| Cas                                                      | Exécution dans la sandbox                        |
| -------------------------------------------------------- | ------------------------------------------------ |
| Noyau IR (23 tests, 16 cas d'oracle OpenFisca, scénario) | 2,7 à 3,5 s                                      |
| CGI 278 (1 test, 2 cas d'oracle BOFiP, scénario)         | 1,8 à 1,9 s                                      |
| CSS D231-8 (10 tests, scénario)                          | 1,8 à 1,9 s                                      |
| CGI 1131, plus gros fichier du corpus (204 Kio)          | 2,3 s                                            |
| Requête complète, version officielle absente du cache    | 6,4 à 8,5 s (deux exécutions et la sonde Podman) |
| Requête complète, version officielle en cache            | 3,6 à 4,3 s                                      |
| Liste blanche (refus avant exécution)                    | < 5 ms                                           |

Les sept modifications rapides donnent les effets annoncés : seuil de recouvrement porté à 100 €
(2 tests cassés, scénario de 66 € à 0 €), tranche à 49 % (aucun test cassé, cotisation du scénario à
400 000 € modifiée), exception pour la Guyane et Mayotte (scénario de 99 € à 0 €), chevauchement des règles
de la décote (CONFLIT), cas sans règle (VIDE), taux de TVA à 21 % (1 test et 2 cas d'oracle BOFiP
cassés), âge minimal à 16 ans (1 test cassé, scénario de « Inéligible » à « Éligible »).

## Points ouverts (décision de l'orchestrateur)

- **Production.** Le service `bugdeloi-web` conserve son durcissement (`NoNewPrivileges=true`,
  `ProtectHome=read-only`, `PrivateTmp=true`, `MemoryMax=768M`) et délègue l'exécution Catala au
  service utilisateur local `bugdeloi-sandbox` sur `http://127.0.0.1:19071` (`BUGDELOI_SANDBOX_URL`).
  Si le service local est arrêté ou si Podman y est indisponible, l'API répond `503 unavailable`
  sans rien exécuter et la page reste servie.
- **AGENTS.md §9.3.** Aucune exécution sandbox ne tourne dans la requête HTTP : `POST /editeur/api`
  valide la requête, la liste blanche §8, le quota, le sémaphore et `runner.available()`, puis met
  l'essai en file en mémoire (`202 Accepted` + `jobId` opaque, TTL 5 min, file bornée) et libère le
  créneau uniquement après la fin de l'exécution et du nettoyage `podman rm`. La page suit l'avancement
  par `GET /editeur/api?job=<jobId>` (~300 ms, annulé dès que l'utilisateur édite ou quitte la page).
  Une file pg-boss avec SSE reste possible si la charge l'exige.
- Les pages publiques sont cachées à l'edge ; seuls `POST` et `GET /editeur/api` touchent l'origine.
- `scripts/smoke-web.ts`, l'accueil, `/perspectives` et `docs/STATUS.md` ne mentionnent pas encore
  `/editeur` (mis à jour après fusion).

## Tests

- `apps/web/src/lib/editor-presets.test.ts` : chaque modification rapide s'applique entièrement sur le
  fichier actuel du corpus, comparaison avant / après, lecture des messages et de la sortie de `clerk run`.
- `apps/web/src/lib/server/editor-sandbox.test.ts` : liste blanche, chemins refusés, scénario et
  littéraux, oracles, lecture du JSON de Clerk, quota, sémaphore, runner simulé (limites transmises,
  dossier supprimé, cache, délai dépassé, sandbox absente) et un essai réel, ignoré sans Podman.
