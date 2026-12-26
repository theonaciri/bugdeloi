#!/usr/bin/env bash
# Déploie une révision Git de BugDeLoi en production locale (127.0.0.1:19069).
#
#   scripts/deploy.sh [ref]        # ref par défaut : HEAD
#   scripts/deploy.sh --follow-main # récupère main sur GitHub et actualise la production
#
# Chaque révision est construite dans son propre dossier (releases/<sha>) à partir de `git archive`,
# indépendamment de la copie de travail. Le lien `current` bascule seulement si la construction
# réussit, puis le service est redémarré ; si le contrôle de santé échoue, retour à la révision
# précédente. On garde les 5 dernières révisions.
set -euo pipefail

# Vrai si rien ne presse : la révision en service a moins de 30 minutes et le reste n'est que du corpus ou de la documentation.
# Chaque fusion d'un train lançait un déploiement entier : 99 en 24 heures le 26/12/2026.
peut_attendre() {
  local repo="$1" service="$2" nouvelle="$3" age="$4" fichiers
  [[ "$age" -ge 0 && "$age" -lt "${BUGDELOI_REGROUPER:-1800}" ]] || return 1
  git -C "$repo" merge-base --is-ancestor "$service" "$nouvelle" 2>/dev/null || return 1
  fichiers="$(git -C "$repo" diff --name-only "$service" "$nouvelle")" || return 1
  [[ -n "$fichiers" ]] && ! grep -qvE '^(corpus|docs)/' <<< "$fichiers"
}
# Les tests chargent la fonction seule.
if [[ "${BASH_SOURCE[0]}" != "$0" ]]; then return 0; fi

REF="${1:-HEAD}"
ROOT="$(realpath -m -- "${BUGDELOI_HOME:-$HOME/.local/share/bugdeloi}")"
RELEASES="$ROOT/releases"
CURRENT="$ROOT/current"
HEALTHY="$ROOT/healthy-release"
PROMOTED="$ROOT/promoted-revision"
FAILED="$ROOT/failed-revision"
ROLLBACK="$ROOT/rollback-pending"
SERVICE="bugdeloi-web"
HEALTH_URL="http://127.0.0.1:19069/api/status.json"
SANDBOX_SERVICE="bugdeloi-sandbox"
SANDBOX_UNIT_FILE="infra/systemd/$SANDBOX_SERVICE.service"
SANDBOX_UNIT_DEST="$HOME/.config/systemd/user/$SANDBOX_SERVICE.service"
SANDBOX_HEALTH_URL="http://127.0.0.1:19071/health"
BUN="${BUN:-$HOME/.bun/bin/bun}"

log() { printf '\033[1m[deploy]\033[0m %s\n' "$*"; }

mkdir -p "$RELEASES"
# Verrou partagé avec scripts/nightly-sync.sh : aucune ingestion pendant une bascule ou une
# promotion du corpus. Le suivi automatique de main n'attend pas : il réessaie à la minute suivante.
exec 9>"$ROOT/deploy.lock"
if [[ "$REF" == "--follow-main" ]]; then
  flock -n 9 || exit 0
else
  flock 9
fi

running_web_dir() {
  local pid
  pid="$(systemctl show "$SERVICE" --property=MainPID --value)" || return 1
  [[ "$pid" =~ ^[1-9][0-9]*$ ]] || return 1
  readlink -e "/proc/$pid/cwd"
}

release_has_sandbox() {
  [[ -f "$1/$SANDBOX_UNIT_FILE" ]]
}

running_sandbox_dir() {
  local pid
  pid="$(systemctl --user show "$SANDBOX_SERVICE.service" --property=MainPID --value 2>/dev/null)" || return 1
  [[ "$pid" =~ ^[1-9][0-9]*$ ]] || return 1
  readlink -e "/proc/$pid/cwd"
}

healthy_sandbox() {
  if release_has_sandbox "$1"; then
    local body
    [[ "$(running_sandbox_dir 2>/dev/null)" == "$1" ]] || return 1
    body="$(curl -fsS --max-time 7 "$SANDBOX_HEALTH_URL" 2>/dev/null)" || return 1
    "$BUN" -e 'const d = JSON.parse(process.argv[1]); if (d?.ok !== true || d?.podman !== true) process.exit(1)' "$body" >/dev/null 2>&1
  else
    ! systemctl --user is-active --quiet "$SANDBOX_SERVICE.service" 2>/dev/null
  fi
}

