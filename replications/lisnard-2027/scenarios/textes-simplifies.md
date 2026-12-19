# Trois textes simplifiés pour l’expérience Lisnard

Ces articles fictifs modifient un périmètre à la fois. Ils ne sont ni du droit
applicable, ni des projets déposés, ni des citations du candidat. Le millésime de
référence reste 2026 dans les trois cas, pour éviter qu’une indexation d’année à année
soit comptée comme un effet de réforme.

## CSG-1 · Taux sur le salaire ordinaire

> Pour les besoins de la simulation, le taux de la contribution sociale généralisée
> sur les salaires ordinaires relevant de l’article L. 136-1 est ramené de 9,2 % à
> 6,6 %. L’assiette et le plafond pris en compte demeurent ceux de la référence 2026.

- **Annoncé** : baisse de 9,2 à 6,6 %, présentée devant France Industrie
  ([Nouvelle Énergie](https://www.unenouvelleenergie.fr/face-a-france-industrie-david-lisnard-presente-ses-propositions-pour-refaire-de-la-france-une-grande-puissance-industrielle/)).
- **Hypothèses BugDeLoi** : on isole les salaires ordinaires du privé. Une personne
  salariée a un emploi à temps plein l’année entière, sans autres éléments d’assiette
  ou de situation particulière. Le plafond est individuel : 4 × 12 × 4 005 €.
  On compare les deux montants annuels au centime, puis on additionne les résultats
  des salariés du foyer. Une entrée nulle représente l’absence de salaire modélisé,
  pas l’exonération de tout revenu du foyer.
- **Droit de référence** : [CSS L. 136-2](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000042683568/2026-12-15),
  [CSS L. 136-8 I 1°](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000054336623/2026-12-15),
  [arrêté du 22 décembre 2025](https://www.legifrance.gouv.fr/eli/arrete/2025/12/22/CPPS2536168A/jo/article_1).
- **Non mesuré** : impôt sur le revenu (dont la déductibilité), CRDS et autres
  cotisations, retraite, travailleurs indépendants, chômage, incidence macroéconomique,
  financement, évolution des salaires et date d’entrée en vigueur.
  L’annonce de 250 € de plus sur un revenu de 2 500 € **net** s’inscrit dans une
  [promesse de pouvoir d’achat plus large](https://www.unenouvelleenergie.fr/questions/que-propose-david-lisnard-pour-le-pouvoir-d-achat/) :
  elle ne peut être vérifiée ou réfutée par notre seul exemple à 2 500 € **brut**.

## IFI-1 · Abrogation isolée de l’IFI

> Pour les besoins de la simulation, l’impôt sur la fortune immobilière n’est plus
> perçu. L’expérience ne fixe aucune modalité pour la fiscalité foncière appelée à
> le remplacer et ne calcule pas la fiscalité du logement après réforme.

- **Annoncé** : suppression de l’IFI et des droits de mutation avec remplacement par
  une fiscalité foncière sur les valeurs de marché
  ([tribune de David Lisnard, 16 avril 2026](https://www.unenouvelleenergie.fr/changer-de-logiciel-fiscal/)).
- **Hypothèses BugDeLoi** : patrimoine de référence **déjà net taxable**. Le modèle
  applique le seuil strict de 1,3 M€, le barème progressif et sa décote.
  Il n’infère pas la valeur marchande, la résidence principale ni le passif admissible.
  Aucun don déductible, plafonnement ou impôt étranger ne modifie ce décompte.
- **Droit de référence** : [CGI 964](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000036384999/2026-12-15),
  [CGI 977](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000036385041/2026-12-15) et
  [CGI 1724](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006312863/2026-12-15),
  arrondi à l’euro lors du décompte final.
- **Non mesuré** : taux, seuils, assiette précise et transition du remplacement ;
  droits de mutation, fiscalité des collectivités. Même un foyer qui ne paye pas
  l’IFI actuellement pourrait être concerné par une nouvelle taxe : le graphique
  ne tranche pas sur une hausse ou une baisse nette.

## SUC-1 · Succession directe d’un parent à un enfant

> Pour les besoins de la simulation, la part recueillie directement en pleine
> propriété par un enfant dans la succession de son parent n’est pas soumise aux
> droits de succession. Les donations, autres liens de parenté et frais annexes
> ne sont pas traités.

- **Annoncé** : suppression des droits de succession en ligne directe
  ([tribune de David Lisnard, 16 avril 2026](https://www.unenouvelleenergie.fr/changer-de-logiciel-fiscal/)).
  La proposition distingue aussi les donations et les transmissions en ligne
  indirecte ; elles ne sont pas couvertes par le scénario.
- **Hypothèses BugDeLoi** : l’entrée est la part individualisée de l’enfant,
  nette du passif, avant l’abattement de 100 000 €. Pas de donation antérieure
  entraînant un rappel fiscal, de représentation ou de dispositif particulier.
  Le taux marginal s’applique à chaque fraction, non à l’héritage entier.
- **Droit de référence** : [CGI 779 I](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000024189070/2026-12-15),
  [CGI 777 tableau I](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000030061736/2026-12-15) et
  [CGI 1724](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006312863/2026-12-15).
- **Non mesuré** : les effets sur les prix, les revenus publics, les comportements
  ou les frais de règlement. Le résultat est par transmission et non annuel.

Le site `simulateur-lisnard2027.fr` se présente comme une initiative indépendante
de soutiens, sans rattachement au candidat ni à Nouvelle Énergie. Ses hypothèses
n’alimentent aucun des trois scénarios.

## 4. Plafond ordinaire du quotient familial

**Annonce :** déplafonner le quotient familial (axe 2 de Nouvelle Énergie).
**Convention BugDeLoi :** pour un foyer en imposition commune domicilié en métropole
dont les seules parts supplémentaires résultent d'enfants à charge exclusive,
la cotisation brute reste celle résultant du quotient familial et du barème
de l'article 197, I.1. La limitation de l'avantage prévue au premier alinéa
de l'article 197, I.2 n'est pas appliquée à cette comparaison. Les autres
mécanismes et le calendrier ne sont pas simulés.
