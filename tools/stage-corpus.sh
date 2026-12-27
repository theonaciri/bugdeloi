#!/usr/bin/env bash
# Copie le corpus en remplaçant les tirets des noms de dossiers par des traits bas.
# Usage : tools/stage-corpus.sh <corpus> <destination vide> [fichier…]
#
# Avec des fichiers (chemins relatifs au corpus), la copie ne garde que leurs dossiers, ceux des modules et
# ceux des inclusions, et son clerk.toml ne cite qu'eux. clerk répète chaque dossier du projet dans une seule
# commande, limitée à 131 072 octets : sur tout le corpus, elle échoue (« Argument list too long »).
#
# clerk 1.3.2 écarte du projet les fichiers d'un dossier quand un dossier voisin porte le même nom suivi
# d'un tiret (« i » et « i-quinquies ») : « The file was excluded from the project scope ». Les chemins
# du corpus suivent la hiérarchie Légifrance et ne changent pas ; seule la copie contrôlée est renommée.
set -euo pipefail

source_dir=$1
target=$2
shift 2

if (($#)); then
  travail=$(mktemp -d)
  trap 'rm -rf -- "$travail"' EXIT
  # Dossiers relatifs au corpus, sans « . » ni « .. », des chemins lus sur l'entrée (un seul awk pour tout le lot).
  dossiers_de() {
    awk '{
      n = split($0, part, "/"); k = 0
      for (i = 1; i < n; i++) {
        if (part[i] == "" || part[i] == ".") continue
        if (part[i] == "..") { if (!k) { print "Chemin hors du corpus : " $0 > "/dev/stderr"; exit 1 }; k--; continue }
        garde[++k] = part[i]
      }
      sortie = k ? garde[1] : "."
      for (i = 2; i <= k; i++) sortie = sortie "/" garde[i]
      print sortie
    }'
  }
  for fichier; do
    [[ -f $source_dir/$fichier ]] || {
      printf 'Fichier absent du corpus : %s\n' "$fichier" >&2
      exit 1
    }
  done
  printf '%s\n' "$@" | dossiers_de > "$travail/demandes"
  # Un « > Usage de » cite un module par son nom : tous les modules du corpus restent dans la copie.
  (cd "$source_dir" && grep -rlE --include='*.catala_fr' '^> Module[[:space:]]' . || true) |
    dossiers_de >> "$travail/demandes"
  # « > Inclusion: <chemin> » part du dossier du fichier qui inclut.
  (cd "$source_dir" && grep -r --include='*.catala_fr' '^> Inclusion:' . || true) > "$travail/inclusions"
  : > "$travail/liens"
  while IFS= read -r ligne; do
    fichier=${ligne%%:> Inclusion:*}
    inclus=${ligne#*:> Inclusion:}
    inclus=${inclus#"${inclus%%[![:space:]]*}"}
    depuis=$(printf '%s\n' "$fichier" | dossiers_de)
    printf '%s\t%s\n' "$depuis" "$(printf '%s\n' "$depuis/$inclus" | dossiers_de)" >> "$travail/liens"
  done < "$travail/inclusions"
  sort -u "$travail/demandes" > "$travail/dossiers"
  while :; do
    awk -F '\t' 'FILENAME == ARGV[1] { pris[$0] = 1; print; next } ($1 in pris) { print $2 }' \
      "$travail/dossiers" "$travail/liens" | sort -u > "$travail/suite"
    cmp -s "$travail/dossiers" "$travail/suite" && break
    mv -- "$travail/suite" "$travail/dossiers"
  done
  # Seuls les fichiers du dossier : un sous-dossier n'entre que s'il est demandé à son tour.
  while IFS= read -r dossier; do
    [[ -d $source_dir/$dossier ]] || {
      printf 'Dossier absent du corpus : %s\n' "$dossier" >&2
      exit 1
    }
    mkdir -p -- "$target/$dossier"
    find "$source_dir/$dossier" -mindepth 1 -maxdepth 1 -type f ! -name clerk.toml \
      -exec sh -c 'destination=$1; shift; cp -a -- "$@" "$destination"' sh "$target/$dossier/" {} +
  done < "$travail/dossiers"
  # clerk descend dans les sous-dossiers : un dossier déjà couvert par un parent n'est pas cité.
  {
    printf '[project]\nname = "bugdeloi-corpus"\ninclude_dirs = [\n'
    awk 'NR == FNR { pris[$0] = 1; next }
      $0 != "." && ("." in pris) { next }
      {
        n = split($0, part, "/"); parent = ""
        for (i = 1; i < n; i++) { parent = i == 1 ? part[1] : parent "/" part[i]; if (parent in pris) next }
        gsub(/-/, "_"); printf "  \"%s\",\n", $0
      }' "$travail/dossiers" "$travail/dossiers"
    printf ']\n'
  } > "$target/clerk.toml"
else
  cp -a -- "$source_dir/." "$target/"
fi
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
