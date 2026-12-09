# Du salaire brut au revenu disponible

## Périmètre et mesure

Étudier un salarié du privé au régime général en métropole, chez un seul employeur, sans heures
supplémentaires ni avantages en nature. Étendre ensuite aux couples mariés ou pacsés, avec un ou
deux salariés, sans enfant ou avec des enfants à charge sans résidence alternée. Le scénario logement
vise un locataire d’un logement conventionné ordinaire. Chaque scénario fixe aussi les historiques
nécessaires et les conditions d’ouverture des droits.

Comparer deux trajectoires du même ménage. Ajouter 1 € brut à une seule paie, à durée du travail
inchangée. Garder les autres entrées identiques. Recalculer toutes les sorties dépendantes sur un
horizon commun qui couvre l’impôt de cette paie et les droits modifiés. Le revenu disponible mesuré
additionne les salaires nets avant prélèvement à la source et les prestations nettes du périmètre,
puis déduit l’IR dû. L’APL versée au bailleur compte comme un allègement du loyer, une seule fois
(CCH L. 832-1, `LEGIARTI000038814876`). Mesurer avant dépense de logement.

Le taux marginal effectif vaut `1 − Δ revenu disponible / Δ salaire brut`. Un delta de revenu
disponible strictement négatif équivaut à un taux supérieur à 100 %. C’est le critère de
[FALAISE](../../AGENTS.md#44-certificat-danomalie-finding). C0.6 balaie le revenu **net imposable**.
C0.7 réemploie le même montant pour le revenu perçu et plusieurs assiettes de prestations. Leurs
paires donnent des seuils à explorer. Il reste à les atteindre depuis deux paies brutes adjacentes.
[Balayage C0.6](../../replications/c0.6/REPORT.md) · [Hypothèses C0.7](../../replications/c0.7/revenu-disponible.ts)

## Articles, interfaces et couverture

Les identifiants CGI, CSS et CCH ci-dessous sont ceux de la projection LEGI locale au 9 décembre 2026.
Les niveaux viennent d’`article_status`. La présence du code vient des en-têtes Catala de
`origin/main` (`b951296`). Le symbole ★ désigne une référence externe au sens d’AGENTS.md §4.1.
Ces identifiants servent au repérage. Le rejeu doit sélectionner les versions applicables
à chaque période.

### Assiette de paie et cotisations salariales

CSS L. 311-2 `LEGIARTI000047452593`, L. 242-1 `LEGIARTI000053282401`, L. 241-3
`LEGIARTI000051289018`, D. 242-4 `LEGIARTI000053302465`. Retraite complémentaire, CSS L. 921-1
`LEGIARTI000047452643` et L. 921-4 `LEGIARTI000006745510`. Santé collective, CSS L. 911-7
`LEGIARTI000031686110`.

Rémunération brute par paie, affiliation, date, plafond et paramètres du contrat → assiettes,
retenues salariales par ligne et cumul.

N0 pour ces articles, aucune traduction de ces versions. Il faut composer les assiettes et les
retenues dans une interface de paie. Barèmes Agirc-Arrco, plafonds datés et paramètres de couverture
collective à vérifier pour le profil.

### CSG et CRDS à la paie

CSS L. 136-1 `LEGIARTI000033712581`, L. 136-1-1 `LEGIARTI000055004433`, L. 136-8
`LEGIARTI000054336623`. CGI 154 quinquies I `LEGIARTI000054336634`. Ordonnance n° 96-50, art. 14
`LEGIARTI000038834962` et 19 `LEGIARTI000041466982`.

Rémunération et éléments d’assiette, affiliation, domicile fiscal, date → CSG totale, part
déductible pour l’IR, CRDS et net versé avant retenue fiscale après les autres retenues salariales.

N0 pour le CSS et le CGI, aucune traduction. Ordonnance hors projection locale et sans traduction.
Relier la contribution totale à la paie et la part déductible à l’assiette fiscale. La CSG intervient
donc en amont de l’IR. [Ordonnance, art. 14](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000038834962) ·
[Art. 19](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000041466982)

### Revenu net imposable annuel

CGI 6 `LEGIARTI000046197457`, 12 `LEGIARTI000006302214`, 13 `LEGIARTI000044983201`, 79
`LEGIARTI000023412114`, 82 `LEGIARTI000025842523`, 83 `LEGIARTI000054373766`, et 154 quinquies I
ci-dessus.

Salaires et retenues déductibles par personne, année de rattachement, frais professionnels,
composition du foyer fiscal → salaire fiscal avant frais, revenu net catégoriel puis
`revenu_net_imposable` du foyer.

CGI 12 N2, scope `RattachementAnnuelRevenusIr`. CGI 13 et 79 ★. Les autres sont N0. Il faut composer
la paie fiscale, le rattachement, la déduction et l’agrégation du foyer.

### Impôt avec décote

CGI 193 `LEGIARTI000054373592`, 194 `LEGIARTI000033817781`, 196 `LEGIARTI000006303122`, 197
`LEGIARTI000053542636` et 1657 `LEGIARTI000051219510`.

Revenu net imposable, situation familiale, enfants à charge, appréciation de la vie seule et
domicile fiscal → parts, barème, plafonnement du quotient familial, décote, cotisation arrondie et
impôt mis en recouvrement.

`EnfantÀCharge196` est N3. Le noyau IR est N4 sur 193, 194, 197 et 1657. `CalculImpôtRevenu` appelle
déjà `NombreDeParts` et `BarèmeProgressif`. Lui transmettre le décompte d’enfants et le revenu net
imposable. Consommer `impôt_mis_en_recouvrement` dans le périmètre sans réductions ni crédits.
[Noyau IR](../../corpus/cgi/livre1/partie1/titre1/chapitre1/section5/noyau_ir.catala_fr) ·
[Dossier N4](../../corpus/redteam/noyau_ir.yaml)

### Allocations familiales

CSS L. 521-1 `LEGIARTI000029963006`, L. 521-2 `LEGIARTI000039099826`, L. 521-3
`LEGIARTI000006743289`, R. 521-1 `LEGIARTI000053603059`, D. 521-1 `LEGIARTI000030680318`, D. 521-3
`LEGIARTI000044809227`, D. 521-4 `LEGIARTI000030678081`, R. 532-3 `LEGIARTI000041419421` et L. 551-1
`LEGIARTI000046809143`.

Enfants à charge et âges, ressources de l’année de référence, plafonds et base mensuelle datés →
droit, barème modulé, complément dégressif éventuel et montant mensuel.

Les trois L. 521 et D. 521-1/3 sont ★. Les autres sont N0. Aucune traduction BugDeLoi de ces
versions. Il faut un calcul de ressources puis un calcul de droit et de montant. C0.3 fournit des
témoins Inria. [C0.3](../../replications/c0.3/README.md)

### APL locative

CCH L. 821-2 `LEGIARTI000038814974`, L. 831-1 `LEGIARTI000038814882`, L. 823-1
`LEGIARTI000038814920`, R. 822-2 `LEGIARTI000041419135`, R. 822-3 `LEGIARTI000041419142`, R. 822-4
`LEGIARTI000045920163`, R. 823-6 `LEGIARTI000041419232`, R. 823-6-1 `LEGIARTI000042932258`, D.
823-16 `LEGIARTI000038878905` et D. 823-17 `LEGIARTI000041419255`.

Résidence principale, logement conventionné, loyer, zone, composition et ressources datées → droit,
participation personnelle et aide mensuelle.

`ResidencePrincipaleAidesLogement` est N2 et reçoit une appréciation. L. 831-1, L. 823-1 et D.
823-16/17 sont ★. Les autres sont N0. Il faut des interfaces de ressources glissantes, de
liquidation et de réexamen. Paramètres et versions de l’arrêté du 27 septembre 2019 à vérifier à la
date retenue. [Arrêté](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000039160329/)

### Prime d’activité, droit et calcul

CSS L. 842-1 à L. 842-4 `LEGIARTI000031087527`, `LEGIARTI000031087615`, `LEGIARTI000037994814`,
`LEGIARTI000033813782`. R. 843-1 `LEGIARTI000051258572`, R. 844-1 `LEGIARTI000055199086`, R.
844-3/4/5 `LEGIARTI000048841687`, `LEGIARTI000038929265`, `LEGIARTI000048841615`. D. 843-1/2/3
`LEGIARTI000031673885`, `LEGIARTI000053741714`, `LEGIARTI000051396704`. Forfait 2026, décret n°
2026-222, art. 2 `LEGIARTI000053739626`.

Revenus professionnels mensuels par personne, conditions d’éligibilité, foyer, prestations et
situation de logement → forfait, bonifications, ressources et montant issu des mois de référence.

Articles CSS N0, aucune traduction de ces versions ni du forfait. Il faut relier le montant net
social de la paie, l’historique des ressources et le calcul du montant. Le montant net social suit
R. 844-1 II. Le traitement des prestations dans les ressources suit L. 842-4 et R. 844-3/4/5.
[Forfait 2026](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000053739626)

### Prime d’activité, réexamen et versement

CSS L. 843-4 `LEGIARTI000033813780`, D. 846-1/2/3 `LEGIARTI000031673946`, `LEGIARTI000031674204`,
`LEGIARTI000031674243`, R. 846-3 `LEGIARTI000031676126` et L. 845-4 `LEGIARTI000031077486`.

Date, état du droit et montant calculé → échéance, indicateur de non-versement sous le seuil et
calendrier de paiement.

L. 843-4 N0. D. 846-1/2/3, R. 846-3 et L. 845-4 N2. Raccorder en priorité
`DéclenchementRéexamenPrimeActivité`, `SeuilVersementPrimeActivité` et `VersementPrimeActivite`. D.
846-3 traite la radiation et L. 845-4 porte un renvoi.

### Prestations nettes

Ordonnance n° 96-50, art. 14 II/III `LEGIARTI000038834962` et art. 19 `LEGIARTI000041466982`.

Montants de prestations liquidés → CRDS et montants nets à intégrer au revenu disponible.

Aucune traduction. Dater l’ordre des seuils, arrondis et retenues. L’ordre précis du calcul aux
bornes de versement est à vérifier pour chaque aide.

## Assemblage et rejeu

Commencer par un harnais Python à adaptateurs explicites, piloté par Bun/TypeScript.
`harness.py` donne le modèle de compilation Python par Clerk dans la sandbox épinglée, réseau
coupé. Il échantillonne des valeurs autour des seuils, dont ± 1 €, pour trouver des `CONFLIT` et
`VIDE` par scope. Il ne rejoue pas des paires ordonnées de ménages. Réutiliser la compilation et les
types générés. Reprendre la logique de paires et de bascules de `catala_ir.py` pour faire varier le
brut. Exécuter les deux trajectoires avec les mêmes modules, compilés ensemble ou chargés avec des
noms distincts. [Harnais](../../packages/sweep/src/catala/harness.py) · [Comparateur IR](../../packages/compare/src/catala_ir.py)

Python gère les périodes, les liens entre personne, foyer fiscal et foyer de prestation, et
l’addition finale en centimes. Toute assiette ou règle juridique reste dans un scope Catala sourcé.
Un scope d’assemblage Catala pourrait typer les dépendances stables à l’intérieur d’une même
branche. Il faudrait toutefois disposer des interfaces de paie, de ressources et de liquidation.
Les historiques et le calendrier de comparaison resteraient à tester.

Conserver pour chaque paire les sorties par étape, les périodes et le premier seuil franchi.
Recalculer l’APL pour les mois où elle entre dans les ressources de la prime (CSS R. 844-4).
Conserver aussi l’état du droit qui peut avancer le réexamen APL (CCH R. 823-6-1). La comparaison
doit suivre les événements datés. Une donnée absente, une assertion violée ou un calcul en erreur
donne un scénario incomplet. Une prestation peut valoir zéro si son absence de droit est établie
dans le scénario.

## Contrôle par une chaîne indépendante

Rejouer les deux paies brutes dans [OpenFisca-France](https://github.com/openfisca/openfisca-france),
avec une version épinglée. Étendre le pont C0.9 à la paie par personne, aux historiques mensuels
et aux entités de prestations. Comparer les retenues, les bases fiscales, l’impôt, les aides nettes
et le delta final. Contrôler les fenêtres de ressources, les versions et la représentation des
montants au centime avant d’attribuer un écart. Vérifier la paie sur des cas de référence par poste
et l’IR avec le code M DGFiP compilé par Mlang.

[`nightly-compare.sh`](../../scripts/nightly-compare.sh) lance déjà C0.9 et C0.10. Leurs entrées
sont des revenus nets imposables. Le code M du rejeu existant porte sur l’IR des revenus 2025.
Réutiliser les correspondances versionnées et le rejeu de ces comparaisons. Pour une chaîne
sociale complète, contrôler d’abord que la version OpenFisca couvre chaque période et chaque
prestation. [C0.9](../../replications/c0.9-compare/REPORT.md) · [C0.10](../../replications/c0.10-dgfip/REPORT.md)

Avant d’afficher une baisse de revenu disponible, le rejeu local doit montrer la paire brute
minimale, ses sorties intermédiaires et le signe du delta. Épingler le corpus, l’image, le harnais,
les unités légales datées et les versions d’oracles. Lancer le contrôle indépendant sur la même
paire. Publier l’étape atteinte selon AGENTS.md §4.4. Un résultat complet du détecteur peut être
affiché comme candidat dès sa détection. La mention « reproduit » requiert une chaîne indépendante,
avec autre code, autre famille de modèles et données traitées séparément. Consigner les écarts
et le premier poste concerné dans le dossier. Un désaccord de simulateurs appelle une instruction
distincte sur le millésime, le périmètre, l’arrondi ou l’interprétation.

## Premier incrément

1. **PR 1 — Rejouer le seuil de recouvrement.** Fixer un cas de salarié célibataire sans enfant
   et le millésime IR 2026 sur les revenus 2025 déjà utilisé par C0.9/C0.10. Préparer deux paies
   adjacentes à partir d’un calcul de paie externe daté. Les stocker comme données de test avec
   leurs retenues, leur net versé et leur revenu fiscal annuel. Injecter le revenu net imposable
   dans `CalculImpôtRevenu`. Explorer la bascule du seuil de recouvrement de 61 € du CGI 1657 1 bis
   (`LEGIARTI000051219510`). Comparer l’IR à Mlang sur les deux bases. Le résultat de cette PR est
   le delta de **salaire net après IR**, à couverture partielle.
   **Acceptation.** Un même rejeu produit les mêmes traces en centimes. Il couvre une paire
   adjacente de part et d’autre de la bascule et un témoin adjacent du même côté. Il contrôle
   que seul un brut de paie varie. Une fixture dont il manque une retenue doit échouer comme
   scénario incomplet. Un test synthétique contrôle le classement d’un delta négatif et d’un
   delta nul. Le rapport indique les éventuels désaccords de Mlang.
2. **PR 2 — Ajouter un premier calcul Catala de paie.** Formaliser la CSG d’activité, sa part
   déductible et la CRDS pour ce profil et les dates de paie retenues. Conserver les autres
   retenues comme entrées sourcées de chaque scénario. Raccorder les trois sorties au rejeu de
   la PR 1. **Acceptation.** Comparer chaque sortie à un cas de paie indépendant au moins de
   chaque côté d’une borne d’assiette. Rejouer aussi les paires de la PR 1. Afficher la portée
   partielle du résultat et les retenues encore fournies en entrée.

## Risques et limites

- **Appréciations.** Porter en entrées explicites `appréciation_vit_seul` (CGI 194
  `LEGIARTI000033817781`), la charge effective et permanente (CSS L. 521-2
  `LEGIARTI000039099826`) et la résidence principale (CCH L. 821-2 `LEGIARTI000038814974`).
  Garder séparés le cas hors champ, la donnée inconnue et la lecture à qualifier.
- **Ambiguïté.** Si deux lectures sourcées changent le résultat, conserver les deux sorties et la
  paire datée. Exposer le choix comme entrée d’appréciation et ouvrir un candidat `AMBIGUITE`
  selon AGENTS.md §7 bis et §10.
- **Dates.** Dater la paie, l’année de revenus, la liquidation fiscale et chaque ouverture ou
  réexamen. C0.9 associe les revenus 2025 au barème 2026 (CGI 197 `LEGIARTI000053542636`).
  Les articles applicables à la paie de 2025 doivent être résolus séparément. La prime et l’APL
  utilisent des fenêtres différentes (CSS R. 843-1 `LEGIARTI000051258572` et CCH R. 822-3
  `LEGIARTI000041419142`). Les allocations familiales ont leur propre année de référence
  (CSS D. 521-4 `LEGIARTI000030678081` et R. 532-3 `LEGIARTI000041419421`). Conserver les
  intervalles et dispositions d’application de chaque version.
- **Effets hors champ.** Le périmètre laisse de côté RSA, autres prestations nationales ou locales,
  crédits d’impôt, non-recours, frais de garde et de transport, délais et régularisations de
  trésorerie. Un poste omis peut changer la bascule. Tant que son incidence reste inconnue, le
  résultat porte sur le sous-total calculé.
