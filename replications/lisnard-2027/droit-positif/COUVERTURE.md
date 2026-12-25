# Droit positif : état des travaux pour l'enquête Lisnard

Les niveaux historiques ci-dessous décrivent le corpus consulté, pas une validation juridique. La traduction R4214-3 fournie séparément est une **proposition N2**, pas un changement de niveau déjà publié.

| Cas                        | Dans BugDeLoi                                                                        | Autre pièce nécessaire                                                                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sol de cabinet vétérinaire | [R4214-3](/article/LEGIARTI000018532515), N1 ; v1 Catala proposée                    | Cahier des charges de l'Ordre des vétérinaires : règle de nettoyage et de désinfection, pas de sol parfaitement lisse. Le matériau et sa glissance restent à constater. |
| Prises dans les ERP        | Ni article 11 de l'arrêté d'accessibilité des ERP neufs ni EL 11                     | Périmètre ERP neuf/existant, nature de l'équipement, hauteur, et éventuelle prescription de site.                                                                       |
| Déclaration de culture     | Aucun article ne remplace la notice Telepac 2026                                     | Aide et déclaration exactes, parcelle, date, possibilité de correction, source du barème.                                                                               |
| Implantation DDT/ABF       | L562-1 environnement et L632-2 patrimoine hors corpus actuel                         | PPRI opposable et deux décisions effectivement applicables au même dossier.                                                                                             |
| SRU et ZAN                 | [L302-5](/article/LEGIARTI000045214963), [L302-8](/article/LEGIARTI000045211201), N0 | L101-2-1 urbanisme hors corpus, document d'urbanisme approuvé, emprises et capacité réelle de renouvellement urbain.                                                    |
| Continuité écologique      | L214-17 environnement hors corpus actuel                                             | Arrêté de classement, gestion/entretien exact en cause, décision et état de l'ouvrage.                                                                                  |

## Fiches N1 à proposer séparément : SRU

### L302-5 (LEGIARTI000045214963, 1er janvier 2023)

[Version Légifrance](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000045214963)

- Unité : commune / inventaire de l'année précédente / période triennale pertinente. Entrées : périmètre de Paris et données de population, qualifications des agglomérations/EPCI et des listes de décret, exemptions préfectorales, inventaire des catégories de logements éligibles et résidences principales.
- Calculable : bornes des I/II (1 500 à Paris, 3 500 ailleurs, périmètres de plus de 50 000 avec au moins une commune de plus de 15 000, part cible 25 % ou 20 % selon la qualification) ; le chevauchement des périmètres peut rétablir 25 %. Les décrets et arrêtés sont des entrées attestées et versionnées, pas des suppositions. Ne pas inférer l'applicabilité de la seule taille de la commune.
- Résultat : hors champ, exemptée, assujettie avec taux légal, ou à qualifier ; ne jamais transformer une pièce manquante en exemption. Isoler le calcul des catégories d'inventaire dans un autre volet.
- Cas : une commune hors Paris, non dérogatoire et autrement éligible, atteint la borne communale à 3 500 habitants ; un ensemble de 50 000 exactement n'atteint pas le seuil strict ; un écart de 19 % dans un périmètre à 20 % ne justifie pas de substituer 25 %. Couvrir la coexistence des deux types d'EPCI et les exemptions.

### L302-8 (LEGIARTI000045211201, 23 février 2022)

[Version Légifrance](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000045211201)

- Unité : commune / période triennale. Entrées : déficit constaté, écart entre l'inventaire et la cible, ordre de la période depuis assujettissement et si elle est entière, PLH applicable, contrat de mixité sociale et paramètres légaux encadrant l'éventuelle mutualisation ; objectif effectivement notifié en sortie séparée, sur document.
- Calculable : VII et VIII (régime général 33 %, 50 % entre deux et quatre points, 100 % sous deux points ; régime d'entrée 10 %, 15 %, 25 % selon la période). IX-X demandent de distinguer objectif théorique, planchers et effet d'un contrat en vigueur ; traiter dans une seconde passe les plafonds de durée et la mutualisation.
- Cas : comparer 1,99 / 2 / 4 / 4,01 points d'écart ; déficit 100 en première période partielle (10), puis première complète (15), deuxième complète (25), sans contrat. La cible ne prouve pas qu'il faut construire en terrain naturel : le VI distingue construction neuve et acquisition de bâtiments existants. Ne pas présenter le calcul théorique comme l'objectif opposable notifié.
- Les fiches définitives doivent incorporer intégralement le texte LEGI de la version, contrôler son empreinte, classifier tous les alinéas et passer la revue avant l'ouverture de la tâche N2.

## IFI et CSG pour les scénarios

- CGI art. [964](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000036384999) (seuil strict supérieur à 1,3 M€) et [977](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000036385041) (barème sur valeur nette taxable et décote de 1,3 à moins de 1,4 M€) : aucune fiche correspondante sur la base locale vérifiée. Ne pas présenter le calcul du barème brut comme un simulateur complet ; les règles d'assiette et d'abattement ne sont pas simulées si la valeur nette est donnée.
- CSS L136-8 est déjà traduit dans `corpus/css/livre1/titre3/chapitre6/section5/article_l136-8.catala_fr` sur la base locale. Comparer son LEGIARTI et son millésime avant réutilisation, notamment selon catégories de revenu.

## Articles intégrés depuis ce relevé

Le 17 décembre 2026, [#980 (planchers)](https://github.com/theonaciri/bugdeloi/pull/980),
[#981 (deux fiches IFI)](https://github.com/theonaciri/bugdeloi/pull/981) et
[#982 (deux fiches SRU)](https://github.com/theonaciri/bugdeloi/pull/982) ont été fusionnées.
Cela ne change pas les niveaux relevés pour le snapshot de l’enquête et n’atteste pas d’un déploiement.
