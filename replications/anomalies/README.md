# Réexamen indépendant des anomalies (`replications/anomalies/`)

> **Portée de « reproduit »** : ce mot signifie que le script indépendant retrouve **un fait de texte** dans les XML DILA officiels (numéro réattribué, subdivision absente, date passée, alinéa déplacé ou effet de seuil arithmétique), **pas une impossibilité juridique** ni une « erreur de droit ». Les 21 cas ci-dessous ont été choisis dans `selection.ts` parmi les plus nets : ce compte (`reproduit` / `réfuté` / `indéterminé`) **ne mesure donc pas le taux d'erreur des détecteurs** sur l'ensemble du registre.

Ce dossier rassemble la vérification indépendante des 21 anomalies sélectionnées dans `apps/web/src/lib/server/selection.ts`. Chaque cas dispose d'un dossier structuré (`<id>/dossier.yaml`), d'un lanceur de rejeu (`<id>/rejeu.py`) et d'une conclusion limitée à un seul mot : `reproduit`, `réfuté` ou `indéterminé`.

**Aucun verdict n'est posé ici** : rien n'est modifié dans PostgreSQL ni dans `qualifications/`. Ces dossiers sont des propositions soumises au mainteneur.

## Méthode

1. **Rejeu du détecteur existant** : `bun packages/sweep/src/cli.ts replay <id>` (lecture seule).
2. **Seconde implémentation déterministe et indépendante** (`dila_reader.py`, `checks.py`, `verifier_tous.py`), sans importer ni recopier `packages/sweep` et sans interroger PostgreSQL : lecture directe en flux du stock global DILA épinglé (`Freemium_legi_global_20261108-140000.tar.gz`) et de ses incréments jusqu'au `2026-12-27`, avec vérification SHA-256 de chaque archive parcourue (y compris les incréments ne portant que des suppressions), état historique lu sur `<VERSION etat="...">`, liaison de la cible à la référence verbatim, détection automatique de la première version réemployée et contrôle de cohérence avec `claim_publie`.
3. **Contre-vérification active** : recherche d'exceptions, de renvois temporels, de versions ultérieures ou différées, de reprises lexicales et de variations d'arrondi. Chaque piste explorée (même hors archive locale) est consignée dans `objections_essayees`.
4. **Distinction juridique** : chaque dossier sépare explicitement une mauvaise référence, une caducité textuelle ou un effet de seuil d'une véritable impossibilité juridique.

## Choix du premier lot (5 cas contrastés)

