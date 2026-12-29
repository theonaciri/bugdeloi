# Réexamen indépendant des anomalies (`replications/anomalies/`)

Ce dossier rassemble la vérification indépendante des 21 anomalies sélectionnées dans `apps/web/src/lib/server/selection.ts`. Chaque cas dispose d'un dossier structuré (`<id>/dossier.yaml`), d'un lanceur de rejeu (`<id>/rejeu.py`) et d'une conclusion limitée à un seul mot : `reproduit`, `réfuté` ou `indéterminé`.

**Aucun verdict n'est posé ici** : rien n'est modifié dans PostgreSQL ni dans `qualifications/`. Ces dossiers sont des propositions soumises au mainteneur.

## Méthode

1. **Rejeu du détecteur existant** : `bun packages/sweep/src/cli.ts replay <id>` (lecture seule).
2. **Seconde implémentation déterministe et indépendante** (`dila_reader.py`, `checks.py`, `verifier_tous.py`), sans importer ni recopier `packages/sweep` et sans interroger PostgreSQL : lecture directe en flux du stock global DILA (`Freemium_legi_global_20261108-140000.tar.gz`) et de ses incréments jusqu'au `2026-12-27`, avec vérification des fichiers `.sha256`, des empreintes XML et texte, des suppressions et des citations verbatim.
3. **Contre-vérification active** : recherche d'exceptions, de renvois temporels, de versions ultérieures ou différées, de reprises lexicales et de variations d'arrondi. Chaque piste explorée (même hors archive locale) est consignée dans `objections_essayees`.
4. **Distinction juridique** : chaque dossier sépare explicitement une mauvaise référence, une caducité textuelle ou un effet de seuil d'une véritable impossibilité juridique.

## Choix du premier lot (5 cas contrastés)

