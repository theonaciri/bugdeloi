# Témoin fiscal reproductible (`replications/temoin-fiscal/`)

Ce témoin compare **en direct** le binaire DGFiP code M protocole v2 (`dgfip-m-presence`, SHA-256 `933a7b56fcd4232109b3383c4d97ab0ab604df11fb952b5a7f2d0b2ba81539a6`, arm64) et Catala 1.3.2 sur deux périmètres **revenus 2025 (liquidation 2026)** :

1. **`noyau_ir` (`CalculImpôtRevenu@v1`)** : CGI 193, 194 I/II (y compris veuf avec enfants à charge), 197 (y compris réduction de `2 011 €` de `LEGIARTI000053542636@2026-02-21`) et 1657 1 bis, calculé en arithmétique rationnelle exacte (`fractions.Fraction`) dans `temoin.py` face à **1 300 foyers** exécutés réellement par `run_noyau_m.ts` (`dgfip-m-presence`).
2. **`assiette_ir`** : `replications/ir-assiette/compare.ts --catala --strict` exécuté réellement sur **10 241 foyers** (CGI 83, 158, 196 B, 157 bis) avec `dgfip-m-presence` (protocole v2) et Catala 1.3.2.

**Il ne couvre pas l'ensemble de l'impôt sur le revenu.** L'inventaire est intégralement calculé par `temoin.py` à partir des fichiers JSON produits par ces deux exécutions (aucun tableau recopié en dur). Le protocole v2 distingue désormais une sortie non définie (`NA`) d'un zéro calculé : l'ancienne limitation « pont C, E14 » est résorbée.

## Commandes de rejeu

```bash
# Lien symbolique temporaire en lecture seule vers le binaire v2 (ne pas committer .compare/)
mkdir -p .compare/mlang
ln -sfn /home/ubuntu/bugdeloi-compilateur/.compare/mlang/dgfip-m-presence .compare/mlang/dgfip-m-presence

# 1. Exécution live noyau_ir (1 300 foyers : seuils c0.8, régressions, tirage graine 20261229)
TMPDIR=~/bugdeloi-tmp/antigravity nice -n 10 bun replications/temoin-fiscal/run_noyau_m.ts \
  --out ~/bugdeloi-tmp/antigravity/noyau-ir-m-live.json

# 2. Exécution live assiette_ir (10 241 foyers : dgfip-m-presence v2 + Catala 1.3.2)
TMPDIR=~/bugdeloi-tmp/antigravity nice -n 10 bun replications/ir-assiette/compare.ts \
  --catala --strict --out ~/bugdeloi-tmp/antigravity/ir-assiette-live.json

# 3. Calcul programmatique de l'inventaire et tests unitaires
TMPDIR=~/bugdeloi-tmp/antigravity python3 -I replications/temoin-fiscal/temoin.py \
  --noyau-m ~/bugdeloi-tmp/antigravity/noyau-ir-m-live.json \
  --ir-assiette ~/bugdeloi-tmp/antigravity/ir-assiette-live.json
TMPDIR=~/bugdeloi-tmp/antigravity python3 -I replications/temoin-fiscal/test_temoin.py -v
```

## Résultats mesurés (exécution du 2026-12-29)

Un compte, pas une probabilité.

### `noyau_ir` live vs `dgfip-m-presence` v2 (1 300 foyers, 6 sorties)

| Mode de calcul rationnel exact (`Fraction`)                       | Écarts vs `dgfip_m` v2 | Sorties `NA` (non définies) |
| ----------------------------------------------------------------- | ---------------------: | --------------------------: |
| `cgi_1657_etapes` (demi vers le haut par étape, décote plafonnée) |          **0 / 1 300** |                           0 |
| `cgi_1657_etapes_pair` (arrondi bancaire / au pair)               |              8 / 1 300 |                           0 |
| `sans_arrondi_intermediaire`                                      |          1 067 / 1 300 |                           0 |
| `arrondi_centime_par_part`                                        |          1 067 / 1 300 |                           0 |

Sur le lot des 3 certificats historiques `C10-*` (6 foyers consignés), `cgi_1657_etapes` concorde 6/6 avec `dgfip_m` ; `openfisca` diverge 1 fois (`1 113` vs `1 115`) et Catala pré-#283 diverge 4 fois sur le recouvrement.

La comparaison live a également mis au jour puis corrigé deux omissions de la première version de `temoin.py` : le quotient des veufs avec enfants à charge (CGI 194 I et réduction de `2 011 €` de CGI 197 I 2, dernier alinéa), ainsi que les deux points de la relecture Codex (`44 650 €` / 3 parts exact `1 083,50 → 1 084 → 92 €`, et plafonnement de `decote` à `apres_ref`).

### `assiette_ir` live (`compare.ts --catala --strict`, 10 241 foyers)

| Classe exclusive face à la référence exacte | Foyers | Nature             |
| ------------------------------------------- | -----: | ------------------ |
| `identique`                                 |  1 736 | concordance        |
| `arrondi`                                   |  7 344 | divergence         |
| `imputation`                                |    756 | divergence         |
| `frais`                                     |    383 | divergence         |
| `cumul`                                     |     22 | divergence         |
| `résidu`                                    |      0 | concordance        |
| `indéterminé` (sortie M requise `NA`)       |      0 | protocole v2 actif |

- Écarts bruts par sortie (`TSN`, `PRN`, `RNG`, `ABMAR`, `ABVIE`, `RNI`) : `[5832, 4559, 7593, 2022, 225, 7522]`.
- Catala 1.3.2 : `0` écart face au contrat, `0` abstention, `0` abstention imprévue, `8 251` écarts face à M (correspondant aux classes ci-dessus).
- **Rappel historique protocole v1 (`replications/ecarts-fiscaux/resultats.json`, lu par programme)** : avant le protocole v2 (#1684/#1706), `5 187` foyers étaient classés `indetermines` (zéro vs `NA` non distinguables) et seuls `988` identiques, `3 879` arrondis et `186` frais étaient `determines`. Avec le protocole v2 ci-dessus, `indéterminé = 0`.
- **Barrière de périmètre (`valider_entree_ir`)** : toute entrée hors périmètre (situation ou territoire inconnu, revenu non entier ou négatif, enfant majeur `>= 18` ans, `> 8` enfants, charge non exclusive, absence de `appreciationVitSeul` explicite pour célibataire/divorcé avec enfant) est refusée par `ValueError`.

### Données manquantes (hors couverture actuelle)

- Périmètres non couverts : résidence alternée (194), art. 195, rattachements (196 B, 196 A bis), quarts de part, réductions/crédits (197 I 5), seuil de `12 €` (1657, 2), CHR (223 sexies).
- Millésimes non comparés : revenus 2024 (liquidation 2025) et revenus 2026 (liquidation 2027).
- Revenu net imposable en centimes (CGI 193) : mapping M limité aux euros entiers.

_Famille de modèles : `google` (`gemini-helium`)._
