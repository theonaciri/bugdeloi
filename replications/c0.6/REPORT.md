# C0.6 · Étalonnage du détecteur de coudes et falaises (Impôt sur le revenu 2026)

> **Réserve historique :** l’ensemble du balayage ci-dessous (conclusions, tableau de synthèse et liste de coudes, y compris la falaise à 61 € relevée à 17 593 €) reflète les règles d’arrondi **antérieures à la correction #283**. Après `#283`, l’audit C0.10 donne 0 € recouvré à 17 593 €. Voir la section [Rejeu du Catala actuel](#rejeu-du-catala-actuel) et [l’audit C0.10](../c0.10-dgfip/AUDIT-N4.md).

Balayage déterministe historique au pas de **1 €** de `0 €` à `200 000 €` de revenu net imposable sur le noyau CGI art. 193, 194, 197 (`LEGIARTI000053542636`) et art. 1657 1 bis (`LEGIARTI000051219510`). **Un compte, pas une probabilité.**

- **Falaises sur le barème pur (CGI 193-197 seuls) :** 0.
- **Falaises avec seuil de mise en recouvrement de 61 € (CGI 1657 1 bis) :** 4 (une sur chaque foyer type : +61 € d’impôt pour +1 € de revenu, soit un taux marginal effectif de **6 100 %** et une baisse de **-60 €** de revenu disponible).
- **Coudes de taux marginal détectés :** 18 sur 4 foyers types.

## Synthèse par foyer type

| Foyer                                          | Parts | Entrée IR | Falaise 61 € (art. 1657 1 bis)   | Zone de décote      | TME décote |  Plafond QF |
| ---------------------------------------------- | ----: | --------: | -------------------------------- | ------------------- | ---------: | ----------: |
| Célibataire sans enfant (1 part)               |     1 |  17 215 € | 17 592 € → 17 593 € (0 € → 61 €) | 17 215 € → 29 595 € |    15,98 % | Non atteint |
| Couple marié ou pacsé sans enfant (2 parts)    |     2 |  32 482 € | 32 860 € → 32 861 € (0 € → 61 €) | 32 482 € → 52 995 € |    15,98 % | Non atteint |
| Couple marié ou pacsé avec 2 enfants (3 parts) |     3 |  44 082 € | 44 460 € → 44 461 € (0 € → 61 €) | 44 082 € → 64 595 € |    15,98 % |    71 464 € |
| Parent isolé avec 1 enfant à charge (2 parts)  |     2 |  28 815 € | 29 192 € → 29 193 € (0 € → 61 €) | 28 815 € → 41 222 € |    15,98 % |    45 295 € |

## Coudes détectés (Célibataire 1 part)

- **17 214 €** : 0,00 % → 15,98 % (Entrée dans l’impôt (zone de décote, taux majoré × 1,4525))
- **29 579 €** : 15,98 % → 43,58 % (Changement de tranche du barème (11 % → 30 %))
- **29 594 €** : 43,58 % → 30,00 % (Sortie de la décote (retour au taux du barème))
- **84 577 €** : 30,00 % → 41,00 % (Changement de tranche du barème (30 % → 41 %))
- **181 917 €** : 41,00 % → 45,00 % (Changement de tranche du barème (41 % → 45 %))

## Rejeu du Catala actuel

- `bun replications/c0.6/differential.ts` compare le Catala compilé à une lecture rationnelle interne
  sur 10 000 foyers, dont 516 cas de revenu ciblés. Il relève 0 écart sur les huit sorties.
- `bun replications/c0.6/mutation.ts` modifie les règles Catala et lance `clerk typecheck` puis
  `clerk test` pour chaque mutant. Les 23 tests détectent 15 mutants sur 18 (83,33 %).

Les deux rapports épinglent la révision, le contenu de la source et l’image Catala. Le calcul
rationnel interne et le calcul TypeScript ont évolué avec la traduction.

[L’audit C0.10](../c0.10-dgfip/AUDIT-N4.md) reprend 1 794 foyers historiques. Le
[différentiel élargi](../c0.10-dgfip/DIFFERENTIAL-10K.md) compare Catala au code M sur
12 000 foyers. Sa suite de mutations distincte détecte 14 mutants sur 16 (87,5 %).
Ces échantillons et ces scores ne se cumulent pas.
Le [dossier N4 du noyau IR](../../corpus/redteam/noyau_ir.yaml) reste contesté.
