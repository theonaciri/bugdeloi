# Témoin fiscal reproductible (`replications/temoin-fiscal/`)

Ce témoin couvre **uniquement le périmètre restreint `CalculImpôtRevenu@v1` / `noyau_ir`** (CGI 193, 194 I/II, 197 et 1657 1 bis, revenus 2025, RNI en euros entiers, célibataire ou couple, enfants mineurs en charge exclusive, métropole et deux régimes outre-mer). **Il ne couvre pas l'ensemble de l'impôt sur le revenu.**

**Important** : l'image Podman épinglée du code M de la DGFiP (`localhost/bugdeloi-mlang-build:2025`, `sha256:3cd86ec2…`) n'est pas installée sur cette machine (seule `localhost/bugdeloi-catala:1.3.2` est présente). Le script compare donc un calcul indépendant en `Decimal` aux **sorties déjà consignées** dans `replications/c0.10-dgfip/certificates/C10-*.json`, `differential-10k.json` et `replications/ecarts-fiscaux/resultats.json`. **Le code M n'a pas été réexécuté localement.**

## Résultat du témoin (6 foyers critiques C0.10)

| Mode de calcul indépendant (`Decimal`)                       | Écarts vs `dgfip_m` consigné (sur 6 foyers) | Observation                                                                                                                               |
| ------------------------------------------------------------ | ------------------------------------------: | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `cgi_1657_etapes` (euro le plus proche, 0,50 → 1, par étape) |                                           0 | Concordance 6/6 sur toutes les sorties (`parts`, `bareme`, `plafonnement_et_refaction`, `decote`, `cotisation_arrondie`, `recouvrement`). |
| `sans_arrondi_intermediaire`                                 |                                           6 | Diverge des étapes entières consignées de `dgfip_m`.                                                                                      |
| `arrondi_centime_par_part`                                   |                                           6 | Reproduit les divergences historiques Catala pré-#283 (`3 318 €` vs `3 317 €` à `59 159 €` ; `61 €` vs `0 €` à `23 393 €`).               |

Sur ces 6 foyers consignés, le recouvrement de `openfisca` diverge une fois de `dgfip_m` (`ir-gmr-celibataire-29579` : `1 113 €` vs `1 115 €`) et celui de Catala pré-#283 quatre fois.

## Inventaire (donnée manquante vs divergence)

### Par périmètre (`scope`)

| Périmètre                                                                                                                                                                                                                      | Nature             | Détail                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `noyau_ir` (`CalculImpôtRevenu@v1` : CGI 193, 194 I/II, 197, 1657 1 bis)                                                                                                                                                       | couvert et comparé | 0 écart hors tolérance sur 12 000 foyers (`differential-10k.json`, après #283) ; 6/6 foyers `C10-*` reproduits en `Decimal`. |
| `assiette_ir` (CGI 158, 196 B, 157 bis) + CGI 83                                                                                                                                                                               | `divergence`       | Relevé du 23/12/2026 : 8 505 diagnostics divergents / 10 240 (E11–E13), non rejoué sur la version courante.                  |
| Pont C vers code M (zéro vs sortie absente, E14)                                                                                                                                                                               | `donnee_manquante` | Empêche le mode `--strict` sur l'assiette.                                                                                   |
| Résidence alternée (194), art. 195, rattachements (196 B, 196 A bis), imposition distincte (6, 4), changement en cours d'année (196 bis), quarts de part, réductions/crédits (197 I 5), seuil 12 € (1657, 2), CHR (223 sexies) | `donnee_manquante` | Hors périmètre de `noyau_ir` et non comparé au code M.                                                                       |

### Par millésime

| Millésime                       | Nature             | Détail                                                                                    |
| ------------------------------- | ------------------ | ----------------------------------------------------------------------------------------- |
| Revenus 2025 (liquidation 2026) | couvert et comparé | Code M `adc9c5a1…` épinglé (période 2025) et `CGI 197` `LEGIARTI000053542636@2026-02-21`. |
| Revenus 2024 (liquidation 2025) | `donnee_manquante` | Aucune comparaison face au code M 2024.                                                   |
| Revenus 2026 (liquidation 2027) | `donnee_manquante` | Code M 2026 non épinglé (seule la note LEGI « 2025 et des années suivantes » existe).     |

### Par arrondi

| Point                                                               | Nature             | Détail                                                                                                |
| ------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------- |
| Barème par part / cotisation brute (E1, `C10-68d2cfda5188`)         | `divergence`       | Pré-#283 Catala : `3 318 €` vs `3 317 €` M (corrigé par #283).                                        |
| Décote avant/après arrondi de l'impôt brut (E1, `C10-a69680bd0afd`) | `divergence`       | Pré-#283 Catala : `61 €` vs `0 €` M (corrigé par #283).                                               |
| Réfaction outre-mer (E6, `C10-f283a2e6bd44`)                        | `divergence`       | OpenFisca : `1 113 €` vs `1 115 €` M à `29 579 €` (M et `Decimal` concordent).                        |
| Demi-euro `0,50 €` : half-up vs pair (E5)                           | `divergence`       | CGI 1657-1 compte `0,50` pour `1` ; OpenFisca arrondit au pair (8 sorties / 4 foyers sur 1 794).      |
| Précision de mesure `bareme` et `plafonnement_et_refaction` (E10)   | `precision_mesure` | 9 814 et 9 817 écarts `≤ 0,50 €` sur 12 000 foyers (Catala au centime, M à l'euro) ; 0 après arrondi. |
| RNI en centimes (CGI 193, E9)                                       | `donnee_manquante` | Le différentiel C0.10 de 12 000 foyers ne teste que des euros entiers.                                |
| Image Podman `localhost/bugdeloi-mlang-build:2025`                  | `donnee_manquante` | Absente localement : pas d'exécution live du code M.                                                  |

## Commandes

```bash
python3 -I replications/temoin-fiscal/temoin.py
python3 -I replications/temoin-fiscal/test_temoin.py -v
```

_Famille de modèles : `google` (`gemini-helium`)._
