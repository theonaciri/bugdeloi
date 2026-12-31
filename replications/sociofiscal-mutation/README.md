# Ce que les essais du moteur socio-fiscal détectent

Chaque constante des programmes Catala (montant, taux, seuil) est augmentée de 1 sur son dernier chiffre, une à la
fois. On regarde si la comparaison avec le moteur TypeScript, les refus d’entrées ou les essais Catala le voient.

```bash
bun replications/sociofiscal-mutation/mutation.ts --parallele 4
```

Compter moins de dix minutes sur 4 cœurs, avec l'image `localhost/bugdeloi-catala:1.3.2`. Résultats :
[resultats.json](resultats.json).

## État au 31 décembre 2026

| Sort du changement             | Sur 210 |
| ------------------------------ | ------: |
| vu par la comparaison          |     193 |
| Catala s'arrête en exécutant   |      10 |
| vu par les refus d'entrées     |       2 |
| vu par les essais Catala seuls |       1 |
| non vu                         |       4 |

Avant les foyers placés sur des bornes, 32 changements sur 208 passaient inaperçus. Les 27 foyers ajoutés ont été
cherchés pour ces constantes. Comparés à OpenFisca-France, les premiers ont montré que la CRDS de l'aide au logement
était mal arrondie.

Une borne ne vaut que pour la formule en place : changer un arrondi peut la déplacer, et il faut alors relancer la
campagne.

Les quatre changements non vus n'ont pas d'effet observable sur les montants :

- `1€` multipliant l'impôt brut, montant intermédiaire que la comparaison ne lit pas ;
- les plafonds de réfaction `2450` et `4050` portés à `2450,1` et `4050,1` : la réfaction est arrondie à l'euro ;
- le nombre de travailleurs d'un foyer sans activité, dont le revenu n'est pas utilisé par les aides d'activité.

Ce compte mesure la précision des essais sur les constantes écrites. Il ne dit pas que ces constantes sont les
bonnes, ni que les formules sont complètes.
