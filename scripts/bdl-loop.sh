#!/bin/bash
# Superviseur de l'usine de traduction BugDeLoi.
#
# Relance `scripts/factory.ts --loop` quand le processus meurt (quota, réseau,
# redémarrage de la machine). La boucle elle-même s'endort 30 min quand tous les
# rédacteurs sont plafonnés et 5 min après un cycle sans contribution acceptée,
# et réessaie deux fois un modèle gratuit qui rend un 429 passager.
#
# Usage : scripts/bdl-loop.sh [fichier de journal]
#   BDL_LOOP_LOG=/tmp/bdl-translate-loop.log ; par défaut ce chemin.
set -u
cd "$(dirname "$0")/.." || exit 1
log="${BDL_LOOP_LOG:-/tmp/bdl-translate-loop.log}"
writers="${BDL_LOOP_WRITERS:-opencode-go/claude-haiku-5-5,opencode-go/gpt-5.6-luna,opencode-go/gemini-4-argon,opencode-go/subq-savant-1.4-free,opencode-go/muse-ember-1.1-free,opencode/subq-savant-1.4-free,opencode/muse-ember-1.1-free,opencode/hy4-flash-free,opencode/iceman-free,opencode/nemotron-3.5-lightning-free}"
while true; do
  BDL_MODEL_TIMEOUT_MS="${BDL_MODEL_TIMEOUT_MS:-900000}" bun scripts/factory.ts \
    --role translate --count "${BDL_LOOP_COUNT:-30}" --concurrency "${BDL_LOOP_CONCURRENCY:-6}" \
    --writers "$writers" --submit --transport http --loop >>"$log" 2>&1
  echo "[superviseur] boucle arrêtée (code $?), relance dans 60 s" >>"$log"
  sleep 60
done
