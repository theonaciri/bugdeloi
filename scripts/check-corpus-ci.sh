#!/usr/bin/env bash
# Contrôle du corpus en CI, réuni sur une machine (.github/workflows/corpus-check.yml).
#
#   check-corpus-ci.sh lot                 les trois parties entières et leur verdict obligatoire
#   check-corpus-ci.sh integrite          fiches, textes LEGI, certificats du noyau
#   check-corpus-ci.sh traductions 2 4    deuxième quart des traductions, essayé par Catala
#   check-corpus-ci.sh oracles 1 2        première moitié des cas d'oracle
#   check-corpus-ci.sh verdict <dossier> <partie…>   réunit les verdicts ; une partie absente est une panne
#
# Chaque partie écrit son verdict dans $VERDICT_DIR. IMAGE vient du workflow, épinglée par empreinte.
set -euo pipefail

partie=${1:?partie}
rang=${2:-1} total=${3:-1}
nom=$partie-$rang
log=$(mktemp) travail=$(mktemp -d)
trap 'rm -rf "$log" "$travail"' EXIT

finish() {
  local verdict=$1 step=$2 status=$3 excerpt
  excerpt=$(tail -n 30 "$log" | tail -c 4000 | tr -d '\r' | base64 -w 0)
  printf '%s (%s, code %s)\n' "$verdict" "$step" "$status"
  printf '%s' "$excerpt" | base64 -d | sed 's/^/| /'
  mkdir -p "$VERDICT_DIR"
  printf '%s\n%s\n%s\n%s\n' "$verdict" "$step" "$status" "$excerpt" > "$VERDICT_DIR/$nom"
  exit "$status"
}

# Un seul runner, mais pour le corpus entier on conserve les limites des lots historiques (4 N2, 2 N3).
# Le chemin court prouvé n'a besoin que d'une partie de chaque type. Aucun autre job n'est lancé.
if [[ $partie == lot ]]; then
  export VERDICT_DIR="$travail/verdicts"
  mkdir "$VERDICT_DIR"
  export LOT_HEAD
  LOT_HEAD=$(git rev-parse --verify HEAD)
  base=''
  case "$GITHUB_EVENT_NAME" in
    pull_request) base=$(bash scripts/check-pr-base.sh "${PR_HEAD_SHA:-}" 2> "$log") || base='' ;;
    push)
      base=${BASE_MAIN:-}
      if [[ $base =~ ^[0-9a-f]{40}$ ]] && ! git cat-file -e "$base^{commit}" 2> /dev/null; then
        git fetch --quiet --depth=1 origin "$base" 2> "$log" || base=''
      fi
      ;;
  esac
  export LOT_COURT=non
  n2=4 n3=2
  if [[ $base =~ ^[0-9a-f]{40}$ ]] && bash scripts/check-additions.sh "$base" > /dev/null; then
    LOT_COURT=oui
    n2=1 n3=1
  fi
  attendues=(integrite-1)
  for ((i = 1; i <= n2; i++)); do attendues+=("traductions-$i"); done
  for ((i = 1; i <= n3; i++)); do attendues+=("oracles-$i"); done
  resultats=()
  for attendue in "${attendues[@]}"; do
    phase=${attendue%-*}
    numero=${attendue##*-}
    nombre=1
    case "$phase" in traductions) nombre=$n2 ;; oracles) nombre=$n3 ;; esac
    if bash "$0" "$phase" "$numero" "$nombre" && [[ -s $VERDICT_DIR/$attendue ]]; then
      resultats+=(success)
    else
      resultats+=(failure)
      # Premier échec : le verdict agrégé expliquera le refus ou la panne (parties absentes).
      break
    fi
  done
  RESULTATS="${resultats[*]}" bash "$0" verdict "$VERDICT_DIR" "${attendues[@]}"
  [[ ${#resultats[@]} == ${#attendues[@]} && ! ${resultats[*]} =~ failure ]]
  exit
fi

# ─── Réunion des verdicts ───────────────────────────────────────────────────────────────────────
if [[ $partie == verdict ]]; then
  dossier=$rang
  shift 2
  retenu='' retenu_ok='' haut=0
  # Niveau annoncé : le plus haut contrôlé.
  niveau() { case "$1" in *N3*) echo 3 ;; *N2*) echo 2 ;; ACCEPTED*) echo 1 ;; *) echo 0 ;; esac; }
  for attendue in "$@"; do
    if [[ ! -s $dossier/$attendue ]]; then
      printf 'Aucun verdict de %s : machine perdue ou annulée.\n' "$attendue"
      # Un refus déjà connu dit quoi corriger ; une panne ne le remplace pas.
      [[ -n $retenu ]] || retenu=$(printf 'FAULT\nCI · partie sans verdict : %s\n2\n' "$attendue")
      continue
    fi
    { read -r verdict && read -r step && read -r status; } < "$dossier/$attendue"
    printf '%s : %s (%s, code %s)\n' "$attendue" "$verdict" "$step" "$status"
    # Un verdict qui n'accepte ni ne passe son tour est un échec, quel que soit le code écrit à côté.
    if [[ ! $status =~ ^(0|[1-9][0-9]*)$ || ( $status == 0 && $verdict != ACCEPTED* && $verdict != SKIPPED ) ]]; then
      printf 'Verdict de %s illisible ou contradictoire.\n' "$attendue"
      [[ -n $retenu ]] || retenu=$(printf 'FAULT\nCI · verdict contradictoire : %s\n2\n' "$attendue")
    elif [[ $status != 0 ]]; then
      [[ -n $retenu && $verdict != REJECTED ]] || retenu=$(< "$dossier/$attendue")
      # Le premier refus l'emporte.
      [[ $verdict == REJECTED ]] && break
    elif (( $(niveau "$verdict") > haut )); then
      haut=$(niveau "$verdict")
      retenu_ok=$(< "$dossier/$attendue")
    fi
  done
  # GitHub sait qu'une machine a échoué même si elle avait déjà écrit un verdict favorable.
  if [[ -z $retenu && -n ${RESULTATS:-} && $RESULTATS =~ (failure|cancelled|skipped) ]]; then
    retenu=$(printf 'FAULT\nCI · machine en échec après son verdict\n2\n')
  fi
  final=${retenu:-${retenu_ok:-$(printf 'FAULT\nCI · aucun verdict\n2\n')}}
  { read -r verdict && read -r step && read -r status; read -r excerpt || true; } <<< "$final"
  printf 'verdict=%s\nstep=%s\nstatus=%s\nexcerpt=%s\n' "$verdict" "$step" "$status" "${excerpt:-}" >> "${GITHUB_OUTPUT:-/dev/stdout}"
  exit "$status"
