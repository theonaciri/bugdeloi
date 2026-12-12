#!/usr/bin/env bash
# Comparateur nocturne : rejoue C0.9 (OpenFisca) et C0.10 (code M de la DGFiP) sur la révision
# saine déployée et dépose les nouveaux écarts en candidats (docs/notes/nightly-worker.md).
#
#   scripts/nightly-compare.sh [--dry-run]
#
# Le comparateur lit le corpus par `git show` : il tourne dans un clone persistant
# ($BUGDELOI_COMPARE_DIR, défaut ~/.local/share/bugdeloi/compare) placé sur la révision déployée.
# Ce clone garde d'une nuit à l'autre le venv OpenFisca et le binaire Mlang, ignorés par Git.
# Unité utilisateur (Podman sans privilèges) : infra/systemd/bugdeloi-compare.{service,timer}.
set -euo pipefail

DRY_RUN=0
case "${1:-}" in
  "") ;;
  --dry-run) DRY_RUN=1 ;;
  *) echo "usage : $0 [--dry-run]" >&2; exit 2 ;;
esac

STATE="${BUGDELOI_STATE:-$HOME/.local/share/bugdeloi}"
ROOT="${BUGDELOI_ROOT:-$STATE/current}"
WORK="${BUGDELOI_COMPARE_DIR:-$STATE/compare}"
UPSTREAM="${BUGDELOI_UPSTREAM:-$STATE/upstream.git}"
BUN="${BUN:-$HOME/.bun/bin/bun}"
export DATABASE_URL="${DATABASE_URL:-postgres://ubuntu@localhost:5432/bugdeloi?host=/var/run/postgresql}"
VENV=replications/c0.8-openfisca/.venv
LOCKFILE=replications/c0.9-compare/requirements.lock.txt
RUNS=("run --write" "run --dgfip-m --write")

