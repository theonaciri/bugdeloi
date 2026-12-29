#!/usr/bin/env bash
# Synchronisation nocturne : ingestion LEGI incrémentale + reprojection, puis balayage C0.2.
#
#   scripts/nightly-sync.sh [--dry-run]
#
# --dry-run : affiche les étapes exactes, n'exécute rien et ne touche pas à la base.
# Variables : BUGDELOI_ROOT (défaut ~/.local/share/bugdeloi/current), DATABASE_URL, BUN.
set -euo pipefail

DRY_RUN=0
case "${1:-}" in
  "") ;;
  --dry-run) DRY_RUN=1 ;;
  *) echo "usage : $0 [--dry-run]" >&2; exit 2 ;;
esac

ROOT="${BUGDELOI_ROOT:-/home/ubuntu/.local/share/bugdeloi/current}"
BUN="${BUN:-/home/ubuntu/.bun/bin/bun}"
export DATABASE_URL="${DATABASE_URL:-postgres://ubuntu@localhost:5432/bugdeloi?host=/var/run/postgresql}"
LOCK="${XDG_RUNTIME_DIR:-/tmp}/bugdeloi-nightly.lock"

log() { printf '%s [nightly] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
# Ne jamais afficher DATABASE_URL (peut contenir un mot de passe).
safe_url() { printf '%s' "${DATABASE_URL%%\?*}" | sed -E 's#(://[^:/@]*):[^@]*@#\1:***@#'; }

INGEST=("$BUN" packages/ingest/src/cli.ts legi --incremental --reproject)
EFFACER=("$BUN" scripts/effacer-observations.ts)
SWEEP=("$BUN" packages/sweep/src/cli.ts run)
# Détecteurs de texte à la demande, relancés chaque nuit : un constat qui
# n'est plus produit sur une source couverte est retiré (`withdrawn`, motif `source_change`). Un passage
# par détecteur : l'échec de l'un (constat protégé disparu après une montée de version) ne bloque pas l'autre.
SWEEP_TEXTE=(renvoi-subdivision decret-attendu renvoi-temporel)

if [[ "$DRY_RUN" == 1 ]]; then
  log "DRY-RUN : aucune commande exécutée, base intacte"
  log "racine    : $ROOT"
  log "base      : $(safe_url)"
  log "verrou    : flock -n $LOCK, puis verrou de déploiement $(dirname "$ROOT")/deploy.lock"
  log "avant     : cd $ROOT && ${EFFACER[*]}"
  log "étape 1/2 : cd $ROOT && ${INGEST[*]}"
  log "étape 2/2 : cd $ROOT && ${SWEEP[*]}"
  for d in "${SWEEP_TEXTE[@]}"; do log "            cd $ROOT && ${SWEEP[*]} --detectors $d"; done
  exit 0
fi

exec 9>"$LOCK"
if ! flock -n 9; then
  log "une synchronisation est déjà en cours ($LOCK), abandon"
  exit 0
fi

# Attendre la fin d'un déploiement en cours (bascule de `current`, promotion du corpus) : le
# déploiement prend ce verrou pour toute sa durée. Le lien `current` est résolu après l'attente.
DEPLOY_LOCK="${BUGDELOI_DEPLOY_LOCK:-$(dirname "$ROOT")/deploy.lock}"
if [[ -e "$DEPLOY_LOCK" ]]; then
  exec 8<"$DEPLOY_LOCK"
  log "attente d'un éventuel déploiement ($DEPLOY_LOCK)"
  flock 8
  # Un retour arrière automatique inachevé est prioritaire : ne pas ingérer sur une révision
  # rejetée. Le prochain passage du déploiement le termine ; la synchronisation reprend la nuit suivante.
  STATE="$(dirname "$DEPLOY_LOCK")"
  if [[ -e "$STATE/rollback-pending" ]]; then
    log "retour arrière en attente, synchronisation reportée"
    exit 0
  fi
  # Un déploiement interrompu entre la bascule et le contrôle de santé laisse `current` sur une
  # révision non validée, sans marqueur : n'ingérer qu'avec la révision enregistrée comme saine.
  if [[ ! -f "$STATE/healthy-release" ]]; then
    log "aucune révision enregistrée comme saine, synchronisation reportée"
    exit 0
  fi
  if [[ "$(basename "$(readlink -f "$ROOT")")" != "$(<"$STATE/healthy-release")" ]]; then
    log "current ne désigne pas la révision saine ($(<"$STATE/healthy-release")), synchronisation reportée"
    exit 0
  fi
fi

cd "$ROOT"
log "début (révision $(cat REVISION 2>/dev/null || echo inconnue), base $(safe_url))"

# Explications privées des observations : effacées après 12 mois (docs/notes/observations.md).
status=0
"${EFFACER[@]}" || { log "échec : effacement des explications"; status=1; }

log "étape 1/2 : ingestion LEGI incrémentale + reprojection"
"${INGEST[@]}"
# LEGI a pu changer un texte sans que le corpus bouge : le prochain passage du déploiement recontrôle les niveaux.
mkdir -p "$HOME/.cache/bugdeloi" && touch "$HOME/.cache/bugdeloi/legi-updated" || log "signal de recontrôle non écrit"
# Seule l'ingestion doit exclure une promotion du corpus : libérer le verrou de déploiement
# avant le balayage pour qu'une reprise manuelle n'attende pas sa fin.
exec 8<&-

log "étape 2/2 : balayage C0.2"
"${SWEEP[@]}" || { log "échec : balayage par défaut"; status=1; }
for d in "${SWEEP_TEXTE[@]}"; do
  "${SWEEP[@]}" --detectors "$d" || { log "échec : balayage $d"; status=1; }
done

log "terminé (code $status)"
exit "$status"
