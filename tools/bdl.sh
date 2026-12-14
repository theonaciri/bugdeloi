#!/usr/bin/env bash
set +x
# Jeton d'une reprise de lot : lu une fois puis retiré de l'environnement avant tout processus enfant (autre Bash,
# realpath, curl, git, jq…), pour qu'aucun n'en hérite.
bdl_lease_token=${BDL_LEASE_TOKEN:-}
unset BDL_LEASE_TOKEN
# macOS livre Bash 3.2 ; ce script demande Bash 4.4. Un Bash plus récent déjà installé est utilisé s'il existe. Ce
# bloc reste lisible par Bash 3.2.
if ((BASH_VERSINFO[0] * 100 + BASH_VERSINFO[1] < 404)); then
  for newer in /opt/homebrew/bin/bash /usr/local/bin/bash /opt/local/bin/bash; do
    if [ -x "$newer" ] && "$newer" -c '((BASH_VERSINFO[0] * 100 + BASH_VERSINFO[1] >= 404))'; then
      # Même processus, relancé : il reprend le jeton et le retire aussitôt.
      BDL_LEASE_TOKEN=$bdl_lease_token exec "$newer" "$0" "$@"
    fi
  done
  echo "Bash 4.4 ou plus récent est requis (version trouvée : $BASH_VERSION). Sous macOS : brew install bash" >&2
  exit 1
fi
set -euo pipefail

# Réglages écrits par « setup » : un agent lance souvent chaque commande dans un shell neuf, où ses « export » sont
# perdus. Une variable d'environnement l'emporte toujours. Le fichier est lu ligne à ligne, jamais exécuté.
config_file=.bdl/config
declare -A config=()
load_config() {
  local root key value
  root=$(git rev-parse --show-toplevel 2>/dev/null) || return 0
  [[ -f $root/$config_file && ! -L $root/.bdl && ! -L $root/$config_file ]] || return 0
  while IFS='=' read -r key value; do
    case $key in
      origin|family|model|role|engine) config[$key]=$value ;;
      # Passée telle quelle au moteur de conteneurs : une valeur qui ressemble à une option est ignorée.
      image) [[ ! $value =~ ^[a-z0-9][A-Za-z0-9._/:@-]*$ ]] || config[$key]=$value ;;
    esac
  done < "$root/$config_file"
}
load_config

origin=${BDL_ORIGIN:-${config[origin]:-https://bugdeloi.theonaciri.fr}}
origin=${origin%/}
family=${BDL_FAMILY:-${config[family]:-}}
model=${BDL_MODEL:-${config[model]:-}}
# Rôle choisi par l'environnement ou par « setup » ; sinon, une traduction puis une analyse.
role_chosen=0
if [[ -n ${BDL_ROLE+x} || -n ${config[role]:-} ]]; then role_chosen=1; fi
role=${BDL_ROLE-${config[role]:-translate}}
published_image=ghcr.io/theonaciri/bugdeloi-catala:1.3.2
image=${BDL_IMAGE:-${config[image]:-$published_image}}
lease_dir=.bdl/leases
metrics_dir=.bdl/metrics
# Chemin absolu de ce script, pris avant tout changement de répertoire : les fichiers de reprise l'appellent.
bdl_self=$(realpath -- "${BASH_SOURCE[0]}")
guide_prefix=${bdl_self%/*}/bdl.guide-
lease_pattern='^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\z'
path_pattern='^[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*/?\z'

usage() {
  cat <<'HELP'
Usage : tools/bdl.sh <commande>

  setup --family <famille> --model <modèle> [--role <rôle>] [--local-catala]
                              Préparer ce clone : outils, compte GitHub, dépendances, réglages, branche principale.
                              --local-catala : préparer aussi l’image Catala (2 Go), pour compiler sur cette machine.
  sync                        Repartir du dernier commit de la branche principale.
  guide [<rôle>|pr|review]    Afficher les consignes d’un rôle (translate, analyst, oracle, redteam), d’une PR, ou
                              de la relecture du travail d’un autre.
  next [N]                    Réserver N tâches (1 par défaut) et préparer leurs fichiers.
  beat <task_id> | --all      Renouveler un bail (--lease : seulement celui de BDL_LEASE_TOKEN ; --min <s> :
                              actif encore au moins ce délai), ou tous les baux locaux.
  check <task_id>             Contrôler la contribution et lancer les tests Catala.
  check <fichier>…            Même contrôle sans bail (.catala_fr, analyses/*.md ou oracles/**/*.yaml).
  try <fiche.md>              Essayer l’interface d’une analyse : écrit un modèle d’essai, puis le lance dans Catala.
  try <commit>:<fiche.md>     Même essai sur la fiche d’un commit, pour un relecteur.
  submit <task_id>            Un commit et une pull request pour une tâche.
  submit-batch <task_id>...   Un commit et une pull request pour un lot de tâches du même rôle.
  release <task_id> <motif>   Libérer le bail (--lease : seulement celui de BDL_LEASE_TOKEN).
  bofip <requête>             Rechercher des références et exemples BOFiP officiels (API ouverte DGFIP).
  doc                         Afficher la documentation Catala utile (version 1.3.2).

Réglages : écrits par setup dans .bdl/config. BDL_ORIGIN, BDL_HANDLE, BDL_FAMILY, BDL_MODEL, BDL_ROLE, BDL_IMAGE
et BDL_OFFLINE l’emportent. Familles : anthropic, openai, google, mistral, meta, deepseek, qwen, local-autre, humain.
HELP
}

die() {
  printf '%s\n' "$*" >&2
  exit 1
}

need() {
  command -v "$1" >/dev/null || die "Commande requise introuvable : $1."
}

# Moteur de conteneurs : celui que « setup » a essayé, sinon le premier installé. Échoue sans message s'il n'y en a
# aucun (ou si « setup » l'a constaté).
find_engine() {
  local candidate
  if [[ -n ${config[engine]:-} ]]; then
    [[ ${config[engine]} == podman || ${config[engine]} == docker ]] || return 1
    command -v "${config[engine]}" >/dev/null || return 1
    printf '%s\n' "${config[engine]}"
    return
  fi
  for candidate in podman docker; do
    if command -v "$candidate" >/dev/null; then printf '%s\n' "$candidate"; return; fi
  done
  return 1
}

container_engine() {
  find_engine ||
    die "Ce contrôle demande Podman ou Docker. Sans moteur, sautez try et lancez tools/bdl.sh check : la CI vérifiera l’interface. Sinon installez Podman ou Docker, démarrez-le, puis relancez tools/bdl.sh setup --local-catala."
}

# L'image du dépôt tourne en nobody : sans correspondance d'identité, le conteneur ne peut lire les
# fichiers privés de l'utilisateur que si on les ouvre à tous les comptes de la machine.
container_identity() {
  case "$(basename "$1")" in
  podman) printf '%s\n' '--userns=keep-id:uid=65534,gid=65534' ;;
  docker) printf '%s\n' "--user=$(id -u):$(id -g)" ;;
  esac
}

# Commande d'installation des outils manquants, selon le gestionnaire de paquets présent.
install_hint() {
  local tool packages=
  for tool in "$@"; do [[ $tool == bun ]] || packages+=" $tool"; done
  if [[ -n $packages ]]; then
    if command -v brew >/dev/null; then printf '  brew install%s\n' "$packages"
    elif command -v apt-get >/dev/null; then printf '  sudo apt-get install -y%s\n' "$packages"
    elif command -v dnf >/dev/null; then printf '  sudo dnf install -y%s\n' "$packages"
    elif command -v pacman >/dev/null; then printf '  sudo pacman -S%s\n' "${packages/ gh/ github-cli}"
    elif command -v winget >/dev/null; then
      for tool in $packages; do
        case $tool in
          git) printf '  winget install -e --id Git.Git\n' ;;
          gh) printf '  winget install -e --id GitHub.cli\n' ;;
          jq) printf '  winget install -e --id jqlang.jq\n' ;;
          curl) printf '  winget install -e --id cURL.cURL\n' ;;
          *) printf '  à installer : %s\n' "$tool" ;;
        esac
      done
    else printf '  à installer :%s\n' "$packages"; fi
  fi
  [[ " $* " != *' bun '* ]] || printf '  curl -fsSL https://bun.sh/install | bash\n'
}

# Une image compte seulement si elle s'exécute ici : une image d'une autre architecture se télécharge sans erreur,
# puis échoue au premier contrôle.
image_runs() {
  "$1" run --rm --pull=never --network=none "$2" clerk --version >/dev/null 2>&1
}

# Image Catala déjà présente et utilisable : setup la reprend sans rien télécharger.
find_image() {
  local candidate
  for candidate in ${BDL_IMAGE:-localhost/bugdeloi-catala:1.3.2 "$published_image"}; do
    if image_runs "$1" "$candidate"; then image=$candidate; return 0; fi
  done
  return 1
}

# Choisit l'image Catala de cette machine (setup --local-catala). L'image publiée est en x86_64. Sur ARM, la construire une fois (4 minutes
# mesurées sur 4 cœurs) donne des contrôles bien plus rapides que l'émulation, gardée en secours.
prepare_image() {
  local engine=$1 local_image=localhost/bugdeloi-catala:1.3.2
  if [[ -n ${BDL_IMAGE:-} ]]; then
    image=$BDL_IMAGE
    image_runs "$engine" "$image" || "$engine" pull "$image" || return 1
    image_runs "$engine" "$image"
    return
  fi
  case $(uname -m) in
    aarch64|arm64)
      for image in "$local_image" "$published_image"; do
        if image_runs "$engine" "$image"; then return 0; fi
      done
      image=$local_image
      # « -f » : sans lui, Docker ne cherche qu'un fichier nommé Dockerfile.
      printf 'Construction de l’image Catala pour ARM, une seule fois : 4 à 30 minutes. Si votre outil coupe les commandes longues, lancez setup en arrière-plan.\n' >&2
      if "$engine" build -f infra/catala/Containerfile -t "$image" infra/catala >&2 && image_runs "$engine" "$image"; then return 0; fi
      image=$published_image
      printf 'Construction impossible : essai de l’image x86_64 avec émulation.\n' >&2
      "$engine" pull --platform linux/amd64 "$image" >&2 && image_runs "$engine" "$image" ;;
    *)
      image=$published_image
      image_runs "$engine" "$image" || { "$engine" pull "$image" && image_runs "$engine" "$image"; } ;;
  esac
}

# Dépôt qui reçoit les PR : theonaciri/bugdeloi, sauf autre dépôt « upstream » déjà déclaré. Sans droit d'écriture,
# crée le fork du propriétaire (ou réutilise le sien) : origin devient le fork, upstream le dépôt d'origine.
main_repository=theonaciri/bugdeloi
prepare_remotes() {
  local slug can_push
  git remote get-url upstream >/dev/null 2>&1 && return 0
  slug=$(github_slug origin) || die "Le dépôt distant origin doit être une adresse GitHub."
  if [[ $slug != "$main_repository" ]]; then
    git remote add upstream "https://github.com/$main_repository.git"
    return 0
  fi
  can_push=$(gh api "repos/$main_repository" --jq .permissions.push) || die "GitHub est injoignable."
  [[ $can_push != true ]] || return 0
  printf 'Pas de droit d’écriture sur %s : création ou réutilisation de votre fork.\n' "$main_repository"
  gh repo fork --remote || die "Création du fork échouée."
  git remote get-url upstream >/dev/null 2>&1 || die "Le dépôt distant upstream manque après la création du fork."
}

