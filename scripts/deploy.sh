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

REF="${1:-HEAD}"
ROOT="$(realpath -m -- "${BUGDELOI_HOME:-$HOME/.local/share/bugdeloi}")"
RELEASES="$ROOT/releases"
CURRENT="$ROOT/current"
PROMOTED="$ROOT/promoted-revision"
FAILED="$ROOT/failed-revision"
SERVICE="bugdeloi-web"
HEALTH_URL="http://127.0.0.1:19069/api/status.json"
BUN="${BUN:-$HOME/.bun/bin/bun}"

log() { printf '\033[1m[deploy]\033[0m %s\n' "$*"; }

mkdir -p "$RELEASES"
exec 9>"$ROOT/deploy.lock"
flock 9

if [[ "$REF" == --follow-main ]]; then
  FOLLOW_MAIN=1
  REPO="$ROOT/upstream.git"
  if [[ ! -f "$REPO/HEAD" ]]; then
    git init --bare --quiet "$REPO"
  fi
  REF=refs/heads/main
  git -C "$REPO" fetch --quiet --no-tags https://github.com/theonaciri/bugdeloi.git "refs/heads/main:$REF"
else
  FOLLOW_MAIN=0
  REPO="$(git -C "$(dirname "$0")/.." rev-parse --show-toplevel)"
fi

SHA="$(git -C "$REPO" rev-parse --verify "$REF^{commit}")"
SHORT="${SHA:0:12}"
DEST="$RELEASES/$SHORT"
CURRENT_TARGET="$(readlink -f "$CURRENT" 2>/dev/null || true)"
PREVIOUS="$CURRENT_TARGET"

running_web_dir() {
  local pid
  pid="$(systemctl show "$SERVICE" --property=MainPID --value)" || return 1
  [[ "$pid" =~ ^[1-9][0-9]*$ ]] || return 1
  readlink -e "/proc/$pid/cwd"
}

healthy_release() {
  [[ "$(running_web_dir 2>/dev/null)" == "$1/apps/web" ]] &&
    curl -fsS --max-time 2 "$HEALTH_URL" >/dev/null 2>&1
}

# En cas d'interruption après la bascule du lien, le processus peut encore servir l'ancienne version.
RUNNING_WEB="$(running_web_dir 2>/dev/null || true)"
if [[ "$RUNNING_WEB" == "$RELEASES/"*/apps/web ]]; then
  PREVIOUS="${RUNNING_WEB%/apps/web}"
fi

publish_corpus() {
  log "rejeu et promotion du corpus de $SHORT"
  (cd "$DEST" && nice -n 10 "$BUN" scripts/promote-corpus.ts)
  printf '%s\n' "$SHA" > "$PROMOTED.tmp"
  mv -f "$PROMOTED.tmp" "$PROMOTED"
}

if [[ "$FOLLOW_MAIN" == 1 && "$CURRENT_TARGET" == "$DEST" ]] && healthy_release "$DEST"; then
  if [[ ! -f "$PROMOTED" || "$(<"$PROMOTED")" != "$SHA" ]]; then
    publish_corpus
  fi
  exit 0
fi

if [[ "$FOLLOW_MAIN" == 1 && -f "$FAILED" && "$(<"$FAILED")" == "$SHA" ]]; then
  log "$SHORT a échoué à l’activation. Le prochain changement de main ou un déploiement manuel permettra un nouvel essai."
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
    log "construction du site"
    nice -n 10 "$BUN" run --filter @bugdeloi/web build
  )
  mv "$TMP" "$DEST"
  trap - EXIT
else
  log "révision $SHORT déjà construite"
fi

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

mkdir -p "$HOME/.cache/bugdeloi"
ok=0
if install_units "$DEST" && select_release "$DEST"; then
  log "redémarrage de $SERVICE sur $SHORT"
  if sudo systemctl restart "$SERVICE"; then
    for _ in $(seq 1 20); do
      if healthy_release "$DEST"; then ok=1; break; fi
      sleep 1
    done
  fi
fi

if [[ "$ok" != 1 ]]; then
  log "ÉCHEC de l’activation de $SHORT ($HEALTH_URL)"
  if [[ "$FOLLOW_MAIN" == 1 ]]; then
    printf '%s\n' "$SHA" > "$FAILED.tmp"
    mv -f "$FAILED.tmp" "$FAILED"
  fi
  sudo journalctl -u "$SERVICE" -n 30 --no-pager || true
  if [[ -n "$PREVIOUS" && -d "$PREVIOUS" && "$PREVIOUS" != "$DEST" ]]; then
    log "retour à $(basename "$PREVIOUS")"
    install_units "$PREVIOUS"
    select_release "$PREVIOUS"
    sudo systemctl restart "$SERVICE"
  fi
  exit 1
fi

if [[ -f "$FAILED" && "$(<"$FAILED")" == "$SHA" ]]; then rm -f -- "$FAILED"; fi
sudo systemctl enable "$SERVICE" >/dev/null 2>&1 || true
sudo systemctl enable --now --no-block bugdeloi-nightly.timer >/dev/null 2>&1 || log "avertissement : activation du timer nocturne impossible"

if systemctl is-enabled --quiet bugdeloi-desk.timer; then
  sudo systemctl disable --now bugdeloi-desk.timer >/dev/null
fi

log "en ligne : $SHORT ($HEALTH_URL)"

if [[ "$FOLLOW_MAIN" == 1 && (! -f "$PROMOTED" || "$(<"$PROMOTED")" != "$SHA") ]]; then
  publish_corpus
fi

# Ménage : garder les 5 révisions les plus récentes (jamais celle en service).
ls -1dt "$RELEASES"/*/ 2>/dev/null | tail -n +6 | while read -r old; do
  [[ "$(readlink -f "$old")" == "$(readlink -f "$CURRENT")" ]] && continue
  rm -rf "$old"
done
