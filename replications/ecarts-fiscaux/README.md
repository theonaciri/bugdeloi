# Relevé des écarts fiscaux

Relevé du 27 décembre 2026 sur `main` à `74de446d`. Il réunit les écarts déjà mesurés entre la formalisation Catala de l'impôt sur le
revenu, le code M de la DGFiP et OpenFisca, puis dit ce qui n'a jamais été comparé. Il ne crée ni moteur, ni IR fiscal, ni niveau de preuve.

**Un compte, pas une probabilité. Un écart ne dit pas lequel des deux calculs est faux.** Les lectures du texte faites ici sont celles d'un
LLM (famille Anthropic) : ce sont des candidats, à relire par une autre famille.

Formalisations concernées, dans `corpus/cgi/livre1/partie1/titre1/chapitre1/` :

- **noyau** : `section5/noyau_ir.catala_fr` (CGI 193, 194, 197 et 1657), dossier N4 contesté ;
- **assiette** : `section5/assiette_ir.catala_fr` (CGI 158, 196 B et 157 bis) et `section2/sous-section1/v/2/article_83.catala_fr`.

`packages/noyau` et `certificats/` ne citent aucun de ces quatre identifiants du noyau : aucun certificat ne porte sur ce calcul.

## En bref

- Face au code M, tous les écarts connus du **noyau** sont corrigés et rejoués : 0 écart hors tolérance sur 1 794 puis 12 000 foyers (C0.10).
- Face au code M, le rejeu du 23 décembre donne un **diagnostic** divergent à 8 505 foyers d'**assiette** sur 10 240. Ce ne sont pas 8 505 écarts
  déterminés : un zéro de M peut être une sortie absente (E14). La version actuelle du module n'a jamais été comparée à M.
- Face à OpenFisca, les divergences de simulateur passent de 508 à 49 sur 1 794 foyers : 482 disparaissent, 26 persistent, 23 sont nouvelles.
  Remplacer deux conventions d'arrondi dans OpenFisca fait disparaître les 49.
- Rien n'est mesuré hors du foyer simple : résidence alternée, article 195, réductions, centimes, autre millésime.

## Écarts enregistrés

« Rejoué ici » renvoie à [resultats.json](resultats.json), sans exécution du code M.