healthy_release() {
  [[ "$(running_web_dir 2>/dev/null)" == "$1/apps/web" ]] &&
    curl -fsS --max-time 2 "$HEALTH_URL" >/dev/null 2>&1 &&
    healthy_sandbox "$1"
}

remember_healthy_release() {
  local release="${1##*/}"
  if [[ -f "$HEALTHY" && "$(<"$HEALTHY")" == "$release" ]]; then return; fi
  printf '%s\n' "$release" > "$HEALTHY.tmp" && mv -f "$HEALTHY.tmp" "$HEALTHY"
}

install_units() {
  local release="$1" unit
  log "installation des unités systemd de $(basename "$release")"
  for unit in "$SERVICE.service" bugdeloi-nightly.service bugdeloi-nightly.timer; do
    sudo install -m 0644 "$release/infra/systemd/$unit" "/etc/systemd/system/$unit" || return 1
  done
  sudo systemctl daemon-reload
}

select_release() {
  ln -sfn "$1" "$CURRENT.next" || return 1
  mv -Tf "$CURRENT.next" "$CURRENT"
}

sync_sandbox_unit() {
  local release="$1"
  if release_has_sandbox "$release"; then
    install -D -m 0644 "$release/$SANDBOX_UNIT_FILE" "$SANDBOX_UNIT_DEST" || return 1
    systemctl --user daemon-reload || return 1
    systemctl --user restart "$SANDBOX_SERVICE.service" || return 1
  elif [[ -f "$SANDBOX_UNIT_DEST" ]] || systemctl --user is-active --quiet "$SANDBOX_SERVICE.service" 2>/dev/null; then
    systemctl --user stop "$SANDBOX_SERVICE.service" || return 1
  fi
}

restart_healthy_release() {
  local release="$1" attempt
  sudo systemctl restart "$SERVICE" || return 1
  sync_sandbox_unit "$release" || return 1
  for ((attempt = 0; attempt < 20; attempt++)); do
    if healthy_release "$release"; then return 0; fi
    sleep 1
  done
  return 1
}

recover_automatic_rollback() {
  [[ -f "$ROLLBACK" ]] || return 0
  local failed_sha release previous
  read -r failed_sha release < "$ROLLBACK"
  if [[ ! "$failed_sha" =~ ^[0-9a-f]{40}$ || ! "$release" =~ ^[0-9a-f]{12}$ || ! -d "$RELEASES/$release" ]]; then
    log "Retour arrière en attente illisible : $ROLLBACK"
    return 1
  fi
  previous="$RELEASES/$release"
  if [[ "$(readlink -f "$CURRENT")" != "$previous" ]] || ! healthy_release "$previous"; then
    log "retour à $release"
    select_release "$previous" && restart_healthy_release "$previous" || return 1
  fi
  remember_healthy_release "$previous"
  printf '%s\n' "$failed_sha" > "$FAILED.tmp"
  mv -f "$FAILED.tmp" "$FAILED"
  rm -f -- "$ROLLBACK"
}

if [[ "$REF" == --follow-main ]]; then
  FOLLOW_MAIN=1
  REPO="$ROOT/upstream.git"
  if [[ ! -f "$REPO/HEAD" ]]; then
    git init --bare --quiet "$REPO"
  fi
  REF=refs/heads/main
  recover_automatic_rollback
  git -C "$REPO" fetch --quiet --no-tags https://github.com/theonaciri/bugdeloi.git "refs/heads/main:$REF"
else
  FOLLOW_MAIN=0
  REPO="$(git -C "$(dirname "$0")/.." rev-parse --show-toplevel)"
fi

SHA="$(git -C "$REPO" rev-parse --verify "$REF^{commit}")"
SHORT="${SHA:0:12}"
DEST="$RELEASES/$SHORT"
CURRENT_TARGET="$(readlink -f "$CURRENT" 2>/dev/null || true)"

# Signal de nightly-sync.sh : LEGI a pu modifier un texte cité, le corpus inchangé est à recontrôler.
LEGI_UPDATED="$HOME/.cache/bugdeloi/legi-updated"
if [[ -f "$LEGI_UPDATED" ]]; then rm -f -- "$PROMOTED" "$LEGI_UPDATED"; fi

