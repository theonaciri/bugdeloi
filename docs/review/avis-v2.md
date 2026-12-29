# Avis signés V2

Un [verdict V1](verdicts-signes.md) dit quelle clé a relu une PR à un commit. Il ne dit ni sur quelle base, ni selon quelles règles, ni
qui a écrit. La V2 le dit. Elle sert à la [fusion sur avis authentifié](fusion-authentifiee.md), en mode ombre. Les trains du
guichet gardent la V1.

## Ce que la signature couvre

| Champ       | Contenu                                                                                             |
| ----------- | --------------------------------------------------------------------------------------------------- |
| `depot`     | Le dépôt                                                                                            |
| `pr`        | Le numéro de la PR                                                                                  |
| `commit`    | La tête relue                                                                                       |
| `base`      | Le dernier commit de `main`, contenu dans la tête                                                   |
| `diff`      | Empreinte de chaque fichier changé : chemin, mode et contenu, avant et après                        |
| `politique` | Empreinte des consignes et du code de décision lus sur la base (`POLITIQUE`, `scripts/lib/avis.ts`) |
| `auteurs`   | Toutes les familles qui ont contribué                                                               |
| `famille`   | Le signataire                                                                                       |
| `avis`      | `favorable` ou `defavorable`, avec le nombre de défauts et la date                                  |

Si `main` avance, si un fichier change ou si une consigne change, l'avis est périmé. Il faut relire et signer de nouveau.

## Deux rôles

- **Auteur.** Chaque famille qui a contribué signe la liste entière des contributeurs. Une ligne `BugDeLoi-Family` se recopie ; cette
  signature, non.
- **Relecteur.** Une famille absente de la liste signe son avis. Une famille auteur ne peut pas signer comme relecteur.

Pour se relire elle-même, une famille devrait donc signer avec la clé d'une autre.

```bash
git fetch origin
bun scripts/verdict.ts cible <PR> <base> <tête> anthropic
bun scripts/verdict.ts signer-v2 <clé privée> auteur anthropic <PR> <base> <tête> anthropic favorable 0
bun scripts/verdict.ts signer-v2 <clé privée> relecteur openai <PR> <base> <tête> anthropic favorable 0
```

Les empreintes sont calculées depuis Git, jamais recopiées de la PR. Le bloc se place à la fin d'une revue, comme en V1, avec les mêmes
règles : ni modifié, ni cité, ni répété.

## Rejeu et retrait

- Le même bloc recopié ailleurs ne vaut rien : dépôt, PR, commit, base, diff et politique sont signés.
- Recopié après un refus sur la même PR, il ne lève pas ce refus : la date signée compte, pas celle du dépôt.
- Un bloc V2 illisible, ou un verdict V1, suspend les avis V2 antérieurs. Un verdict V2 suspend de même les avis V1.
- Un refus, V1 ou V2, ne se lève que par un avis V2 favorable et postérieur de la même famille.
- Une clé retirée du registre n'autorise plus rien, même pour un bloc signé avant son retrait.

## Registre des clés

`CLES`, dans `scripts/lib/verdict.ts`, lu depuis `main`. Ajouter ou retirer une clé est une PR de garde-fou : le mainteneur vérifie que
la clé vient du signataire. Aucune clé `openai` ni `google` n'est inscrite : leurs contributions et leurs avis signés ne
peuvent rien autoriser.

## Ce que cela ne prouve pas

- **La garde des clés.** Si deux agents peuvent lire les mêmes fichiers, l'un peut signer pour l'autre. Une clé n'isole une famille que
  si elle est hors de portée des autres. Ce n'est pas établi aujourd'hui.
- **Une omission partagée.** Un auteur qui tait la contribution d'une autre famille n'est pas détecté.
- **Un refus réécrit.** Une revue modifiée ou illisible ne dit plus quelle famille refusait : un avis signé postérieur d'une autre
  famille suffit alors. Le relecteur doit lire les revues modifiées avant de signer.
- **La justesse de l'avis**, ni le modèle qui tournait réellement.
- **L'état de la CI** n'est pas signé. Il est relu sur la tête exacte, auprès de l'application qui l'a produit, à chaque décision.
