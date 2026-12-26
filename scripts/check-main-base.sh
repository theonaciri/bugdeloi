#!/usr/bin/env bash
# Écrit le dernier commit de main dont le contrôle du corpus a réussi. Une fusion se compare à lui : tout ce qui a été fusionné
# depuis est contrôlé en une fois, même quand GitHub a remplacé dans la file les contrôles intermédiaires.
# Sans réponse sûre, échoue : l'appelant contrôle alors tout.
set -euo pipefail

# Une PR venue d'un dépôt dérivé peut s'appeler « main » : seuls les contrôles de ce dépôt, hors PR, comptent.
base=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/corpus-check.yml/runs?branch=main&status=success&per_page=50" \
  --jq "[.workflow_runs[]|select((.event|IN(\"push\",\"schedule\",\"workflow_dispatch\")) and .head_repository.full_name==\"$GITHUB_REPOSITORY\")][0].head_sha // \"\"")
[[ $base =~ ^[0-9a-f]{40}$ ]]
git cat-file -e "$base^{commit}" 2> /dev/null || git fetch --quiet --depth=1 origin "$base"
printf '%s\n' "$base"
