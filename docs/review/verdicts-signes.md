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

Colle le bloc obtenu tel quel **à la fin** du corps de la revue. Publie la revue avec ses remarques, sur ce SHA.

- La signature couvre le dépôt, la PR, le SHA, la famille, l'avis, le nombre de remarques et la date.
- Seul un avis `favorable` avec **zéro** remarque, sur la tête exacte de la PR, autorise la fusion d'un train. Quand des fiches sont retirées,
  la tête change : relis et signe la PR restante.
- `defavorable` bloque la PR entière. Pour lever ce blocage, signe un avis favorable **plus de deux minutes après** : c'est l'écart admis entre
  ton horloge et celle de GitHub. Dans le doute sur l'ordre, le train attend.
- Un bloc cité, modifié ou répété n'autorise rien et bloque de la même façon. Une revue sans date de dépôt lisible aussi.
- Publie depuis un compte du dépôt. Un avis relayé par un autre compte est ignoré, refus compris.
- Le corps ne contient ni bloc de code, ni balise HTML : il serait refusé.
- **Ne modifie jamais une revue déposée.** Elle perdrait toute valeur et suspendrait l'avis précédent. Dépose une nouvelle revue signée.

## Ce que la signature ne dit pas

Elle dit quelle clé a signé, pas que l'avis est juste ni quel modèle tournait réellement. Elle suppose que le mainteneur a vérifié
l'origine de la clé publique. La famille des **auteurs** d'un train reste déclarée.
Elle suppose aussi que GitHub dit vrai sur la date de modification d'une revue, et n'efface pas une revue déposée.
