# C0.10 · Comparaison avec le code M de la DGFiP

_Fichier généré par `bun packages/compare/src/cli.ts run --dgfip-m`._

Ce différentiel est **un compte, pas une probabilité**. **Un écart ne dit pas lequel des deux calculs est faux**.

Les écarts sont comptés par sortie et par foyer. Les écarts résiduels sont regroupés par première
étape comparable en écart dans la chaîne de calcul. Une étape oriente la relecture.

## CalculImpôtRevenu@v1

Correspondance `LEGIARTI000053542636.v1`, revenus 2025, OpenFisca-France 177.1.4.

Code M `adc9c5a191e236e35c67941e17e87bc6dc5e611d`, revenus 2025.
Mlang `66f6b37308c0dfeb3bb24c8af7952a522452a1af`.

Le noyau IR a aussi un rejeu sur un échantillon plus large : [différentiel élargi](DIFFERENTIAL-10K.md).

- `LEGIARTI000054373592@2026-07-01` (N4)
- `LEGIARTI000033817781@2018-01-01` (N4)
- `LEGIARTI000053542636@2026-02-21` (N4)
- `LEGIARTI000051219510@2025-02-16` (N4)

Corpus `2e60fb210f23c6944b92f42d64ccfa9830e62107`. Image Catala `localhost/bugdeloi-catala@sha256:d62905c562db64c7ad8d7aebc0ae7032e035e0f41594b8b05be107fd8c63e26b`.

1794 foyers, 6 sorties par foyer, 3 candidat(s).

| Catégorie                 | Écarts |
| ------------------------- | -----: |
| `difference_de_millesime` |      0 |
| `difference_de_perimetre` |      0 |
| `divergence_simulateur`   |    508 |

Tolérances appliquées par sortie

- `parts` · 0,000001 part
- `bareme` · 0,5 EUR
- `plafonnement_et_refaction` · 0,5 EUR
- `decote` · 0,02 EUR
- `cotisation_arrondie` · 0,005 EUR
- `recouvrement` · 0,005 EUR

### OpenFisca ↔ code M

170 écarts par sortie au-delà des mêmes tolérances, toutes causes confondues.

- `parts` · 0
- `bareme` · 0
- `plafonnement_et_refaction` · 9
- `decote` · 5
- `cotisation_arrondie` · 13
- `recouvrement` · 143

### Paires C0.9

| Foyer                         | Sortie (EUR)              |   Catala |  OpenFisca | Code M |
| ----------------------------- | ------------------------- | -------: | ---------: | -----: |
| ir-celibataire-1-enfant-84577 | plafonnement_et_refaction | 16670.09 | 16670.0898 |  16670 |
| ir-celibataire-1-enfant-84578 | plafonnement_et_refaction |  16670.5 |    16670.5 |  16671 |
| ir-celibataire-1-enfant-84577 | cotisation_arrondie       |    16670 |      16670 |  16670 |
| ir-celibataire-1-enfant-84578 | cotisation_arrondie       |    16671 |      16670 |  16671 |
| ir-celibataire-1-enfant-17400 | decote                    |        0 |          0 |      0 |
| ir-celibataire-1-enfant-17401 | decote                    |     0.11 |          0 |      0 |

### Candidats

- `C10-68d2cfda5188` · `cotisation_arrondie` · `ir-famille-1-1-59159` / `ir-famille-1-1-59158`
- `C10-a69680bd0afd` · `decote` · `ir-celibataire-1-enfant-23393` / `ir-celibataire-1-enfant-23392`
- `C10-f283a2e6bd44` · `plafonnement_et_refaction` · `ir-gmr-celibataire-29579` / `ir-gmr-celibataire-29580`

## Limites

Les foyers synthétiques ont des revenus nets imposables en euros entiers. Sont hors champ la
construction de ces revenus, la résidence alternée, les rattachements, les demi-parts spéciales,
les réductions et crédits, les acomptes et les seuils propres aux autres impôts. Pour l’outre-mer,
Guadeloupe et Guyane représentent les deux régimes testés. Les seuils de calcul sont approchés
par profils à ± 1 €, avec des recherches de bascule sur les sorties Catala et une borne à 1 M€.
Les deux variables de décote et de cotisation incorporent les conventions d’arrondi de chaque moteur.
Le dépôt de candidats en base est optionnel.
Voir [la méthode](../../docs/notes/comparateur.md).
