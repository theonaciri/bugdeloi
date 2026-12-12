# État de l'orchestration SubQ

Campagne : `/home/ubuntu/bugdeloi-essais/route-20261211/sol` (lecture seule) ·
Projet : `/home/ubuntu/.t3/worktrees/bugdeloi/cr-suite` (lecture seule) ·
Sorties : `/home/ubuntu/bugdeloi-essais/route-20261211/subq`.

## Inventaire de départ

1 020 articles : 539 ok, 405 écarts, 76 échecs de mutation.

## Lots (tous terminés)

| Type | Lots | Résultats |
| --- | --- | --- |
| ecart | 20 (382 articles + 23 avis réutilisés) | 405 fiches |
| mutation | 4 | 76 fiches |
| legal | 4 | 79 fiches |
| verif (contrôle des correctifs) | 9 | 134 fiches : 111 confirmés, 22 réfutés, 1 inexécutable |

Manifeste : `progress.json` (560 traités sur 1 020 ; les 460 articles ok restants n'étaient pas
ciblés par la sélection P3). Consolidation : `python3 consolider.py`. Rapport : `REPORT.md`.
