# Comparer le corpus à un simulateur

C0.9 charge les unités du corpus au niveau N2 ou supérieur d’après `article_status`. Le moteur
Catala lit les sources au commit épinglé, puis exécute leur backend Python dans la sandbox Podman
du dépôt. Le moteur OpenFisca réutilise le pont de C0.8 et simule des lots d’entités disjointes
en mémoire. Les deux moteurs reçoivent les mêmes foyers. Le comparateur mesure les écarts sortie
par sortie. Les tests unitaires injectent des moteurs de remplacement.

Depuis la racine, avec Bun, une base BugDeLoi peuplée, Podman rootless et l’image correspondant à
`infra/catala/image.lock.json`, utiliser le venv de C0.8. Le premier passage a utilisé Python
3.14.4 sur Linux arm64.

```bash
python3 -m venv --without-pip replications/c0.8-openfisca/.venv
nice python3 -m pip --python replications/c0.8-openfisca/.venv/bin/python install -r replications/c0.9-compare/requirements.lock.txt
nice bun packages/compare/src/cli.ts run
bun packages/compare/src/cli.ts report
nice bun packages/compare/src/cli.ts replay C09-3e22e5b0f8ef
```

Le lancement écrit les certificats et le résumé sous `.compare/`, puis régénère
[le rapport](../../replications/c0.9-compare/REPORT.md). Les certificats du premier passage sont conservés dans `replications/c0.9-compare/certificates/`.
Le rejeu recalcule les sorties des deux
entrées en utilisant le commit, le digest Catala, l’empreinte de la correspondance et les versions
Python du certificat. Ajouter `--write` pour enregistrer les candidats dans PostgreSQL. Le
rejeu accepte aussi leur identifiant `F-AAAA-NNNN`. L’insertion et l’empreinte de dédoublonnage
sont atomiques. Une relance conserve le certificat du premier dépôt et l’état des dossiers existants.

## Ajouter une correspondance

1. Créer `packages/compare/mappings/<LEGIARTI>.vN.json`. Indiquer l’interface Catala, le chemin du
   module, le scope Python et les unités légales datées. Exécuter `bun scripts/run-n4.ts inspect
   <LEGIARTI>` pour lire les noms Python. Lancer `run <LEGIARTI>.vN` pour traiter une nouvelle fiche.
2. Relier les champs du foyer aux arguments Catala et aux variables injectées par le pont
   OpenFisca. Le pont C0.9 prend des sorties annuelles de foyer fiscal. Si un autre type d’entrée
   ou d’entité est requis, étendre les adaptateurs et leurs tests. Déclarer la période, la
   version du simulateur, les unités, les conversions, la tolérance et les dépendances entre
   étapes. Épingler une nouvelle version de fiche à chaque changement de sens.
3. Citer l’alinéa de chaque seuil. Le générateur couvre les montants retenus à ± 1 €, multiplie les
   bornes du barème par les parts calculées par Catala et sonde les bascules à partir des sorties
   du scope. Pour une bascule, la recherche utilise un prédicat monotone sur le domaine sondé.
   Les montants issus d’un composant de l’impôt sont également sondés autour de leur point de
   bascule en revenu. Les tests utilisent des foyers synthétiques et un pas de 1 €.
4. Signaler les sorties composites. Dans OpenFisca, `ir_plaf_qf` inclut la réfaction outre-mer.
   On la retranche donc du montant Catala après plafonnement. Il n’existe pas de sortie publique
   distincte dans cette formule pour attribuer un écart outre-mer au seul plafonnement ou à la
   seule réfaction. `decote_gain_fiscal` donne la décote plafonnée, `ip_net` la cotisation
   arrondie avant réductions, et le solde d’impôt change de signe pour exprimer le montant dû.
   Les réductions et crédits du CGI 197 I.5 et le seuil du CGI 1657 2 sont hors champ du scope.
5. Pour expliquer un écart de périmètre, déclarer le composant dont le retrait ramène la sortie à la
   tolérance. Pour un écart de millésime, la fiche peut déclarer une période de référence
   correspondant au texte Catala et documenter ce rattachement. Cette période doit réconcilier la
   mesure. Un écart résiduel devient candidat, avec une paire de même profil. Le comparateur
   retient l’écart de revenu minimal parmi les paires testées avec un témoin sans ce groupe,
   ou deux cas du groupe en l’absence de témoin. Une divergence dans une sortie amont peut
   expliquer un écart en aval. Le regroupement indique une piste à instruire et peut agréger
   plusieurs mécanismes d’une même étape.

Pour les sorties en euros, le barème et le plafonnement admettent un écart de 0,25 € face à
OpenFisca sur ces profils. Catala représente l’argent en centimes et effectue des arrondis à plusieurs opérations
du barème avant de multiplier par les parts. OpenFisca calcule en virgule flottante. Les sorties
de décote et de cotisation conservent une tolérance plus fine pour observer leurs conventions
d’arrondi. Les tests à revenus entiers couvrent les variations autour des seuils, avec une
résolution différente de celle des entrées au centime.

