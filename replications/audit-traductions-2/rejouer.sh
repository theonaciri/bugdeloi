#!/usr/bin/env bash
# Rejoue les essais des 200 traductions tirées, puis les contre-cas, avec l'image Catala 1.3.2 épinglée.
# Usage : replications/audit-traductions-2/rejouer.sh <dossier vide> [tirage|contre-cas]
#
# Les fichiers viennent du commit lu par l'audit (`lu` dans tirage.json). Un contre-cas affirme la réponse actuelle du
# code, contraire au texte : sa réussite montre le défaut, et il échoue dès que le défaut est corrigé.
# Le résultat de clerk, essai par essai, est contrôlé puis écrit dans rejeu.json par relever.ts, que comparer.ts exige.
set -euo pipefail
travail=$(realpath "$1")
partie=${2:-tirage}
ici=$(cd "$(dirname "$0")" && pwd)
racine=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
image=ghcr.io/theonaciri/bugdeloi-catala@sha256:5f3f6572d073596f3f2b4b3b3ac6205f3743a7bf9cf81720c4d46744f7e48328
[[ -z $(ls -A "$travail") ]] || { echo "Dossier non vide : $travail" >&2; exit 1; }
lu=$(sed -n 's/^  "lu": "\(.*\)",$/\1/p' "$ici/tirage.json")

if [[ $partie == contre-cas ]]; then
  mapfile -t fichiers < <(head -qn1 "$ici"/contre-cas/*.txt | cut -c3-)
else
  mapfile -t fichiers < <(sed -n 's/^      "fichier": "\(.*\)",$/\1/p' "$ici/tirage.json" | sort -u)
fi
mkdir "$travail/corpus" "$travail/copie"
git -C "$racine" archive "$lu" corpus/interfaces corpus/clerk.toml "${fichiers[@]}" | tar -x -C "$travail"
sed -i '/^\[\[target/,$d' "$travail/corpus/clerk.toml"
for code in cgi css cch cr cmf ct casf ccons; do mkdir -p "$travail/corpus/$code"; done
if [[ $partie == contre-cas ]]; then
  for cas in "$ici"/contre-cas/*.txt; do
    { printf '\n```catala\n'; tail -n +2 "$cas"; echo '```'; } >> "$travail/$(head -n1 "$cas" | cut -c3-)"
  done
fi
"$racine/tools/stage-corpus.sh" "$travail/corpus" "$travail/copie"
cibles=()
for f in "${fichiers[@]}"; do
  f=${f#corpus/}
  dossier=${f%/*}
  cibles+=("${dossier//-/_}/${f##*/}")
done
docker run --rm --pull=never --network=none --read-only --pids-limit=256 \
  --tmpfs /tmp:rw,nodev,nosuid,size=128m,mode=1777 --tmpfs /build:rw,nodev,nosuid,exec,size=2g,mode=1777 \
  -e CLERK_BUILD_DIR=/build -e CLERK_TARGET_DIR=/build/targets -v "$travail/copie:/work:ro" -w /work "$image" \
  clerk test --color=never --json "${cibles[@]}" > "$travail/clerk.json" || {
  code=$?
  echo "clerk s'est terminé avec le code $code : aucun relevé écrit" >&2
  exit 1
}
bun "$ici/relever.ts" "$travail" "$partie"