# Le lien et le PID peuvent déjà désigner un démarrage interrompu avant le contrôle de santé.
PREVIOUS=
if [[ -f "$HEALTHY" ]]; then
  known_release="$(<"$HEALTHY")"
  if [[ "$known_release" =~ ^[0-9a-f]{12}$ && -d "$RELEASES/$known_release" ]]; then
    PREVIOUS="$RELEASES/$known_release"
  fi
else
  running_web="$(running_web_dir 2>/dev/null || true)"
  if [[ "$running_web" == "$RELEASES/"*/apps/web ]] && healthy_release "${running_web%/apps/web}"; then
    PREVIOUS="${running_web%/apps/web}"
    remember_healthy_release "$PREVIOUS"
  fi
fi

publish_corpus() {
  local prev_promoted=""
  if [[ -f "$PROMOTED" ]]; then
    prev_promoted="$(<"$PROMOTED")"
  fi
  if [[ "$prev_promoted" =~ ^[0-9a-f]{40}$ ]] &&
    git -C "$REPO" cat-file -e "$prev_promoted^{commit}" 2>/dev/null &&
    git -C "$REPO" diff --quiet "$prev_promoted" "$SHA" -- corpus/; then
    log "corpus inchangé depuis ${prev_promoted:0:12}, promotion ignorée"
    printf '%s\n' "$SHA" > "$PROMOTED.tmp"
    mv -f "$PROMOTED.tmp" "$PROMOTED"
    return 0
  fi
  log "promotion du corpus de $SHORT (--skip-clerk, vérifié en CI)"
  # Le marqueur disparaît pendant la promotion : une promotion échouée ou interrompue ne laisse
  # pas croire au comparateur nocturne que la base correspond encore à l'ancienne révision.
  # Absent, il fait aussi retenter la promotion au passage suivant de la minuterie.
  rm -f -- "$PROMOTED"
  (cd "$DEST" && nice -n 10 "$BUN" scripts/promote-corpus.ts --skip-clerk)
  printf '%s\n' "$SHA" > "$PROMOTED.tmp"
  mv -f "$PROMOTED.tmp" "$PROMOTED"
}

if [[ "$FOLLOW_MAIN" == 1 && "$CURRENT_TARGET" == "$DEST" ]] && healthy_release "$DEST"; then
  remember_healthy_release "$DEST"
  rm -f -- "$FAILED"
  if [[ ! -f "$PROMOTED" || "$(<"$PROMOTED")" != "$SHA" ]]; then
    publish_corpus
  fi
  exit 0
fi

if [[ "$FOLLOW_MAIN" == 1 && -f "$FAILED" && "$(<"$FAILED")" == "$SHA" ]]; then
  log "$SHORT a échoué à l’activation. Le prochain changement de main ou un déploiement manuel permettra un nouvel essai."
  exit 0
fi

# Un corpus à recontrôler (LEGI modifiée, promotion interrompue) n'attend pas.
if [[ "$FOLLOW_MAIN" == 1 && -f "$PROMOTED" && -f "$HEALTHY" && -f "$CURRENT_TARGET/REVISION" ]] &&
  peut_attendre "$REPO" "$(<"$CURRENT_TARGET/REVISION")" "$SHA" "$(($(date +%s) - $(stat -c %Y "$HEALTHY")))" &&
  healthy_release "$CURRENT_TARGET"; then
  exit 0
fi

if [[ "$REF" == "HEAD" && -n "$(git -C "$REPO" status --porcelain)" ]]; then
  log "attention : la copie de travail a des modifications non commitées ; elles ne seront PAS déployées."
fi

if [[ ! -d "$DEST" ]]; then
  log "extraction de $SHORT dans $DEST"
  TMP="$(mktemp -d "$RELEASES/.tmp-$SHORT-XXXX")"
  trap 'rm -rf -- "$TMP"' EXIT
  git -C "$REPO" archive "$SHA" | tar -x -C "$TMP"
  printf '%s\n' "$SHA" > "$TMP/REVISION"
  (
    cd "$TMP"
    log "installation des dépendances"
    nice -n 10 "$BUN" install --frozen-lockfile
    log "migrations de la base"
    "$BUN" run db:migrate
    # Le service en lecture seule ne peut pas remplir lui-même le cache de Z3.
    nice -n 10 "$BUN" -e 'import { installerSolveur } from "./packages/noyau/src/solveur.ts"; await installerSolveur()'
    log "construction du site"
    nice -n 10 "$BUN" run --filter @bugdeloi/web build
  )
  mv "$TMP" "$DEST"
  trap - EXIT
else
  log "révision $SHORT déjà construite"
