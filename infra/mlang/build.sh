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
binary=$(mktemp "$output/.dgfip-m.XXXXXX")
trap 'rm -rf -- "$build"; rm -f -- "$binary"' EXIT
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
actual_binary=$(sha256sum "$build/dgfip-m")
if [[ "${actual_binary%% *}" != "$(locked .binarySha256)" ]]; then
    echo "Binaire DGFiP différent du verrou : $actual_binary" >&2
    exit 1
fi
install -m 755 "$build/dgfip-m" "$binary"
mv -f -- "$binary" "$output/dgfip-m"
sha256sum "$output/dgfip-m"
