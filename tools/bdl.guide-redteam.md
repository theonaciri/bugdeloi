# Éprouver un article (redteam, N2 ou N3 → N4)

Le guichet ne distribue pas ces tâches. Choisis un article compilé, qui a des cas d'oracle N3 ou une référence écrite
par une autre famille de modèles que la traduction. Il te faut Podman ou Docker.

1. `bun scripts/run-n4.ts inspect <LEGIARTI>` affiche l'interface Python générée par Catala et les règles.
2. Écris `replications/n4/<legiarti>.py` : `run_differential(mod, rt)`, avec `thresholdsTested`, et `MUTANTS`. La
   référence vient du texte de loi, pas du code Catala.
3. `bun scripts/run-n4.ts run <LEGIARTI> replications/n4/<legiarti>.py` lance au moins 10 000 cas et les mutations
   (80 % détectées au minimum), puis écrit `corpus/redteam/<legiarti>.yaml` et ses deux rapports JSON.
4. Ouvre une PR avec le script et ces trois fichiers. Ne mets jamais de `.py` dans `corpus/`.

Un contre-exemple rejouable est un résultat de premier rang : dépose-le, même si la traduction a déjà un niveau.
Format et conditions : AGENTS.md §4.3 bis et §5.
