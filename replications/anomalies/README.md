# Réexamen indépendant des anomalies (`replications/anomalies/`)

> **Portée de « reproduit »** : ce mot signifie que le script indépendant retrouve **un fait de texte** dans les XML DILA officiels (numéro réattribué, subdivision absente, date passée, alinéa déplacé ou effet de seuil arithmétique), **pas une impossibilité juridique** ni une « erreur de droit ». Les 21 cas ci-dessous ont été choisis dans `selection.ts` parmi les plus nets : ce compte (`reproduit` / `réfuté` / `indéterminé`) **ne mesure donc pas le taux d'erreur des détecteurs** sur l'ensemble du registre.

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
|          5 |       0 |            0 |             5 |               16 |

| ID            | Type / détecteur                            | Conclusion                             | Synthèse                                                                                                                                                                   | Ce que cela change concrètement                                                                                              |
| ------------- | ------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `F-2026-4850` | `REF_MORTE` / `numero-reutilise@1.1.2`      | `reproduit`                            | `CT R7123-21` cite `CSS R243-14`, abrogé le 2016-11-24 et réutilisé le 2020-01-01 pour des pénalités.                                                                      | La base déclarative visée a disparu ; en pratique la DSN remplace la DADS et le plancher de 15 200 € demeure.                |
| `F-2026-1494` | `NUMEROTATION` / `renvoi-subdivision@1.0.6` | `reproduit`                            | `CSS L861-5` (`ABROGE_DIFF` et future `VIGUEUR_DIFF`) cite le `3°` de `L142-8`, supprimé le 2020-01-01.                                                                    | Le recours reste ouvert via `L142-3`/`L142-4`, mais le numéro renvoie à un point absent (sujet passé au `2°`).               |
| `F-2026-2404` | `FALAISE` / `chaine-revenu@1.1.0`           | `reproduit avec arrondi intermédiaire` | Seuil de 61 € (`CGI 1657 1 bis`) reproduit en `Decimal` (`-61,21 €` pour `+1 €` brut avec arrondi intermédiaire ; pas de saut sur cette paire sans arrondi intermédiaire). | Dans ce profil et avec arrondi par étape, +1 € brut en décembre baisse le net annuel après impôt de 61,21 € (avant crédits). |
| `F-2026-4320` | `CADUC` / `caduc@1.1.0`                     | `reproduit`                            | `CCONS L412-5` toujours `VIGUEUR` avec la borne « jusqu'au 31 décembre 2018 » (2 919 jours au 2026-12-28).                                                                 | Le code affiche une expérimentation close depuis 2018 ; le droit actuel ne se lit pas dans ce seul article.                  |
| `F-2026-4838` | `NUMEROTATION` / `renvoi-temporel@1.1.0`    | `reproduit`                            | Chaîne contiguë de 5 versions : passage de `L161-36-3` déplacé du rang 3 au rang 4 le 2026-06-27 (loi n° 2026-534, art. 78).                                               | Le rang littéralement cité désigne la pénalité de retard ; la publication périodique reste au quatrième alinéa.              |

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
