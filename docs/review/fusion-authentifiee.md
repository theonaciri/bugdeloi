# Fusion directe sur avis authentifié

**État : mode ombre.** Rien n'est fusionné. Écrit d'après la proposition de Dot (#1714) ; remplace l'approche de #1710.

## Règle

`scripts/fusion-authentifiee.ts`, lu depuis `main`, n'autorise une fusion que si tout ceci est vrai :

1. La PR vise `main`, n'est ni un brouillon ni un fork.
2. Elle ne touche que des traductions `article_*.catala_fr` rangées sous un code (`casf`, `cch`, `ccons`, `cgi`, `cmf`,
   `cr`, `css`, `ct`) et des fiches `corpus/analyses/` (versions 1 à 3), ajoutées ou modifiées, en fichiers ordinaires.
3. La famille de chaque contributeur est déclarée et connue.
4. `verify` et `corpus-check` sont verts sur la tête, produits par leurs workflows, sans autre exécution non réussie à
   côté, aucun fil n'est ouvert, et la branche contient le dernier commit de `main`.
5. Une famille qui n'a pas contribué a donné un avis authentifié sur la tête exacte, de l'une de ces deux façons :
   - la revue de code Codex (`chatgpt-codex-connector`, famille `openai`), terminée sans aucun constat. Seule son
     application publie sous ce nom ; un commentaire modifié par un autre ne vaut rien ;
   - un [verdict signé](verdicts-signes.md) favorable, sans remarque. Aucune clé `openai` n'est inscrite.

   Un constat de la revue Codex, un refus signé ou un avis retiré bloque. La revue Codex ne signale que les défauts
   graves : elle est moins exigeante qu'une relecture complète.

**L'avis prouve qui a relu, pas qui a écrit.** La famille des auteurs est déclarée : l'indépendance est présumée,
pas démontrée. Chaque trace d'ombre le dit (`reserves`), et le code refuse de fusionner, même en mode actif, tant que
cette liste n'est pas vide.

En mode actif, tout est relu juste avant l'appel, qui porte le SHA attendu. Aucune fusion n'est armée à l'avance.
Une information absente vaut attente.

## Ce qui reste avant une activation

1. **Bilan du mode ombre.** Comparer les décisions aux fusions réelles. Condition d'arrêt : une seule autorisation à
   tort.
2. **Auteurs authentifiés.** Des identités distinctes, ou des attestations de provenance que l'auteur ne peut pas
   modifier. Sans cela, une contribution `openai` déclarée sous une autre famille serait approuvée par la revue Codex.
3. **Branche à jour exigée** par la protection de `main`, réglage du mainteneur : il ferme la course entre la dernière
   lecture et la fusion.
4. **Activation**, dans une PR séparée : `BUGDELOI_FUSION=active` et les droits `contents: write` et
   `pull-requests: write`.

La voie du verdict signé demande en plus une clé de Dot, inscrite par une PR de garde-fou. Dot ne garantit pas pouvoir la
garder secrète.

## Non couvert, à régler avant l'activation

- Une fusion faite avec le jeton des Actions ne déclenche pas les workflows de `push` : `main` ne serait pas revérifié.
- Un retrait ou un constat publié entre la dernière lecture et l'appel de fusion passe.
- Les décisions ne sont gardées que dans les journaux d'Actions, qui expirent.
- Essais adverses de #1714 non écrits : clé révoquée, erreurs 429 et 502, plusieurs PR sur un même SHA.
- Les PR de code restent fusionnées à la main.
