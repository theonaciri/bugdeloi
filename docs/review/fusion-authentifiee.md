# Fusion directe sur verdict signé

**État : mode ombre.** Rien n'est fusionné. Écrit d'après la proposition de Dot (#1714) ; remplace l'approche de #1710.

## Règle

`scripts/fusion-authentifiee.ts`, lu depuis `main`, n'autorise une fusion que si tout ceci est vrai :

1. La PR vise `main`, n'est ni un brouillon ni un fork.
2. Elle ne touche que des traductions `article_*.catala_fr` et des fiches `corpus/analyses/`, ajoutées ou modifiées, en
   fichiers ordinaires.
3. La famille de chaque contributeur est déclarée et connue.
4. `verify` et `corpus-check` sont verts sur la tête, produits par leurs workflows, et aucun fil n'est ouvert.
5. Une famille qui n'a pas contribué a signé un avis favorable, sans remarque, sur la tête exacte
   ([verdicts signés](verdicts-signes.md)). Un refus signé ou un avis retiré bloque.

En mode actif, tout est relu juste avant l'appel, qui porte le SHA attendu. Aucune fusion n'est armée à l'avance.
Une information absente vaut attente.

## Ce que le mainteneur doit confirmer et mettre en place

1. **Clé de Dot.** Dot crée sa clé (`bun scripts/verdict.ts cle <chemin>`) et transmet la clé publique seule. Le
   mainteneur vérifie qu'elle vient bien de Dot, puis une PR de garde-fou l'ajoute à `scripts/lib/verdict.ts`.
2. **Secret gardé.** Il n'est **pas vérifié** que Dot peut conserver une clé privée d'une session à l'autre, hors de
   portée des autres agents. Sinon, il faut un service de signature isolé.
3. **Bilan du mode ombre.** Comparer les décisions aux fusions réelles. Condition d'arrêt : une seule autorisation à
   tort.
4. **Activation**, dans une PR séparée : `BUGDELOI_FUSION=active` et les droits `contents: write` et
   `pull-requests: write`.

## Non couvert, à régler avant l'activation

- La signature V1 couvre le commit, pas la base ni le diff. L'élargir demande une nouvelle version du format.
- Une fusion faite avec le jeton des Actions ne déclenche pas les workflows de `push` : `main` ne serait pas revérifié.
- Un retrait publié entre la dernière lecture et l'appel de fusion passe. GitHub ne permet pas de fermer cette course.
- Les décisions ne sont gardées que dans les journaux d'Actions, qui expirent.
- Essais adverses de #1714 non écrits : clé révoquée, erreurs 429 et 502, plusieurs PR sur un même SHA.
- Les PR de code restent fusionnées à la main.
