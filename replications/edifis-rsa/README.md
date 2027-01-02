# Sortie du RSA : première comparaison avec EDIFIS (DREES)

**Résultat : baisse du revenu disponible dans les deux modèles, mais pas la même
cause.** La maquette de la DREES ne présente pas la rupture d'aide au logement
que calcule BugDeLoi. Ce n'est donc ni une validation du montant de 1 055,96 €,
ni sa réfutation à périmètre égal. Le badge du dossier reste « Compilé ».

## Expérience et données

Export de la [maquette EDIFIS publique](https://drees.shinyapps.io/Drees_Maquette_Edifis/),
31 décembre 2026 vers 20:59 UTC. Il ne contient que des cas types fictifs.
Le millésime 2026 est sélectionné : l'interface indique des barèmes de salaire,
cotisations et logement de juin 2026, de prestations/minima sociaux d'avril 2026
et d'impôt sur le revenu de 2026.

Dans « Choix des paramètres » :

- couple marié/pacsé, conjoint sans salaire, ARE ni ASS, deux enfants de 8 et 10 ans ;
- locataire du parc privé, zone 2, 750 €/mois ;
- recours au RSA et à la prime d'activité, pas de handicap, pension alimentaire
  ni autres revenus ;
- salaire brut de la personne de référence de 0 à 70 % du SMIC, par pas de
  0,1 point de pourcentage (701 cas).

Dans « Table de données », ajouter aux colonnes par défaut le salaire net,
les revenus nets imposables N, N−1 et N−2, les montants et assiettes RSA, PA
et aide au logement (y compris les forfaits logement RSA et PA), les
allocations familiales, l'allocation de rentrée scolaire et la prime de Noël.
Télécharger le tableau. La [copie de l'export](edifis-2026.csv) est convertie
d'ISO-8859-1 en UTF-8, sans modification des données ni des fins de ligne.

- Empreinte SHA-256 de l'export original : `fcdb112762a5b1c39ab30f6f7b267f50dccf42aad629ea278a625d8b58a1b72b`.
- Empreinte de la copie UTF-8 : `9fd57628b2148f6c8a5e3159cc252a66c2b9f6951f3870444455f00ae7d2af00`.
- Le dépôt public [EDIFIS](https://git.drees.fr/drees_code_public/outils/edifis)
  a été consulté au commit `800154928c55489fdc64ad53a403794f04925b98`.
  La correspondance exacte entre ce commit et la version hébergée n'est pas établie.

Rejouer la lecture et la recherche de la dernière ligne RSA positive, sans
appel réseau ni logiciel R :

```sh
python3 replications/edifis-rsa/rejouer.py
```

Cette commande vérifie l'empreinte originale après conversion inverse et le
balayage complet, puis calcule les écarts décimaux. Elle ne réexécute pas EDIFIS.
Pour refaire le calcul externe, utiliser la maquette avec les paramètres ci-dessus.

## Résultat EDIFIS (euros mensuels)

| Poste                                        | Avant (68,7 % du SMIC) | Après (68,8 %) |      Écart |
| -------------------------------------------- | ---------------------: | -------------: | ---------: |
| Salaire brut                                 |               1 282,64 |       1 284,51 |      +1,87 |
| Salaire net                                  |               1 015,34 |       1 016,81 |      +1,47 |
| Revenu net imposable N                       |                 946,69 |         948,07 |      +1,38 |
| RSA                                          |                   7,42 |              0 |      −7,42 |
| Aide au logement                             |                    432 |            432 |          0 |
| Prime d'activité                             |                 659,12 |         658,90 |      −0,22 |
| Prime de Noël (mensualisée)                  |                  26,68 |              0 |     −26,68 |
| Allocations familiales                       |                 152,25 |         152,25 |          0 |
| Allocation de rentrée scolaire (mensualisée) |                  71,14 |          71,14 |          0 |
| Impôts                                       |                      0 |              0 |          0 |
| **Revenu disponible**                        |           **2 363,95** |   **2 331,10** | **−32,85** |

Les composants de l'écart s'additionnent au centime sur ces deux lignes :
+1,47 − 7,42 − 0,22 − 26,68 = −32,85. Il s'agit de deux états stables
simulés, pas de versements observés. Le montant de la prime de Noël est une
sortie EDIFIS, non une affirmation autonome sur un droit individuel.

## Pourquoi le résultat ne tranche pas l'enquête BugDeLoi

Au commit BugDeLoi `f51a5b26e3931f130287318910e4e63930da5f0d`, le
[foyer témoin](../../packages/sociofiscal/src/enquetes.ts) est comparable
en composition, loyer et zone, mais pas en assiette ni calendrier. Le moteur
fige le droit au 1er juillet 2026 et emploie un montant annuel commun pour
revenu perçu et ressources des aides.

```sh
bun packages/sociofiscal/src/rejouer.ts falaise-rsa-apl
```

Pour 12 191 → 12 192 € annuels : RSA −72,84 €, aide au logement −984 €,
prime d'activité −0,12 €, revenu perçu +1 €, revenu disponible −1 055,96 €.
Le moteur ne comprend ni prime de Noël ni allocation de rentrée scolaire.
Il s'agit de deux revenus stables, non de la perte cumulée durant la première
année suivant une hausse de revenu.

La [maquette EDIFIS](https://drees.shinyapps.io/Drees_Maquette_Edifis/)
explique qu'elle ne modélise pas les transitions et écarte les mécanismes
de neutralisation et d'abattement liés à celles-ci. Le code public consulté
confirme que :

- [la chaîne de calcul](https://git.drees.fr/drees_code_public/outils/edifis/-/blob/800154928c55489fdc64ad53a403794f04925b98/R/2%20calcul.R#L41-70)
  calcule le logement avant le RSA, puis la prime de Noël ;
- [la base logement](https://git.drees.fr/drees_code_public/outils/edifis/-/blob/800154928c55489fdc64ad53a403794f04925b98/R/2g%20calc_AideLogementDetails.R#L124-156)
  dépend du revenu et de l'abattement biactif, sans branche RSA ici ;
- [la prime de Noël](https://git.drees.fr/drees_code_public/outils/edifis/-/blob/800154928c55489fdc64ad53a403794f04925b98/R/2k%20calc_PrimeNoel.R#L17-33)
  dépend notamment de la positivité du RSA.

La neutralisation à l'origine du résultat BugDeLoi est liée au
[CCH R. 822-17](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000041419333/2026-07-01),
version 2021-01-01 (empreinte dans
[versions-legi.json](../../packages/sociofiscal/src/versions-legi.json)),
sur des mois civils déterminés. Le modèle BugDeLoi utilise un état stable
simultané pour RSA et logement, pas un calendrier effectif de recalculs.
Dans [OpenFisca-France, à aec99301](https://github.com/openfisca/openfisca-france/blob/aec993011705c3601c1643263a5233a4141c1053/openfisca_france/model/prestations/aides_logement.py#L546-L575),
la condition de neutralisation tient compte du RSA du mois précédent ;
ce code a été lu lors de cette expérience EDIFIS.

## Deux calendriers, vérifiés séparément avec OpenFisca

Une [réplication distincte](https://github.com/theonaciri/bugdeloi/blob/2799072dca3033189627c8a2eaf6c609beb4e8b9/replications/sociofiscal-openfisca/RAPPORT.md#la-falaise-affichée)
avec OpenFisca-France 177.1.9 (#1756) retrouve la différence annuelle statique
(−984 € de logement, −72,84 € de RSA et −0,12 € de prime) sous les hypothèses
communes des deux modèles. Elle suit ensuite un foyer avec les mêmes revenus
et RSA jusqu'en juin, puis une hausse annuelle de 1 € en juillet.

| Mois          | Logement sans hausse | Logement avec hausse | RSA sans hausse | RSA avec hausse |
| ------------- | -------------------: | -------------------: | --------------: | --------------: |
| Octobre 2026  |                498 € |                498 € |          6,07 € |             0 € |
| Novembre 2026 |                498 € |                416 € |          6,07 € |             0 € |

L'écart de logement est nul en octobre, puis de −82 € en novembre par rapport
au témoin du même mois. Le changement commun de barème d'octobre n'est pas
une conséquence de la perte du RSA. Le calcul de la CAF avec ses dates de
déclaration et de versement n'a pas été reproduit. La comparaison mensuelle
ne doit être ni annualisée comme si elle durait douze mois, ni présentée
comme une perte observée. Le badge reste « Compilé » : aucun droit individuel
n'est validé. EDIFIS ne teste pas cette neutralisation.
