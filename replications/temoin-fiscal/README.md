# Témoin fiscal `noyau_ir` (`replications/temoin-fiscal/`)

Ce témoin couvre **uniquement `noyau_ir` (`CalculImpôtRevenu@v1`)** : CGI 193, 194 I/II (y compris veuf avec enfants à charge), 197 (y compris réduction de `2 011 €` de `LEGIARTI000053542636@2026-02-21`) et 1657 1 bis, revenus 2025 (liquidation 2026).

`temoin.py` calcule l'impôt en arithmétique rationnelle exacte (`fractions.Fraction`) et compare chaque foyer **directement aux sorties brutes** du binaire DGFiP code M protocole v2 (`dgfip-m-presence`, SHA-256 `933a7b56fcd4232109b3383c4d97ab0ab604df11fb952b5a7f2d0b2ba81539a6`, arm64), sans lire aucun résumé pré-agrégé.

Pour l'**assiette IR** (CGI 83, 158, 196 B, 157 bis), se référer directement à [`replications/ir-assiette/`](../ir-assiette/). Ce dossier ne couvre pas l'ensemble de l'impôt sur le revenu.

## Commandes

```bash
mkdir -p .compare/mlang
ln -sfn /home/ubuntu/bugdeloi-compilateur/.compare/mlang/dgfip-m-presence .compare/mlang/dgfip-m-presence
TMPDIR=~/bugdeloi-tmp/antigravity nice -n 10 bun replications/temoin-fiscal/run_noyau_m.ts \
  --out ~/bugdeloi-tmp/antigravity/noyau-ir-m-live.json
TMPDIR=~/bugdeloi-tmp/antigravity python3 -I replications/temoin-fiscal/temoin.py \
  --noyau-m ~/bugdeloi-tmp/antigravity/noyau-ir-m-live.json
TMPDIR=~/bugdeloi-tmp/antigravity python3 -I replications/temoin-fiscal/test_temoin.py -v
```

## Résultats `noyau_ir` live vs `dgfip-m-presence` v2 (1 300 foyers, 6 sorties)

| Mode de calcul rationnel exact (`Fraction`)                       | Écarts vs `dgfip_m` v2 | Sorties `NA` |
| ----------------------------------------------------------------- | ---------------------: | -----------: |
| `cgi_1657_etapes` (demi vers le haut par étape, décote plafonnée) |          **0 / 1 300** |            0 |
| `cgi_1657_etapes_pair` (arrondi bancaire / au pair)               |              8 / 1 300 |            0 |
| `sans_arrondi_intermediaire`                                      |          1 067 / 1 300 |            0 |
| `arrondi_centime_par_part`                                        |          1 067 / 1 300 |            0 |

Sur les 3 certificats historiques `C10-*` (6 foyers consignés), `cgi_1657_etapes` concorde 6/6 avec `dgfip_m` ; `openfisca` diverge 1 fois et Catala pré-#283 diverge 4 fois sur le recouvrement.

**Limites** : hors périmètre (résidence alternée 194, art. 195, rattachements 196 B/196 A bis, quarts de part, réductions/crédits 197 I 5, seuil `12 €` 1657 2, CHR 223 sexies), millésimes 2024 et 2026 non comparés, RNI en centimes non testé. Toute entrée hors périmètre (contrat fermé `ALLOWED_INPUT_KEYS`) lève `ValueError`.

_Famille de modèles : `google` (`gemini-helium`)._
