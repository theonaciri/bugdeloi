#!/usr/bin/env bash
set -euo pipefail

# Le premier parent représente la base effectivement fusionnée par GitHub.
# La base de l'événement peut être plus ancienne lors d'une relance.
parents=$(git show -s --format=%P HEAD)
read -r base head extra <<< "$parents"
if [[ -z $base || -z $head || -n $extra || $head != "$1" ]]; then
  echo "Fusion de PR attendue avec la tête $1 en second parent. Parents trouvés : $parents" >&2
  exit 2
fi
printf '%s\n' "$base"
