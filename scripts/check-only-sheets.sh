#!/usr/bin/env bash
# Réussit si, depuis la base donnée, le commit courant n'ajoute que des fiches d'analyse, et au moins une.
# Un fichier modifié, supprimé, renommé, ou hors de corpus/analyses/ demande le contrôle complet.
set -euo pipefail

changes=$(git diff --name-status --no-renames "${1:?base}" HEAD --)
[[ -n $changes ]] || exit 1
while IFS=$'\t' read -r status path; do
  [[ $status == A && $path =~ ^corpus/analyses/LEGIARTI[0-9]{12}(\.v[0-9]+)?\.md$ ]] || exit 1
done <<< "$changes"