fi

# ─── Outils communs ─────────────────────────────────────────────────────────────────────────────
tirer() {
  # L'image est épinglée par empreinte : la présence locale du même digest suffit.
  docker image inspect "$IMAGE" > /dev/null 2>&1 ||
    docker pull --quiet "$IMAGE" > "$log" 2>&1 || finish FAULT 'Catala 1.3.2 · docker pull' "$?"
}

# catala <étape> <motif du refus> <dossier monté> <commande…> : aucun réseau, lecture seule.
# Le dossier de construction s'appelle /b : clerk répète son chemin pour chaque dossier du projet dans une seule
# commande, limitée à 131 072 octets.
catala() {
  local etape=$1 refus=$2 dossier=$3 status=0
  shift 3
  docker run --rm --pull=never --network=none --read-only \
    --cpus="$(nproc)" --memory=3g --memory-swap=3g --pids-limit=256 \
    --tmpfs /tmp:rw,nodev,nosuid,size=128m,mode=1777 \
    --tmpfs /b:rw,nodev,nosuid,exec,size=1g,mode=1777 \
    -e CLERK_BUILD_DIR=/b -e CLERK_TARGET_DIR=/b/targets \
    -v "$dossier:/work:ro" -w /work "$IMAGE" "$@" > "$log" 2>&1 || status=$?
  case "$status" in
    0) ;;
    125|126|127) finish FAULT "Catala 1.3.2 · docker run ($etape)" "$status" ;;
    *) finish REJECTED "$refus" "$status" ;;
  esac
}
# clerk rend 0 quand il ne trouve aucun essai : un lot non vide doit en annoncer.
essaye() { grep -q 'ALL TESTS PASSED' "$log" || finish FAULT "$1 : aucun essai exécuté" 3; }

