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

if [[ "$DRY_RUN" == 1 ]]; then
  log "DRY-RUN : aucune commande exécutée, base intacte"
  log "clone     : $WORK (depuis $UPSTREAM), placé sur $ROOT/REVISION"
  log "prérequis : bun install, venv $VENV ($LOCKFILE), binaire Mlang (infra/mlang/build.sh)"
  for args in "${RUNS[@]}"; do log "comparaison : cd $WORK && nice $BUN packages/compare/src/cli.ts $args"; done
  exit 0
fi

exec 9>"$STATE/compare.lock"
if ! flock -n 9; then
  log "une comparaison est déjà en cours, abandon"
  exit 0
fi

# Même garde que la synchronisation nocturne : attendre un déploiement en cours et ne comparer
# que la révision enregistrée comme saine.
DEPLOY_LOCK="$STATE/deploy.lock"
if [[ -e "$DEPLOY_LOCK" ]]; then
  exec 8<"$DEPLOY_LOCK"
  flock 8
fi
if [[ -e "$STATE/rollback-pending" || ! -f "$STATE/healthy-release" ]]; then
  log "aucune révision saine stable, comparaison reportée"
  exit 0
fi
if [[ "$(basename "$(readlink -f "$ROOT")")" != "$(<"$STATE/healthy-release")" ]]; then
  log "current ne désigne pas la révision saine, comparaison reportée"
  exit 0
fi
REV="$(<"$ROOT/REVISION")"
exec 8<&-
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

binary_ok() {
  [[ -x .compare/mlang/dgfip-m ]] &&
    [[ "$(sha256sum .compare/mlang/dgfip-m | cut -d' ' -f1)" == "$(jq -r .binarySha256 infra/mlang/image.lock.json)" ]]
}
if ! binary_ok; then
  log "construction du binaire Mlang (infra/mlang/build.sh)"
  nice infra/mlang/build.sh || log "échec de la construction Mlang"
fi

status=0
for args in "${RUNS[@]}"; do
  if [[ "$args" == *--dgfip-m* ]] && ! binary_ok; then
    log "binaire Mlang absent ou différent du verrou : comparaison DGFiP sautée"
    status=1
    continue
  fi
  log "comparaison : $args"
  # shellcheck disable=SC2086 # arguments fixes, découpés volontairement
  if ! nice "$BUN" packages/compare/src/cli.ts $args; then
    log "échec : $args"
    status=1
  fi
done
log "terminé (code $status)"
exit "$status"
