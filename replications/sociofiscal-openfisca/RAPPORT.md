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

- 4 : arrondis de l’impôt (foyers 6, 15, 47, 118).
- 1 : aucun état cohérent RSA et aide au logement (foyers 53).

## La falaise affichée

Un euro de revenu en plus (12 191 € à 12 192 €), couple avec deux enfants, en euros par an :

| Aide             |   Moteur | OpenFisca |
| ---------------- | -------: | --------: |
| Aide au logement |   -984 € |    -984 € |
| RSA              | -72,84 € |  -72,84 € |
| Prime d'activité |  -0,12 € |   -0,12 € |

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