| N°  | Écart et cause                                                                                                                                                                         |                                                                          Compte | Statut                                                                                                                                                             | Preuve                                                                                                             | Rejoué ici                                                                                                         |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| E1  | Noyau contre M : décote, réfaction et cotisation calculées sur des centimes, barème arrondi au centime par part. `erreur_traduction` au regard du CGI 1657, 1                          |                                                         508 sorties, 297 foyers | **Corrigé** par #283, rejoué contre M par #317 (1 794 foyers) et #320 (12 000)                                                                                     | [AUDIT-N4](../c0.10-dgfip/AUDIT-N4.md), [12 000 foyers](../c0.10-dgfip/DIFFERENTIAL-10K.md), 3 certificats `C10-*` | En partie : #283 déplace 499 sorties au-delà des tolérances, sur 297 foyers, et 49 valeurs M consignées concordent |
| E2  | Écarts face à OpenFisca avant et après #283, comparés par foyer et par sortie                                                                                                          |                                                         508 des 641 écarts C0.9 | **482 disparus**, 26 persistants. S'y ajoutent 23 nouveaux : 49 résiduels, instruits en E5 et E6. [Le rapport C0.9](../c0.9-compare/REPORT.md) reste celui d'avant | `C09-3e22e5b0f8ef`                                                                                                 | Oui. Les 508 n'ont pas été instruits un à un : rien ne dit qu'ils aient tous la cause d'E1                         |
| E3  | Transcription TypeScript de C0.6, face à OpenFisca                                                                                                                                     |                                                                              24 | **24 avant #283, 6 au rejeu**. Rapport non régénéré, foyers des deux listes non rapprochés                                                                         | [C0.8](../c0.8-openfisca/REPORT.md)                                                                                | Oui : 6, qui disparaissent tous avec le contrefactuel E6                                                           |
| E4  | Chaîne de paie : 61 € recouvrés à 2 149 € brut en décembre, 0 € selon M et OpenFisca                                                                                                   |                                                                   1 trajectoire | **Corrigé** par #283                                                                                                                                               | PR #282 et #283                                                                                                    | Non (chaîne) ; le foyer voisin à 17 593 € l'est                                                                    |
| E5  | OpenFisca arrondit une cotisation en x,50 € à l'euro pair : 16 670 € au lieu de 16 671 € à 84 578 €. Le CGI 1657, 1 compte 0,50 pour 1                                                 |                                                             8 sorties, 4 foyers | **Expliqué** par contrefactuel, ouvert côté OpenFisca. Le code M donne 16 671 € comme Catala                                                                       | `C09-b90dbb90028f`, [C0.10](../c0.10-dgfip/REPORT.md)                                                              | Oui : compter 0,50 pour 1 dans OpenFisca suffit. Premier écart à l'arrondi final (4 foyers)                        |
| E6  | OpenFisca applique la réfaction outre-mer sans arrondir la cotisation ni la réfaction. L'écart atteint 62 € quand le seuil de 61 € bascule (foyers de C0.8)                            |                                                           41 sorties, 23 foyers | **Expliqué** par contrefactuel, ouvert côté OpenFisca. M suit Catala sur ces foyers                                                                                | [STATUS](../../docs/STATUS.md) (suite de #283), `C10-f283a2e6bd44`                                                 | Oui : arrondir la réfaction dans OpenFisca suffit. Premier écart après réfaction (21 foyers) ou à la décote (2)    |
| E7  | OpenFisca ajoute au solde la contribution sur les hauts revenus                                                                                                                        |                                                           133 (C0.9), 28 (C0.8) | **Hors périmètre** (CGI 223 sexies, lot 4)                                                                                                                         | C0.9 et C0.8                                                                                                       | Oui, mêmes comptes                                                                                                 |
| E8  | OpenFisca contre M, toutes causes                                                                                                                                                      |                                                            170 (#145), puis 181 | **Expliqué en partie** par E5 à E7. Le contrefactuel ne porte que sur les foyers des 170, pas sur ceux des 181                                                     | [C0.10](../c0.10-dgfip/REPORT.md)                                                                                  | Indirectement : 170 et 181 retrouvés, sortie par sortie pour 181                                                   |
| E9  | Chaîne de paie : à 17 595,49 € de revenu, OpenFisca recouvre 62 €, Catala et M 0 €. OpenFisca n'arrondirait pas le revenu imposable (CGI 193) : 659,50 € de barème au lieu de 659,45 € |                                                                   1 trajectoire | **Ouvert**. Cause déduite par calcul à la main, non instruite                                                                                                      | [sweep.md](../../docs/notes/sweep.md), table des bascules ; PR #290                                                | Non                                                                                                                |
| E10 | Barème et plafonnement : Catala au centime, M en euros entiers                                                                                                                         |                                       9 814 et 9 817 sur 12 000, au plus 0,50 € | **Expliqué** (précision de la mesure). 0 après arrondi                                                                                                             | [12 000 foyers](../c0.10-dgfip/DIFFERENTIAL-10K.md)                                                                | Non                                                                                                                |
| E11 | Assiette contre M : 10 %, pensions et rattachement non arrondis à l'euro                                                                                                               |                        7 344 diagnostics, dont 3 879 déterminés au rejeu simulé | **Ouvert**, voir L1. Seuls le revenu final et le demi-abattement sont arrondis depuis #1228                                                                        | [ir-assiette](../ir-assiette/README.md)                                                                            | Hypothèse seulement                                                                                                |
| E12 | Assiette contre M : M semble retenir le meilleur des frais réels et du forfait, même si les frais sont déclarés                                                                        | 383 diagnostics, dont 186 déterminés au rejeu simulé, plus 22 en cumul avec E13 | **Ouvert**, lecture du CGI 83, 3° à instruire                                                                                                                      | [ir-assiette](../ir-assiette/README.md)                                                                            | Hypothèse seulement                                                                                                |
| E13 | Assiette contre M : M affiche les abattements consommés, 157 bis avant 196 B, Catala les montants nominaux                                                                             |             756 diagnostics, plus les 22 d'E12, aucun déterminé au rejeu simulé | **Ouvert**. Peut laisser le revenu imposable intact (foyer nº 9 du rapport)                                                                                        | [ir-assiette](../ir-assiette/README.md)                                                                            | Hypothèse seulement                                                                                                |
| E14 | Une sortie M nulle ne se distingue pas d'une sortie absente dans le pont C                                                                                                             |                                                                      non compté | **Ouvert** : le mode `--strict` de l'assiette ne peut pas réussir                                                                                                  | [ir-assiette](../ir-assiette/README.md)                                                                            | Non                                                                                                                |
| E15 | Une reconstruction du binaire M sur arm64 a une autre empreinte que le verrou                                                                                                          |                                                                               1 | **Ouvert**, cause non consignée. Sur x86_64, deux compilations sont identiques (#361)                                                                              | [12 000 foyers](../c0.10-dgfip/DIFFERENTIAL-10K.md), PR #320                                                       | Non                                                                                                                |
| E16 | Allocations familiales, C0.7 contre OpenFisca                                                                                                                                          |                                                                               2 | **Hors périmètre** fiscal                                                                                                                                          | [C0.8](../c0.8-openfisca/REPORT.md)                                                                                | Oui                                                                                                                |

**E5 et E6, contrefactuel.** Le premier écart est cherché dans l'ordre du calcul, parts comprises : aucun ne naît aux parts ni au barème. Puis
[contrefactuel.py](contrefactuel.py) recalcule les 1 794 foyers dans OpenFisca avec une seule convention changée, Catala restant intact.

| Intervention dans OpenFisca                                         | Disparus | Persistants | Nouveaux |
| ------------------------------------------------------------------- | -------: | ----------: | -------: |
| 0,50 compté pour 1, au lieu de l'entier pair                        |        8 |          41 |        4 |
| Outre-mer : réfaction calculée sur la cotisation arrondie, arrondie |       41 |           8 |        0 |
| Les deux                                                            |       49 |           0 |        4 |

Les 4 nouveaux (2 foyers, cotisation de 253 692,49 € et 604 116,49 €) semblent tenir à la simple précision d'OpenFisca, qui rend 253 692,50 € et
604 116,50 € : cause non instruite. Le contrefactuel dit d'où vient l'écart entre les deux calculs, pas lequel suit la loi.

**E11 à E13, diagnostics et écarts déterminés.** Les classes publiées (7 344, 756, 383 et 22, soit 8 505) sont des diagnostics. Le rapport
[ir-assiette](../ir-assiette/README.md) écarte des écarts déterminés tout foyer dont une grandeur M requise vaut zéro, sans en publier le nombre.
Le rejeu simulé, fait d'un vecteur M reconstitué depuis les hypothèses, en donne une estimation, **pas une mesure de M** :

| Diagnostic       | Foyers | Déterminés | Indéterminés |
| ---------------- | -----: | ---------: | -----------: |
| Identique        |  1 735 |        988 |          747 |
| Arrondis seuls   |  7 344 |      3 879 |        3 465 |
| Frais favorables |    383 |        186 |          197 |
| Imputation       |    756 |          0 |          756 |
| Cumul            |     22 |          0 |           22 |
| Total            | 10 240 |      5 053 |        5 187 |

Soit 4 065 écarts déterminés et 4 440 incertains. Le vecteur répartit les revenus par personne. Pour 35 foyers, la part de chacun dans le plafond
des pensions est une convention, qui peut déplacer le foyer d'une colonne à l'autre.

Les cinq constats `F-2026-1131` à `1135` recouvrent E1, E2 et E5. Leur état en base n'a pas pu être lu. `qualifications/verdicts` ne contient
aucun verdict.

## Ce qui n'est pas couvert

C'est l'écart exact entre l'existant et l'étape « IR fiscal en ombre ». « Comparé » veut dire comparé au code M.

| Sujet             | Déjà comparé                                                                                                 | Jamais comparé                                                                                                                                                                                                | Entrée absente de Catala             |
| ----------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| **Parts**         | Célibataire, divorcé, veuf ou couple, 0 à 7 enfants mineurs en charge exclusive, parent isolé (194, I et II) | Résidence alternée (194, I, a à c, et II), article 195 entier, rattachement d'un majeur (196 B, phrase 1), invalide recueilli (196 A bis), imposition distincte (6, 4), changement en cours d'année (196 bis) | Oui, pour chacun                     |
| **Barème**        | Bornes ciblées à ± 1 €, en euros entiers. Le dossier N4 juge leur couverture encore à établir                | Quarts de part, revenus en centimes                                                                                                                                                                           | Quarts de part                       |
| **Plafonnement**  | 1 807 € par demi-part, 4 262 € (parent isolé), 2 011 € (veuf)                                                | 1 079 € et 1 801 € (article 195), moitié par quart de part, moitié de 4 262 € en résidence alternée                                                                                                           | Oui                                  |
| **Décote**        | Seul et couple, entrée, sortie et bascules à ± 1 €, avec réfaction outre-mer                                 | Imposition distincte, et tout foyer dont les parts ci-dessus manquent                                                                                                                                         | Statut d'imposition distincte        |
| **Arrondis**      | Cotisation, réfaction, décote, cotisation finale                                                             | Revenu en centimes (193) : les comparaisons n'ont que des euros entiers. Éléments de l'assiette (E11). Réductions (1657, 1)                                                                                   | Réductions                           |
| **Seuil de 61 €** | Foyers sans réduction ni crédit                                                                              | Foyers avec réductions (197, I, 5), seuil de 12 € (1657, 2)                                                                                                                                                   | Réductions, crédits                  |
| **Millésime**     | Revenus 2025, impôt 2026                                                                                     | Revenus 2024 et revenus 2026                                                                                                                                                                                  | Oui : ni date ni année dans le noyau |

Deux erreurs plausibles échappent aux tests Catala, donc à toute reprise qui s'y fierait : la demi-part donnée au troisième enfant (mutant M03)
et l'arrondi intermédiaire au centime (M15). La suite C0.6 laisse aussi passer l'ancien plafond par demi-part du parent isolé (M06c). Le
différentiel contre M couvre les foyers de trois enfants.

OpenFisca-France 177.1.4 calcule les parts en résidence alternée (`nbH`, `nbI`) et plusieurs cas de l'article 195 (`caseP`, `caseL`, `caseW`…).
Il peut servir de second point de comparaison, après contrôle de ses propres arrondis (E5, E6, E9).

### Revenus 2025 contre revenus 2026

La version de l'article 197 du 21 février 2026 s'applique, selon sa note LEGI, à l'impôt « dû au titre de l'année 2025 et des années suivantes ».
Au dernier lot DILA lu (26 décembre 2026), elle est en vigueur sans date de fin et aucune version postérieure n'y figure : en l'état du droit
publié, elle est donc aussi la source du barème des revenus 2026, tant qu'aucune loi ne la remplace. Ce qui manque est la comparaison : seul le
code M des revenus 2025 est épinglé.

| Paramètre (197)                                 | Revenus 2024, `LEGIARTI000051212954` | Revenus 2025 et suivants, `LEGIARTI000053542636` |
| ----------------------------------------------- | ------------------------------------ | ------------------------------------------------ |
| Bornes du barème                                | 11 497, 29 315, 83 823, 180 294 €    | 11 600, 29 579, 84 577, 181 917 €                |
| Demi-part, premier enfant du parent isolé, veuf | 1 791, 4 224, 1 993 €                | 1 807, 4 262, 2 011 €                            |
| Article 195 : limite, réduction                 | 1 069, 1 785 €                       | 1 079, 1 801 €                                   |
| Décote, seul et couple                          | 889, 1 470 €                         | 897, 1 483 €                                     |

Taux, réfactions outre-mer et taux de décote sont identiques. L'article 193 a changé le 1er juillet 2026 dans un seul renvoi
(« 200 quaterdecies » devient « 200 undecies ») : sans effet sur le périmètre calculé.

## Où la formalisation s'écarte du texte

Texte comparé aux archives DILA : les quatre articles du noyau sont identiques à LEGI, aux espaces près et six tirets longs notés courts dans
l'article 197. Les écarts ci-dessous portent donc sur le code. `noyau`, `assiette` et `83` sont les fichiers cités en tête.

| N°  | Texte                                                                                                                           | Code                                   | Écart                                                                                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | 193, dernier alinéa : le revenu « ainsi que les différents éléments ayant concouru à sa détermination, sont arrondis à l'euro » | assiette:84-85 et 136-138 ; 83:224-229 | Les 10 % restent au centime. 83:224 affirme que « le texte ne fixe pas d'arrondi ». Effet mesuré : revenu imposable différent pour 1 520 foyers sur 10 241, au plus 2 €                                                                         |
| L2  | 1657, 1 : arrondit « les cotisations » et le montant des « réductions »                                                         | noyau:282-295                          | Arrondir la cotisation brute avant la réfaction et la décote est une lecture. Le commentaire (283) la donne pour le texte. Le code M la suit ; #283 cite aussi le BOFiP, non relu ici. La lecture d'avant #283 change 128 cotisations sur 1 794 |
| L3  | 193, dernier alinéa                                                                                                             | noyau:145                              | Commentaire inexact : l'article 1657 n'est pas le seul à fixer un arrondi. Sans effet sur le calcul, l'arrondi du 193 est fait en 71-73                                                                                                         |
| L4  | 194, I, a à c, et II : 0,25 ou 0,5 part par enfant en résidence alternée                                                        | noyau:21, 37 et 121-134                | Non représenté (dit en 91). Aucune entrée ne permet de refuser le foyer                                                                                                                                                                         |
| L5  | 197, I, 2 : imposition distincte (6, 4) ; 197, I, 4, a : ne cite que « célibataires, divorcés ou veufs »                        | noyau:8-12, 202-205 et 247-255         | Statut absent (dit pour le 2 seulement). Le 194 assimile à un célibataire ; que la décote suive est une lecture à exposer                                                                                                                       |
| L6  | 197, I, 2 : 1 079 € et 1 801 € pour les parts de l'article 195                                                                  | noyau:179 et 188-211                   | Hors périmètre déclaré, mais sans entrée : un foyer concerné reçoit un montant, pas un refus                                                                                                                                                    |
| L7  | 1657, 1 bis : seuil apprécié « avant imputation de tout crédit d'impôt » : à notre lecture, après les réductions                | noyau:301-304                          | La sortie `impôt_mis_en_recouvrement` compare un montant sans réductions. Son nom ne le dit pas                                                                                                                                                 |
| L8  | 197, I : contribuables « visés à l'article 4 B »                                                                                | noyau:14-17 et 39                      | Aucune entrée ne qualifie la domiciliation en France, supposée acquise sans le dire                                                                                                                                                             |
| L9  | 194 et 193 : nombre d'enfants, revenu                                                                                           | noyau:35, 37 et 124                    | −1 enfant donne 1 part et 2 104 € à 30 000 € de revenu ; −1 000 € de revenu donne 0 €. `docs/IMPOT-REVENU.md` demande un refus                                                                                                                  |
| L10 | Versions datées des articles 193 et 197                                                                                         | noyau:3 et 34-60                       | Ni date ni année en entrée. L'assiette, elle, les contrôle (91-94)                                                                                                                                                                              |

Relus sans écart de valeur : le tableau des parts, les bornes et taux du barème, les plafonds de 1 807, 4 262 et 2 011 €, les réfactions et leurs
limites, la décote et sa limite, le seuil de 61 €.

## Rejeu

```sh
python3 -m venv --without-pip replications/c0.8-openfisca/.venv
python3 -m pip --python replications/c0.8-openfisca/.venv/bin/python install -r replications/c0.9-compare/requirements.lock.txt
bun replications/ecarts-fiscaux/rejeu.ts            # compare à resultats.json (environ 3 min 30)
bun test replications/ecarts-fiscaux                # cohérence avec les rapports publiés
ECARTS_FISCAUX_REJEU=1 bun test replications/ecarts-fiscaux   # rejeu complet dans le test
```

**Rejoué** le 27 décembre 2026 sur x86_64, avec Python 3.13.18 (les rapports citent 3.14.4), OpenFisca-France 177.1.4 et l'image Catala épinglée :

- Catala avant et après #283, et OpenFisca, sur les 1 794 foyers de C0.9 : mêmes comptes historiques que le rapport ;
- OpenFisca avec ses arrondis modifiés, sur les mêmes foyers. Le témoin sans modification redonne OpenFisca à l'identique ;
- les cinq certificats : 120 mesures Catala et OpenFisca identiques ;
- le noyau actuel contre 49 valeurs M consignées sur 12 foyers, et 5 valeurs publiées par la DINR : 0 écart. La version d'avant #283 en donne 21 ;
- C0.8, sans réécrire son rapport ;
- l'assiette actuelle contre son contrat, sur 10 241 foyers : 0 divergence. Ce contrôle n'est pas indépendant ;
- les tests Catala du noyau et de l'assiette, par `tools/bdl.sh check` : 69 réussis.

**Pas rejoué : le code M.** `infra/mlang/build.sh` récupère ses sources sur `gitlab.adullact.net`, que le réseau de cette machine refuse (403). La
construction de l'image demande aussi `deb.debian.org`, refusé de même. Aucun binaire n'était en cache et aucune autre source n'a été cherchée.
Dépendent de M : E1 en entier, E10, E11 à E15 et le différentiel de 12 000 foyers.

Deux résultats sont **indirects**. Les 170 et 181 écarts d'E8 prennent pour repère Catala arrondi à l'euro, qui n'avait aucun écart avec M sur ces
foyers. Pour l'assiette, les hypothèses consignées sur M, appliquées partout, redonnent les cinq classes de diagnostic et les six comptes par
sortie publiés : cela contrôle les hypothèses, pas M.

`packages/runner` exige Podman sans privilèges, absent ici. [moteur.ts](moteur.ts) lance la même image, par digest, avec Podman ou Docker, hors
réseau et en lecture seule. Les mutations et le différentiel interne de C0.6 passent par ce lanceur et n'ont pas été relancés.

## Pour la suite

1. Autoriser `gitlab.adullact.net` et `deb.debian.org`, ou déposer le binaire conforme au verrou, puis rejouer C0.10 et l'assiette contre M.
2. Trancher L1 et E12 par le texte avant d'écrire l'assiette dans l'IR : ils touchent tout ce qui suit.
3. Donner une entrée, ou un refus, à chaque ligne « jamais comparé ». Réserver des foyers en centimes et des foyers à quarts de part.
4. Exiger l'année des revenus en entrée. Refuser les revenus 2026 tant que leur millésime du code M n'est pas comparé, et non faute de texte :
   l'article 197 en vigueur les couvre.
