#!/usr/bin/env bash
# Copie le corpus en remplaçant les tirets des noms de dossiers par des traits bas.
# Usage : tools/stage-corpus.sh <corpus> <destination vide>
#
# clerk 1.3.2 écarte du projet les fichiers d'un dossier quand un dossier voisin porte le même nom suivi
# d'un tiret (« i » et « i-quinquies ») : « The file was excluded from the project scope ». Les chemins
# du corpus suivent la hiérarchie Légifrance et ne changent pas ; seule la copie contrôlée est renommée.
set -euo pipefail

source_dir=$1
target=$2
cp -a -- "$source_dir/." "$target/"
while IFS= read -r -d '' dir; do
  name=${dir##*/}
  renamed=${dir%/*}/${name//-/_}
  if [[ -e $renamed ]]; then
    printf 'Dossiers en collision après renommage : %s\n' "$renamed" >&2
    exit 1
  fi
  mv -- "$dir" "$renamed"
done < <(find "$target" -mindepth 1 -depth -type d -name '*-*' -print0)
chmod -R a+rX -- "$target"
