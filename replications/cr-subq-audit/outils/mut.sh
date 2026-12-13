#!/bin/sh
# Mutations ciblées d'un ou plusieurs articles, sans rien écrire dans le corpus.
# mut.sh <worktree absolu> <chemin sous corpus/…>
set -eu
wt=$1; shift; ici=$(cd "$(dirname "$0")" && pwd)
# Image verrouillée pour l'architecture de l'hôte (arm64 ou amd64).
image=$(bun -e 'const { imageRef, loadImageLock } = await import(`${process.argv[1]}/packages/runner/src/image-lock.ts`); console.log(imageRef(await loadImageLock(`${process.argv[1]}/infra/catala`)))' "$wt")
exec podman run --rm --network=none -e PYTHONDONTWRITEBYTECODE=1 -v "$wt/corpus:/corpus:ro" -v "$wt/replications/n4:/n4lib:ro" -v "$ici/mut.py:/mut.py:ro" "$image" python3 /mut.py "$@"