Les 21 cas `F-2026-*` retenus dans `selection.ts` couvrent 5 familles de détecteurs (`numero-reutilise`, `renvoi-subdivision`, `renvoi-temporel`, `caduc`, `chaine-revenu`). Le cas « organisme dissous » (`CT D5134-157`, issue #1470) n'a pas de constat `F-2026-*` dans `selection.ts`, et aucun constat `CONFLIT`/`AMBIGUITE` ne figure dans cette liste. Le premier lot couvre donc les 5 familles effectivement présentes, en incluant `F-2026-4850` et `F-2026-1494`.

## Bilan

| Reproduits | Réfutés | Indéterminés | Total examiné | Restent (sur 21) |
| ---------: | ------: | -----------: | ------------: | ---------------: |
|         11 |       0 |            0 |            11 |               10 |

| ID            | Type / détecteur                            | Conclusion                             | Synthèse                                                                                                                                                                   | Ce que cela change concrètement                                                                                              |
| ------------- | ------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `F-2026-4850` | `REF_MORTE` / `numero-reutilise@1.1.2`      | `reproduit`                            | `CT R7123-21` cite `CSS R243-14`, abrogé le 2016-11-24 et réutilisé le 2020-01-01 pour des pénalités.                                                                      | La base déclarative visée a disparu ; en pratique la DSN remplace la DADS et le plancher de 15 200 € demeure.                |
| `F-2026-1494` | `NUMEROTATION` / `renvoi-subdivision@1.0.6` | `reproduit`                            | `CSS L861-5` (`ABROGE_DIFF` et future `VIGUEUR_DIFF`) cite le `3°` de `L142-8`, supprimé le 2020-01-01.                                                                    | Le recours reste ouvert via `L142-3`/`L142-4`, mais le numéro renvoie à un point absent (sujet passé au `2°`).               |
| `F-2026-2404` | `FALAISE` / `chaine-revenu@1.1.0`           | `reproduit avec arrondi intermédiaire` | Seuil de 61 € (`CGI 1657 1 bis`) reproduit en `Decimal` (`-61,21 €` pour `+1 €` brut avec arrondi intermédiaire ; pas de saut sur cette paire sans arrondi intermédiaire). | Dans ce profil et avec arrondi par étape, +1 € brut en décembre baisse le net annuel après impôt de 61,21 € (avant crédits). |
| `F-2026-4320` | `CADUC` / `caduc@1.1.0`                     | `reproduit`                            | `CCONS L412-5` toujours `VIGUEUR` avec la borne « jusqu'au 31 décembre 2018 » (2 919 jours au 2026-12-28).                                                                 | Le code affiche une expérimentation close depuis 2018 ; le droit actuel ne se lit pas dans ce seul article.                  |
| `F-2026-4838` | `NUMEROTATION` / `renvoi-temporel@1.1.0`    | `reproduit`                            | Chaîne contiguë de 5 versions : passage de `L161-36-3` déplacé du rang 3 au rang 4 le 2026-06-27 (loi n° 2026-534, art. 78).                                               | Le rang littéralement cité désigne la pénalité de retard ; la publication périodique reste au quatrième alinéa.              |
| `F-2026-1464` | `NUMEROTATION` / `renvoi-subdivision@1.0.6` | `reproduit`                            | `CCH R813-5` cite le `2°` de `L813-1`, absent depuis le 2025-02-16 (liste `1°`, `5°`, `6°`).                                                                               | Ne permet plus d'identifier à cet endroit la contribution des employeurs au FNAL.                                            |
| `F-2026-1482` | `NUMEROTATION` / `renvoi-subdivision@1.0.6` | `reproduit`                            | `CCH R813-9` cite le `2°` de `L813-1`, absent depuis le 2025-02-16 (même suppression que `1464`).                                                                          | Même renvoi brisé vers un `2°` absent pour les prélèvements employeurs.                                                      |
| `F-2026-1500` | `NUMEROTATION` / `renvoi-subdivision@1.0.6` | `reproduit`                            | `CSS L613-7` cite le `8°` de `L611-1`, disparu le 2018-06-14 (loueurs de meublés passés au `6°`).                                                                          | La catégorie reste décrite en toutes lettres, seul le numéro `8°` est décalé vers `6°`.                                      |
| `F-2026-1507` | `NUMEROTATION` / `renvoi-subdivision@1.0.6` | `reproduit`                            | `CSS R147-2` cite le `IV` de `R133-9-1`, supprimé le 2019-07-08 avec la fin du RSI.                                                                                        | Seul le renvoi au `III` reste effectif pour le recouvrement des pénalités.                                                   |
| `F-2026-3522` | `NUMEROTATION` / `renvoi-subdivision@1.0.7` | `reproduit`                            | `CT R8242-2` cite le `4°` de `R8242-1`, déplacé au `1°` dès le **2015-05-01** (`LEGIARTI000030422292`, décret n° 2015-364, art. 15).                                       | Le délai de 15 jours reste écrit des deux côtés ; seul le numéro `4°` est périmé.                                            |
| `F-2026-3523` | `NUMEROTATION` / `renvoi-subdivision@1.0.7` | `reproduit`                            | `CT D8233-2` cite le `4°` de `D8233-1`, disparu le 2015-05-01 (délai passé au `1°`).                                                                                       | Le délai de 15 jours reste écrit des deux côtés ; seul le numéro `4°` est périmé.                                            |

## Commandes

```bash
python3 -I replications/anomalies/schema.py
BDL_SKIP_DILA_LIVE=1 python3 -I replications/anomalies/test_anomalies.py -v
python3 -I replications/anomalies/verifier_tous.py
python3 -I replications/anomalies/F-2026-4850/rejeu.py
```

_Famille de modèles : `google` (`gemini-helium`)._
