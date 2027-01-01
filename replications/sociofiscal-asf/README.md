# Allocation de soutien familial contre OpenFisca-France

Compare [`@bugdeloi/sociofiscal`](../../packages/sociofiscal) à
[OpenFisca-France](https://github.com/openfisca/openfisca-france) 177.1.9 sur 1 000 parents seuls tirés à graine fixe,
dont tous les enfants sont privés d’un parent (OpenFisca ne permet pas d’en désigner une partie, ni de retenir le
taux des enfants privés des deux).

```bash
python3.13 -m venv replications/sociofiscal-asf/.venv
replications/sociofiscal-asf/.venv/bin/pip install -r replications/sociofiscal-asf/requirements.lock.txt
bun replications/sociofiscal-asf/run.ts
```

## Résultat au 1er janvier 2027

| Poste                          | Foyers servis | Écarts |
| ------------------------------ | ------------: | -----: |
| Allocation de soutien familial |         1 000 |      0 |
| Allocations familiales         |           725 |      0 |
| Aide au logement               |           544 |      7 |
| RSA                            |           194 |      1 |
| Prime d’activité               |           681 |      5 |

RSA et prime : seuls les foyers qui déclarent un revenu d’activité sont comparés. Résultats détaillés :
[resultats.json](resultats.json).

Causes, vérifiées sur ce tirage. Aucune ne porte sur l’allocation de soutien familial :

- **Arrondi de la CRDS sur l’aide au logement** : 4 écarts d’aide au logement, 2 de prime et 1 de RSA disparaissent
  avec le correctif proposé à part (branche `sociofiscal/crds-apl`).
- **Aide très faible** : 2 foyers reçoivent 4 € et 1 € par mois du moteur, rien d’OpenFisca. CCH L. 823-7 permet de
  ne pas verser une aide inférieure à un montant réglementaire, que le moteur n’applique pas encore.
- **Calcul en 32 bits d’OpenFisca** : 1 foyer au revenu de 24 701 € est lu 24 700 €, ce qui change la centaine des
  ressources de l’aide au logement (CCH D. 823-17).
- La prime suit l’aide au logement : ses écarts restants sont ceux des foyers ci-dessus.

Ce rejeu n’attribue aucun niveau de preuve.
