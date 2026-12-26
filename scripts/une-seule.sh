#!/usr/bin/env bash
# Lance une vérification lourde (verify, pages rendues) seule sur cette machine : à plusieurs, elles se ralentissent du double.
#   scripts/une-seule.sh <commande> [arguments…]
# En CI, sans `flock`, ou depuis une commande déjà protégée, la commande part directement.
set -euo pipefail

if [[ -n "${CI:-}" || -n "${BUGDELOI_UNE_SEULE:-}" ]] || ! command -v flock >/dev/null; then exec "$@"; fi
export BUGDELOI_UNE_SEULE=1

# /tmp vit parfois en mémoire vive : les copies du corpus (jusqu'à 270 Mo chacune) vont alors sur le disque. Dossier visible, et non
# sous ~/.cache : Chromium installé par snap n'ouvre pas les dossiers cachés.
if [[ -z "${TMPDIR:-}" && "$(stat -f -c %T /tmp 2>/dev/null)" == tmpfs ]]; then
  export TMPDIR="$HOME/bugdeloi-tmp"
  mkdir -p "$TMPDIR"
fi

# Restes d'exécutions interrompues : uniquement nos préfixes, à nous, et vieux de plus de douze heures.
find /tmp "${TMPDIR:-/tmp}" -maxdepth 1 -type d -user "$(id -u)" -mmin +720 \
  \( -name 'bdl-*' -o -name 'bugdeloi-corpus-*' -o -name 'bugdeloi-oracles-*' -o -name 'bugdeloi-impeccable-*' \) \
  -exec rm -rf -- {} + 2>/dev/null || true

VERROU="${BUGDELOI_VERROU:-$HOME/.cache/bugdeloi/verification.lock}"
mkdir -p "$(dirname "$VERROU")"
flock -n "$VERROU" true || echo 'Une autre vérification tourne sur cette machine : celle-ci attend son tour.' >&2
# `-o` : la commande n'hérite pas du verrou. Un processus qu'elle laisserait derrière elle ne le garderait pas.
code=0
flock -o -w "${BUGDELOI_ATTENTE:-1800}" -E 75 "$VERROU" "$@" || code=$?
[[ $code != 75 ]] || echo "Verrou toujours pris après l'attente : $VERROU" >&2
exit "$code"
