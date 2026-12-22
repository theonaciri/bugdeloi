#!/usr/bin/env bash
# Réussit si, depuis la base donnée, le commit courant n'ajoute que des fiches d'analyse, et au moins une.
# Un fichier modifié, supprimé, renommé, exécutable, lien, ou hors de corpus/analyses/ demande le contrôle complet.
set -euo pipefail

vus=0
# Format brut : « :mode_avant mode_après empreinte empreinte statut », puis le chemin exact, séparés par des octets nuls.
while IFS= read -r -d '' meta && IFS= read -r -d '' path; do
  [[ $meta =~ ^:000000\ 100644\ [0-9a-f]+\ [0-9a-f]+\ A$ ]] || exit 1
  [[ $path =~ ^corpus/analyses/LEGIARTI[0-9]{12}(\.v[0-9]+)?\.md$ ]] || exit 1
  vus=$((vus + 1))
done < <(git diff --raw -z --no-renames "${1:?base}" HEAD -- || printf 'echec\0echec\0')
((vus > 0))
