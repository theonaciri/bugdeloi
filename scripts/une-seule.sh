#!/usr/bin/env bash
# Lance une vérification lourde (verify, pages rendues) seule sur cette machine : à plusieurs, elles se ralentissent du double.
#   scripts/une-seule.sh <commande> [arguments…]
# En CI, sans `flock`, ou depuis une commande déjà protégée, la commande part directement.
set -euo pipefail

if [[ -n "${CI:-}" || -n "${BUGDELOI_UNE_SEULE:-}" ]] || ! command -v flock >/dev/null; then exec "$@"; fi
export BUGDELOI_UNE_SEULE=1

# /tmp vit parfois en mémoire vive : les copies du corpus (jusqu'à 270 Mo chacune) vont alors dans un dossier à nous, sur le disque.
# Visible, et non sous ~/.cache : Chromium installé par snap n'ouvre pas les dossiers cachés.
A_NOUS=
if [[ -z "${TMPDIR:-}" ]] && { [[ "$(stat -f -c %T /tmp 2>/dev/null)" == tmpfs ]] || [[ -n "${BUGDELOI_SUR_DISQUE:-}" ]]; }; then
  export TMPDIR="$HOME/bugdeloi-tmp"
  mkdir -p "$TMPDIR"
  [[ -L "$TMPDIR" ]] || A_NOUS="$TMPDIR"
fi

VERROU="${BUGDELOI_VERROU:-$HOME/.cache/bugdeloi/verification.lock}"
mkdir -p "$(dirname "$VERROU")"
flock -n "$VERROU" true || echo 'Une autre vérification tourne sur cette machine : celle-ci attend son tour.' >&2
# `-o` : la commande n'hérite pas du verrou. Un processus qu'elle laisserait derrière elle ne le garderait pas.
code=0
# Une fois le verrou pris, personne d'autre n'utilise ce dossier : les restes d'une exécution interrompue partent après douze heures.
# Rien n'est jamais supprimé ailleurs, ni dans un TMPDIR choisi par l'appelant.
# shellcheck disable=SC2016
flock -o -w "${BUGDELOI_ATTENTE:-1800}" -E 75 "$VERROU" bash -c '
  [[ -z "$1" ]] || find "$1" -mindepth 1 -maxdepth 1 -mmin +720 -exec rm -rf -- {} + 2>/dev/null || true
  shift
  exec "$@"' une-seule "$A_NOUS" "$@" || code=$?
[[ $code != 75 ]] || echo "Verrou toujours pris après l'attente : $VERROU" >&2
exit "$code"
