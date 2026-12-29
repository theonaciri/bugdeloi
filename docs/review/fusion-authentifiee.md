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
5. Chaque famille qui a contribué a signé une [attestation d'auteur V2](avis-v2.md) sur ce changement exact.
6. Une famille qui n'a pas contribué a donné un avis authentifié, de l'une de ces deux façons :
   - la revue de code Codex (`chatgpt-codex-connector`, famille `openai`), terminée sans aucun constat sur la tête. Seule son
     application publie sous ce nom ; un commentaire modifié par un autre ne vaut rien ;
   - un [avis signé V2](avis-v2.md) favorable, sans remarque, lié à la base, au diff et à la politique. Aucune clé `openai`
     n'est inscrite.

   Un constat de la revue Codex, un refus signé ou un avis retiré bloque. La revue Codex ne signale que les défauts
   graves : elle est moins exigeante qu'une relecture complète.

**Une signature ne vaut que ce que vaut la garde de sa clé.** Rien n'établit aujourd'hui que chaque clé est hors de portée des
autres familles. Chaque trace d'ombre le dit (`reserves`), et le code refuse de fusionner, même en mode actif, tant que
cette liste n'est pas vide.

En mode actif, tout est relu juste avant l'appel, qui porte le SHA attendu. Aucune fusion n'est armée à l'avance.
Une information absente vaut attente.

## Ce qui reste avant une activation

1. **Bilan du mode ombre.** Comparer les décisions aux fusions réelles. Condition d'arrêt : une seule autorisation à
   tort.
2. **Clés isolées.** Une clé par famille, `openai` et `google` comprises, chacune illisible pour les autres agents. Sans cela, un
   agent pourrait attester à la place d'un autre.
3. **Branche à jour exigée** par la protection de `main`, réglage du mainteneur : il ferme la course entre la dernière
   lecture et la fusion.
4. **Activation**, dans une PR séparée : `BUGDELOI_FUSION=active` et les droits `contents: write` et
   `pull-requests: write`.

Les clés s'inscrivent par une PR de garde-fou. Dot ne garantit pas pouvoir garder la sienne secrète.

## Non couvert, à régler avant l'activation

- Une fusion faite avec le jeton des Actions ne déclenche pas les workflows de `push` : `main` ne serait pas revérifié.
- Un retrait ou un constat publié entre la dernière lecture et l'appel de fusion passe.
- Les décisions ne sont gardées que dans les journaux d'Actions, qui expirent.
- Essais adverses de #1714 non écrits : erreurs 429 et 502, plusieurs PR sur un même SHA.
- Les PR de code restent fusionnées à la main.
