#!/usr/bin/env bash
# Même plan dans les deux workflows indépendants. Aucune entrée fournie par le titre ou les labels.
set -euo pipefail
shopt -s inherit_errexit
ici=$(dirname "$0")

calculer() {
  local base=$GITHUB_SHA mode=complet
  # calculer tourne dans un sous-shell qui nettoie ce fichier à sa sortie.
  [[ $(git rev-parse HEAD) == "$GITHUB_SHA" ]]
  lot=$(mktemp)
  trap 'rm -f "$lot"' EXIT
  if [[ $GITHUB_EVENT_NAME == pull_request ]]; then
    base=$(bash "$ici/check-pr-base.sh" "$PR_HEAD_SHA")
    if bash "$ici/check-additions.sh" "$base" > "$lot" && (( $(wc -c < "$lot") < 60000 )); then
      mode=ajouts
    fi
  fi
  # Au-delà de la taille raisonnable d’une variable d’environnement, conserver le contrôle complet.
  [[ $mode == ajouts ]] || : > "$lot"
  jq -Rsc --arg sha "$GITHUB_SHA" --arg base "$base" --arg mode "$mode" '
    split("\u0000") | map(select(length>0)) as $f |
    {sha:$sha,base:$base,mode:$mode,fichiers:$f,
     traductions:(if $mode=="complet" then 4 else ([4,($f|length)]|min) end)}
  ' "$lot"
}

valider() {
  jq -se --arg sha "$GITHUB_SHA" --arg event "$GITHUB_EVENT_NAME" '
    length==1 and (.[0] |
      .sha==$sha and (.sha|test("^[0-9a-f]{40}$")) and (.base|test("^[0-9a-f]{40}$")) and
      (.fichiers|type=="array") and
      (if .mode=="complet" then .fichiers==[] and .traductions==4
       else .mode=="ajouts" and $event=="pull_request" and .base!=.sha and
         .traductions==([4,(.fichiers|length)]|min) and
         (.fichiers|length==(unique|length) and all(.[];type=="string" and test("^[A-Za-z0-9_][A-Za-z0-9_./-]*[.]catala_fr$") and (contains("..")|not)))
       end))' <<< "${PLAN:?plan absent}" >/dev/null
}

case ${1:?} in
  calculer)
    PLAN=$(calculer)
    valider
    printf 'plan=%s\n' "$PLAN"
    # GitHub évalue le if du job avant la matrice. Une valeur de réserve évite une matrice vide.
    jq -r '"rangs=\([range(1;([1,.traductions]|max)+1)])"' <<< "$PLAN"
    ;;
  valider) valider ;;
  verdict)
    valider
    [[ $BASE_RESULT == success ]]
    attendus=(integrite-1)
    n=$(jq -r .traductions <<< "$PLAN")
    for ((i=1;i<=n;i++)); do attendus+=("traductions-$i"); done
    t=success o=success
    if jq -e '.mode=="complet"' <<< "$PLAN" >/dev/null; then
      attendus+=(oracles-1 oracles-2)
    else
      o=skipped
      if ((n==0)); then t=skipped; fi
    fi
    # Conserver le diagnostic d'une partie en échec avant de refuser un résultat GitHub incohérent.
    if [[ $RESULTATS == "success $t $o" ]]; then export RESULTATS=success; else export RESULTATS=failure; fi
    export STRICT_PARTIES=$GITHUB_EVENT_NAME
    bash "$ici/check-corpus-ci.sh" verdict "${2:?}" "${attendus[@]}"
    ;;
  *) exit 2 ;;
esac
