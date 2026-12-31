# Moteur socio-fiscal contre OpenFisca-France 177.1.9

Produit par `bun replications/sociofiscal-openfisca/run.ts` sur 1281 foyers d'essai.
Un accord ne prouve pas que les deux calculs sont justes, et un écart ne dit pas lequel est faux.

| Poste                 | Foyers comparés | Écarts de plus de 1 € par an |
| --------------------- | --------------: | ---------------------------: |
| nombreDeParts         |            1281 |                            0 |
| impot                 |            1281 |                            4 |
| allocationsFamiliales |             910 |                            0 |
| aideLogement          |             680 |                            0 |
| primeActivite         |             719 |                            0 |
| rsa                   |             719 |                            1 |

## Écarts restants

- 2 : OpenFisca n’arrondit pas la cotisation avant la réfaction d’outre-mer et la décote ; le moteur arrondit à chaque étape (foyers 6, 145).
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

Ici le foyer garde les mêmes revenus et le même RSA jusqu'en juin, puis passe à l'autre revenu à partir de juillet.
Montants mensuels d'OpenFisca.

Après des mois à 12 191 €, avec le RSA :

| Mois    | Aide au logement à 12 191 € | RSA à 12 191 € | Aide au logement à 12 192 € | RSA à 12 192 € |
| ------- | --------------------------: | -------------: | --------------------------: | -------------: |
| 2026-07 |                       492 € |         6,07 € |                       492 € |         6,07 € |
| 2026-08 |                       492 € |         6,07 € |                       492 € |         6,04 € |
| 2026-09 |                       492 € |         6,07 € |                       492 € |         6,01 € |
| 2026-10 |                       498 € |         6,07 € |                       498 € |            0 € |
| 2026-11 |                       498 € |         6,07 € |                       416 € |            0 € |

Après des mois à 12 192 €, sans le RSA :

| Mois    | Aide au logement à 12 191 € | RSA à 12 191 € | Aide au logement à 12 192 € | RSA à 12 192 € |
| ------- | --------------------------: | -------------: | --------------------------: | -------------: |
| 2026-07 |                       410 € |            0 € |                       410 € |            0 € |
| 2026-08 |                       410 € |         6,01 € |                       410 € |            0 € |
| 2026-09 |                       492 € |         6,04 € |                       410 € |            0 € |
| 2026-10 |                       498 € |         6,07 € |                       416 € |            0 € |
| 2026-11 |                       498 € |         6,07 € |                       416 € |            0 € |

La baisse n'est pas immédiate. Le RSA se calcule sur les trois mois précédents : après un euro de plus par an, il
tombe sous son minimum en octobre, et l'aide au logement baisse en novembre, le mois suivant. La différence
de 984 € par an d'aide au logement est celle de deux revenus stables. Ce suivi ne reproduit ni le
calcul trimestriel du RSA par la caisse ni ses dates de déclaration.

Les barèmes d'aide au logement d'OpenFisca changent en octobre : les montants des deux colonnes bougent alors ensemble.

Pour le foyer sans état cohérent, le même suivi alterne de juillet à septembre : foyer 53 : RSA de 11,02 €, puis 0 €, puis 11,02 €.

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
| Allocation de soutien familial (parent seul sans pension)       |              517 |            4 842,84 € |
| Complément familial                                             |              220 |               3 585 € |
| Prime réellement versée en juillet, différente de celle du mois |              269 |               59,88 € |
