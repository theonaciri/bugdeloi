#!/usr/bin/env bash
set -euo pipefail

infra=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$infra/../.." && pwd)
# Un verrou par architecture : image.lock.json (arm64, historique) et image.lock.amd64.json.
case $(uname -m) in
    aarch64|arm64) lock=$infra/image.lock.json ;;
    x86_64|amd64) lock=$infra/image.lock.amd64.json ;;
    *) echo "Architecture $(uname -m) sans verrou Mlang." >&2; exit 1 ;;
esac
locked() { jq -er "$1" "$lock"; }
# Référence par digest : le tag d'un registre peut être republié.
base=$(locked '(.baseImage | sub(":[^:/]*$"; "")) + "@" + .baseDigest')
podman image exists "$base" || base=$(locked .baseImage)
image=$(locked .image)
if [[ $(podman image inspect --format '{{.Digest}}' "$base") != "$(locked .baseDigest)" ||
      $(podman image inspect --format '{{.Architecture}}' "$base") != "$(locked .arch)" ]]; then
    echo "Image de base Catala $(locked .arch) absente ou différente du verrou Mlang ($lock)." >&2
    exit 1
fi

if ! podman image exists "$image"; then
    nice podman build --jobs=1 --pull=never --build-arg "BASE=$base" \
        --build-arg "OPAM_REPOSITORY=$(locked .opamRepository)" \
        -t "$image" -f "$infra/Containerfile" "$infra"
fi
actual_image=$(podman image inspect --format '{{.Digest}}' "$image")
if [[ "$actual_image" != "$(locked .imageDigest)" ]]; then
    echo "Image Mlang reconstruite ($actual_image). Le binaire devra correspondre au verrou." >&2
fi
image_id=$(podman image inspect --format '{{.Id}}' "$image")

build=$(mktemp -d)
output="$root/.compare/mlang"
mkdir -p "$output"
attente=$(mktemp -d "$output/.attente.XXXXXX")
trap 'rm -rf -- "$build" "$attente"' EXIT
fetch() {
    local name=$1 commit
    commit=$(locked ".$name.commit")
    git init -q "$build/$name"
    git -C "$build/$name" fetch -q --depth=1 "$(locked ".$name.url")" "$commit"
    git -C "$build/$name" checkout --detach -q "$commit"
}
fetch mlang
fetch dgfip
[[ $(git -C "$build/dgfip" rev-parse HEAD:sources2025m_3_11) == "$(locked .dgfip.tree2025)" ]]

nice podman run --rm --pull=never --network=none --cpus=1 --user=0 \
    -v "$build:/work" -v "$infra:/infra:ro" "$image_id" bash /infra/compile.sh "$(locked .gcc)" "$(locked .dune)"
presence_lock=$infra/presence.lock.json
# installer <nom> <empreinte attendue> : la copie est contrôlée avant de remplacer le binaire en place, d'un seul
# renommage. Appelée avec « || », la fonction n'a plus errexit : chaque échec est rendu explicitement.
installer() {
    local copie=$attente/$1 actual
    install -m 755 "$build/$1" "$copie" || return 1
    actual=$(sha256sum "$copie") || return 1
    if [[ "${actual%% *}" != "$2" ]]; then
        echo "Binaire $1 différent du verrou ($2) : ${actual%% *}" >&2
        return 1
    fi
    # -T : un dossier déjà présent à cette place est un échec, jamais un lieu où ranger le binaire.
    mv -fT -- "$copie" "$output/$1" || return 1
    printf '%s  %s\n' "$2" "$output/$1"
}
status=0
installer dgfip-m "$(locked .binarySha256)" || status=1
# Protocole v2, verrouillé à part : image.lock*.json est consigné dans des certificats et ne change pas. Les deux
# binaires sont jugés séparément, car l'historique arm64 ne se reconstruit pas partout à l'identique.
presence=$(jq -r --arg arch "$(locked .arch)" '.[$arch].binarySha256 // empty' "$presence_lock")
if [[ -z $presence ]]; then
    echo "Protocole v2 sans verrou pour $(locked .arch) : $(sha256sum "$build/dgfip-m-presence")" >&2
else
    installer dgfip-m-presence "$presence" || status=1
fi
exit "$status"
