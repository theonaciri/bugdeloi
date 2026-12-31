# Moteur socio-fiscal contre OpenFisca-France 177.1.9

Produit par `bun replications/sociofiscal-openfisca/run.ts` sur 1254 foyers d'essai.
Un accord ne prouve pas que les deux calculs sont justes, et un écart ne dit pas lequel est faux.

| Poste                 | Foyers comparés | Écarts de plus de 1 € par an |
| --------------------- | --------------: | ---------------------------: |
| nombreDeParts         |            1254 |                            0 |
| impot                 |            1254 |                            4 |
| allocationsFamiliales |             883 |                            0 |
| aideLogement          |             654 |                            0 |
| primeActivite         |             719 |                            0 |
| rsa                   |             719 |                            1 |

## Écarts restants

- 2 : OpenFisca n’arrondit pas la cotisation avant la réfaction d’outre-mer et la décote ; le moteur arrondit à chaque étape (foyers 6, 118).
- 2 : OpenFisca n’arrondit pas le revenu à l’euro (CGI, art. 193) : à 17 595 €, il trouve aussi 0 € (foyers 15, 47).
- 1 : le RSA du mois dépend de celui du mois précédent : nul après un mois avec RSA, positif après un mois sans (foyers 53).

## La falaise affichée

Un euro de revenu en plus (12 191 € à 12 192 €), couple avec deux enfants, en euros par an.

Chaque côté est ici un revenu stable depuis des mois : le foyer à 12 191 € touchait le RSA, celui à
12 192 € non. C'est la comparaison que fait le moteur, pas la suite des mois d'un même foyer.

| Aide             |   Moteur | OpenFisca |
| ---------------- | -------: | --------: |
| Aide au logement |   -984 € |    -984 € |
| RSA              | -72,84 € |  -72,84 € |
| Prime d'activité |  -0,12 € |   -0,12 € |

### Mois par mois, avec le même passé

L'un garde son revenu, l'autre gagne un euro de plus par an à partir de juillet. Montants mensuels d'OpenFisca.

Les deux touchaient le RSA jusqu'en juin :

| Mois    | Aide au logement, sans l'euro | RSA, sans l'euro | Aide au logement, avec l'euro | RSA, avec l'euro |
| ------- | ----------------------------: | ---------------: | ----------------------------: | ---------------: |
| 2026-07 |                         492 € |           6,07 € |                         492 € |              0 € |
| 2026-08 |                         492 € |           6,07 € |                         410 € |              0 € |
| 2026-09 |                         492 € |           6,07 € |                         410 € |              0 € |

Aucun des deux ne le touchait jusqu'en juin :

| Mois    | Aide au logement, sans l'euro | RSA, sans l'euro | Aide au logement, avec l'euro | RSA, avec l'euro |
| ------- | ----------------------------: | ---------------: | ----------------------------: | ---------------: |
| 2026-07 |                         410 € |           6,07 € |                         410 € |              0 € |
| 2026-08 |                         492 € |           6,07 € |                         410 € |              0 € |
| 2026-09 |                         492 € |           6,07 € |                         410 € |              0 € |

Avec le même passé, l'aide au logement est la même des deux côtés en juillet : seul le RSA diffère. La baisse de
l'aide apparaît le mois suivant, parce qu'OpenFisca regarde le RSA du mois précédent. La différence de
984 € par an ne vaut donc pas pour le mois même. Ce suivi ne reproduit ni le
calcul trimestriel du RSA par la caisse ni ses dates de déclaration.

Pour le foyer sans état cohérent, le même suivi alterne : foyer 53 : RSA de 11,02 €, puis 0 €, puis 11,02 €.

## Ce qu'il a fallu aligner

La comparaison porte sur les formules, sous les hypothèses du moteur. Pour l'obtenir :

- pour l'aide au logement, OpenFisca reçoit un salaire qui redonne le revenu net imposable après son abattement de 10 % ;
- le RSA et la prime reçoivent ce même montant comme salaire perçu, comme le fait le moteur ;
- les foyers en résidence alternée et outre-mer ne sont comparés que pour l'impôt ;
- la prime d'activité est celle calculée avec les paramètres de juillet, pas la moyenne des trois mois précédents ;
- le soutien familial et le complément familial sont mis à zéro.

## Ce que le moteur ne compte pas, selon OpenFisca

| Sujet                                                           | Foyers concernés | Montant annuel médian |
| --------------------------------------------------------------- | ---------------: | --------------------: |
| Allocation de soutien familial (parent seul sans pension)       |              503 |            4 842,84 € |
| Complément familial                                             |              212 |               3 585 € |
| Prime réellement versée en juillet, différente de celle du mois |              269 |               59,88 € |
