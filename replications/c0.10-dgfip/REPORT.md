# C0.10 · Comparaison avec le code M de la DGFiP

_Fichier généré par `bun packages/compare/src/cli.ts run --dgfip-m`._

Ce différentiel est **un compte, pas une probabilité**. **Un écart ne dit pas lequel des deux calculs est faux**.

Les écarts sont comptés par sortie et par foyer. Les écarts résiduels sont regroupés par première
étape comparable en écart dans la chaîne de calcul. Une étape oriente la relecture.

## CalculImpôtRevenu@v1

Correspondance `LEGIARTI000053542636.v1`, revenus 2025, OpenFisca-France 177.1.4.

Code M `adc9c5a191e236e35c67941e17e87bc6dc5e611d`, revenus 2025.
Mlang `66f6b37308c0dfeb3bb24c8af7952a522452a1af`.

[L’audit N4](AUDIT-N4.md) reprend les 508 écarts historiques sur les mêmes foyers avant et après
la correction. Les niveaux ci-dessous sont ceux enregistrés en base au moment de ce relevé.
La comparaison sur cet échantillon ne constitue pas un dossier N4.
Le [différentiel élargi](DIFFERENTIAL-10K.md) porte sur un autre échantillon de 12 000 foyers.

- `LEGIARTI000054373592@2026-07-01` (N4)
- `LEGIARTI000033817781@2018-01-01` (N4)
- `LEGIARTI000053542636@2026-02-21` (N4)
- `LEGIARTI000051219510@2025-02-16` (N4)

Corpus `cba91f51bb0ce5066833f37d4ed621cbd2573a4b`. Image Catala `localhost/bugdeloi-catala@sha256:d62905c562db64c7ad8d7aebc0ae7032e035e0f41594b8b05be107fd8c63e26b`.

1794 foyers, 6 sorties par foyer, 0 candidat(s).

| Catégorie                        | Écarts |
| -------------------------------- | -----: |
| `différence_de_périmètre`        |      0 |
| Écarts inexpliqués au sens du N4 |      0 |

Tolérances appliquées par sortie

- `parts` · 0,000001 part
- `bareme` · 0,5 EUR
- `plafonnement_et_refaction` · 0,5 EUR
- `decote` · 0,02 EUR
- `cotisation_arrondie` · 0,005 EUR
- `recouvrement` · 0,005 EUR

### OpenFisca ↔ code M

181 écarts par sortie au-delà des mêmes tolérances, toutes causes confondues.

- `parts` · 0
- `bareme` · 0
- `plafonnement_et_refaction` · 11
- `decote` · 8
- `cotisation_arrondie` · 15
- `recouvrement` · 147

### Paires C0.9

| Foyer                         | Sortie (EUR)              |   Catala |  OpenFisca | Code M |
| ----------------------------- | ------------------------- | -------: | ---------: | -----: |
| ir-celibataire-1-enfant-84577 | plafonnement_et_refaction | 16670.09 | 16670.0898 |  16670 |
| ir-celibataire-1-enfant-84578 | plafonnement_et_refaction |  16670.5 |    16670.5 |  16671 |
| ir-celibataire-1-enfant-84577 | cotisation_arrondie       |    16670 |      16670 |  16670 |
| ir-celibataire-1-enfant-84578 | cotisation_arrondie       |    16671 |      16670 |  16671 |
| ir-celibataire-1-enfant-17400 | decote                    |        0 |          0 |      0 |
| ir-celibataire-1-enfant-17401 | decote                    |        0 |          0 |      0 |

### Candidats

Aucun candidat sur ces foyers.

## Limites

Les foyers synthétiques ont des revenus nets imposables en euros entiers. Sont hors champ la
construction de ces revenus, la résidence alternée, les rattachements, les demi-parts spéciales,
les réductions et crédits, les acomptes et les seuils propres aux autres impôts. Pour l’outre-mer,
Guadeloupe et Guyane représentent les deux régimes testés. Les seuils de calcul sont approchés
par profils à ± 1 €, avec des recherches de bascule sur les sorties Catala et une borne à 1 M€.
Les deux variables de décote et de cotisation incorporent les conventions d’arrondi de chaque moteur.
Le dépôt de candidats en base est optionnel.
Voir [la méthode](../../docs/notes/comparateur.md).
