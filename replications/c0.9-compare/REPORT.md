# C0.9 · Comparaison du corpus Catala à OpenFisca

_Fichier généré par `bun packages/compare/src/cli.ts run`._

Ce différentiel est **un compte, pas une probabilité**. **Un écart ne dit pas lequel des deux calculs est faux**.

Les écarts sont comptés par sortie et par foyer. Les écarts résiduels sont regroupés par première
étape comparable en écart dans la chaîne de calcul. Une étape oriente la relecture.

## CalculImpôtRevenu@v1

Correspondance `LEGIARTI000053542636.v1`, revenus 2025, OpenFisca-France 177.1.4.

- `LEGIARTI000054373592@2026-07-01` (N4)
- `LEGIARTI000033817781@2018-01-01` (N4)
- `LEGIARTI000053542636@2026-02-21` (N4)
- `LEGIARTI000051219510@2025-02-16` (N4)

Corpus `ad6ec94cb14d705eb7a10a7e93357bb05ff8bf94`. Image Catala `localhost/bugdeloi-catala@sha256:d62905c562db64c7ad8d7aebc0ae7032e035e0f41594b8b05be107fd8c63e26b`.

1794 foyers, 6 sorties par foyer, 2 candidat(s).

| Catégorie                 | Écarts |
| ------------------------- | -----: |
| `difference_de_millesime` |      0 |
| `difference_de_perimetre` |    133 |
| `divergence_simulateur`   |    508 |

- `C09-b90dbb90028f` · `cotisation_arrondie` · `ir-celibataire-1-enfant-84578` / `ir-celibataire-1-enfant-84577`
- `C09-3e22e5b0f8ef` · `decote` · `ir-celibataire-1-enfant-17401` / `ir-celibataire-1-enfant-17400`

## Limites

Les foyers synthétiques ont des revenus nets imposables en euros entiers. Sont hors champ la
construction de ces revenus, la résidence alternée, les rattachements, les demi-parts spéciales,
les réductions et crédits, les acomptes et les seuils propres aux autres impôts. Pour l’outre-mer,
Guadeloupe et Guyane représentent les deux régimes testés. Les seuils de calcul sont approchés
par profils à ± 1 €, avec des recherches de bascule sur les sorties Catala et une borne à 1 M€.
Les deux variables de décote et de cotisation incorporent les conventions d’arrondi de chaque moteur.
Le barème et le plafonnement admettent 0,25 € d’écart, compte tenu des arrondis aux centimes
Catala et de la représentation flottante OpenFisca. La tolérance de la décote est de 0,02 € et
celle de la cotisation arrondie et du recouvrement de 0,005 €. Le dépôt de candidats en base est optionnel.
Voir [la méthode](../../docs/notes/comparateur.md).
