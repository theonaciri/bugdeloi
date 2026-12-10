# Service local `bugdeloi-sandbox`

## Pourquoi un service dédié

Le service web `bugdeloi-web.service` est durci sous systemd (`NoNewPrivileges=true`,
`ProtectHome=read-only`, `MemoryMax=768M`). Ce durcissement interdit à `bugdeloi-web` de lancer
Podman rootless directement (qui a besoin des espaces de noms utilisateur et de l'écriture dans le
stockage conteneur de l'utilisateur `ubuntu`).

Pour exécuter Catala en direct (notamment pour l'éditeur de loi `/editeur`) **sans affaiblir le
durcissement de `bugdeloi-web`**, `bugdeloi-sandbox` isole l'exécution Podman dans une unité
systemd **utilisateur** dédiée, joignable uniquement sur la boucle locale.

## Choix de sécurité

1. **Boucle locale stricte.** Le serveur écoute par défaut sur `127.0.0.1:19071` (configurable par
   `BUGDELOI_SANDBOX_HOST` et `BUGDELOI_SANDBOX_PORT`). Au démarrage, toute adresse hors boucle
   locale (`127.0.0.1`, `::1`, `localhost`) est refusée : impossible d'exposer le service sur
   `0.0.0.0` ou sur une interface publique.
2. **Validation de schéma et bornes de charge.**
   - Corps HTTP brut limité à **512 Kio** (rejet `413` avant parsing) et décodé en UTF-8 strict
     (`fatal: true`).
   - Au plus **10 fichiers** et **384 Kio** cumulés par requête.
   - Chemins relatifs stricts : refus de `..`, des chemins absolus, des antislashs, des segments
     commençant par `-`, et des extensions autres que `.catala_fr`, `.catala_en`, `.catala_pl`
     (pas de `clerk.toml` fourni par le client).
   - `entryFile` doit être présent dans `files`.
3. **Liste blanche Catala (`AGENTS.md` §8).**
   - Encodage UTF-8 strict (aucun caractère isolé UTF-16, aucun caractère de contrôle).
   - Refus de `catala-test-cli` et de tout bloc de code autre que ` ```catala ` et
     ` ```catala-metadata `.
   - Refus du mot-clé `externe` / `external` (code hôte arbitraire), dans le code comme dans les
     directives `>`.
   - Refus de tout attribut `#[…]` autre que `#[test]`.
   - Refus des directives `> Inclusion:` / `> Include:` qui pointent hors des fichiers fournis.
4. **Isolation du conteneur (`@bugdeloi/runner`).**
   - Image Catala 1.3.2 vérifiée par digest (`infra/catala/image.lock.json`), `--pull=never`.
   - `--network=none`, `--read-only`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`,
     `--user=65534:65534`, `--pids-limit=128`.
   - Ressources fixes, non surchargeables par le client : **512 Mio** de RAM, **1 CPU**, durée
     plafonnée à **10 000 ms**.
5. **Concurrence bornée et absence de persistance.**
   - Au plus **2 exécutions simultanées** (sémaphore) ; au-delà, rejet immédiat `429 Too Many
     Requests` avec en-tête `Retry-After: 2`.
   - Chaque exécution écrit les fichiers dans un dossier temporaire neuf (`mkdtemp`) monté en
     lecture seule (`/work`), supprimé systématiquement dans un bloc `finally`.

## Protocole HTTP JSON

### `GET /health`

```json
{ "ok": true, "catala": "1.3.2", "podman": true }
```

### `POST /run`

Requête :

```json
{
  "files": { "essai.catala_fr": "…" },
  "entryFile": "essai.catala_fr",
  "timeoutMs": 10000,
  "mode": "test",
  "scenarioScope": null
}
```

Le champ optionnel `mode` vaut `'test'` par défaut (`clerk test --color=never`) ou `'editor'`
(`clerk test --json --color=never --backend=interpret`, marqueur `@@BDL-RUN@@`, puis `clerk run -s`
lorsque `scenarioScope` est un identifiant Catala valide). Le serveur conserve des commandes fixes :
le client ne choisit jamais d'options shell arbitraires.

Réponse (`200 OK`) :

```json
{
  "exitCode": 0,
  "stdout": "…",
  "stderr": "",
  "durationMs": 420,
  "timedOut": false
}
```

Codes d'erreur : `400` (schéma, chemin, UTF-8 ou liste blanche §8), `413` (corps > 512 Kio),
`429` (concurrence saturée), `503` (Podman ou image Catala indisponible), `500` (échec interne).

### Client TypeScript (`@bugdeloi/runner/client`)

```ts
import { runViaSandboxService, checkSandboxServiceHealth, SandboxServiceError } from '@bugdeloi/runner/client'

const result = await runViaSandboxService('http://127.0.0.1:19071', {
  files: { 'article_197.catala_fr': source },
  entryFile: 'article_197.catala_fr',
  timeoutMs: 10_000,
})
```

En cas d'indisponibilité, saturation, annulation (`AbortSignal`) ou délai réseau dépassé, le client
lève `SandboxServiceError` avec un `code` typé (`'unavailable' | 'timeout' | 'aborted' | 'busy' | 'invalid' | 'failed'`).
Le client refuse toute URL hors boucle locale (`127.0.0.1`, `::1`, `localhost`) ou portant des identifiants.

### Branchement de `/editeur`

Dans `apps/web/src/lib/server/editor-sandbox.ts`, `createEditorDeps()` lit `BUGDELOI_SANDBOX_URL` :

- **Production** (`infra/systemd/bugdeloi-web.service`) : `BUGDELOI_SANDBOX_URL=http://127.0.0.1:19071`.
  `sandboxServiceRunner` délègue `available()` (`GET /health`, exige `ok === true && podman === true`)
  et l'exécution (`POST /run` en mode `'editor'`) à `bugdeloi-sandbox` sans jamais appeler Podman dans
  `bugdeloi-web`.
- **Développement local** (`BUGDELOI_SANDBOX_URL` absent ou vide) : le runner Podman local
  (`podmanRunner`) reste utilisé directement.

## Installation et exploitation (systemd utilisateur)

À exécuter en tant qu'utilisateur `ubuntu` sur l'hôte :

```bash
install -D -m 0644 infra/systemd/bugdeloi-sandbox.service ~/.config/systemd/user/bugdeloi-sandbox.service
systemctl --user daemon-reload
systemctl --user enable --now bugdeloi-sandbox.service
```

Lors des déploiements et retours arrière suivants, `scripts/deploy.sh` met à jour et redémarre
automatiquement `bugdeloi-sandbox.service` lorsque la version cible fournit l'unité (et l'arrête
lors d'un retour arrière vers une version antérieure sans sandbox), puis vérifie la santé de la
version active avant d'élaguer les anciennes révisions.

Pour que l'unité utilisateur reste active sans session SSH ouverte, vérifier que le _linger_ est
activé pour `ubuntu` :

```bash
loginctl enable-linger ubuntu
```

Vérification et suivi :

```bash
systemctl --user status bugdeloi-sandbox.service
journalctl --user -u bugdeloi-sandbox.service -n 50 --no-pager
curl -fsS http://127.0.0.1:19071/health
```

Une réponse HTTP `200` ne suffit pas pour valider la sandbox : le champ JSON `"podman"` doit valoir
`true` (`{"ok":true,"catala":"1.3.2","podman":true}`), sinon toute requête `POST /run` échoue avec
`503`. Si `"podman"` vaut `false`, se reporter à [`docs/notes/catala.md`](./catala.md) pour vérifier
la présence, le digest et l'architecture de l'image verrouillée dans le stockage Podman d'`ubuntu`.
