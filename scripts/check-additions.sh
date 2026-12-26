#!/usr/bin/env bash
# Écrit la liste, séparée par des octets nuls, des traductions qu'un commit ajoute, si ce commit n'ajoute que des fiches et
# des traductions autonomes. Échoue dans tout autre cas : le contrôle complet s'impose alors.
# Un fichier ajouté qui ne déclare ni module, ni usage, ni inclusion ne change le résultat d'aucun autre.
set -euo pipefail

brut=$(mktemp)
trap 'rm -f "$brut"' EXIT
# Une lecture partielle de Git ne constitue pas une preuve d'ajouts. Ne pas faire passer les données
# par une substitution de processus dont Bash perdrait le code de sortie.
git diff --raw -z --no-renames "${1:?base}" HEAD -- > "$brut" || exit 1

vus=0
fichiers=()
while IFS= read -r -d '' meta && IFS= read -r -d '' path; do
  [[ $meta =~ ^:000000\ 100644\ [0-9a-f]+\ [0-9a-f]+\ A$ ]] || exit 1
  vus=$((vus + 1))
  [[ $path =~ ^corpus/analyses/LEGIARTI[0-9]{12}(\.v[0-9]+)?\.md$ ]] && continue
  [[ $path =~ ^corpus/(cgi|css|cch|ct|casf|cr|ccons|cmf)/[A-Za-z0-9_./-]+/article_[A-Za-z0-9_.-]+\.catala_fr$ && $path != *..* ]] || exit 1
  # `git show` échoue si l'objet manque : le contrôle complet prend alors le relais.
  contenu=$(git show "HEAD:$path")
  grep -qaE '^[[:space:]]*>' <<< "$contenu" && exit 1
  # Un caractère invisible devant le chevron, ou un retour chariot seul, ne doit pas cacher une directive.
  LC_ALL=C grep -qaiE '>[[:space:]]*(Module|Usage|Using|Inclusion|Include)' <<< "$contenu" && exit 1
  fichiers+=("${path#corpus/}")
done < "$brut"
((vus > 0))
((${#fichiers[@]})) && printf '%s\0' "${fichiers[@]}"
exit 0