fi

mkdir -p "$HOME/.cache/bugdeloi"
log "activation de $SHORT"
if ! { if [[ "$FOLLOW_MAIN" == 0 ]]; then install_units "$DEST"; fi; } ||
  ! select_release "$DEST" || ! restart_healthy_release "$DEST"; then
  log "ÉCHEC de l’activation de $SHORT ($HEALTH_URL)"
  journalctl -u "$SERVICE" -n 30 --no-pager || true
  if release_has_sandbox "$DEST"; then
    journalctl --user -u "$SANDBOX_SERVICE.service" -n 30 --no-pager || true
  fi
  if [[ -n "$PREVIOUS" && "$PREVIOUS" != "$DEST" ]]; then
    if [[ "$FOLLOW_MAIN" == 1 ]]; then
      printf '%s %s\n' "$SHA" "${PREVIOUS##*/}" > "$ROLLBACK.tmp"
      mv -f "$ROLLBACK.tmp" "$ROLLBACK"
      recover_automatic_rollback
    else
      log "retour à $(basename "$PREVIOUS")"
      install_units "$PREVIOUS"
      select_release "$PREVIOUS"
      restart_healthy_release "$PREVIOUS"
      # L'opérateur a rétabli une révision saine : une instruction automatique plus ancienne
      # ne doit plus s'appliquer à la reprise de la minuterie. La révision de main qu'elle
      # désignait reste marquée en échec pour ne pas être réactivée telle quelle.
      if [[ -f "$ROLLBACK" ]]; then
        read -r stale_sha _ < "$ROLLBACK" || true
        if [[ "$stale_sha" =~ ^[0-9a-f]{40}$ ]]; then printf '%s\n' "$stale_sha" > "$FAILED"; fi
        rm -f -- "$ROLLBACK"
      fi
    fi
  fi
  exit 1
fi

remember_healthy_release "$DEST"
rm -f -- "$FAILED"
# Un succès, même manuel, annule tout retour arrière en attente.
rm -f -- "$ROLLBACK"
if [[ "$FOLLOW_MAIN" == 0 ]]; then
  sudo systemctl enable "$SERVICE" >/dev/null 2>&1 || true
  if release_has_sandbox "$DEST"; then
    systemctl --user enable "$SANDBOX_SERVICE.service" >/dev/null 2>&1 || true
  fi
  sudo systemctl enable --now --no-block bugdeloi-nightly.timer >/dev/null 2>&1 || log "avertissement : activation du timer nocturne impossible"
  if systemctl is-enabled --quiet bugdeloi-desk.timer; then
    sudo systemctl disable --now bugdeloi-desk.timer >/dev/null
  fi
fi

log "en ligne : $SHORT ($HEALTH_URL)"

if [[ "$FOLLOW_MAIN" == 1 && (! -f "$PROMOTED" || "$(<"$PROMOTED")" != "$SHA") ]]; then
  publish_corpus
fi

# La copie installée suit le dépôt, une fois le site sain. Le renommage laisse finir le passage en cours sur l'ancien fichier.
if [[ "$FOLLOW_MAIN" == 1 && -f "$ROOT/automation/deploy.sh" ]] &&
  ! cmp -s "$DEST/scripts/deploy.sh" "$ROOT/automation/deploy.sh" && bash -n "$DEST/scripts/deploy.sh"; then
  install -m 0755 "$DEST/scripts/deploy.sh" "$ROOT/automation/deploy.sh.next"
  mv -f "$ROOT/automation/deploy.sh.next" "$ROOT/automation/deploy.sh"
  log "script de déploiement mis à jour"
fi

# La synchronisation peut encore utiliser le code de la version qui était courante au démarrage.
# Une invocation qui démarre après ce contrôle utilisera la nouvelle cible de current.
case "$(systemctl show bugdeloi-nightly.service --property=ActiveState --value)" in
  inactive|failed) ;;
  *) exit 0 ;;
esac

# Vérifier la santé de la version active avant d'élaguer les anciennes versions.
healthy_release "$DEST" || exit 0

# Garder les cinq révisions les plus récentes, ainsi que les versions en service et de retour.
ls -1dt "$RELEASES"/*/ 2>/dev/null | tail -n +6 | while read -r old; do
  old_release="$(readlink -f "$old")"
  [[ "$old_release" == "$DEST" || "$old_release" == "$PREVIOUS" ]] && continue
  rm -rf "$old"
done
