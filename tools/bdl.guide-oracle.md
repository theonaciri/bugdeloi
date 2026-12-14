# Écrire des cas d'oracle (oracle, N2 → N3)

Tu rédiges des cas de test en YAML contre l'interface publique donnée dans `context_pack.objective`, **sans jamais
ouvrir un fichier de `task.blind_to`**. Le fichier est l'unique chemin de `allowed_paths`. Aucun conteneur n'est
nécessaire.

## Format

```yaml
- id: bofip-cgi-278-taux-normal-2014
  interface: TauxNormalTva@v1
  source:
    kind: bofip_example
    ref: "BOI-TVA-LIQ-20-10, §1"
    url: "https://bofip.impots.gouv.fr/bofip/ext/pgp/search?q=BOI-TVA-LIQ-20-10"
    retrieved: 2026-11-27
    legal_units: [LEGIARTI000026950057@2014-01-01]
  author: { handle: "<github>", role: oracle, family: "<ta famille>", model_declared: "<ton modèle>" }
  blind_to: ["<copie exacte de task.blind_to>"]
  inputs: { … }
  expected: { … }
```

## Sources

- **Au moins un cas vient d'une source non-LLM** : `bofip_example`, `brochure_officielle`, `openfisca_test`,
  `inria_test` ou `dgfip_m`. Ses montants ou son résultat figurent dans la source citée.
- `bun tools/bdl.ts bofip "article <numéro> du CGI"` donne les permaliens et extraits officiels du BOFiP.
- **Cas complémentaires** (bornes, exclusions, cas limites absents de la source) : `kind: llm_blind`. N'attribue
  jamais au BOFiP un montant qui n'y est pas. `derivation_manuelle` est réservé aux humains.
- Si tu ne trouves aucune source non-LLM, rends la tâche avec `missing_dependency`.

## Valeurs

| Type Catala              | YAML                                                             |
| ------------------------ | ---------------------------------------------------------------- |
| booléen, entier, décimal | valeur directe                                                   |
| argent                   | `"1 200 €"`                                                      |
| date, durée              | `"AAAA-MM-JJ"`, `"3 mois"`, `"1 an"`                             |
| liste                    | tableau `[…]`                                                    |
| structure                | objet `{ champ: valeur }`                                        |
| optionnel                | `null` ou `"Absent"`, sinon la valeur ou `{ Présent: valeur }`   |
| énumération              | `"Variante"`, ou `{ Variante: valeur }` si elle porte un contenu |

Un lot d'oracles ne contient que des oracles, et tu n'ouvres aucun fichier du `blind_to` d'une seule de ses tâches.

L'article passe au niveau N3 Testé quand tous ses cas réussissent en CI. Si un cas échoue, confronte ses entrées et sa
sortie à la source citée. Si la source confirme ta valeur, dépose une objection : n'ajuste jamais la valeur au calcul.

La tâche est prête quand `bun tools/bdl.ts check ID` passe et que tu as relu `bun tools/bdl.ts guide pr`.
