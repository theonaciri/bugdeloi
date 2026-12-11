# Différentiel du noyau IR contre le code M : 12000 foyers

_Fichier généré par `bun replications/c0.10-dgfip/differential-10k.ts`._
Détail rejouable : [differential-10k.json](differential-10k.json). **Un compte, pas une probabilité.**

Corpus `36f2984a2e586596390bbe3324381ced3a87a8a2`, Catala `localhost/bugdeloi-catala@sha256:d62905c562db64c7ad8d7aebc0ae7032e035e0f41594b8b05be107fd8c63e26b`.
Code M `adc9c5a191e236e35c67941e17e87bc6dc5e611d` (revenus 2025), Mlang `66f6b37308c0dfeb3bb24c8af7952a522452a1af`,
binaire SHA-256 `65457ecd5fe82a5ac6fd5f83d2a717f87e5de3252b7f37cb6cd1203502d74a7b`.

12000 foyers sur 120 profils : 4740 aux seuils ciblés (± 1 €), 120 à revenu nul et 7140 tirés avec la graine 20261211.

| Sortie                      | Tolérance | Écarts non nuls | Au-delà de la tolérance | Écart maximal | Différents après arrondi à l’euro |
| --------------------------- | --------: | --------------: | ----------------------: | ------------: | --------------------------------: |
| `parts`                     |  0.000001 |               0 |                       0 |             0 |                                 — |
| `bareme`                    |       0.5 |            9814 |                       0 |           0.5 |                                 0 |
| `plafonnement_et_refaction` |       0.5 |            9817 |                       0 |           0.5 |                                 0 |
| `decote`                    |      0.02 |               0 |                       0 |             0 |                                 0 |
| `cotisation_arrondie`       |     0.005 |               0 |                       0 |             0 |                                 0 |
| `recouvrement`              |     0.005 |               0 |                       0 |             0 |                                 0 |

Écarts au-delà des tolérances : 0, dont non expliqués : 0.

## Classement (AGENTS.md §4.1)

- `erreur_traduction`, `erreur_oracle`, `ambiguïté` : aucun écart au-delà des tolérances.
- `différence_de_périmètre` : les écarts non nuls sur `bareme` et `plafonnement_et_refaction` viennent de
  la mesure. Catala restitue ces étapes au centime, le code M en euros entiers (tolérance 0,50 €,
  [méthode](../../docs/notes/comparateur.md)). La colonne « après arrondi » compte les foyers où
  l’arrondi de la valeur Catala diffère encore de celle du code M.

## Seuils ciblés

- CGI 197 I.1 : 11 600 €, 29 579 €, 84 577 € et 181 917 € par part (parts du foyer et de référence), ± 1 €
- CGI 197 I.4.a : premier impôt net positif, ± 1 € autour de chaque bascule de revenu du profil
- CGI 197 I.4.a : décote nulle (calcul exact), ± 1 € autour de chaque bascule de revenu du profil
- CGI 197 I.4.a : décote nulle après liquidation et arrondi, ± 1 € autour de chaque bascule de revenu du profil
- CGI 1657, 1 bis : impôt mis en recouvrement à partir de 61 €, ± 1 € autour de chaque bascule de revenu du profil
- CGI 197 I.2 : plafonnement du quotient familial, ± 1 € autour de chaque bascule de revenu du profil
- CGI 197 I.3 : plafond de la réfaction (2 450 € ou 4 050 €), ± 1 € autour de chaque bascule de revenu du profil

## Limites

Le [dossier N4](../../corpus/redteam/noyau_ir.yaml) reste contesté. Le code M fournit
les sorties de référence. L’indépendance de la chaîne complète et la couverture de
chaque seuil restent à établir. Pour les bornes par part, le générateur prend la partie
entière du revenu du foyer avant de tester les deux euros voisins. Pour les autres
bascules, il cherche les changements dans une fenêtre de 100 € de chaque côté du
point trouvé par dichotomie. La fenêtre de red team du 26 novembre précède la
correction des arrondis de #283.

La [suite de mutations C0.10](mutation-summary.json) détecte 14 mutants sur 16 (87,5 %).
La [suite C0.6](../c0.6/REPORT.md) en détecte 15 sur 18 (83,33 %). Chaque score porte
sur son propre jeu de mutations.

Revenus nets imposables en euros entiers (l’arrondi des centimes du CGI 193 n’est pas comparé),
enfants mineurs (six au plus), métropole et deux régimes d’outre-mer. Hors champ : résidence
alternée, demi-parts spéciales, réductions, crédits et prélèvements propres aux autres impôts.
Les seuils sont localisés avec la transcription TypeScript du noyau (`replications/c0.6/ir2026.ts`),
qui sert seulement à choisir les entrées. Le moteur DGFiP est lancé par tranches de 2000.
Lors de la préparation, une reconstruction locale par `infra/mlang/build.sh` a produit un binaire
d’empreinte différente du verrou ; ce rejeu utilise le binaire conforme au verrou.
