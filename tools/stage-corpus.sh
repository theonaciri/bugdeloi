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
# « > Inclusion: <chemin> » cite des dossiers : mêmes remplacements, nom du fichier conservé. « > Usage de »
# cite un nom de module et ne change pas.
while IFS= read -r -d '' file; do
  rewritten=$(awk '
    match($0, /^> Inclusion:[[:space:]]*/) {
      head = substr($0, 1, RLENGTH); count = split(substr($0, RLENGTH + 1), part, "/"); path = ""
      for (i = 1; i < count; i++) { gsub(/-/, "_", part[i]); path = path part[i] "/" }
      print head path part[count]; next
    }
    { print }
  ' "$file")
  printf '%s\n' "$rewritten" > "$file"
# --null et non -Z : le grep de macOS donne un autre sens à -Z.
done < <(grep -rl --null --include='*.catala_fr' '^> Inclusion:' "$target" || true)
# Sans « -- » : le chmod de macOS le prendrait pour un fichier.
chmod -R a+rX "$target"