Les 21 cas `F-2026-*` retenus dans `selection.ts` couvrent 5 familles de détecteurs (`numero-reutilise`, `renvoi-subdivision`, `renvoi-temporel`, `caduc`, `chaine-revenu`). Le cas « organisme dissous » (`CT D5134-157`, issue #1470) n'a pas de constat `F-2026-*` dans `selection.ts`, et aucun constat `CONFLIT`/`AMBIGUITE` ne figure dans cette liste. Le premier lot couvre donc les 5 familles effectivement présentes, en incluant `F-2026-4850` et `F-2026-1494` :

- **Numéro réutilisé** : `F-2026-4850` (`CT R7123-21` → `CSS R243-14`, `numero-reutilise@1.1.2`).
- **Subdivision inexistante** : `F-2026-1494` (`CSS L861-5` → `3° de CSS L142-8`, `renvoi-subdivision@1.0.6`).
- **Seuil (falaise)** : `F-2026-2404` (`CGI 1657`, seuil de 61 €, `chaine-revenu@1.1.0`).
- **Date passée (caducité)** : `F-2026-4320` (`CCONS L412-5`, « jusqu'au 31 décembre 2018 », `caduc@1.1.0`).
- **Alinéa déplacé** (le renvoi pointe désormais vers une règle de pénalité sans rapport) : `F-2026-4838` (`CSS D161-13-5` → `3e alinéa de CSS L161-36-3`, `renvoi-temporel@1.1.0`).

## Bilan

| Reproduits | Réfutés | Indéterminés | Total examiné | Restent (sur 21) |
| ---------: | ------: | -----------: | ------------: | ---------------: |
|         21 |       0 |            0 |            21 |                0 |

| ID            | Type / détecteur                            | Conclusion  | Synthèse                                                                                                                                                            |
| ------------- | ------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `F-2026-4850` | `REF_MORTE` / `numero-reutilise@1.1.2`      | `reproduit` | `CT R7123-21` cite `CSS R243-14`, abrogé le 2016-11-24 et réutilisé le 2020-01-01 pour des pénalités (DSN substituée en pratique).                                  |
| `F-2026-1494` | `NUMEROTATION` / `renvoi-subdivision@1.0.6` | `reproduit` | `CSS L861-5` (`ABROGE_DIFF` et future `VIGUEUR_DIFF`) cite le `3°` de `L142-8`, supprimé le 2020-01-01 (sujet passé au `2°`).                                       |
| `F-2026-2404` | `FALAISE` / `chaine-revenu@1.1.0`           | `reproduit` | Seuil de 61 € (`CGI 1657 1 bis`) reproduit en `Decimal` (`-61,21 €` pour `+1 €` brut avec arrondi intermédiaire ; nuance H2 sans arrondi intermédiaire documentée). |
| `F-2026-4320` | `CADUC` / `caduc@1.1.0`                     | `reproduit` | `CCONS L412-5` toujours `VIGUEUR` avec la borne « jusqu'au 31 décembre 2018 » (2 919 jours au 2026-12-28).                                                          |
| `F-2026-4838` | `NUMEROTATION` / `renvoi-temporel@1.1.0`    | `reproduit` | Chaîne contiguë de 5 versions : passage de `L161-36-3` déplacé du rang 3 au rang 4 le 2026-06-27 (loi n° 2026-534, art. 78).                                        |
| `F-2026-1464` | `NUMEROTATION` / `renvoi-subdivision@1.0.6` | `reproduit` | `CCH R813-5` cite le `2°` de `L813-1`, absent depuis le 2025-02-16 (liste `1°`, `5°`, `6°`).                                                                        |
| `F-2026-1482` | `NUMEROTATION` / `renvoi-subdivision@1.0.6` | `reproduit` | `CCH R813-9` cite le `2°` de `L813-1`, absent depuis le 2025-02-16 (même suppression que `F-2026-1464`).                                                            |
| `F-2026-1500` | `NUMEROTATION` / `renvoi-subdivision@1.0.6` | `reproduit` | `CSS L613-7` cite le `8°` de `L611-1`, disparu le 2018-06-14 (loueurs de meublés passés au `6°`).                                                                   |
| `F-2026-1507` | `NUMEROTATION` / `renvoi-subdivision@1.0.6` | `reproduit` | `CSS R147-2` cite le `IV` de `R133-9-1`, supprimé le 2019-07-08 avec la fin du RSI (`I` à `III` présents).                                                          |
| `F-2026-3522` | `NUMEROTATION` / `renvoi-subdivision@1.0.7` | `reproduit` | `CT R8242-2` cite le `4°` de `R8242-1`, disparu en 2015 (délai de quinze jours passé au `1°`).                                                                      |
| `F-2026-3523` | `NUMEROTATION` / `renvoi-subdivision@1.0.7` | `reproduit` | `CT D8233-2` cite le `4°` de `D8233-1`, disparu le 2015-05-01 (délai de quinze jours passé au `1°`).                                                                |
| `F-2026-4839` | `REF_MORTE` / `numero-reutilise@1.1.2`      | `reproduit` | `CSS D161-3` cite `L161-24`, abrogé le 2007-12-22 et réutilisé le 2026-07-23 (vacance 6 788 j, retraités à l'étranger).                                             |
| `F-2026-4846` | `REF_MORTE` / `numero-reutilise@1.1.2`      | `reproduit` | `CSS R815-21` cite `L621-2`, abrogé le 2017-01-01 et réutilisé le 2023-12-28 (vacance 2 552 j, cotisations indépendants).                                           |
| `F-2026-4847` | `REF_MORTE` / `numero-reutilise@1.1.2`      | `reproduit` | `CCH R423-79` cite `L423-6`, abrogé le 1983-11-03 et réutilisé le 2016-10-22 (vacance 12 042 j, coopération HLM).                                                   |
| `F-2026-4848` | `REF_MORTE` / `numero-reutilise@1.1.2`      | `reproduit` | `CCH R431-22` cite `L422-4`, abrogé le 2008-01-01 et réutilisé le 2018-11-25 (vacance 3 981 j, sociétés de vente HLM).                                              |
| `F-2026-4853` | `REF_MORTE` / `numero-reutilise@1.1.2`      | `reproduit` | `CT R1221-8` cite `CSS R243-14`, abrogé le 2016-11-24 et réutilisé le 2020-01-01 (même réemploi que `F-2026-4850`).                                                 |
| `F-2026-4855` | `REF_MORTE` / `numero-reutilise@1.1.2`      | `reproduit` | `CSS D162-29` cite `L162-1-7-1`, abrogé le 2020-04-01 et réutilisé le 2026-01-01 (soins coûteux / risque de mésusage).                                              |
| `F-2026-4856` | `REF_MORTE` / `numero-reutilise@1.1.2`      | `reproduit` | `CASF R232-45` cite `L113-3`, abrogé le 2021-11-12 et réutilisé le 2024-04-10 (conférence nationale de l'autonomie).                                                |
| `F-2026-4857` | `REF_MORTE` / `numero-reutilise@1.1.2`      | `reproduit` | `CASF R232-40` cite `L113-3`, abrogé le 2021-11-12 et réutilisé le 2024-04-10 (même réemploi que `F-2026-4856`).                                                    |
| `F-2026-1191` | `CADUC` / `caduc@1.0.0`                     | `reproduit` | `CSS L643-2-1` toujours `VIGUEUR` avec la borne « jusqu'au 1er janvier 2016 » (4 014 jours au 2026-12-28).                                                          |
| `F-2026-4310` | `CADUC` / `caduc@1.1.0`                     | `reproduit` | `CMF R122-1` toujours `VIGUEUR` avec la borne « jusqu'au 17 février 2012 inclus » (5 428 jours au 2026-12-28).                                                      |

## Commandes

```bash
# Validation du schéma commun (sans archive DILA)
python3 -I replications/anomalies/schema.py

# Tests unitaires et garde-fous d'empreintes/citations (sans archive DILA si BDL_SKIP_DILA_LIVE=1)
BDL_SKIP_DILA_LIVE=1 python3 -I -m unittest -v replications/anomalies/test_anomalies.py

# Rejeu complet en flux sur les archives DILA locales
python3 -I replications/anomalies/verifier_tous.py

# Rejeu indépendant d'un cas précis
python3 -I replications/anomalies/F-2026-4850/rejeu.py
```

_Famille de modèles : `google` (`gemini-helium`)._
