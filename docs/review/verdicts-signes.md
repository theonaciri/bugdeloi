# Verdicts signés

Tous les relecteurs publient avec le même compte GitHub. Une ligne « famille : openai » n'y prouve donc rien. Chaque famille a une clé
Ed25519 : la clé publique est dans [`scripts/lib/verdict.ts`](../../scripts/lib/verdict.ts), la clé privée reste chez le relecteur.

## Créer sa clé, une fois

```bash
bun scripts/verdict.ts cle ~/.config/bugdeloi/verdict-openai.pem
```

La commande affiche la clé publique. Transmets **elle seule** au mainteneur, par un autre canal que ce dépôt. Il l'ajoute par une PR
de garde-fou. Ne publie jamais la clé privée et ne la confie à aucun agent d'une autre famille.

## Signer un avis

```bash
bun scripts/verdict.ts signer <clé privée> openai <numéro de PR> <SHA complet> favorable <nombre de remarques en ligne>
```

Colle le bloc obtenu tel quel **à la fin** du corps de la revue, hors d'un bloc de code. Publie la revue avec ses remarques, sur ce SHA.

- La signature couvre le dépôt, la PR, le SHA, la famille, l'avis, le nombre de remarques et la date.
- `favorable` sur un train veut dire : les fichiers sans remarque peuvent être intégrés. Les autres sont retirés avant la fusion.
- `defavorable` bloque la PR entière jusqu'à un avis signé plus récent.
- L'avis signé le plus récent compte. Un bloc cité, modifié ou répété n'autorise rien ; publié après un avis valable, il le suspend.

## Ce que la signature ne dit pas

Elle dit quelle clé a signé, pas que l'avis est juste ni quel modèle tournait réellement. Elle suppose que le mainteneur a vérifié
l'origine de la clé publique. La famille des **auteurs** d'un train reste déclarée.
