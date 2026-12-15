# C0.1 — Rejeu des tests Inria

Source [catala-examples@cf4c5ea4143f](https://github.com/CatalaLang/catala-examples/tree/cf4c5ea4143f9f9c759628dd4bf94fd29bcdc4f0)

> Ce rapport et les fichiers `results.json` et `coverage.json` décrivent uniquement le rejeu historique
> au commit indiqué ci-dessus. Le commit désormais épinglé dans `source.ts` n’a pas été rejoué ;
> ces résultats ne lui sont pas attribuables. Le nouvel exemple FPIC embarque une dépendance OCaml
> et ne fait pas partie de la liste des dix dossiers rejoués.

Catala 1.3.2 · arm64 · `sha256:d62905c562db64c7ad8d7aebc0ae7032e035e0f41594b8b05be107fd8c63e26b`

```sh
bun replications/c0.1/run.ts
```

Prérequis locaux et préparation de l’image dans les [notes Catala](../../docs/notes/catala.md).

| Dossier                                 | État       | Tests comptés | Réussis | Échoués | Durée (s) |
| --------------------------------------- | ---------- | ------------: | ------: | ------: | --------: |
| `allocations_familiales`                | Réussi     |            32 |      32 |       0 |      3.65 |
| `aides_logement`                        | Réussi     |            68 |      68 |       0 |     17.63 |
| `impot_revenu`                          | Réussi     |            54 |      54 |       0 |      5.87 |
| `prestations_familiales`                | Réussi     |             2 |       2 |       0 |      2.15 |
| `smic`                                  | Aucun test |             0 |       0 |       0 |      0.36 |
| `base_mensuelle_allocations_familiales` | Aucun test |             0 |       0 |       0 |      0.35 |
| `droit_successions`                     | Réussi     |             8 |       8 |       0 |      1.30 |
| `asp/aide_fibre`                        | Réussi     |             1 |       1 |       0 |      1.30 |
| `asp/bcae7`                             | Réussi     |             5 |       5 |       0 |      1.86 |
| `asp/fonpeps`                           | Réussi     |             1 |       1 |       0 |      1.46 |

Le rejeu exécute les dossiers français sélectionnés avec le backend interpréteur, en isolant
les trois suites ASP déclarées par le projet source. Les compteurs reprennent les scopes annotés
et les tests CLI énumérés dans le rapport JSON de Clerk. Si Clerk
s’interrompt avant d’émettre son rapport, le dossier est en erreur et le total des tests reste
inconnu. Les lignes à zéro test décrivent uniquement ce que Clerk a compté.

- `smic` — aucun test signalé par Clerk.
- `base_mensuelle_allocations_familiales` — aucun test signalé par Clerk.

Les sorties brutes sont dans `raw/run-ZRuS29/` sur la machine du rejeu. Les commandes et
les résultats par fichier figurent dans [results.json](results.json).