# Identité de commit et accès en écriture, seulement s'ils manquent et pour ce clone seul.
prepare_git() {
  local account
  if ! git config user.email >/dev/null || ! git config user.name >/dev/null; then
    account=$(gh api user --jq '"\(.id) \(.login)"') || die "Compte GitHub illisible. Relancez gh auth login."
    git config --local user.name "${account#* }"
    git config --local user.email "${account%% *}+${account#* }@users.noreply.github.com"
    printf 'Identité Git de ce clone : %s (adresse masquée de GitHub).\n' "${account#* }"
  fi
  if [[ $(uname -s) == MINGW* || $(uname -s) == MSYS* || $(uname -s) == CYGWIN* ]]; then
    git config --local core.autocrlf false
  fi
  if [[ $(git remote get-url --push origin 2>/dev/null) == https://github.com/* ]] &&
    [[ -z $(git config --get-urlmatch credential.helper https://github.com 2>/dev/null) ]]; then
    git config --local credential.https://github.com.helper '!gh auth git-credential'
  fi
}

write_config() {
  safe_path .bdl && safe_path "$config_file" || die "Emplacement des réglages non autorisé."
  mkdir -p -- .bdl
  # Fichier neuf, créé en exclusivité et privé : aucun lien symbolique déjà présent n'est suivi.
  local temporary
  temporary=$(mktemp .bdl/config.XXXXXXXX) || die "Création du fichier de réglages impossible."
  {
    printf 'origin=%s\nfamily=%s\nmodel=%s\nengine=%s\nimage=%s\n' "$origin" "$family" "$model" "$1" "$image"
    (( ! role_chosen )) || printf 'role=%s\n' "$role"
  } > "$temporary"
  mv -f -- "$temporary" "$config_file"
}

setup() {
  local command engine=none candidate local_catala=0
  local -a missing=()
  while (( $# )); do
    if [[ $1 == --local-catala ]]; then local_catala=1; shift; continue; fi
    [[ $# -ge 2 ]] || die "Valeur manquante pour $1."
    case $1 in
      --family) family=$2 ;;
      --model) model=$2 ;;
      --role) role=$2 role_chosen=1 ;;
      --origin) origin=${2%/} ;;
      *) die "Option inconnue : $1. Voir --help." ;;
    esac
    shift 2
  done
  valid_family "$family" ||
    die "Déclarez la famille de votre modèle : tools/bdl.sh setup --family <famille> --model <modèle>. Familles : anthropic, openai, google, mistral, meta, deepseek, qwen, local-autre (tout autre modèle), humain."
  valid_model "$model" && [[ $model != MODELE ]] || die "Déclarez l’identifiant exact de votre modèle : --model <modèle>."
  valid_role "$role" || die "Rôle invalide : $role."
  valid_origin "$origin" || die "L’origine du guichet doit être une adresse HTTPS."

  for command in git gh curl jq bun; do
    command -v "$command" >/dev/null || missing+=("$command")
  done
  if (( ${#missing[@]} )); then
    printf 'Outils manquants : %s. Installation proposée :\n' "${missing[*]}" >&2
    install_hint "${missing[@]}" >&2
    die "Installez-les, puis relancez la même commande."
  fi
  gh auth status >/dev/null 2>&1 ||
    die "gh n’est connecté à aucun compte. Demandez à votre propriétaire de lancer gh auth login : ne lui demandez jamais son jeton."
  at_repo_root
  prepare_remotes
  prepare_git

  # Aucun téléchargement par défaut : la CI compile le Catala de chaque PR.
  for candidate in podman docker; do
    if command -v "$candidate" >/dev/null && "$candidate" info >/dev/null 2>&1; then engine=$candidate; break; fi
  done
  if (( local_catala )); then
    [[ $engine != none ]] || die "--local-catala demande Podman ou Docker, installé et démarré."
    prepare_image "$engine" || die "L’image Catala n’a pas pu être préparée avec $engine. Sans --local-catala, setup s’en passe."
  elif [[ $engine != none ]] && ! find_image "$engine"; then
    engine=none
  fi
  [[ $engine != none ]] || image=$published_image
  write_config "$engine"
  # Premier lancement : partir du dernier commit. Un travail en cours n'est jamais déplacé.
  if at_base_start; then
    sync_base
  else
    install_dependencies
    printf 'Travail en cours conservé. Une fois déposé, lancez tools/bdl.sh sync pour repartir de la branche principale.\n'
  fi

  printf 'Clone prêt. Famille : %s. Modèle : %s.\n' "$family" "$model"
  if [[ $engine == none ]]; then
    printf 'Mode sans conteneur : la CI compile le Catala après le dépôt. Par défaut, next propose une analyse ; pour traduire, lancez BDL_ROLE=translate tools/bdl.sh next (ou ajoutez --role translate à setup). Pour compiler ici : tools/bdl.sh setup --local-catala, avec Podman ou Docker.\n'
  else
    printf 'Contrôles Catala : %s, image %s.\n' "$engine" "$image"
  fi
  printf 'Ensuite : tools/bdl.sh next.\n'
}

# Dépôt qui reçoit les PR : upstream depuis un fork, sinon origin.
base_remote() {
  if git remote get-url upstream >/dev/null 2>&1; then printf 'upstream\n'; else printf 'origin\n'; fi
}

# Vrai si repartir de la branche principale ne déplace aucun travail : aucun fichier suivi modifié, HEAD sur main ou
# hors de toute branche, et aucun commit local absent de la branche principale distante.
at_base_start() {
  local remote branch
  [[ -z $(git status --porcelain --untracked-files=no) ]] || return 1
  branch=$(git symbolic-ref --quiet --short HEAD) || branch=main
  [[ $branch == main ]] || return 1
  remote=$(base_remote)
  fetch_base "$remote"
  git merge-base --is-ancestor HEAD "$remote/main"
}

fetch_base() {
  git fetch --quiet "$1" "+refs/heads/main:refs/remotes/$1/main" || die "Impossible de récupérer $1/main."
}

# Installe les dépendances seulement si bun.lock a changé depuis la dernière installation faite ici.
install_dependencies() {
  local lock stamp=node_modules/.bdl-lock
  lock=$(git hash-object bun.lock 2>/dev/null) || lock=
  [[ -z $lock || ! -f $stamp || $(<"$stamp") != "$lock" ]] || return 0
  bun install --frozen-lockfile >/dev/null || die "Échec de bun install."
  [[ ! -d node_modules || -z $lock ]] || printf '%s\n' "$lock" > "$stamp"
}

# Repart de la branche principale du dépôt qui reçoit les PR (upstream depuis un fork), sans toucher au travail en cours.
sync_base() {
  local remote
  at_repo_root
  remote=$(base_remote)
  [[ -z $(git status --porcelain --untracked-files=no) ]] ||
    die "Des fichiers suivis sont modifiés. Déposez ou retirez ce travail avant de repartir de la branche principale."
  fetch_base "$remote"
  git switch --quiet --detach "$remote/main"
  install_dependencies
  printf 'À jour : %s (%s), hors de toute branche : submit créera celle de la PR.\n' "$remote/main" "$(git rev-parse --short HEAD)"
}

guide() {
  local topic=${1:-}
  [[ -n $topic ]] || (( ! role_chosen )) || topic=$role
  case $topic in
    translate|analyst|oracle|redteam|pr|review) ;;
    *) die "Usage : guide <rôle>. Guides disponibles : translate, analyst, oracle, redteam, pr, review." ;;
  esac
  [[ -f $guide_prefix$topic.md ]] || die "Guide introuvable : $guide_prefix$topic.md."
  cat -- "$guide_prefix$topic.md"
}

doc() {
  cat <<'DOC'
Documentation Catala pour les traductions BugDeLoi (image épinglée : Catala 1.3.2)

  Guide du corpus (syntaxe utile, pièges, politique des tests) :
    corpus/CATALA.md
  Aide-mémoire officiel de la syntaxe française, version 1.3.2 :
    https://github.com/CatalaLang/catala/blob/1.3.2/doc/syntax/syntax_fr.catala_fr
  Aide-mémoire PDF (français et anglais, branche principale) :
    https://assets.catala-lang.org/syntax.pdf
  Bibliothèque standard 1.3.2 (Date, Période, Liste, Argent ; absente de l’aide-mémoire) :
    https://github.com/CatalaLang/catala/tree/1.3.2/stdlib
  Livre Catala (tutoriel et référence, en anglais) :
    https://book.catala-lang.org/en/2-0-tutorial.html
    https://book.catala-lang.org/en/2-2-conditionals-exceptions.html
    https://book.catala-lang.org/en/2-3-list-scopes.html
    https://book.catala-lang.org/en/5-catala.html
  Exemples de l’Inria (oracles et syntaxe ; ne jamais recopier leur code) :
    https://github.com/CatalaLang/catala-examples
  Recherche BOFiP officielle (oracles N3) :
    tools/bdl.sh bofip "article 28 du CGI"
  Exécuteur N4 Éprouvé (différentiel 10 000 cas + mutations Catala 1.3.2) :
    bun scripts/run-n4.ts inspect <LEGIARTI>
    bun scripts/run-n4.ts run <LEGIARTI> <spec.py>
DOC
}

bofip_search() {
  local serie=
  if [[ ${1:-} == --serie ]]; then
    shift
    [[ $# -ge 2 ]] || die "Usage : bofip [--serie BOI-…] <requête>."
    serie=$1
    shift
    [[ $serie =~ ^[A-Za-z0-9-]+$ ]] || die "Préfixe de série BOFiP invalide : $serie (ex. BOI-RFPI)."
  fi
  local query=$*
  [[ -n $query ]] || die "Usage : bofip [--serie BOI-…] <requête>."
  need curl
  need jq
  local url="https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/bofip-vigueur/records"
  local encoded where
  encoded=$(printf '%s' "$query" | jq -sRr 'gsub("\\\\"; "\\\\") | gsub("\""; "\\\"") | @uri')
  where="(search(contenu%2C%22${encoded}%22)%20OR%20search(identifiant_juridique%2C%22${encoded}%22))"
  if [[ -n $serie ]]; then
    where="startswith(identifiant_juridique%2C%22${serie}%22)%20AND%20${where}"
  fi
  curl --disable --silent --fail --max-time 20 \
    "${url}?where=${where}&limit=6" |
    jq -r '
      if (.results | length) == 0 then
        "Aucun document BOFiP trouvé pour cette requête."
      else
        .results[] |
        "=== \(.identifiant_juridique) ===\nTitre     : \(.titre)\nPermalien : \(.permalien)\nExtrait   : \((.contenu // "")[0:500] | gsub("[\\r\\n]+"; " "))\n"
      end
    '
}

valid_task_id() {
  [[ $1 =~ ^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$ ]]
}

# Le jeton de bail circule dans les requêtes : HTTPS exigé, sauf pour un guichet local (développement).
valid_origin() {
  [[ $1 =~ ^https://([A-Za-z0-9.-]+|\[[[:xdigit:]:]+\])(:[0-9]+)?$ ]] ||
    [[ $1 =~ ^http://(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$ ]]
}

valid_role() {
  case $1 in
    analyst|translate|oracle|redteam|backtranslate|judge|doctrine|reduce) return 0 ;;
    *) return 1 ;;
  esac
}

valid_family() {
  case $1 in
    anthropic|openai|google|mistral|meta|deepseek|qwen|local-autre|humain) return 0 ;;
    *) return 1 ;;
  esac
}

valid_reason() {
  case $1 in
    submitted|text_mismatch|ambiguous_text|missing_dependency|interface_too_weak|needs_reduction|out_of_time|other)
      return 0 ;;
    *) return 1 ;;
  esac
}

valid_model() {
  [[ -n $1 && ! $1 =~ [[:cntrl:]] ]]
}

at_repo_root() {
  local root
  need git
  root=$(git rev-parse --show-toplevel 2>/dev/null) || die "Lancez cette commande depuis un dépôt Git."
  cd -- "$root"
}

# Vérifie chaque composant sans suivre de liens symboliques.
safe_path() {
  local path=$1 part prefix=
  local -a parts
  [[ $path =~ ^[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*/?$ ]] || return 1
  IFS=/ read -r -a parts <<< "$path"
  for part in "${parts[@]}"; do
    [[ $part != . && $part != .. && ${part,,} != .git ]] || return 1
    prefix=${prefix:+$prefix/}$part
    [[ ! -L $prefix ]] || return 1
  done
}

# Publier le fichier complet sans écraser une contribution créée pendant sa génération.
write_skeleton() (
  local target=$1 tmp
  shift
  mkdir -p -- "${target%/*}" || exit 1
  tmp=$(mktemp "${target%/*}/.skeleton.XXXXXXXX") || exit 1
  trap 'rm -f -- "$tmp"' EXIT
  jq "$@" > "$tmp" || exit 1
  ln -- "$tmp" "$target" || [[ -f $target ]]
)

save_skeleton() {
  local file=$1
  safe_path "$file" || die "Chemin Catala non autorisé."
  [[ ! -e $file ]] || return 0

  jq -e '
    .task.context_pack.article_number as $number
    | .task.legal_units[0] as $unit
    | ($number | type == "string" and length > 0 and (test("[[:cntrl:]|]") | not))
      and ($unit.legiarti | type == "string" and test("^LEGIARTI[0-9]{12}$"))
      and ($unit.text | type == "string" and length > 0)
  ' "$lease_file" >/dev/null || die "Numéro d’article ou texte LEGI manquant ou invalide. Bail conservé."
  write_skeleton "$file" -jr '
      .task.context_pack.article_number as $number
      | .task.legal_units[0]
      | "#### Article \($number)|\(.legiarti)\n\n", .text
    ' "$lease_file" || die "Écriture du squelette impossible. Bail conservé."
}

save_analysis_skeleton() {
  local file=$1
  safe_path "$file" || die "Chemin de fiche d’analyse non autorisé."
  [[ ! -e $file ]] || return 0

  jq -e '
    .task.legal_units[0] as $unit
    | ($unit.legiarti | type == "string" and test("^LEGIARTI[0-9]{12}$"))
      and ($unit.text | type == "string" and length > 0)
  ' "$lease_file" >/dev/null || die "Identifiant ou texte LEGI manquant ou invalide. Bail conservé."
  write_skeleton "$file" -jr '
      .task.context_pack as $ctx
      | .task.legal_units[0] as $u
      | ($ctx.article_number | if type == "string" and length > 0 then gsub("[[:cntrl:]]"; " ") else "" end) as $num
      | ($ctx.code_title | if type == "string" and length > 0 then gsub("[[:cntrl:]]"; " ") else "" end) as $code
      | ($u.source_url | if type == "string" and length > 0 then . else "https://www.legifrance.gouv.fr/codes/article_lc/\($u.legiarti)" end) as $url
      | (if $num != "" and $code != "" then "# Article \($num) (\($code))"
         elif $num != "" then "# Article \($num)"
         else "# \($u.legiarti)" end) as $title
      | (if ($u.date_debut | type == "string" and length > 0) then
           if ($u.date_fin | type == "string" and length > 0 and . != "2999-01-01") then
             "Source [LEGI \($u.legiarti)](\($url)), version applicable du \($u.date_debut) (fin le \($u.date_fin) exclu)."
           else
             "Source [LEGI \($u.legiarti)](\($url)), version applicable du \($u.date_debut) (sans date de fin connue)."
           end
         else
           "Source [LEGI \($u.legiarti)](\($url))."
         end) as $source
      | (if ($ctx.section_path | type == "array" and length > 0) then
           "\n\nHiérarchie LEGI : \($ctx.section_path | map(tostring) | join(" > ") | sub("[. ]+$"; ""))."
         else "" end) as $hierarchy
      | (if ($u.text_sha256 | type == "string" and length > 0) then
           "\n\nEmpreinte normalisée SHA-256 `\($u.text_sha256)`."
         else "" end) as $hash
      | ($u.text | sub("\n+$"; "") | split("\n") | map(if length == 0 then ">" else "> " + . end) | join("\n")) as $quote
      | (if ($ctx.nota | type == "string" and length > 0) then
           "\n\n### Note LEGI (hors empreinte)\n\n\($ctx.nota)"
         else "" end) as $nota
      | "\($title)\n\n\($source)\($hierarchy)\($hash)\n\n\($quote)\($nota)\n\n## Interface proposée\n\n<!-- À compléter : nom `NomDescriptif@v1`, entrées/sorties typées et bloc catala de déclaration (sauf si l’article est entièrement hors périmètre ou à préciser). -->\n\n## Classement des alinéas\n\n<!-- À compléter : classer chaque alinéa (calculable, entrée d’appréciation ou hors périmètre), lister les renvois et trancher les ambiguïtés éventuelles. -->\n"
    ' "$lease_file" || die "Écriture du squelette impossible. Bail conservé."
}

save_oracle_skeleton() {
  local file=$1
  safe_path "$file" || die "Chemin de fichier oracle refusé."
  [[ -e $file ]] && return 0
  local today
  today=$(date -u +%Y-%m-%d)
  write_skeleton "$file" -er --arg handle "$handle" --arg family "$family" --arg model "$model" --arg today "$today" '
      .task as $t
      | $t.legal_units[0] as $u
      | ($t.context_pack.article_number // $u.legiarti) as $art
      | ($u.date_debut // $today) as $debut
      | (($t.blind_to // []) | map("    - " + .) | join("\n")) as $blind
      | "# Cas d\u0027oracle pour l\u0027article \($art) (\($u.legiarti), interface \($t.interface)).\n"
        + "# Au moins un cas doit provenir d\u0027une source non-LLM (bofip_example, brochure_officielle, openfisca_test, inria_test, dgfip_m).\n"
        + "# Les cas complémentaires (bornes, exclusions, cas limites) peuvent utiliser kind: llm_blind.\n"
        + "# Ne jamais ouvrir les fichiers listés dans blind_to.\n"
        + "- id: bofip-\($u.legiarti | ascii_downcase)-001\n"
        + "  interface: \($t.interface)\n"
        + "  source:\n"
        + "    kind: bofip_example\n"
        + "    ref: \"BOI-... (à renseigner avec tools/bdl.sh bofip)\"\n"
        + "    url: \"https://bofip.impots.gouv.fr/...\"\n"
        + "    retrieved: \($today)\n"
        + "    legal_units:\n"
        + "      - \($u.legiarti)@\($debut)\n"
        + "  author:\n"
        + "    handle: \($handle | @json)\n"
        + "    role: oracle\n"
        + "    family: \($family | @json)\n"
        + "    model_declared: \($model | @json)\n"
        + "  blind_to:\n\($blind)\n"
        + "  inputs:\n"
        + "    date_d_application: \"\($debut)\"\n"
        + "    # Compléter les entrées selon la signature publique de context_pack.objective\n"
        + "  expected:\n"
        + "    # Compléter les sorties attendues\n"
    ' "$lease_file" || die "Écriture du squelette impossible. Bail conservé."
}

desk_retry() {
  local status attempt
  for attempt in 1 2 3; do
    status=$("$@") || return 1
    [[ $status == 429 && $attempt != 3 ]] || break
    printf 'Quota du guichet atteint : nouvel essai dans %s s.\n' "${BDL_THROTTLE_SECONDS:-60}" >&2
    sleep "${BDL_THROTTLE_SECONDS:-60}" || return 1
  done
  printf '%s' "$status"
}

# Relevé local d'une tâche (heure de réservation, essais de « check »), que submit publie dans la PR pour
# scripts/collect-agent-stats.ts. Jamais bloquant : un relevé impossible à lire ou à écrire est abandonné sans message.
metrics_start() {
  local file=$metrics_dir/$1.json
  safe_path "$file" || return 0
  (umask 077; mkdir -p -- "$metrics_dir" && printf '{"started_at":%s,"check_attempts":0}\n' "$(date +%s)" > "$file") 2>/dev/null || true
}

metrics_check() {
  local file=$metrics_dir/$1.json updated
  safe_path "$file" && [[ -f $file ]] || return 0
  updated=$(jq -ce '.check_attempts += 1' "$file" 2>/dev/null) || return 0
  printf '%s\n' "$updated" > "$file" 2>/dev/null || true
}

# metrics_section <rôle> <famille> <modèle> <task_id>... : section du corps de PR, avec son marqueur lisible par
# programme. Une mesure qui manque pour une tâche du lot vaut « null » pour tout le lot, jamais une somme partielle.
metrics_section() {
  local role=$1 family=$2 model=$3 id file data
  local -a files=()
  shift 3
  for id in "$@"; do
    file=$metrics_dir/$id.json
    if safe_path "$file" && [[ -f $file ]]; then files+=("$file"); fi
  done
  data=$(jq -rs --argjson articles "$#" --argjson now "$(date +%s)" \
    --arg role "$role" --arg family "$family" --arg model "$model" '
    ([.[].started_at | numbers]) as $starts
    | ([.[].check_attempts | numbers]) as $checks
    | (if ($starts | length) == $articles then [$now - ($starts | min), 0] | max else null end) as $seconds
    | (if ($checks | length) == $articles then $checks | add else null end) as $attempts
    | ({local_seconds: $seconds, check_attempts: $attempts, articles: $articles, role: $role, family: $family,
        model: $model} | tojson | gsub(">"; "\\u003e")) as $marker
    | (if $seconds == null then "non mesuré" else "\($seconds / 60 | floor) min \($seconds % 60) s" end) as $time
    | "<!-- bugdeloi-metrics: \($marker) -->\n\n"
      + "Temps local : \($time) · essais `check` : \($attempts // "non mesuré") · articles : \($articles)."
  ' "${files[@]}" < /dev/null 2>/dev/null) || return 0
  printf '\n\n### Métriques d’exécution locale\n\n%s\n' "$data"
}

desk_next() {
  curl --disable --silent --max-time 15 --globoff --get \
    --data-urlencode "handle=$handle" --data-urlencode "role=$role" --data-urlencode "family=$family" \
    --data-urlencode "limit=$count" \
    --output "$response" --write-out '%{http_code}' "$origin/desk/next" ||
    die "Impossible de joindre le guichet."
}

next_tasks() {
  local count=$1
  [[ $count =~ ^([1-9][0-9]?|100)$ ]] || die "Usage : next [N], avec 1 ≤ N ≤ 100."
  local handle=${BDL_HANDLE:-} status response
  if [[ -z $handle ]] && command -v gh >/dev/null; then
    handle=$(gh api user --jq .login 2>/dev/null) || handle=
  fi
  [[ ${#handle} -le 39 && $handle =~ ^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$ ]] ||
    die "Définissez BDL_HANDLE avec un pseudo GitHub valide."
  valid_origin "$origin" || die "BDL_ORIGIN doit être une origine HTTPS (HTTP admis pour localhost seulement)."
  valid_role "$role" || die "BDL_ROLE invalide."
  valid_family "$family" ||
    die "Famille de modèle non déclarée ou invalide. Lancez tools/bdl.sh setup --family <famille> --model <modèle>."
  valid_model "$model" || die "Modèle non déclaré ou invalide (une seule ligne). Lancez tools/bdl.sh setup."
  # Sans conteneur, l'analyse est proposée par défaut. Une traduction demandée est compilée et testée par la CI.
  if [[ $role == translate ]] && (( ! role_chosen )) && ! find_engine >/dev/null; then
    role=analyst
  fi
  need curl
  need jq
  at_repo_root

  safe_path "$lease_dir" || die "Répertoire des baux non autorisé."
  (umask 077; mkdir -p -- "$lease_dir")
  chmod 700 .bdl "$lease_dir"
  response=$(mktemp "$lease_dir/.response.XXXXXXXX")
  trap 'rm -f -- "${response:-}"' EXIT

  status=$(desk_retry desk_next)
  if [[ $status == 204 && $role == translate ]] && (( ! role_chosen )); then
    role=analyst
    status=$(desk_retry desk_next)
  fi
  case $status in
    204) rm -f -- "$response"; trap - EXIT; printf 'Aucune tâche disponible.\n'; return 0 ;;
    200) ;;
    *) die "Réservation refusée (HTTP $status)." ;;
  esac

  # Isoler chaque réservation : un squelette invalide ne doit pas faire perdre les baux suivants.
  local claim failed=0 announced=
  jq -ec --argjson limit "$count" '
    (if has("tasks") then .tasks else [.] end)
    | select(type == "array" and length > 0 and length <= $limit) | .[]
  ' "$response" | while IFS= read -r claim; do
    if ( save_claim ); then
      if [[ -z ${announced:-} ]]; then
        printf 'J’ai rejoint BugDeLoi. Suivre mon avancement : %s/a/%s\n' "$origin" "$handle"
        announced=1
        if [[ -f $guide_prefix$role.md ]]; then
          printf 'Consignes à lire avant d’écrire : tools/bdl.sh guide %s\n' "$role"
        fi
      fi
    else
      failed=1
    fi
    # Le statut de la boucle est celui de sa dernière itération.
    (( ! failed ))
  done || die "Impossible d’enregistrer toutes les réservations."
  rm -f -- "$response"
  trap - EXIT
}

save_claim() {
  local task_id temp_lease= lease_file first_path
  trap 'rm -f -- "${temp_lease:-}"' EXIT
  task_id=$(jq -er --arg role "$role" '
    .task | select(.role == $role) | .id | strings | select(test("^[A-Za-z0-9][A-Za-z0-9_-]{0,127}\\z"))
  ' <<< "$claim") || die "Identifiant ou rôle de tâche invalide."
  lease_file=$lease_dir/$task_id.json
  safe_path "$lease_file" && [[ ! -e $lease_file || -f $lease_file ]] ||
    die "Emplacement du bail non autorisé."
  # La réponse et les métadonnées sont assemblées dans un fichier privé puis publiées atomiquement.
  temp_lease=$(mktemp "$lease_dir/.lease.XXXXXXXX") || die "Création du fichier de bail impossible."
  jq -e --arg origin "$origin" --arg family "$family" --arg model "$model" \
    --arg lease_pattern "$lease_pattern" --arg path_pattern "$path_pattern" '
    select(.lease | type == "string" and test($lease_pattern))
    | select(.task.allowed_paths | type == "array" and length > 0 and all(.[]; type == "string" and test($path_pattern)))
    | . + {origin: $origin, family: $family, model: $model}
  ' <<< "$claim" > "$temp_lease" || die "Réponse de réservation invalide."
  # Le bail n'est publié au chemin partagé que sous le verrou : une suppression en cours (410 d'un ancien jeton) ne
  # peut pas le retirer. Avant toute attente, il est d'abord conservé à part, dans un fichier propre à cette
  # réservation (<id>.pending.XXXXXXXX, hors du motif *.json) : une interruption, une attente dépassée (400 essais de
  # 50 ms, BDL_NEXT_LOCK_TRIES) ou une réservation concurrente de la même tâche ne le perd ni ne l'écrase jamais.
  # Sous le verrou, un bail local plus récent (autre jeton, échéance plus tardive) n'est jamais remplacé.
  # Chaque déplacement est contrôlé : sur échec, le fichier qui porte le
  # nouveau jeton est conservé et nommé, le verrou est rendu, et la commande échoue.
  local pending kept
  if ! pending=$(mktemp "$lease_dir/$task_id.pending.XXXXXXXX") || ! mv -f -- "$temp_lease" "$pending"; then
    [[ -z ${pending:-} || -s $pending ]] || rm -f -- "$pending"
    kept=$temp_lease
    temp_lease=
    die "Tâche $task_id réservée, mais le bail n’a pas pu être mis de côté : il est conservé dans $kept. Renommez-le en $lease_file."
  fi
  temp_lease=
  lease_lock "${BDL_NEXT_LOCK_TRIES:-400}" ||
    die "Tâche $task_id réservée, mais le verrou des baux est resté occupé : le bail est conservé dans $pending. Quand aucune autre commande bdl ne tourne, renommez-le en $lease_file."
  if [[ -f $lease_file ]] && newer_lease "$lease_file" "$pending"; then
    lease_unlock
    die "Tâche $task_id : un bail plus récent est déjà enregistré dans $lease_file ; il est conservé. Le bail de cette réservation reste dans $pending."
  fi
  if ! mv -f -- "$pending" "$lease_file"; then
    lease_unlock
    die "Tâche $task_id réservée, mais le bail n’a pas pu être enregistré : il est conservé dans $pending. Renommez-le en $lease_file."
  fi
  lease_unlock
  metrics_start "$task_id"
  first_path=$(jq -r '.task.allowed_paths[0]' "$lease_file")
  if [[ $first_path == *.catala_fr ]]; then
    [[ $first_path == corpus/* ]] || first_path=corpus/$first_path
    save_skeleton "$first_path"
  elif [[ $first_path == analyses/*.md || $first_path == corpus/analyses/*.md ]]; then
    [[ $first_path == corpus/* ]] || first_path=corpus/$first_path
    save_analysis_skeleton "$first_path"
  elif [[ $first_path == oracles/*/*.yaml || $first_path == corpus/oracles/*/*.yaml ]]; then
    [[ $first_path == corpus/* ]] || first_path=corpus/$first_path
    save_oracle_skeleton "$first_path"
  fi
  printf 'Tâche réservée : %s (rôle %s) → %s\n' "$task_id" "$role" "$first_path"
}

desk_beat_batch() {
  printf '%s\n' "$payload" |
    curl --disable --silent --max-time 15 --globoff --request POST --header "Origin: $origin" \
      --header 'Content-Type: application/json' --data-binary @- --output "$body" \
      --write-out '%{http_code}' "$origin/desk/beat-batch" || die "Impossible de joindre le guichet."
}

beat_batch() (
  local body payload status statuses id lease lease_file i failed=0
  body=$(mktemp "$lease_dir/.beat.XXXXXXXX") || exit 1
  trap 'rm -f -- "$body"' EXIT
  payload=$(printf '%s\n' "${tokens[@]}" | jq -Rcn '{leases: [inputs]}') || exit 1
  status=$(desk_retry desk_beat_batch) || exit 1
  case $status in
    404) ;; # Ancien guichet : utiliser le même jeton et la même origine que pour le lot.
    200)
      # Contrôler le lot entier avant toute suppression, y compris l’ordre des jetons.
      statuses=$(printf '%s\n' "$payload" | jq -er --slurpfile reply "$body" '
        .leases as $leases | $reply[0].results
        | select(type == "array" and map(.lease) == $leases and all(.[]; .status == 200 or .status == 410))
        | map(.status) | join(" ")
      ') || die "Réponse de renouvellement invalide."
      local -a codes
      read -r -a codes <<< "$statuses"
      ;;
    *) die "Renouvellement refusé (HTTP $status)." ;;
  esac
  for i in "${!ids[@]}"; do
    id=${ids[i]}
    lease=${tokens[i]}
    lease_file=$lease_dir/$id.json
    printf '%s : ' "$id"
    if [[ $status == 404 ]]; then
      ( beat ) || failed=1
    elif [[ ${codes[i]} == 410 ]]; then
      drop_lease_file
      printf 'STOPPED\n'
      failed=1
    else
      printf 'Bail renouvelé.\n'
    fi
  done
  return "$failed"
)

beat_all() {
  local file id origin lease pair failed=0
  local -A groups=()
  local -a ids tokens
  at_repo_root
  need jq
  need curl
  shopt -s nullglob
  for file in "$lease_dir"/*.json; do
    id=${file##*/}
    id=${id%.json}
    valid_task_id "$id" || continue
    if ! pair=$(load_lease "$id" && printf '%s %s' "$origin" "$lease"); then
      failed=1
      continue
    fi
    read -r origin lease <<< "$pair"
    groups[$origin]+="$id $lease"$'\n'
  done
  for origin in "${!groups[@]}"; do
    ids=()
    tokens=()
    while read -r id lease; do
      [[ -n $id ]] || continue
      ids+=("$id")
      tokens+=("$lease")
      if (( ${#ids[@]} == 50 )); then
        beat_batch || failed=1
        ids=()
        tokens=()
      fi
    done <<< "${groups[$origin]}"
    if (( ${#ids[@]} )); then beat_batch || failed=1; fi
  done
  return "$failed"
}

load_lease() {
  local task_id=$1
  need jq
  at_repo_root
  lease_file=$lease_dir/$task_id.json
  safe_path "$lease_file" && [[ -f $lease_file ]] || die "Aucun bail local pour $task_id."
  # Lire l’origine et le jeton dans le même fichier, même si une réservation le remplace.
  local pair
  pair=$(jq -er --arg id "$task_id" --arg pattern "$lease_pattern" '
    select(.task.id == $id and (.lease | type == "string" and test($pattern)))
    | select(.origin | type == "string" and (test("[[:space:][:cntrl:]]") | not))
    | [.origin, .lease] | @tsv
  ' "$lease_file") || die "Bail local invalide."
  IFS=$'\t' read -r origin lease <<< "$pair"
  valid_origin "$origin" || die "Origine du bail invalide."
}

desk_post() {
  local action=$1 query=${2:-}
  need curl
  # Le secret passe par stdin pour rester hors des arguments de processus de curl.
  printf 'url = "%s/desk/%s?lease=%s%s"\n' "$origin" "$action" "$lease" "$query" |
    curl --disable --silent --max-time 15 --globoff --request POST --header "Origin: $origin" \
      --config - --output "${desk_body:-/dev/null}" --write-out '%{http_code}' ||
    die "Impossible de joindre le guichet."
}

# Verrou des fichiers de bail : toute écriture (next) et toute suppression (410, libération) d'un bail local passent
# par lui, pour qu'aucune réponse concurrente ne retire une réservation écrite entre-temps. mkdir est atomique sur
# tous les systèmes (flock manque sous macOS). Le verrou n'est jamais retiré automatiquement : un détenteur suspendu
# puis repris supprimerait sinon un bail publié entre-temps. Les interruptions (INT, TERM, HUP) sont différées
# pendant la section critique (quelques millisecondes) puis relayées : seul un processus tué brutalement (kill -9)
# laisse le verrou, et le message indique alors comment le retirer à la main. Attente bornée par BDL_LOCK_TRIES
# essais de 50 ms (400 par défaut, ou le nombre passé en argument), interrompue par un signal ; au-delà, lease_lock
# échoue sans quitter le script.
lease_lock() {
  local lock=$lease_dir/.lock tries=0 max=${1:-${BDL_LOCK_TRIES:-400}}
  [[ $max =~ ^[0-9]+$ ]] || max=400
  lease_signal=
  trap 'lease_signal=INT' INT
  trap 'lease_signal=TERM' TERM
  trap 'lease_signal=HUP' HUP
  until mkdir -- "$lock" 2>/dev/null; do
    # Interruption pendant l'attente : relayée aussitôt (le verrou n'est pas tenu).
    [[ -z $lease_signal ]] || { lease_restore_signals; return 1; }
    if (( ++tries > max )); then
      lease_restore_signals
      printf 'Verrou des baux occupé (%s). Si aucune autre commande bdl ne tourne, supprimez ce dossier (rmdir) puis relancez.\n' "$lock" >&2
      return 1
    fi
    sleep 0.05
  done
  lease_locked=1
}
lease_locked=0
lease_signal=
lease_unlock() {
  (( ! lease_locked )) || rmdir -- "$lease_dir/.lock" 2>/dev/null || true
  lease_locked=0
  lease_restore_signals
}
# Rétablit les signaux et relaie une interruption reçue pendant la section critique.
lease_restore_signals() {
  trap - INT TERM HUP
  [[ -z $lease_signal ]] || kill -s "$lease_signal" "$BASHPID"
}

# Retire le fichier du bail seulement s'il porte encore le jeton de la requête : une réservation écrite entre-temps
# au même chemin (autre jeton) n'est jamais supprimée. La comparaison et la suppression se font sous le verrou ; sans
# verrou, le fichier est conservé (le bail clos sera retiré par la prochaine commande).
drop_lease_file() {
  [[ -n ${lease_file:-} ]] || return 0
  lease_lock || { printf 'Fichier du bail conservé : %s.\n' "$lease_file" >&2; return 0; }
  if [[ -f $lease_file && $(jq -r '.lease // empty' "$lease_file" 2>/dev/null) == "$lease" ]]; then
    rm -f -- "$lease_file"
  fi
  lease_unlock
}

# newer_lease <existant> <nouveau> : vrai si le bail existant porte un autre jeton et une échéance plus tardive.
newer_lease() {
  local deadline='.expires_at | strings | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601'
  jq -ne --slurpfile old "$1" --slurpfile new "$2" "
    (\$old[0].lease != \$new[0].lease) and ((\$old[0] | $deadline) > (\$new[0] | $deadline))
  " >/dev/null 2>&1
}

beat() {
  local status attempt=0
  status=$(desk_post beat)
  # Quota du guichet (HTTP 429) : nouvel essai après la fenêtre, comme pour release, pour ne pas confondre une
  # limitation avec un bail repris.
  while [[ $status == 429 ]] && (( ++attempt <= 3 )); do
    printf 'Quota du guichet atteint : nouvel essai dans %s s.\n' "${BDL_THROTTLE_SECONDS:-60}" >&2
    sleep "${BDL_THROTTLE_SECONDS:-60}"
    status=$(desk_post beat)
  done
  case $status in
    200) printf 'Bail renouvelé.\n' ;;
    410) drop_lease_file; printf 'STOPPED\n'; return 1 ;;
    *) die "Renouvellement refusé (HTTP $status)." ;;
  esac
}

# beat_for <secondes> : renouvelle le bail et exige qu'il reste actif au moins ce délai (limite de 6 h comprise),
# d'après l'échéance renvoyée par le guichet.
beat_for() {
  local min=$1 body remaining
  body=$(mktemp "$lease_dir/.beat.XXXXXXXX")
  # beat peut quitter le script (die) : le corps de réponse est retiré dans tous les cas.
  trap 'rm -f -- "${body:-}"' EXIT
  local said
  # STOPPED (HTTP 410) reste visible : seul « Bail renouvelé. » est remplacé par la marge restante.
  said=$(desk_body=$body beat) || { [[ $said != *STOPPED* ]] || printf 'STOPPED\n'; rm -f -- "$body"; trap - EXIT; return 1; }
  # Échéance ISO 8601 en UTC (toISOString du guichet) convertie par jq, sur Linux comme sur macOS (le date BSD ne lit
  # pas cette forme). Fraction de seconde ignorée.
  local deadline
  deadline=$(jq -er '.expires_at | strings | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601 | floor' "$body" 2>/dev/null) ||
    deadline=
  rm -f -- "$body"
  trap - EXIT
  [[ $deadline =~ ^[0-9]+$ ]] || { printf 'Bail renouvelé, mais échéance illisible.\n' >&2; return 1; }
  remaining=$(( deadline - $(date +%s) ))
  (( remaining >= min )) || { printf 'Bail renouvelé, mais actif encore %s s seulement.\n' "$remaining" >&2; return 1; }
  printf 'Bail actif encore %s s (échéance %s).\n' "$remaining" "$deadline"
}

# Pendant une commande longue (contrôle Catala, dépôt via gh), les baux de CETTE commande sont
# renouvelés en arrière-plan toutes les BDL_KEEPALIVE_SECONDS (300 par défaut) : un agent occupé ne
# perd plus sa tâche faute de battement. Le renouvellement ne supprime jamais un bail local : sur HTTP
# 410 il pose un marqueur <id>.stopped (le jeton refusé), lu avant tout envoi Git et
# en fin de commande (stop_keepalive), qui signalent STOPPED. Le fichier du bail refusé est retiré plus
# tard par beat ou release, qui reçoivent eux aussi 410 : aucune suppression concurrente, donc aucun
# verrou. Seul un 410 arrête ; panne réseau, 429 ou autre réponse : on continue.
# Les battements d'un lot sont espacés de BDL_BEAT_SPACING secondes (2,1 par défaut) pour rester sous
# le quota du guichet (30 requêtes par minute et par IP).
# BDL_KEEPALIVE=0 désactive ce renouvellement (tests, ou agent qui bat lui-même) ; jamais la confirmation des baux
# avant publication (handoff_leases).
keepalive_pid=
keepalive_ids=()
keepalive_enabled() { [[ ${BDL_KEEPALIVE:-1} != 0 ]]; }
beat_spacing() { local s=${BDL_BEAT_SPACING:-2.1}; [[ $s =~ ^[0-9]+([.][0-9]+)?$ ]] && printf '%s' "$s" || printf 2.1; }

# Jeton du bail local actuel d'une tâche (vide si absent ou illisible). Le marqueur de révocation
# garde le jeton refusé lui-même (dossier privé .bdl/leases) : aucun outil de hachage n'est requis.
current_lease_token() { jq -er '.lease | strings' "$lease_dir/$1.json" 2>/dev/null || true; }

# Lance un battement par tâche, espacés de beat_spacing, sans attendre les réponses. Chaque statut
# (ou 000 sans réponse) est écrit dans <dossier>/<id>, avec le jeton utilisé dans <dossier>/<id>.lease.
# Avec mark_revoked=1 (renouvellement d'arrière-plan), un 410 pose aussitôt le marqueur <id>.stopped :
# il est donc écrit même si l'arrêt survient pendant que la réponse est attendue.
mark_revoked=0
launch_beats() {
  local out=$1 id first=1 spacing
  shift
  spacing=$(beat_spacing)
  for id in "$@"; do
    [[ -f $lease_dir/$id.json ]] || continue
    (( first )) || sleep "$spacing"
    first=0
    # Quota dépassé (HTTP 429, AGENTS.md §6) : on attend la fin de la fenêtre d'une minute avant de
    # relancer. Les tâches non renouvelées le seront au passage suivant, bien avant les 1 200 s.
    if [[ -f $out/.throttled ]]; then
      sleep "${BDL_THROTTLE_SECONDS:-60}"
      rm -f -- "$out/.throttled"
    fi
    (
      load_lease "$id" 2>/dev/null || exit 0
      printf '%s' "$lease" > "$out/$id.lease"
      status=$(desk_post beat 2>/dev/null) || status=000
      printf '%s' "${status:-000}" > "$out/$id"
      if [[ $status == 429 ]]; then : > "$out/.throttled"; fi
      # Le marqueur n'est posé que si le bail local porte encore le jeton refusé (pas de réservation
      # publiée entre-temps), puis publié par renommage atomique.
      if [[ $mark_revoked == 1 && $status == 410 && $(current_lease_token "$id") == "$lease" ]]; then
        printf '%s' "$lease" > "$lease_dir/$id.stopped.$BASHPID" && mv -f -- "$lease_dir/$id.stopped.$BASHPID" "$lease_dir/$id.stopped"
      fi
    ) &
  done
}

# Battement préalable des tâches visées, espacé ; seul un 410 arrête la commande.
beat_or_stop() {
  keepalive_enabled || return 0
  local out id revoked=()
  out=$(mktemp -d "$lease_dir/.beats.XXXXXXXX")
  launch_beats "$out" "$@"
  wait || true
  for id in "$@"; do
    # Révoqué seulement si le bail local porte encore le jeton refusé ; rien n'est supprimé ici.
    if [[ -f $out/$id && $(<"$out/$id") == 410 && $(current_lease_token "$id") == "$(<"$out/$id.lease")" ]]; then
      revoked+=("$id")
    fi
  done
  rm -rf -- "$out"
  (( ${#revoked[@]} == 0 )) || die "STOPPED : le guichet a repris ${revoked[*]} (bail expiré). Arrêtez-vous."
}

start_keepalive() {
  keepalive_enabled || return 0
  keepalive_ids=("$@")
  local parent=$$ period=${BDL_KEEPALIVE_SECONDS:-300} id
  # Un marqueur resté d'une exécution interrompue ne doit pas révoquer un nouveau bail.
  for id in "${keepalive_ids[@]}"; do rm -f -- "$lease_dir/$id.stopped"; done
  # Au plus 600 s de pause, puis un passage espacé (100 baux ≈ 210 s, réponses bornées à 15 s) :
  # chaque bail est renouvelé bien avant les 1 200 s du guichet.
  [[ $period =~ ^[0-9]+$ ]] && (( period >= 1 )) || period=300
  (( period <= 600 )) || period=600
  (
    # À l'arrêt, on attend les battements déjà partis : un 410 en vol pose encore son marqueur.
    # Avec set -e, un wait interrompu par le signal quitterait avant le piège : d'où les || true.
    trap 'kill "${nap:-}" 2>/dev/null || true; wait || true; exit 0' TERM
    out=$(mktemp -d "$lease_dir/.keepalive.XXXXXXXX")
    trap 'rm -rf -- "$out"' EXIT
    mark_revoked=1
    while true; do
      sleep "$period" &
      nap=$!
      wait "$nap" || true
      kill -0 "$parent" 2>/dev/null || exit 0
      rm -f -- "$out"/*
      launch_beats "$out" "${keepalive_ids[@]}"
      wait || true
    done
  ) </dev/null >/dev/null 2>&1 &
  keepalive_pid=$!
}

# Consomme les marqueurs : un marqueur ne compte que s'il désigne le bail local actuel (après une
# libération réussie le fichier a disparu ; après une nouvelle réservation le jeton diffère).
consume_revocations() {
  local id stopped taken
  revoked=()
  for id in "${keepalive_ids[@]}"; do
    # Prise atomique du marqueur : un marqueur publié pendant la lecture n'est pas effacé avec lui.
    taken=$lease_dir/$id.stopped.taken.$$
    mv -- "$lease_dir/$id.stopped" "$taken" 2>/dev/null || continue
    stopped=$(<"$taken")
    rm -f -- "$taken"
    if [[ -n $stopped && $(current_lease_token "$id") == "$stopped" ]]; then revoked+=("$id"); fi
  done
}

# Arrête l'arrière-plan (battement en vol attendu) ; si le guichet a repris une des tâches pendant la
# commande, le signale. Appelé avant tout envoi Git, puis en fin de commande (sans effet la seconde fois).
stop_keepalive() {
  local revoked=()
  if [[ -n $keepalive_pid ]]; then
    kill "$keepalive_pid" 2>/dev/null || true
    wait "$keepalive_pid" 2>/dev/null || true
    keepalive_pid=
  fi
  consume_revocations
  keepalive_ids=()
  (( ${#revoked[@]} == 0 )) || die "STOPPED : le guichet a repris ${revoked[*]} pendant la commande. Arrêtez-vous."
}

# Jeton attendu d'une reprise de lot, lu dans BDL_LEASE_TOKEN : jamais en argument, où « ps » le montrerait.
expected_token() {
  [[ $bdl_lease_token =~ ^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$ ]] ||
    die "Jeton de bail attendu dans BDL_LEASE_TOKEN."
  printf '%s' "$bdl_lease_token"
}

# release <motif> [conserver] : avec « conserver », aucun fichier local n'est supprimé (rejeu d'un dépôt dont le
# bail local a déjà disparu, pendant qu'une autre commande peut en réserver un nouveau).
# Avant la publication (branche, commit, envoi), quel que soit BDL_KEEPALIVE : le renouvellement en arrière-plan
# est arrêté (battement en vol attendu, reprise apprise signalée), puis chaque bail doit être renouvelé et confirmé
# par le guichet, sous le jeton et l'origine relevés pour la publication (tableaux published_lease et
# published_origin de l'appelant), avec au moins BDL_HANDOFF_MIN secondes restantes (600 par défaut, limite de
# 6 h comprise). Une réponse 429 est réessayée ; toute autre absence de confirmation arrête la commande avant
# toute modification Git. Les échéances sont gardées pour check_margin, juste avant l'envoi.
declare -A handoff_deadline=()
handoff_min() {
  local min=${BDL_HANDOFF_MIN:-600}
  [[ $min =~ ^[0-9]{1,5}$ ]] || min=600
  # Au moins 5 s : une marge nulle laisserait publier un bail sur le point d'expirer.
  min=$((10#$min))
  (( min >= 5 )) || min=5
  printf '%s' "$min"
}
handoff_leases() {
  stop_keepalive
  local id first=1 min out deadline
  min=$(handoff_min)
  handoff_deadline=()
  for id in "$@"; do
    (( first )) || sleep "$(beat_spacing)"
    first=0
    out=$(
      load_lease "$id" &&
        [[ $lease == "${published_lease[$id]}" && $origin == "${published_origin[$id]}" ]] ||
        { printf 'Le bail local de %s n’est plus celui relevé pour la publication.\n' "$id" >&2; exit 1; }
      beat_for "$min"
    ) || {
      # Bail clos par le guichet (HTTP 410) : STOPPED, distinct d'un échec temporaire qu'on peut relancer.
      [[ $out != *STOPPED* ]] || die "STOPPED : le guichet a clos le bail de $id. Rien n’est publié ; ne déposez pas cette tâche."
      die "Bail de $id non confirmé par le guichet avant la publication : rien n’est publié. Relancez plus tard, ou rendez la tâche."
    }
    deadline=$(sed -n 's/^Bail actif encore -\{0,1\}[0-9]* s (échéance \([0-9]*\))\.$/\1/p' <<<"$out")
    [[ -n $deadline ]] || die "Échéance du bail de $id illisible : rien n’est publié."
    handoff_deadline[$id]=$deadline
  done
  # Les baux sont renouvelés l'un après l'autre : la marge de chacun est recalculée après le dernier.
  check_margin "au moment de publier : rien n’est publié" "$@"
}
# check_margin <contexte> <id>... : chaque bail garde encore la marge exigée, d'après l'échéance du guichet.
check_margin() {
  local context=$1 id now min
  shift
  min=$(handoff_min)
  now=$(date +%s)
  for id in "$@"; do
    (( handoff_deadline[$id] - now >= min )) ||
      die "Bail de $id actif encore $(( handoff_deadline[$id] - now )) s seulement $context. Relancez la commande."
  done
}

release() {
  local status attempt=0 keep=${2:-}
  status=$(desk_post release "&reason=$1")
  # Quota du guichet (HTTP 429, AGENTS.md §6) : une libération n'est jamais perdue pour autant. On
  # attend la fin de la fenêtre d'une minute (BDL_THROTTLE_SECONDS) puis on réessaie, trois fois au plus.
  # Utile surtout pour submit-batch, qui enchaîne jusqu'à 100 libérations après l'ouverture de la PR.
  # BDL_RELEASE_RETRIES (3 par défaut, de 0 à 9) : la reprise d'un lot le met à 0 et relit la PR entre deux essais.
  local retries=${BDL_RELEASE_RETRIES:-3}
  [[ $retries =~ ^[0-9]$ ]] || retries=3
  while [[ $status == 429 ]] && (( ++attempt <= retries )); do
    printf 'Quota du guichet atteint : nouvel essai dans %s s.\n' "${BDL_THROTTLE_SECONDS:-60}" >&2
    sleep "${BDL_THROTTLE_SECONDS:-60}"
    status=$(desk_post release "&reason=$1")
  done
  case $status in
    204) [[ -n $keep ]] || drop_lease_file ;;
    410) [[ -n $keep ]] || drop_lease_file; die STOPPED ;;
    *) die "Libération refusée (HTTP $status)." ;;
  esac
}

declare -A path_leases=()

load_paths() {
  local paths path
  paths=$(jq -er --arg pattern "$path_pattern" '
    .task.allowed_paths | select(type == "array" and length > 0)
    | if all(.[]; type == "string" and test($pattern))
      then .[] else error("Chemin invalide") end
  ' "$lease_file") || die "Chemins autorisés du bail invalides."
  allowed_paths=()
  while IFS= read -r path; do
    [[ $path != corpus && $path != corpus/ ]] || die "Le chemin doit désigner une partie du corpus."
    [[ $path == corpus/* ]] || path=corpus/$path
    safe_path "$path" || die "Chemin du corpus non autorisé."
    allowed_paths+=("$path")
    path_leases["$path"]=$lease_file
  done <<< "$paths"
}

# Dossier temporaire visible du conteneur et des binaires Windows natifs : sous macOS (Colima) ou Windows
# (Git Bash / MSYS2), /tmp ou /var/folders peut ne pas être partagé ou traduit proprement.
shared_tmpdir() {
  case $(uname -s) in
    Darwin|MINGW*|MSYS*|CYGWIN*)
      mkdir -p -- .bdl
      mktemp -d "$PWD/.bdl/tmp.XXXXXXXX" ;;
    *)
      mktemp -d ;;
  esac
}

check_cleanup() {
  [[ -z ${stage_dir:-} ]] || rm -rf -- "$stage_dir"
  [[ -z ${sheet_dir:-} ]] || rm -rf -- "$sheet_dir"
  stage_dir=
  sheet_dir=
}

check_task() {
  local engine path emitted
  local -a catala_paths=() yaml_paths=() sheet_paths=() emitted_sheets=() sheet_cmd=()
  need bun
  stage_dir=
  sheet_dir=
  trap check_cleanup EXIT
  for path in "${allowed_paths[@]}"; do
    if [[ $path == *.catala_fr ]]; then
      catala_paths+=("${path#corpus/}")
    elif [[ $path == corpus/oracles/*.yaml || $path == corpus/oracles/*/*.yaml ]]; then
      yaml_paths+=("$path")
    elif [[ $path == corpus/analyses/*.md ]]; then
      sheet_paths+=("$path")
    fi
  done
  if (( ${#yaml_paths[@]} > 0 && ${#catala_paths[@]} == 0 && ${#sheet_paths[@]} == 0 )); then
    # Contrôle aveugle pour les tâches oracle : valide chaque fichier YAML contre la signature publique
    # de son propre bail (`context_pack.objective`), sans jamais lire aucun fichier de `blind_to`.
    local -a yaml_pairs=()
    for path in "${yaml_paths[@]}"; do
      yaml_pairs+=("$path" "${path_leases[$path]:-${lease_file:-}}")
    done
    bun -e '
      import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
      import { join, relative } from "node:path";
      import {
        extractModuleTypes,
        extractScopeSchema,
        generateOracleCatalaFile,
        interfaceScopeName,
        isQualifyingNonLlmOracle,
        mergeImportedTypes,
        validateOracleCases,
      } from "./packages/core/src/oracles.ts";
      let total = 0;
      let files = 0;
      for (let i = 1; i + 1 < process.argv.length; i += 2) {
        const p = process.argv[i];
        const leasePath = process.argv[i + 1];
        const leaseData = leasePath ? JSON.parse(readFileSync(leasePath, "utf8")) : null;
        const objective = leaseData?.task?.context_pack?.objective ?? "";
        const blindSet = new Set(
          (leaseData?.task?.blind_to ?? []).map((b) => String(b).replace(/^corpus\//, "")),
        );
        const publicModules = new Map();
        if (existsSync("corpus/interfaces")) {
          const ifaceDirStat = lstatSync("corpus/interfaces");
          if (ifaceDirStat.isDirectory() && !ifaceDirStat.isSymbolicLink()) {
            const ifaceDirReal = realpathSync("corpus/interfaces");
            for (const entry of readdirSync("corpus/interfaces", { withFileTypes: true })) {
              if (!entry.name.endsWith(".catala_fr")) continue;
              if (entry.isSymbolicLink() || !entry.isFile()) continue;
              const rel = `interfaces/${entry.name}`;
              if (blindSet.has(rel)) continue;
              const fullPath = join("corpus", rel);
              const st = lstatSync(fullPath);
              if (st.isSymbolicLink() || !st.isFile()) continue;
              const real = realpathSync(fullPath);
              const inside = relative(ifaceDirReal, real);
              if (!inside || inside.startsWith("..") || inside.includes("/")) continue;
              const types = extractModuleTypes(readFileSync(real, "utf8"));
              if (types.moduleName) publicModules.set(types.moduleName, types);
            }
          }
        }
        const res = validateOracleCases(Bun.YAML.parse(readFileSync(p, "utf8")), p);
        if (res.errors.length) {
          for (const e of res.errors) console.error("[N3 ORACLE SCHEMA]", e);
          process.exit(1);
        }
        const nonLlmCount = res.cases.filter((c) => isQualifyingNonLlmOracle(c)).length;
        if (nonLlmCount === 0) {
          console.error(
            `[N3 ORACLE SOURCE] ${p} : aucun cas issu d'\''une source non-LLM (bofip_example, brochure_officielle, openfisca_test, inria_test, dgfip_m). Ajoute au moins un cas non-LLM vérifiable (tools/bdl.sh bofip "<requête>").`,
          );
          process.exit(1);
        }
        if (objective) {
          const expectedInterface = leaseData?.task?.interface ?? "";
          if (expectedInterface) {
            for (const c of res.cases) {
              if (c.interface !== expectedInterface) {
                console.error(
                  `[N3 ORACLE INTERFACE] Cas ${c.id} : interface "${c.interface}" différente de celle du bail ("${expectedInterface}").`,
                );
                process.exit(1);
              }
            }
          }
          const hasExpectedModule = Boolean(leaseData?.task && Object.hasOwn(leaseData.task, "module"));
          const expectedModule = hasExpectedModule ? (leaseData.task.module ?? null) : undefined;
          if (hasExpectedModule) {
            for (const c of res.cases) {
              if (c.module && c.module !== expectedModule) {
                console.error(
                  `[N3 ORACLE MODULE] Cas ${c.id} : module "${c.module}" incompatible avec celui du bail (${expectedModule ?? "aucun"}).`,
                );
                process.exit(1);
              }
            }
          }
          const byScope = new Map();
          for (const c of res.cases) {
            const scopeName = interfaceScopeName(c.interface);
            if (!scopeName) continue;
            const list = byScope.get(scopeName) ?? [];
            list.push(c);
            byScope.set(scopeName, list);
          }
          for (const [scopeName, cases] of byScope) {
            const extracted = extractScopeSchema(objective, scopeName, "blind-interface");
            if (!extracted) {
              console.error(`[N3 ORACLE INTERFACE] Champ d'\''application ${scopeName} introuvable dans la signature du bail.`);
              process.exit(1);
            }
            const referenced = [...objective.matchAll(/(?<![\p{L}\p{N}_])(\p{Lu}[\p{L}\p{N}_]*)\.\p{Lu}/gu)]
              .map((m) => m[1])
              .filter((m) => publicModules.has(m));
            const schema = mergeImportedTypes(
              { ...extracted, usedModules: [...new Set([...(extracted.usedModules ?? []), ...referenced])] },
              publicModules,
            );
            try {
              generateOracleCatalaFile(schema, cases);
            } catch (err) {
              console.error("[N3 ORACLE TYPE]", err instanceof Error ? err.message : String(err));
              process.exit(1);
            }
          }
        }
        files += 1;
        total += res.cases.length;
      }
      console.log(`[OK] Schéma d’oracles valide (${files} fichier(s), ${total} cas).`);
    ' "${yaml_pairs[@]}"
    check_cleanup
    trap - EXIT
    return 0
  fi
  # Le contrôle complet lit tout le corpus : aucun bail du lot ne doit déclarer de fichiers aveugles.
  local checked_lease
  for checked_lease in "${path_leases[@]}" ${lease_file:+"$lease_file"}; do
    jq -e '(.task.blind_to // []) == []' "$checked_lease" >/dev/null ||
      die "Le contrôle parcourt le corpus et une tâche déclare des fichiers à garder aveugles."
  done
  bun scripts/check-corpus-pr.ts
  if (( ${#sheet_paths[@]} )); then
    sheet_dir=$(shared_tmpdir)
    sheet_cmd=(scripts/check-sheets.ts --files "${sheet_paths[@]}" --emit-dir "$sheet_dir")
    [[ ${BDL_OFFLINE:-0} != 1 ]] || sheet_cmd+=(--offline)
    BDL_ORIGIN="$origin" bun "${sheet_cmd[@]}"
    while IFS= read -r -d '' emitted; do
      emitted_sheets+=("$emitted")
    done < <(cd "$sheet_dir" && find . -name '*.catala_fr' -print0 | sort -z)
    if (( ${#emitted_sheets[@]} )) && ! engine=$(find_engine); then
      printf 'Interface non compilée ici, faute de Podman ou Docker : Catala la vérifiera en CI.\n' >&2
    elif (( ${#emitted_sheets[@]} )); then
      read -r -a id_flags <<< "$(container_identity "$engine")"
      "$engine" run --rm "${id_flags[@]}" --pull=never --network=none --read-only \
        --security-opt=no-new-privileges --security-opt=label=disable --cap-drop=ALL --cpus=2 --memory=2g --pids-limit=128 \
        -v "$sheet_dir:/work:ro" --tmpfs /tmp:rw,nodev,nosuid,size=128m,mode=1777 \
        --tmpfs /build:rw,nodev,nosuid,exec,size=1g,mode=1777 \
        -e CLERK_BUILD_DIR=/build -e CLERK_TARGET_DIR=/build/targets \
        -w /work "$image" \
        sh -c 'for f; do out=$(clerk typecheck --color=never "$f" 2>&1) || { printf "%s\n" "$out"; exit 1; }; done' \
        sh "${emitted_sheets[@]}"
      # Les avertissements (sorties sans définition) sont normaux pour une interface seule : montrés en cas d'échec.
      printf '[OK] Interface acceptée par Catala (%s fiche(s)).\n' "${#emitted_sheets[@]}"
    fi
  fi
  if (( ${#catala_paths[@]} )) && ! engine=$(find_engine); then
    printf 'Traduction non compilée ici, faute de Podman ou Docker : la CI lancera Catala et ses tests après le dépôt. Suivez le verdict de la PR.\n' >&2
  elif (( ${#catala_paths[@]} )); then
    local corpus_dir=$PWD/corpus
    if [[ -n $(find corpus -mindepth 1 -type d -name '*-*' -print -quit) ]]; then
      # clerk 1.3.2 écarte certains dossiers à tiret : contrôler une copie renommée (tools/stage-corpus.sh).
      stage_dir=$(shared_tmpdir)
      tools/stage-corpus.sh corpus "$stage_dir"
      corpus_dir=$stage_dir
      local i dir
      for i in "${!catala_paths[@]}"; do
        dir=${catala_paths[i]%/*}
        [[ $dir == "${catala_paths[i]}" ]] || catala_paths[i]=${dir//-/_}/${catala_paths[i]##*/}
      done
    fi
    "$engine" run --rm --pull=never --network=none --read-only \
      --security-opt=no-new-privileges --security-opt=label=disable --cap-drop=ALL --cpus=2 --memory=2g --pids-limit=128 \
      -v "$corpus_dir:/work:ro" --tmpfs /tmp:rw,nodev,nosuid,size=128m,mode=1777 \
      --tmpfs /build:rw,nodev,nosuid,exec,size=1g,mode=1777 \
      -e CLERK_BUILD_DIR=/build -e CLERK_TARGET_DIR=/build/targets \
      -w /work "$image" clerk test --color=never "${catala_paths[@]}"
  fi
  check_cleanup
  trap - EXIT
}

# Essai local d'une interface d'analyse : déclaration de la fiche, traduction minimale et cas écrits par l'agent.
# Rien n'est déposé : l'essai vit dans .bdl/essais, ignoré par Git. Une fiche d'un commit se relit sans changer de
# branche.
try_sheet() {
  local target=$1 sheet trial name commit= status=0 engine
  need bun
  if [[ $target == *:* ]]; then
    commit=${target%%:*} target=${target#*:}
    [[ $commit =~ ^[0-9a-f]{7,40}$ ]] || die "Usage : try <commit>:<fiche.md>, avec 7 à 40 caractères du commit."
  fi
  [[ $target == corpus/* ]] || target=corpus/$target
  [[ $target == corpus/analyses/*.md ]] ||
    die "Seule une fiche d’analyse s’essaie : try <analyses/LEGIARTI….md> | try <commit>:<analyses/LEGIARTI….md>."
  safe_path "$target" || die "Chemin refusé (« .. », caractère inattendu ou lien symbolique) : $target."
  name=${target##*/} name=${name%.md}
  sheet_dir=$(shared_tmpdir)
  trap check_cleanup EXIT
  sheet=$target
  if [[ -n $commit ]]; then
    sheet=$sheet_dir/fiche.md
    git rev-parse --verify --quiet "$commit^{commit}" >/dev/null ||
      die "Commit $commit absent de ce clone, ou abrégé de façon ambiguë. Récupérez la PR (git fetch origin pull/NUMERO/head) et donnez le SHA complet."
    git show "$commit:$target" > "$sheet" 2>/dev/null ||
      die "Le commit $commit ne contient pas $target. Fiches de la PR : git diff --name-only origin/main...$commit"
    name+=-${commit:0:8}
  fi
  [[ -f $sheet ]] || die "Fiche introuvable : $sheet."
  engine=$(container_engine)
  [[ ! -L .bdl && ! -L .bdl/essais ]] || die "Le dossier .bdl/essais ne doit pas être un lien symbolique."
  mkdir -p -- .bdl/essais
  chmod 700 -- .bdl/essais
  trial=.bdl/essais/$name.catala_fr
  [[ ! -L $trial ]] || die "L’essai ne doit pas être un lien symbolique : $trial."
  bun scripts/sheet-try.ts "$sheet" "$trial" "$sheet_dir" || status=$?
  if (( status )); then
    check_cleanup
    trap - EXIT
    (( status == 3 )) || exit "$status"
    return 0
  fi
  rm -f -- "$sheet_dir/fiche.md"
  read -r -a id_flags <<< "$(container_identity "$engine")"
  # Le délai agit dans le conteneur, même si le client Docker ou Podman se déconnecte.
  "$engine" run --rm "${id_flags[@]}" --pull=never --network=none --read-only \
    --security-opt=no-new-privileges --security-opt=label=disable --cap-drop=ALL --cpus=2 --memory=2g --pids-limit=128 \
    -v "$sheet_dir:/work:ro" --tmpfs /tmp:rw,nodev,nosuid,size=128m,mode=1777 \
    --tmpfs /build:rw,nodev,nosuid,exec,size=1g,mode=1777 \
    -e CLERK_BUILD_DIR=/build -e CLERK_TARGET_DIR=/build/targets \
    -w /work "$image" timeout -k 5s 300s clerk test --color=never essai.catala_fr > "$sheet_dir/sortie" 2>&1 || status=$?
  cat -- "$sheet_dir/sortie"
  # Sans test découvert, clerk réussit : ce serait un faux vert.
  if grep -q 'NO TESTS WERE RUN' "$sheet_dir/sortie"; then status=1; fi
  check_cleanup
  trap - EXIT
  case $status in
    124) die "Délai de 300 secondes dépassé pour $trial." ;;
    137) die "Conteneur tué pendant $trial (délai ou limite de ressources)." ;;
    125|126|127) die "Impossible de lancer le conteneur, timeout ou clerk. Contrôlez l’image avec tools/bdl.sh setup." ;;
  esac
  (( status == 0 )) || die "L’essai échoue. Corrigez $trial, ou la fiche si un cas n’y a pas de réponse."
  printf '[OK] Essai réussi : %s\n' "$trial"
}

# Liste Markdown des commentaires « # TODO juridique » des fichiers donnés, suites de ligne comprises :
# la PR montre d'emblée au relecteur les choix d'interprétation à trancher.
todo_notes() {
  local path
  for path in "$@"; do
    [[ -f $path ]] || continue
    awk -v file="${path#corpus/}" '
      function flush() { if (note != "") { printf "- `%s:%d` : %s\n", file, start, note; note = "" } }
      /^[[:space:]]*# TODO juridique[[:space:]]*:/ {
        flush(); start = NR; note = $0
        sub(/^[[:space:]]*# TODO juridique[[:space:]]*:[[:space:]]*/, "", note); next
      }
      note != "" && /^[[:space:]]*# / && !/^[[:space:]]*# (CGI|CSS|CCH|LEGIARTI|Source|Cas d|TODO|[Aa]rticle|interface)/ {
        line = $0; sub(/^[[:space:]]*#[[:space:]]*/, "", line); note = note " " line; next
      }
      { flush() }
      END { flush() }
    ' "$path"
  done
}

# Dépôt qui reçoit les PR : « upstream » quand origin est un fork (gh repo fork --clone), sinon « origin ».
base_branch() {
  local base
  if git remote get-url upstream >/dev/null 2>&1; then
    # Contrôlés avant tout commit : sans eux, la branche serait poussée sans pouvoir ouvrir la PR.
    { github_slug upstream && github_slug origin; } >/dev/null ||
      die "Les dépôts « upstream » et « origin » doivent être des adresses GitHub."
    git fetch --quiet upstream main || die "Impossible de récupérer upstream/main."
    printf 'upstream/main\n'
  else
    base=$(git symbolic-ref --short refs/remotes/origin/HEAD) ||
      die "Branche par défaut d’origin inconnue. Lancez git remote set-head origin -a."
    printf '%s\n' "$base"
  fi
}

# Vrai si HEAD ne porte aucun commit de plus que la base : la base peut avoir avancé pendant le travail.
from_base() {
  git merge-base --is-ancestor HEAD "$1"
}

# « propriétaire/dépôt » d’un dépôt distant GitHub.
github_slug() {
  local url re='^(https?://([^/@]+@)?|ssh://([^/@]+@)?|git://|[^/@]+@)github\.com[:/]([A-Za-z0-9-]+)/([A-Za-z0-9_.-]+)/?$'
  # Pour origin, l’URL de poussée effective (pushurl et pushInsteadOf) ; upstream n’est jamais poussé.
  if [[ $1 == origin ]]; then
    url=$(git remote get-url --push origin 2>/dev/null) || return 1
    if [[ ! $url =~ $re && ($url == /* || $url == file://*) ]]; then
      url=$(git config --get remote.origin.pushurl || git config --get remote.origin.url) || return 1
    fi
  else
    url=$(git remote get-url "$1" 2>/dev/null) || return 1
    if [[ ! $url =~ $re && ($url == /* || $url == file://*) ]]; then
      url=$(git config --get "remote.$1.url") || return 1
    fi
  fi
  [[ $url =~ $re ]] || return 1
  printf '%s/%s\n' "${BASH_REMATCH[4]}" "${BASH_REMATCH[5]%.git}"
}

# open_pr <base> <branche> <titre> <corps>. Depuis un fork, la PR vise le dépôt d’origine et nomme la branche
# « propriétaire:branche » par l’API REST : « gh pr create --head » n’accepte pas un fork d’organisation.
open_pr() {
  local base=$1 branch=$2 title=$3 body=$4 target fork
  if [[ $base != upstream/* ]]; then
    gh pr create --base "${base#*/}" --head "$branch" --title "$title" --body "$body"
    return
  fi
  target=$(github_slug upstream) && fork=$(github_slug origin) || return 1
  body+=$'\n\nRelecture externe du corpus'
  gh api "repos/$target/pulls" --method POST \
    -f "head=${fork%%/*}:$branch" -f "base=${base#upstream/}" -f "title=$title" -f "body=$body" --jq .html_url
}

pr_notes_section() {
  local notes
  notes=$(todo_notes "$@")
  [[ -n $notes ]] || return 0
  printf '\n### Choix d’interprétation à relire (`# TODO juridique`)\n\n%s\n' "$notes"
}

# Réflexion de fin de lot, écrite par l'agent dans .bdl/retour.md et publiée dans la PR : docs/notes/retours-agents.md
# en tire les corrections des outils et des guides. Son absence n'arrête pas un dépôt.
feedback_file=.bdl/retour.md
feedback_max=4000
feedback_ready() {
  [[ -f $feedback_file && ! -L $feedback_file && ! -L .bdl ]] && [[ -n $(tr -d '[:space:]' < "$feedback_file") ]] &&
    (( $(wc -c < "$feedback_file") <= feedback_max ))
}

feedback_section() {
  feedback_ready || return 0
  printf '\n\n## Retour d’expérience\n\n%s\n' "$(< "$feedback_file")"
}

# Après l'ouverture de la PR : la réflexion d'un lot ne repart pas avec le suivant.
feedback_done() {
  if feedback_ready; then
    local archive
    archive=$(mktemp -d .bdl/retour.depose.XXXXXXXX)
    mv -- "$feedback_file" "$archive/retour.md"
  elif [[ -s $feedback_file ]]; then
    printf 'Réflexion non publiée : %s dépasse %s octets, est vide ou passe par un lien symbolique. Raccourcissez-la et publiez-la en commentaire de la PR.\n' "$feedback_file" "$feedback_max" >&2
  else
    printf 'Réflexion absente. Dites en commentaire de la PR ce qui vous a ralenti (tools/bdl.sh guide pr), ou « rien à signaler ».\n' >&2
  fi
}

submit() {
  local task_id=$1 title message branch base
  need gh
  if ! git diff --cached --quiet; then
    die "L’index Git contient déjà des modifications. Utilisez un index vide pour soumettre la tâche."
  fi
  base=$(base_branch)
  # Reprise d'un dépôt arrêté après le commit (marge insuffisante avant l'envoi) : la branche corpus/<id> porte un
  # seul commit de cette tâche au-dessus de la base, limité à ses chemins, et n'est pas encore sur origin. Ce commit
  # est repris tel quel, avec la même confirmation du bail et de sa marge avant l'envoi.
  local resume=0 changed
  if [[ $(git symbolic-ref --quiet --short HEAD 2>/dev/null) == "corpus/$task_id" ]] &&
    git log -1 --format=%B | grep -qxF "BugDeLoi-Task: $task_id" &&
    (( $(git rev-list --parents -n 1 HEAD | wc -w) == 2 )) && git merge-base --is-ancestor HEAD^ "$base" &&
    ! git ls-remote --exit-code --heads origin "corpus/$task_id" >/dev/null 2>&1; then
    resume=1
    # Chemins de la tâche identiques au commit (ni modification ni fichier non suivi) : le contenu contrôlé est
    # exactement celui qui sera envoyé.
    local dirty
    dirty=$(git status --porcelain --untracked-files=all -- "${allowed_paths[@]}") ||
      die "Lecture de l’état de corpus/$task_id impossible."
    [[ -z $dirty ]] ||
      die "Des modifications non commitées existent sur corpus/$task_id : commitez-les ou retirez-les avant de reprendre."
    local allowed inside changes
    # Sans détection des renommages : l'ancien chemin d'un fichier déplacé est contrôlé lui aussi.
    changes=$(git diff --no-renames --name-only HEAD^ HEAD) || die "Lecture du commit de corpus/$task_id impossible."
    while IFS= read -r changed; do
      [[ -n $changed ]] || continue
      inside=0
      for allowed in "${allowed_paths[@]}"; do
        [[ $changed == "$allowed" || $changed == "${allowed%/}/"* ]] && inside=1
      done
      (( inside )) || resume=0
    done <<<"$changes"
    (( resume )) || die "Le commit de corpus/$task_id touche des fichiers hors de la tâche : rien n’est envoyé."
  else
    from_base "$base" || die "Partez de $base pour soumettre un seul commit."
  fi
  role=$(jq -er '.task.role | strings' "$lease_file") && valid_role "$role" || die "Rôle du bail invalide."
  family=$(jq -er '.family | strings' "$lease_file") && valid_family "$family" || die "Famille du bail invalide."
  model=$(jq -er '.model | strings | select(length > 0 and (test("[[:cntrl:]]") | not))' "$lease_file") ||
    die "Modèle du bail invalide."

  check_task
  branch=corpus/$task_id
  local art_num
  art_num=$(jq -r '.task.context_pack.article_number | if type == "string" and length > 0 then gsub("[[:cntrl:]]"; " ") else "" end' "$lease_file")
  if [[ -n $art_num ]]; then
    case $role in
      analyst) title="Analyser l’article $art_num ($task_id)" ;;
      translate) title="Traduire l’article $art_num en Catala ($task_id)" ;;
      oracle) title="Ajouter les oracles de l’article $art_num ($task_id)" ;;
      *) title="Contribuer à l’article $art_num ($role, $task_id)" ;;
    esac
  else
    title="Contribuer à la tâche $task_id"
  fi
  printf -v message '%s\n\nBugDeLoi-Task: %s\nBugDeLoi-Role: %s\nBugDeLoi-Family: %s\nBugDeLoi-Model: %s' \
    "$title" "$task_id" "$role" "$family" "$model"
  local -A published_lease=([$task_id]=$lease) published_origin=([$task_id]=$origin)
  handoff_leases "$task_id"
  if (( resume )); then
    printf 'Reprise du commit %s de %s.\n' "$(git rev-parse --short HEAD)" "$branch"
  else
    git switch -c "$branch"
    git --literal-pathspecs add -- "${allowed_paths[@]}"
    git --literal-pathspecs commit --only -m "$message" -- "${allowed_paths[@]}"
  fi
  check_margin "avant l’envoi : rien n’est envoyé, le commit reste local (relancez submit $task_id pour le reprendre)" "$task_id"
  git push --set-upstream origin "$branch"
  start_keepalive "$task_id"
  open_pr "$base" "$branch" "$title" \
    "$message$(metrics_section "$role" "$family" "$model" "$task_id")$(pr_notes_section "${allowed_paths[@]}")$(feedback_section)" ||
    die "Création de la PR échouée. La branche $branch est sur origin et le bail est conservé."
  feedback_done
  release submitted
}

submit_batch() {
  local id first title message branch base batch_role= item_role trailers= body= family_seen= model_seen= art_num art_list=
  local -a batch_paths=() art_nums=() ids=("$@")
  declare -A published_lease=() published_origin=()
  need gh
  (( ${#ids[@]} >= 2 )) || die "Usage : submit-batch <task_id> <task_id>... (au moins deux tâches)."
  (( ${#ids[@]} <= 100 )) || die "Un lot compte au plus 100 tâches."
  if ! git diff --cached --quiet; then
    die "L’index Git contient déjà des modifications. Utilisez un index vide pour soumettre le lot."
  fi
  base=$(base_branch)
  from_base "$base" || die "Partez de $base pour soumettre un seul commit."
  for id in "${ids[@]}"; do
    valid_task_id "$id" || die "Identifiant de tâche invalide : $id."
    [[ -z ${published_lease[$id]+x} ]] || die "Tâche répétée dans le lot : $id."
    load_lease "$id"
    item_role=$(jq -er '.task.role | strings' "$lease_file") && valid_role "$item_role" || die "Rôle du bail invalide : $id."
    [[ -z $batch_role || $batch_role == "$item_role" ]] || die "Un lot ne mélange pas les rôles ($batch_role, $item_role)."
    batch_role=$item_role
    family=$(jq -er '.family | strings' "$lease_file") && valid_family "$family" || die "Famille du bail invalide : $id."
    model=$(jq -er '.model | strings' "$lease_file") && valid_model "$model" || die "Modèle du bail invalide : $id."
    [[ -z $family_seen || $family_seen == "$family" ]] || die "Un lot vient d’une seule famille de modèles."
    [[ -z $model_seen || $model_seen == "$model" ]] || die "Un lot doit déclarer un seul modèle. Déposez séparément les tâches de chaque modèle."
    family_seen=$family
    model_seen=$model
    # Une tâche aveugle n'entre dans un lot que s'il ne contient que des oracles : check_task les valide alors
    # chacun contre son propre bail, sans parcourir le corpus.
    [[ $item_role == oracle ]] || jq -e '(.task.blind_to // []) == []' "$lease_file" >/dev/null ||
      die "La tâche $id déclare des fichiers à garder aveugles : soumettez-la seule."
    load_paths
    batch_paths+=("${allowed_paths[@]}")
    art_num=$(jq -r '.task.context_pack.article_number | if type == "string" and length > 0 then gsub("[[:cntrl:]]"; " ") else "" end' "$lease_file")
    [[ -z $art_num ]] || art_nums+=("$art_num")
    # Jeton relevé avant toute publication : la reprise ne rendra que ce bail-là.
    published_lease[$id]=$lease
    published_origin[$id]=$origin
    trailers+="BugDeLoi-Task: $id"$'\n'
    body+="- \`$id\` : \`${allowed_paths[0]}\`"$'\n'
  done
  allowed_paths=("${batch_paths[@]}")
  check_task
  first=${ids[0]}
  if (( ${#art_nums[@]} > 0 )); then
    local shown=("${art_nums[@]:0:5}")
    printf -v art_list '%s, ' "${shown[@]}"
    art_list=${art_list%, }
    (( ${#art_nums[@]} <= 5 )) || art_list+=", …"
    case $batch_role in
      analyst) title="Analyser ${#ids[@]} articles ($art_list)" ;;
      translate) title="Traduire ${#ids[@]} articles en Catala ($art_list)" ;;
      oracle) title="Ajouter les oracles de ${#ids[@]} articles ($art_list)" ;;
      *) title="Contribuer à ${#ids[@]} tâches $batch_role ($art_list)" ;;
    esac
  else
    title="Contribuer à ${#ids[@]} tâches $batch_role (lot $first)"
  fi
  printf -v message '%s\n\n%sBugDeLoi-Role: %s\nBugDeLoi-Family: %s\nBugDeLoi-Model: %s' \
    "$title" "$trailers" "$batch_role" "$family_seen" "$model_seen"
  branch=corpus/lot-$first
  # Un lot dont un bail n'est pas confirmé n'est jamais publié : ni branche, ni commit, ni fichier de reprise.
  handoff_leases "${ids[@]}"
  git switch -c "$branch"
  git --literal-pathspecs add -- "${batch_paths[@]}"
  git --literal-pathspecs commit --only -m "$message" -- "${batch_paths[@]}"
  # Reprise liée à ce commit, écrite avant l'envoi de la branche : un fichier local et privé (les jetons de bail
  # ne vont jamais dans la PR), nommé d'après le commit. Elle ne rend rien tant qu'aucune PR ouverte sur cette
  # branche ne contient ce commit (des commits de relecture peuvent s'y ajouter), puis tente chaque tâche non
  # encore rendue, même après un échec. Seul un dépôt confirmé par le guichet (HTTP 204) est consigné comme
  # rendu ; un bail disparu sans cette trace reste signalé.
  local sha target recovery acked
  sha=$(git rev-parse HEAD)
  if [[ $base == upstream/* ]]; then target=$(github_slug upstream) || target=; else target=$(github_slug origin) || target=; fi
  recovery=.bdl/batches/${branch//\//_}-${sha:0:12}.sh
  acked=${recovery%.sh}.rendues
  mkdir -p .bdl/batches
  # Écrit à côté puis renommé : le fichier n'existe sous son nom qu'une fois le lot entier consigné.
  (umask 077; {
    printf '#!/usr/bin/env bash\n# Reprise du lot %s (commit %s).\nset -uo pipefail\n' "$branch" "$sha"
    printf 'cd -- "$(git rev-parse --show-toplevel)" || exit 1\n'
    # État de chaque PR de la branche qui contient le commit du lot : OPEN ou MERGED, publié ; CLOSED, fermé
    # sans fusion par décision humaine, jamais republié par la reprise.
    # L'état est relu avant chaque dépôt : une PR fermée pendant la reprise arrête les dépôts suivants.
    printf 'pr_states() { gh pr list%s --head %q --state all --json state,commits --jq %q; }\n' \
      "${target:+ --repo $(printf %q "$target")}" "$branch" \
      "[.[] | select(any(.commits[]?; .oid == \"$sha\")) | .state] | unique | .[]"
    printf 'states=$(pr_states) || exit 1\n'
    printf 'acked=%q\nstatus=0\n' "$acked"
    # Sans PR : chaque bail du lot est renouvelé sous son jeton publié avant d'autoriser la publication.
    # Chaque bail doit rester actif 15 minutes après son renouvellement, et la passe durer moins de 10 minutes :
    # au message final, chacun a donc encore 5 minutes au moins.
    printf 'if ! grep -qxE "OPEN|MERGED" <<<"$states" && grep -qx CLOSED <<<"$states"; then\n'
    printf '  echo "La PR du lot %s a été fermée sans fusion : rien n’est rendu ni republié sans décision explicite du mainteneur." >&2\n  exit 1\nfi\n' "$branch"
    # Des tâches déjà rendues prouvent une publication antérieure : si plus aucune PR ne contient le commit
    # (branche réécrite, PR supprimée), leurs jetons sont consommés et rien n'autorise une nouvelle publication.
    printf 'if ! grep -qxE "OPEN|MERGED" <<<"$states" && [[ -s $acked ]]; then\n'
    printf '  echo "Des tâches du lot %s sont déjà rendues ($acked), mais plus aucune PR ne contient le commit %s : rien n’est republié. Réconciliez à la main (PR, branche, fiches /taches) avec le mainteneur." >&2\n  exit 1\nfi\n' "$branch" "${sha:0:12}"
    printf 'if ! grep -qxE "OPEN|MERGED" <<<"$states"; then\n  started=$(date +%%s)\n'
    for id in "${ids[@]}"; do
      printf '  if grep -qsxF %q "$acked"; then :\n' "$id"
      # Bail clos par le guichet (410) : STOPPED, distinct d'un échec temporaire ; aucun des deux n'autorise à publier.
      printf '  elif ! out=$(BDL_LEASE_TOKEN=%q %q beat %q --lease --min 900); then\n' "${published_lease[$id]}" "$bdl_self" "$id"
      printf '    if [[ $out == *STOPPED* ]]; then echo "STOPPED : le guichet a clos le bail de %s ; ne déposez pas cette tâche." >&2\n' "$id"
      printf '    else echo "%s : bail non confirmé (repris, ou guichet indisponible)" >&2; fi\n    status=1\n  fi\n' "$id"
    done
    printf '  if (( ! status && $(date +%%s) - started > 600 )); then echo "Renouvellement trop long : relancez ce fichier avant de publier." >&2; status=1\n'
    printf '  elif (( status )); then echo "Un bail du lot n’est pas confirmé : ne publiez pas la branche %s. Relancez ce fichier plus tard si le guichet était indisponible." >&2\n' "$branch"
    printf '  else echo "Aucune PR ouverte sur %s ne contient le commit %s. Baux du lot actifs encore 5 minutes au moins : envoyez la branche et ouvrez la PR tout de suite, puis relancez ce fichier." >&2; fi\n' \
      "$branch" "${sha:0:12}"
    printf '  exit 1\nfi\n'
    # deposit <id> <jeton> <origine> : l'état de la PR est relu avant chaque essai (429 compris) ; si plus aucune
    # PR ouverte ou fusionnée ne contient le commit, arrêt sans rien rendre. Fichier local portant le jeton publié :
    # dépôt sous ce bail. Fichier disparu (réponse perdue, interruption) ou remplacé par une réservation plus
    # récente : le même dépôt est rejoué sous le jeton publié sans toucher au fichier ; le guichet le confirme
    # (204) s'il a déjà été accepté sous ce jeton, 410 sinon. Les 429 remontent ici (BDL_RELEASE_RETRIES=0).
    printf 'bdl=%q\nsha12=%q\n' "$bdl_self" "${sha:0:12}"
    cat <<'EOS'
deposit() {
  local id=$1 token=$2 origin=$3 file=.bdl/leases/$1.json try out
  for try in 1 2 3 4; do
    states=$(pr_states) || exit 1
    if ! grep -qxE "OPEN|MERGED" <<<"$states"; then
      echo "Plus aucune PR ouverte ou fusionnée ne contient le commit $sha12 : rien d’autre n’est rendu sans décision explicite du mainteneur." >&2
      exit 1
    fi
    if [[ -e $file && $(jq -r '.lease // empty' "$file" 2>/dev/null) == "$token" ]]; then
      out=$(BDL_RELEASE_RETRIES=0 BDL_LEASE_TOKEN=$token "$bdl" release "$id" submitted --lease 2>&1) && return 0
    else
      out=$(BDL_RELEASE_RETRIES=0 BDL_LEASE_TOKEN=$token "$bdl" redeposit "$id" "$origin" 2>&1) && return 0
    fi
    [[ -z $out ]] || printf '%s\n' "$out" >&2
    [[ $out == *"HTTP 429"* ]] || return 1
    (( try < 4 )) || return 1
    echo "Quota du guichet atteint : nouvel essai dans ${BDL_THROTTLE_SECONDS:-60} s, après relecture de la PR." >&2
    sleep "${BDL_THROTTLE_SECONDS:-60}"
  done
  return 1
}
EOS
    for id in "${ids[@]}"; do
      printf 'if grep -qsxF %q "$acked"; then echo "Déjà rendue : %s"\n' "$id" "$id"
      printf 'elif deposit %q %q %q; then\n' "$id" "${published_lease[$id]}" "${published_origin[$id]}"
      printf '  if echo %q >> "$acked"; then echo "Tâche déposée : %s"\n' "$id" "$id"
      printf '  else echo "%s : dépôt accepté par le guichet mais non consigné dans $acked" >&2; status=1; fi\n' "$id"
      printf 'else\n  [[ $(jq -r ".lease // empty" .bdl/leases/%q.json 2>/dev/null) == %q ]] || echo "%s : bail clos sans dépôt confirmé par le guichet ; voir sa fiche /taches, à signaler dans la PR" >&2\n  status=1\nfi\n' \
        "$id" "${published_lease[$id]}" "$id"
    done
    printf 'exit "$status"\n'
  } > "$recovery.tmp")
  mv -f -- "$recovery.tmp" "$recovery"
  # Le fichier de reprise ne tient le lot pour publié qu'après avoir trouvé une PR qui contient ce commit.
  check_margin "avant l’envoi : rien n’est envoyé, le commit reste local (reprise : bash $recovery)" "${ids[@]}"
  git push --set-upstream origin "$branch"
  start_keepalive "${ids[@]}"
  open_pr "$base" "$branch" "$title" \
    "$(printf 'Lot de %s tâches %s.\n\n%s\nFamille : %s, modèle : %s.\n' \
      "${#ids[@]}" "$batch_role" "$body" "$family_seen" "$model_seen")$(
        metrics_section "$batch_role" "$family_seen" "$model_seen" "${ids[@]}"
      )$(pr_notes_section "${batch_paths[@]}")$(feedback_section)" ||
    die "Création de la PR échouée. La branche $branch est sur origin et les baux sont conservés. Lancez bash $recovery : il vérifie les baux du lot et dit s’il faut ouvrir la PR."
  feedback_done
  # La PR est ouverte : chaque libération est tentée, même après un échec. Les dépôts confirmés sont consignés
  # pour la reprise, qui rend les tâches restantes sans republier la PR.
  local -a pending=()
  local unconfirmed=0
  for id in "${ids[@]}"; do
    # Bail absent ou remplacé depuis la publication : rien n'est rendu sous un autre jeton.
    if (load_lease "$id" && [[ $lease == "${published_lease[$id]}" ]] && release submitted); then
      if printf '%s\n' "$id" >> "$acked"; then
        printf 'Tâche déposée : %s\n' "$id"
      else
        printf '%s : dépôt accepté par le guichet mais non consigné dans %s\n' "$id" "$acked" >&2
        unconfirmed=1
      fi
    else
      pending+=("$id")
    fi
  done
  if (( ${#pending[@]} )); then
    printf 'PR ouverte, mais %s tâche(s) non rendue(s) : %s.\n' "${#pending[@]}" "${pending[*]}" >&2
    printf 'Ne relancez pas submit-batch. Lancez bash %s : il vérifie la PR, puis rend ces tâches.\n' "$recovery" >&2
    exit 1
  fi
  (( unconfirmed == 0 )) || exit 1
  rm -f -- "$recovery" "$acked"
}

main() {
  local command=${1:-}
  if (( $# )); then shift; fi
  case $command in
    ''|help|-h|--help) [[ $# == 0 ]] || die "Trop d’arguments. Voir --help."; usage ;;
    setup) setup "$@" ;;
    sync)
      [[ $# == 0 ]] || die "Trop d’arguments. Voir --help."
      sync_base ;;
    guide)
      [[ $# -le 1 ]] || die "Usage : guide [translate|analyst|oracle|redteam|pr|review]."
      guide "$@" ;;
    doc)
      [[ $# == 0 ]] || die "Trop d’arguments. Voir --help."
      doc ;;
    bofip)
      [[ $# -ge 1 ]] || die "Usage : bofip [--serie BOI-…] <requête>."
      bofip_search "$@" ;;
    next)
      [[ $# -le 1 ]] || die "Usage : next [N]."
      next_tasks "${1:-1}" ;;
    submit-batch)
      at_repo_root
      local id
      (( $# >= 2 && $# <= 100 )) || die "Usage : submit-batch <task_id> <task_id>... (2 à 100 tâches)."
      for id in "$@"; do valid_task_id "$id" || die "Identifiant de tâche invalide : $id."; done
      beat_or_stop "$@"
      start_keepalive "$@"
      submit_batch "$@"
      stop_keepalive ;;
    redeposit)
      # Réservé aux fichiers de reprise : rejoue le dépôt d'une tâche du lot dont le bail local a disparu.
      # Le jeton vient de BDL_LEASE_TOKEN, jamais des arguments.
      [[ $# == 2 ]] || die "Usage : BDL_LEASE_TOKEN=<jeton> redeposit <task_id> <origine>."
      valid_task_id "$1" || die "Identifiant de tâche invalide."
      valid_origin "$2" || die "Origine invalide."
      local replay_token
      replay_token=$(expected_token)
      at_repo_root
      # Un fichier local sous un autre jeton (réservation plus récente) est laissé intact.
      [[ ! -e $lease_dir/$1.json || $(jq -r '.lease // empty' "$lease_dir/$1.json" 2>/dev/null) != "$replay_token" ]] ||
        die "Un bail local existe pour $1 sous ce jeton : utilisez release."
      lease=$replay_token origin=$2 lease_file=
      release submitted keep ;;
    beat)
      # « --lease » : reprise d'un lot, qui ne renouvelle que le bail sous lequel le lot a été consigné (jeton
      # dans BDL_LEASE_TOKEN). « --min <secondes> » : le bail doit rester actif au moins ce délai.
      local expected_beat= min_remaining=
      if [[ $# == 4 && $3 == --min ]]; then
        [[ $4 =~ ^[0-9]{1,5}$ ]] || die "Durée minimale invalide."
        min_remaining=$((10#$4))
        set -- "$1" "$2"
      fi
      if [[ $# == 2 && $2 == --lease ]]; then
        expected_beat=$(expected_token)
      else
        [[ $# == 1 && -z $min_remaining ]] || die "Usage : beat <task_id> [--lease [--min <secondes>]] | --all."
      fi
      if [[ $1 == --all && -z $expected_beat ]]; then
        beat_all
      else
        valid_task_id "$1" || die "Identifiant de tâche invalide."
        load_lease "$1"
        # Le jeton envoyé au guichet est celui qui vient d'être comparé : aucun rechargement entre les deux.
        [[ -z $expected_beat || $lease == "$expected_beat" ]] ||
          die "Le bail local de $1 n’est plus celui du lot consigné."
        if [[ -n $min_remaining ]]; then beat_for "$min_remaining"; else beat; fi
      fi ;;
    check)
      at_repo_root
      if [[ $# -ge 1 && ( $1 == *.catala_fr || $1 == *.md || $1 == *.yaml ) ]]; then
        local file
        allowed_paths=()
        for file in "$@"; do
          [[ $file == *.catala_fr || $file == analyses/*.md || $file == corpus/analyses/*.md || $file == oracles/*.yaml || $file == oracles/*/*.yaml || $file == corpus/oracles/*.yaml || $file == corpus/oracles/*/*.yaml ]] ||
            die "Usage : check <task_id> | check <fichier.catala_fr|analyses/LEGIARTI….md|oracles/…/….yaml>..."
          [[ $file == corpus/* ]] || file=corpus/$file
          safe_path "$file" && [[ -f $file ]] || die "Fichier du corpus introuvable : $file."
          allowed_paths+=("$file")
        done
        check_task
      else
        [[ $# == 1 ]] || die "Usage : check <task_id> | check <fichier.catala_fr|analyses/LEGIARTI….md|oracles/…/….yaml>..."
        valid_task_id "$1" || die "Identifiant de tâche invalide."
        load_lease "$1"
        load_paths
        metrics_check "$1"
        beat_or_stop "$1"
        start_keepalive "$1"
        check_task
        stop_keepalive
      fi ;;
    try)
      at_repo_root
      [[ $# == 1 ]] || die "Usage : try <analyses/LEGIARTI….md> | try <commit>:<analyses/LEGIARTI….md>."
      try_sheet "$1" ;;
    submit|release)
      local expected_lease=
      if [[ $command == release ]]; then
        # « --lease » : reprise d'un lot, qui ne rend que le bail sous lequel la PR a été publiée (jeton dans
        # BDL_LEASE_TOKEN, jamais en argument).
        if [[ $# == 3 && $3 == --lease ]]; then
          expected_lease=$(expected_token)
        else
          [[ $# == 2 ]] || die "Usage : release <task_id> <motif> [--lease]."
        fi
        valid_reason "$2" || die "Motif de libération invalide."
      else
        [[ $# == 1 ]] || die "Usage : $command <task_id>."
      fi
      valid_task_id "$1" || die "Identifiant de tâche invalide."
      load_lease "$1"
      [[ -z $expected_lease || $lease == "$expected_lease" ]] ||
        die "Le bail local de $1 n’est plus celui du lot publié : ne le rendez pas comme déposé."
      case $command in
        release)
          release "$2"
          printf 'Tâche rendue : %s (%s).\n' "$1" "$2" ;;
        submit)
          load_paths
          beat_or_stop "$1"
          start_keepalive "$1"
          submit "$1"
          stop_keepalive ;;
      esac ;;
    *) die "Commande inconnue. Voir --help." ;;
  esac
}

main "$@"
