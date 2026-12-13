#!/bin/sh
# Mutations ciblées d'un ou plusieurs articles, sans rien écrire dans le corpus.
# mut.sh <worktree absolu> <chemin sous corpus/…>
set -eu
wt=$1; shift; ici=$(cd "$(dirname "$0")" && pwd)
# Image verrouillée de l'hôte (arm64 ou amd64), contrôlée par le runner et lancée par son identifiant.
image=$(bun -e 'const { resolveSandboxImage } = await import(`${process.argv[1]}/packages/runner/src/index.ts`); console.log(await resolveSandboxImage())' "$wt")
exec podman run --rm --pull=never --network=none -e PYTHONDONTWRITEBYTECODE=1 -v "$wt/corpus:/corpus:ro" -v "$wt/replications/n4:/n4lib:ro" -v "$ici/mut.py:/mut.py:ro" "$image" python3 /mut.py "$@"
