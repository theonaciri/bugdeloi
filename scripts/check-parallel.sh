#!/usr/bin/env bash
# Lance plusieurs contrôles en même temps, chacun avec son journal, et échoue si l'un d'eux échoue.
# Usage : check-parallel.sh "Titre" "commande" ["Titre" "commande"…]. Idée reprise de la CI de T3 Code.
# Un contrôle ajouté ici ne doit écrire aucun fichier qu'un autre lit.
set -uo pipefail

(($# >= 2 && $# % 2 == 0)) || {
  echo 'Usage : check-parallel.sh "Titre" "commande" …' >&2
  exit 2
}
journaux=$(mktemp -d)
trap 'rm -rf "$journaux"' EXIT
pids=() titres=()
while (($#)); do
  titres+=("$1")
  bash -euo pipefail -c "$2" > "$journaux/${#pids[@]}" 2>&1 &
  pids+=($!)
  shift 2
done

# Attendre chaque processus par son numéro : `wait -n` perd celui qu'un signal a tué.
echec=0
for i in "${!pids[@]}"; do
  statut=0
  wait "${pids[$i]}" || statut=$?
  echo "::group::${titres[$i]} (code $statut, ${SECONDS} s)"
  cat "$journaux/$i"
  echo "::endgroup::"
  if ((statut)); then
    echo "::error::${titres[$i]} : code $statut"
    echec=1
  fi
done
exit "$echec"