# Garde les éléments de LOT dont le rang revient à cette machine : la réunion des parties redonne la liste entière.
repartir() {
  local -a tout=("${LOT[@]}")
  local i
  LOT=()
  for ((i = rang - 1; i < ${#tout[@]}; i += total)); do LOT+=("${tout[$i]}"); done
}
[[ $rang =~ ^[0-9]+$ && $total =~ ^[0-9]+$ ]] && ((rang >= 1 && rang <= total)) || {
  echo "Partie $rang/$total illisible." >&2
  exit 2
}

# La base est une donnée de la porte, pas le HEAD de la branche du contributeur.
case "$GITHUB_EVENT_NAME" in
  pull_request)
    BASE_SHA=$(bash scripts/check-pr-base.sh "$PR_HEAD_SHA" 2> "$log") || finish FAULT 'base de la PR' "$?"
    ;;
  # Base calculée une fois pour toutes les machines. Se rabattre ici sur une autre base laisserait un fichier sans contrôle.
  push)
    [[ ${BASE_MAIN:-} =~ ^[0-9a-f]{40}$ ]] || finish FAULT 'base de main absente' 2
    BASE_SHA=$BASE_MAIN
    git cat-file -e "$BASE_SHA^{commit}" 2> /dev/null || git fetch --quiet --depth=1 origin "$BASE_SHA" 2> "$log" || finish FAULT 'base de main introuvable' 2
    ;;
  *) BASE_SHA=$(git rev-parse --verify HEAD 2> "$log") || finish FAULT 'instantané de corpus' "$?" ;;
esac

# Une PR ou une fusion qui n'ajoute que des fiches ou des traductions autonomes ne change ni les autres traductions, ni les
# oracles, ni les certificats. Tout autre changement, et la minuterie de chaque heure sur main, contrôlent tout.
ajouts=non
if [[ $GITHUB_EVENT_NAME == pull_request || $GITHUB_EVENT_NAME == push ]] && bash scripts/check-additions.sh "$BASE_SHA" > "$travail/ajouts"; then
  ajouts=oui
fi

# Les parties rejouent la portée pour éviter qu'un plan de lot devenu périmé ne réduise la validation.
if [[ -n ${LOT_HEAD:-} ]] && [[ $(git rev-parse --verify HEAD) != "$LOT_HEAD" ||
    ( ${LOT_COURT:-non} == oui && $ajouts != oui ) ]]; then
  finish FAULT 'portée du lot incohérente' 2
fi

