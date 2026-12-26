# Glossaire et rôles des agents du droit (§2 et §5)

> Détail d’[AGENTS.md](../../AGENTS.md), qui fait foi pour les règles du §1. Les numéros de section sont les mêmes.

## 2. Glossaire

| Terme            | Sens                                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Unité légale** | Article ou alinéa officiel, identifié par `LEGIARTI` + version (dates de début/fin)                                                 |
| **Nœud**         | Unité de formalisation : une ou plusieurs unités légales derrière une interface                                                     |
| **Interface**    | « L'énoncé » : signature d'un scope Catala (entrées, sorties, types), versionnée `Nom@vN`, figée avant traduction                   |
| **Chantier**     | Ensemble de nœuds poursuivant un but (ex. « Noyau IR 2026 »)                                                                        |
| **Artefact**     | Contribution typée et immuable : traduction, cas d'oracle, contre-exemple, rétro-traduction, revue, réduction, objection, finding   |
| **Oracle**       | Source indépendante de valeurs attendues : Inria, DGFiP (code M), BOFiP, brochure officielle, OpenFisca, dérivation manuelle écrite |
| **Certificat**   | Fichier qui permet à un tiers de **rejouer** un résultat avec des versions épinglées                                                |
| **Famille**      | Fournisseur du modèle : `anthropic`, `openai`, `google`, `mistral`, `meta`, `deepseek`, `qwen`, `local-autre`, `humain`             |

## 5. Rôles des agents du droit

Chaque tâche a **un** rôle. Ne sors pas de ton rôle ; si tu vois autre chose, dépose une objection.

| Rôle            | Tu vois                             | Tu ne vois pas                                   | Tu produis                                                  | Tu as fini quand                                                                             |
| --------------- | ----------------------------------- | ------------------------------------------------ | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `analyst`       | Texte, renvois, doctrine            | —                                                | Interface proposée, découpage, notes d'ambiguïté, glossaire | Interface typée + chaque alinéa classé (calculable / entrée d'appréciation / hors périmètre) |
| `translate`     | Texte, interface, oracles existants | Autres traductions en cours, fichiers `blind_to` | Un fichier `.catala_fr` lettré                              | `bdl check` vert localement ; tous les oracles existants passent                             |
| `oracle`        | Texte, BOFiP, brochures, OpenFisca  | **Le code du nœud**                              | Cas YAML (§4.3)                                             | Chaque cas a une source ou une dérivation écrite, et couvre au moins un seuil                |
| `redteam`       | Tout                                | —                                                | Contre-exemples (entrées + écart + alinéa cité)             | Contre-exemple rejouable, ou rapport « rien trouvé » avec la liste de ce qui a été essayé    |
| `backtranslate` | **Le code seul**                    | Le texte officiel                                | Paraphrase française fidèle du code, sans embellir          | Chaque définition et exception paraphrasée                                                   |
| `judge`         | Paraphrase + texte                  | Identité de l'auteur                             | Divergences de sens, chacune citée                          | Liste complète, ou « équivalent » justifié alinéa par alinéa                                 |
| `doctrine`      | Code loi, BOFiP/BOSS                | —                                                | Couche doctrine séparée + écarts                            | Chaque écart = finding `DIVERGENCE_DOCTRINE` candidat                                        |
| `reduce`        | Un nœud trop gros                   | —                                                | 2–4 sous-interfaces + scope d'assemblage                    | Assemblage qui compile avec sous-scopes en entrée                                            |

Coopération : tu **ajoutes** des artefacts, tu ne modifies jamais celui d'un autre. Pour remplacer
une traduction, soumets-en une nouvelle (`supersedes`) qui passe **tous** les tests de l'ancienne.
Un contre-exemple accepté devient un test permanent pour tous.

Objection (format unique, pas de discussion libre) :

```yaml
objection:
  { target: <artefact>, claim: "…", cites: "LEGIARTI…, alinéa 3", failing_input: { … }, proposed_fix: "…" }
```
