# Audit des écarts historiques C0.10 pour le N4

_Généré par `bun replications/c0.10-dgfip/audit.ts cba91f51bb0ce5066833f37d4ed621cbd2573a4b`._

Corpus historique `2e60fb210f23c6944b92f42d64ccfa9830e62107`, corpus rejoué `cba91f51bb0ce5066833f37d4ed621cbd2573a4b`, Catala `localhost/bugdeloi-catala@sha256:d62905c562db64c7ad8d7aebc0ae7032e035e0f41594b8b05be107fd8c63e26b`.
Code M `adc9c5a191e236e35c67941e17e87bc6dc5e611d` (revenus 2025), Mlang `66f6b37308c0dfeb3bb24c8af7952a522452a1af`.
Les deux exécutions utilisent les mêmes 1794 foyers, dans l’ordre du rejeu historique.

| Sortie                      | Écarts historiques | `erreur_traduction` corrigée | `différence_de_périmètre` | Non classés |
| --------------------------- | -----------------: | ---------------------------: | ------------------------: | ----------: |
| `parts`                     |                  0 |                            0 |                         0 |           0 |
| `bareme`                    |                  0 |                            0 |                         0 |           0 |
| `plafonnement_et_refaction` |                  9 |                            9 |                         0 |           0 |
| `decote`                    |                295 |                          295 |                         0 |           0 |
| `cotisation_arrondie`       |                128 |                          128 |                         0 |           0 |
| `recouvrement`              |                 76 |                           76 |                         0 |           0 |

Sur ces 1794 foyers, 508 écarts historiques concernent 297 foyers.
La décote différait d’au plus 0,6 €, la cotisation d’au plus 1 €.
Le seuil de recouvrement amplifiait un écart de cotisation à 61 € dans 47 cas.

Le classement `erreur_traduction` est rattaché à la correction #283 du placement des arrondis
(CGI 1657, 1 et 1 bis, `LEGIARTI000051219510@2025-02-16`, et CGI 197, I.3 et I.4.a,
`LEGIARTI000053542636@2026-02-21`). Il est retenu lorsque la valeur comparable divergeait avant la
correction et rejoint celle du code M après celle-ci, avec une valeur code M inchangée. Total
`erreur_traduction` corrigée : 508. Total sans classement : 0.

Les sorties intermédiaires Catala du barème et du plafonnement après réfaction sont exprimées au
centime, tandis que les variables M comparées sont en euros entiers. Pour les neuf écarts
historiques du plafonnement après réfaction, l’ancienne valeur divergeait encore une fois ramenée
à l’euro. La nouvelle valeur au centime peut différer de celle du code M sur les mêmes foyers.
Leur comparaison à l’euro est exacte dans ces neuf cas. Cette différence de périmètre des mesures
concerne la précision de la sortie intermédiaire et n’expliquait pas à elle seule l’écart d’origine.

| Foyer                      | Sortie (EUR)                | Catala avant | Catala après | Code M |
| -------------------------- | --------------------------- | -----------: | -----------: | -----: |
| `ir-gmr-celibataire-29578` | `plafonnement_et_refaction` |      1384.31 |      1384.58 |   1385 |
| `ir-gmr-celibataire-29578` | `decote`                    |        270.6 |          270 |    270 |
| `ir-gmr-celibataire-29578` | `cotisation_arrondie`       |         1114 |         1115 |   1115 |
| `ir-gmr-celibataire-29578` | `recouvrement`              |         1114 |         1115 |   1115 |
| `ir-celibataire-17593`     | `decote`                    |        598.7 |          599 |    599 |
| `ir-celibataire-17593`     | `cotisation_arrondie`       |           61 |           60 |     60 |
| `ir-celibataire-17593`     | `recouvrement`              |           61 |            0 |      0 |

Le rejeu sur les foyers historiques donne 0 écart au-delà des tolérances de
[C0.10](REPORT.md). Les 1794 foyers restent en dessous des 10 000 entrées indépendantes requises par
AGENTS.md §4.1. Les tolérances et le périmètre du comparateur restent ceux de C0.10.
Ces résultats sont un compte, pas une probabilité.