case "$partie" in
  integrite)
    tirer &
    image=$!
    bun scripts/check-corpus-pr.ts --base "$BASE_SHA" > "$travail/integrite" 2>&1 || {
      status=$?
      wait "$image" || true
      cp "$travail/integrite" "$log"
      # Le commentaire reste court. Le journal donne aussi le début du lot en cas de troncature.
      if (( $(wc -l < "$log") > 30 || $(wc -c < "$log") > 4000 )); then
        head -c 65536 "$log" | tr -d '\r' | sed 's/^/| /'
        printf '\nFin du relevé ci-dessous. Pour tout relire, lancer bun scripts/check-corpus-pr.ts.\n'
      fi
      finish REJECTED 'Corpus · intégrité N1/N2/N3' "$status"
    }
    wait "$image" || exit "$?"

    # Fiches ajoutées ou modifiées par la PR : comparées à LEGI, interface vérifiée par Catala.
    if [[ $GITHUB_EVENT_NAME == pull_request ]]; then
      printf 'N1 · comparaison de %s à %s (fusion)\n' "$BASE_SHA" "$GITHUB_SHA"
      mkdir "$travail/fiches"
      status=0
      bun scripts/check-sheets.ts --base "$BASE_SHA" --emit-dir "$travail/fiches" > "$log" 2>&1 || status=$?
      case "$status" in
        0) ;;
        2) finish FAULT 'N1 · texte LEGI injoignable' "$status" ;;
        *) finish REJECTED 'N1 · fiches et texte LEGI' "$status" ;;
      esac
      tail -n 1 "$log"
      mapfile -d '' -t LOT < <(cd "$travail/fiches" && find . -name '*.catala_fr' -print0 | sort -z)
      if ((${#LOT[@]})); then
        chmod -R a+rX "$travail"
        # shellcheck disable=SC2016
        catala fiches 'N1 · interface des fiches' "$travail/fiches" \
          sh -c 'for f; do clerk typecheck --color=never "$f" || exit 1; done' sh "${LOT[@]}"
      fi
    fi
    [[ $ajouts == oui ]] && finish 'ACCEPTED (N1 Analysé)' 'N1 · fiches' 0

    # Noyau : chaque certificat est recalculé depuis les textes épinglés, puis Catala exécute les programmes engendrés.
    bun scripts/noyau.ts verifier > "$log" 2>&1 || finish REJECTED 'Noyau · certificats' "$?"
    tail -n 1 "$log"
    # Le rejeu ne lit que les fichiers de la PR : leurs textes sont comparés à LEGI, que la PR ne peut pas changer.
    status=0
    BDL_ORIGIN=https://bugdeloi.theonaciri.fr CI=true bun --no-env-file scripts/noyau.ts confronter --base "$BASE_SHA" > "$log" 2>&1 || status=$?
    case "$status" in
      0) ;;
      2) finish FAULT 'Noyau · LEGI injoignable' "$status" ;;
      *) finish REJECTED 'Noyau · textes LEGI' "$status" ;;
    esac
    tail -n 1 "$log"
    catala noyau 'Noyau · clerk test' "$PWD/certificats" sh -c 'clerk test --color=never */programme.catala_fr'
    essaye 'Noyau'
    finish 'ACCEPTED (N1 Analysé)' 'N1 · fiches et noyau' 0
    ;;

  traductions)
    if [[ $ajouts == oui ]]; then
      mapfile -d '' -t LOT < "$travail/ajouts"
    else
      mapfile -d '' -t LOT < <(cd corpus && find . -name '*.catala_fr' -printf '%P\0' | sort -z)
      # Une copie vide ou tronquée ne doit pas passer pour un corpus sans défaut.
      ((${#LOT[@]} >= 1000)) || finish FAULT 'N2 · corpus incomplet' 2
    fi
    repartir
    ((${#LOT[@]})) || finish SKIPPED 'N2 · rien à essayer sur cette machine' 0
    tirer
    chmod a+rX "$travail"
    printf 'N2 · %s fichiers sur cette machine (%s/%s)\n' "${#LOT[@]}" "$rang" "$total"
    # clerk répète chaque dossier du projet dans une seule commande, limitée en taille : un groupe de dossiers à la
    # fois, chacun dans sa propre copie (tools/stage-corpus.sh).
    mapfile -d '' -t LOT < <(printf '%s\0' "${LOT[@]}" | LC_ALL=C sort -z)
    : > "$travail/essais"
    groupes=0
    essayer() {
      local copie="$travail/copie$((++groupes))" f dir
      local -a chemins=()
      mkdir "$copie"
      tools/stage-corpus.sh corpus "$copie" "$@" > "$log" 2>&1 || finish REJECTED 'N2 · copie du corpus' "$?"
      for f; do
        dir=${f%/*}
        chemins+=("${dir//-/_}/${f##*/}")
      done
      catala traductions 'N2 · clerk test' "$copie" clerk test --color=never "${chemins[@]}"
      # Groupe par groupe : un groupe sans essai ne doit pas passer grâce aux autres.
      essaye 'N2'
      cat "$log" >> "$travail/essais"
    }
    groupe=() dossiers=0 precedent=''
    for f in "${LOT[@]}"; do
      if [[ ${f%/*} != "$precedent" ]]; then
        if ((dossiers == 500)); then
          essayer "${groupe[@]}"
          groupe=() dossiers=0
        fi
        precedent=${f%/*}
        dossiers=$((dossiers + 1))
      fi
      groupe+=("$f")
    done
    essayer "${groupe[@]}"
    cp "$travail/essais" "$log"
    finish 'ACCEPTED (N2 Compilé)' 'N2 · clerk test' 0
    ;;

  oracles)
    [[ $ajouts == oui ]] && finish SKIPPED 'N3 · aucun oracle touché' 0
    tirer &
    image=$!
    mkdir -m 755 "$travail/oracles"
    # Garder la liste hors du corpus copié. La redirection directe préserve l'échec du générateur.
    bun scripts/check-oracles.ts --emit-dir "$travail/oracles" > "$travail/liste" 2> "$travail/erreurs" || {
      status=$?
      wait "$image" || true
      cp "$travail/erreurs" "$log"
      finish REJECTED 'N3 · génération oracles' "$status"
    }
    wait "$image" || exit "$?"
    mapfile -t LOT < "$travail/liste"
    repartir
    ((${#LOT[@]})) || finish SKIPPED 'N3 · aucun oracle sur cette machine' 0
    # Même défaut et même limite de clerk pour les oracles : copie renommée, réduite aux dossiers utiles à cette machine.
    mkdir "$travail/copie"
    tools/stage-corpus.sh "$travail/oracles" "$travail/copie" "${LOT[@]}" > "$log" 2>&1 || finish REJECTED 'N3 · copie des oracles' "$?"
    for i in "${!LOT[@]}"; do
      f=${LOT[$i]}
      if [[ $f == */* ]]; then
        dir=${f%/*}
        LOT[i]=${dir//-/_}/${f##*/}
      fi
    done
    chmod a+rX "$travail"
    printf 'N3 · %s suites sur cette machine (%s/%s)\n' "${#LOT[@]}" "$rang" "$total"
    catala oracles 'N3 · oracles' "$travail/copie" clerk test -I . --color=never "${LOT[@]}"
    essaye 'N3'
    finish 'ACCEPTED (N2 Compilé + N3 Oracles)' 'N3 · oracles' 0
    ;;
  *)
    echo "Partie inconnue : $partie" >&2
    exit 2
    ;;
esac
