#!/usr/bin/env bash
# Prépare cette machine pour un lot SubQ et réserve le lot. À lancer depuis un clone de bugdeloi :
#   git fetch origin wip/cr-subq-audit && git show FETCH_HEAD:replications/cr-subq-audit/outils/installer.sh | bash -s -- <lot>
# Peut être relancé : un lot déjà préparé ici est repris.
set -euo pipefail
lot=${1:-}
die() { printf '%s\n' "$*" >&2; exit 1; }
[[ $lot =~ ^[1-9][0-9]?$ ]] || die "Usage : installer.sh <numéro de lot, de 2 à 10>."
missing=()
for tool in git gh bun podman tar; do command -v "$tool" >/dev/null || missing+=("$tool"); done
(( ! ${#missing[@]} )) || die "Outils manquants : ${missing[*]}. Installez-les avec l'accord du propriétaire, puis relancez."
gh auth status >/dev/null 2>&1 || die "gh n'est connecté à aucun compte : le propriétaire doit lancer gh auth login."

common=$(git rev-parse --path-format=absolute --git-common-dir) || die "Lancez cette commande depuis un clone de bugdeloi."
root=${common%/.git}
[[ $root != "$common" && -f $root/AGENTS.md ]] || die "Lancez cette commande depuis un clone de bugdeloi."
kit=$root/.compare/subq
work=${root%/*}/bugdeloi-lot-$lot
branch=corpus/cr-subq-lot-$lot

git -C "$root" fetch --quiet origin '+refs/heads/main:refs/remotes/origin/main' '+refs/heads/wip/cr-subq-audit:refs/remotes/origin/wip/cr-subq-audit'
mkdir -p "$kit"
git -C "$root" archive origin/wip/cr-subq-audit replications/cr-subq-audit | tar -x --strip-components=1 -C "$kit"
cp -- "$kit"/cr-subq-audit/outils/* "$kit"/
grep -q "\"$lot\":" "$kit/lots.json" || die "Lot $lot inconnu."

if [[ -d $work ]]; then
  [[ $(git -C "$work" branch --show-current) == "$branch" ]] || die "$work existe et n'est pas sur $branch."
  printf 'Lot %s déjà préparé ici : reprise.\n' "$lot"
else
  # Réservation : la branche distante. Son existence est lue d'abord, car pousser le même commit réussirait sans rien créer.
  taken=$(git -C "$root" ls-remote --heads origin "refs/heads/$branch") || die "Dépôt distant injoignable."
  [[ -z $taken ]] || die "Lot $lot déjà pris : la branche $branch existe. Prenez un autre lot."
  git -C "$root" push --quiet origin "origin/main:refs/heads/$branch" ||
    die "Impossible de réserver le lot : droit d'écriture absent sur le dépôt ?"
  git -C "$root" fetch --quiet origin "+refs/heads/$branch:refs/remotes/origin/$branch"
  git -C "$root" worktree add --quiet -B "$branch" "$work" "origin/$branch"
fi
(cd "$work" && bun install --frozen-lockfile >/dev/null)

# x86_64 : image publique épinglée. ARM : image verrouillée si elle est là, sinon construction locale.
if ! (cd "$work" && bun -e 'await (await import("./packages/runner/src/index.ts")).resolveSandboxImage()' >/dev/null 2>&1); then
  case $(uname -m) in
    aarch64|arm64)
      podman image exists localhost/bugdeloi-catala:1.3.2 || {
        printf 'Construction de l’image Catala pour ARM : 4 à 30 minutes, une seule fois.\n'
        podman build -f "$work/infra/catala/Containerfile" -t localhost/bugdeloi-catala:1.3.2 "$work/infra/catala"
      } ;;
    *) podman pull "ghcr.io/theonaciri/bugdeloi-catala@$(sed -n 's/.*"digest": "\(sha256:[a-f0-9]*\)".*/\1/p' "$work/infra/catala/image.lock.amd64.json")" ;;
  esac
fi
printf '\nLot %s prêt.\n  Dossier de travail : %s\n  Consignes          : %s\n  Contrôle du lot    : bun %s %s %s\n' \
  "$lot" "$work" "$kit/CONSIGNES.md" "$kit/lot.ts" "$work" "$lot"