## C0.10 · Code M de la DGFiP

La DGFiP a publié le millésime des revenus 2025 le 9 novembre 2026 dans
`sources2025m_3_11`. Le moteur exécute la liquidation primitive de ces sources, compilées par le
backend C de Mlang. Le code M est distribué sous **CeCILL 2.1** et Mlang sous **GPL-3.0-or-later**.
Le script récupère les deux dépôts aux commits épinglés. Les sources et le binaire restent locaux.
[Publication DGFiP](https://www.impots.gouv.fr/ouverture-des-donnees-publiques-de-la-dgfip) ·
[Licence du millésime 2025](https://gitlab.adullact.net/dgfip/impots-nationaux-revenu-patrimoine-particuliers/calculette-ir/-/blob/adc9c5a191e236e35c67941e17e87bc6dc5e611d/sources2025m_3_11/LICENCE) ·
[Licence Mlang](https://github.com/MLanguage/mlang/blob/66f6b37308c0dfeb3bb24c8af7952a522452a1af/LICENSE.txt)

Sur Linux arm64 ou x86_64, installer le venv C0.9, l’image locale Catala épinglée, Podman rootless et `jq`.
L’image de construction Mlang dérive de l’image Catala. Le verrou de Mlang consigne aussi le dépôt
opam, la version de GCC et le SHA-256 du binaire. Une reconstruction de l’image peut changer le
digest du manifeste. Le script exige alors les mêmes versions d’outils et le même binaire. Chaque
architecture a son verrou (`infra/mlang/image.lock.json` pour arm64, `image.lock.amd64.json` pour x86_64),
avec les mêmes sources et les mêmes outils. `replay` transpose les certificats d’une architecture à l’autre :
seuls changent l’image Catala et le binaire DGFiP, et les mesures doivent être identiques. La
compilation est séquentielle. Le comparateur lance le binaire dans la sandbox Catala hors réseau.

```bash
infra/mlang/build.sh
nice bun packages/compare/src/cli.ts run --dgfip-m
bun packages/compare/src/cli.ts report --dgfip-m
nice bun packages/compare/src/cli.ts replay C10-a69680bd0afd
```

Le pilote auxiliaire 2025 de Mlang appelle dix transferts vers l’espace `CORR` depuis
`RSOC35_1` à `RSOC44_1`, variables absentes de la publication DGFiP. La compilation retire
uniquement ces transferts conditionnels dans une copie temporaire de l’auxiliaire. La cible
primitive des foyers étudiés et les sources DGFiP restent intactes. L’étape de construction rejoue
le cas public Mlang `tests/2023/fuzzing/fuzzer_8464.irj` sur les sources 2023. Les sources 2025 ne
livrent aucun fichier IRJ et Mlang ne fournit aucune suite 2025. En complément, le passage 2025
contrôle deux exemples publiés par la DINR avant d’accepter ses mesures. À 17 370 € de revenu
imposable, la cotisation d’un célibataire est de 25 € et le montant recouvré de 0 €. À 34 200 € de
revenu imposable, la cotisation du couple est de 275 €.
[Exemples DINR, p. 18](https://www.impots.gouv.fr/sites/default/files/media/1_metier/5_international/actualite/dossier-de-presse-dinr-revenus-2025_03_2026.pdf#page=18)

La correspondance `LEGIARTI000053542636.v1.dgfip-m.v1.json` encode le revenu net en case
`4BA` et exige que `RNI` restitue le même montant pour chaque foyer. Les prélèvements sociaux
propres aux revenus fonciers restent hors des sorties IR choisies. Les cases familiales
`0AC/0AD/0AV/0AM`, `0CF`, les années de naissance des enfants et la case `0BT` alimentent
le calcul des parts. Les adultes synthétiques ont 40 ans. Le moteur calcule `NBPT` et restitue
`IS011` (barème avant plafonnement), `IDRS3` (droits simples après plafonnement et réfaction),
`IDEC` (décote), `IDRS4` (cotisation avant réductions) et `IRN` (IR net soumis au seuil de
recouvrement, dans ces scénarios sans crédits ni réductions). Chaque tolérance est déclarée dans
la correspondance et affichée dans le rapport. Une différence de campagne est classée
`difference_de_millesime` et ne produit aucun candidat loi–M.

Le rapport compare Catala et OpenFisca au code M sur les 1 794 foyers de C0.9. Les mesures
OpenFisca–M sont brutes et incluent les écarts de périmètre, dont la contribution exceptionnelle
sur les hauts revenus dans le solde OpenFisca. Seuls les écarts Catala–M produisent des
certificats C0.10. Ces certificats précisent `dgfip_m` et épinglent aussi OpenFisca pour
rejouer la comparaison triangulaire. Le rejeu des certificats C0.9 reste disponible.
[Rapport C0.10](../../replications/c0.10-dgfip/REPORT.md)

### Arrondis intermédiaires et sorties finales

Le code M arrondit à l’euro ses résultats intermédiaires : `IS011` et `IDRS3` sont des montants
entiers. La correspondance M fixe donc à 0,50 € la tolérance du barème et du plafonnement, au lieu
de 0,25 € pour OpenFisca. Avec 0,25 €, 801 écarts sur ces deux sorties ne reflétaient que cette
représentation. Les sorties finales gardent leur tolérance fine.

Un foyer n’ouvre un candidat que si une **sortie finale** diffère : pour chaque moteur, une sortie
comparée dont aucune autre sortie comparée ne dépend, même indirectement (`finalOutputs`). Un écart
limité aux étapes intermédiaires, sans effet sur l’impôt, reste compté dans le rapport mais n’ouvre
pas de candidat. Le candidat est rattaché à la première étape qui diverge.

La phrase publiée d’un candidat (`describeCandidate`) décrit le foyer témoin, donne la valeur de
l’étape divergente dans le corpus et dans l’autre moteur, puis le montant final dû quand il diffère
aussi sans explication (un écart final de périmètre ou de millésime n'est pas cité). Elle est
calculée depuis les preuves du certificat (foyer, mesures, écarts) et depuis la correspondance
(période, libellés des étapes, unités). Quand sa rédaction change, chaque dépôt (`run --write`) la
réécrit pour les constats du comparateur produits par la même version de la correspondance
(`pinned.mapping_sha256`), à partir du certificat conservé en base, même s'il ne retrouve aucun
candidat. Seule la clé `claim` du certificat
change, sous verrou de ligne : statut et verdict restent intacts.

Le comparateur tourne chaque nuit à 05:30 sur la révision saine déployée
(`scripts/nightly-compare.sh`, voir [la synchronisation nocturne](nightly-worker.md)). Un écart
nouveau entre ainsi en base, et dans les compteurs, sans passage manuel.

Les trois candidats C10 portent sur le placement des arrondis :

| Certificat         | Foyer                                                    |  Catala | OpenFisca |  Code M | Mécanisme observé                                                                                                                   |
| ------------------ | -------------------------------------------------------- | ------: | --------: | ------: | ----------------------------------------------------------------------------------------------------------------------------------- |
| `C10-a69680bd0afd` | célibataire, 1 enfant, 23 393 €                          |    61 € |       0 € |     0 € | Décote 598,69 € dans Catala, 599 € dans les deux autres moteurs. La cotisation passe de 61 € à 60 €, sous le seuil de recouvrement. |
| `C10-68d2cfda5188` | couple, 1 enfant, 59 159 €                               | 3 318 € |   3 317 € | 3 317 € | Barème 3 317,50 € dans Catala, 3 317,49 € dans OpenFisca, 3 317 € dans le code M.                                                   |
| `C10-f283a2e6bd44` | célibataire, Guadeloupe, Martinique ou Réunion, 29 579 € | 1 114 € |   1 113 € | 1 115 € | Barème, réfaction et décote arrondis à des étapes différentes dans chaque moteur.                                                   |

L’article 1657 du CGI prévoit l’arrondi à l’euro des bases et de la liquidation. Un écart ne dit
pas lequel des moteurs suit le texte. Le placement des arrondis reste à instruire.

### Labellisation des écarts d’arrondi (`divergence_kind`) et extension N3+

Chaque certificat `bugdeloi/comparateur-certificate@1` conserve `cause` (identifiant de la première
sortie divergente dans la chaîne de calcul, pour la compatibilité descendante du rejeu et de
`describeCandidate`) et consigne en plus `divergence_kind` (`'arrondi' | 'fond'`), calculé de façon
déterministe par `classifyDivergenceKind` :

- **`arrondi`** : toutes les sorties divergentes (`divergence_simulateur`) sont exprimées en euros et
  chacune présente soit un écart `≤ 1 €`, soit une bascule de seuil en aval (un côté à `0`, l’autre
  égal à sa sortie amont, par exemple le seuil de recouvrement à `61 €`) provoquée par un écart
  `≤ 1 €` sur la sortie amont ;
- **`fond`** : toute autre divergence (écart `> 1 €` hors bascule d’arrondi, unité autre que `EUR`
  comme le nombre de parts, ou bascule directe sans écart amont `≤ 1 €`).

Pour préparer la couverture des nouveaux articles N3+, les correspondances versionnées
(`packages/compare/mappings/<LEGIARTI>.vN.json`, découvertes par `listMappings()` et exécutables via
`run --all`) acceptent un domaine (`ir`, `prestations`, `autre`), des libellés de sortie (`label`) et
les unités `EUR`, `part`, `bool`, `ratio` et `jour`.