log() { printf '%s [compare] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
# Dépôt nu (upstream.git) ou clone ordinaire : seul Git sait le reconnaître.
upstream_ok() { git -C "$UPSTREAM" rev-parse --git-dir >/dev/null 2>&1; }

if [[ "$DRY_RUN" == 1 ]]; then
  log "DRY-RUN : aucune commande exécutée, base intacte"
  if upstream_ok; then
    log "amont     : $UPSTREAM présent"
  else
    log "amont     : $UPSTREAM ABSENT ou non Git (créé par scripts/deploy.sh --follow-main)"
  fi
  log "clone     : $WORK (depuis $UPSTREAM), placé sur $ROOT/REVISION"
  log "prérequis : bun install, venv $VENV ($LOCKFILE), binaire Mlang (infra/mlang/build.sh)"
  for args in "${RUNS[@]}"; do
    log "comparaison : cd $WORK && nice $BUN packages/compare/src/cli.ts $args (sous le verrou de déploiement)"
  done
  log "CONFLIT/VIDE : cd $WORK && nice $BUN packages/sweep/src/cli.ts run --detectors catala-defauts"
  exit 0
fi

if ! upstream_ok; then
  log "dépôt Git amont $UPSTREAM absent : lancer une fois scripts/deploy.sh --follow-main, ou définir BUGDELOI_UPSTREAM"
  exit 1
fi

exec 9>"$STATE/compare.lock"
if ! flock -n 9; then
  log "une comparaison est déjà en cours, abandon"
  exit 0
fi

# Même garde que la synchronisation nocturne : attendre un déploiement en cours et ne comparer
# que la révision enregistrée comme saine. Le verrou est repris pour chaque écriture en base
# (`compare_run`) : un déploiement ne promeut pas le corpus pendant un passage, et un passage
# n'écrit pas si la révision saine a changé depuis la mise en place du clone. La révision doit
# aussi être celle dont le corpus a été promu en base (niveaux de preuve lus par le comparateur).
# Chaque passage est borné (COMPARE_TIMEOUT) : un passage bloqué ne retient pas indéfiniment le
# verrou dont un retour arrière manuel a besoin.
DEPLOY_LOCK="$STATE/deploy.lock"
COMPARE_TIMEOUT="${BUGDELOI_COMPARE_TIMEOUT:-20m}"
# Le marqueur de promotion n'est fiable qu'avec le script de déploiement installé de la même
# révision (installé à part, docs/notes/deploy-main.md) : un ancien script le laisse en place
# pendant une promotion.
DEPLOYER="${BUGDELOI_DEPLOYER:-$STATE/automation/deploy.sh}"
healthy_revision() {
  [[ ! -e "$STATE/rollback-pending" && -f "$STATE/healthy-release" && -f "$STATE/promoted-revision" ]] || return 1
  cmp -s "$DEPLOYER" "$ROOT/scripts/deploy.sh" || return 1
  [[ "$(basename "$(readlink -f "$ROOT")")" == "$(<"$STATE/healthy-release")" ]] || return 1
  local rev
  rev="$(<"$ROOT/REVISION")"
  [[ "$(<"$STATE/promoted-revision")" == "$rev" ]] || return 1
  printf '%s\n' "$rev"
}
deploy_lock() {
  if [[ -e "$DEPLOY_LOCK" ]]; then
    exec 8<"$DEPLOY_LOCK"
    flock 8
  fi
}
deploy_unlock() { exec 8<&-; }

deploy_lock
if ! REV="$(healthy_revision)"; then
  log "aucune révision saine et promue (ou $DEPLOYER différent de scripts/deploy.sh), comparaison reportée"
  exit 0
fi
deploy_unlock
if [[ ! "$REV" =~ ^[0-9a-f]{40}$ ]]; then
  log "révision déployée illisible ($ROOT/REVISION), abandon"
  exit 1
fi

if [[ ! -d "$WORK/.git" ]]; then
  log "création du clone $WORK"
  git clone --quiet --no-checkout "$UPSTREAM" "$WORK"
fi
git -C "$WORK" fetch --quiet --no-tags "$UPSTREAM" '+refs/heads/*:refs/remotes/upstream/*'
if ! git -C "$WORK" cat-file -e "$REV^{commit}" 2>/dev/null; then
  log "révision $REV absente de $UPSTREAM (déploiement manuel ?), comparaison reportée"
  exit 0
fi
# --force efface les rapports réécrits la nuit précédente ; les fichiers ignorés (venv, binaire,
# node_modules) restent en place.
git -C "$WORK" checkout --quiet --force --detach "$REV"
cd "$WORK"
log "début (révision $REV)"

nice "$BUN" install --frozen-lockfile --silent
if [[ ! -x "$VENV/bin/python" ]]; then
  log "création du venv OpenFisca"
  python3 -m venv --without-pip "$VENV"
fi
nice python3 -m pip --python "$VENV/bin/python" install --quiet --disable-pip-version-check -r "$LOCKFILE"

compare_run() {
  local args=$1 current
  deploy_lock
  if ! current="$(healthy_revision)" || [[ "$current" != "$REV" ]]; then
    deploy_unlock
    log "la révision saine a changé depuis $REV : $args reporté à la nuit suivante"
    return 1
  fi
  log "comparaison : $args"
  local code=0
  # shellcheck disable=SC2086 # arguments fixes, découpés volontairement
  timeout "$COMPARE_TIMEOUT" nice "$BUN" packages/compare/src/cli.ts $args || code=$?
  deploy_unlock
  if [[ "$code" != 0 ]]; then
    log "échec : $args"
    return 1
  fi
}

# Un verrou par architecture, comme infra/mlang/build.sh.
MLANG_LOCK=infra/mlang/image.lock.json
[[ "$(uname -m)" != x86_64 ]] || MLANG_LOCK=infra/mlang/image.lock.amd64.json
binary_ok() {
  [[ -x .compare/mlang/dgfip-m ]] &&
    [[ "$(sha256sum .compare/mlang/dgfip-m | cut -d' ' -f1)" == "$(jq -r .binarySha256 "$MLANG_LOCK")" ]]
}
status=0
# OpenFisca d'abord : une reconstruction Mlang, longue, ne doit pas l'empêcher.
compare_run "${RUNS[0]}" || status=1
if ! binary_ok; then
  log "construction du binaire Mlang (infra/mlang/build.sh, 90 min au plus)"
  timeout 90m nice infra/mlang/build.sh || log "échec de la construction Mlang"
fi
if binary_ok; then
  compare_run "${RUNS[1]}" || status=1
else
  log "binaire Mlang absent ou différent du verrou : comparaison DGFiP sautée"
  status=1
fi
# CONFLIT / VIDE dans les traductions du corpus de la révision saine (docs/notes/sweep.md). Le cache
# ne relance que les traductions nouvelles ou modifiées ; un passage interrompu reprend la nuit suivante.
log "balayage CONFLIT/VIDE des traductions"
timeout "${BUGDELOI_CATALA_SWEEP_TIMEOUT:-1h}" nice "$BUN" packages/sweep/src/cli.ts run --detectors catala-defauts ||
  { log "échec : balayage CONFLIT/VIDE"; status=1; }
log "terminé (code $status)"
exit "$status"
