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

Pour les sorties en euros, le barème et le plafonnement admettent un écart de 0,25 € sur ces
profils. Catala représente l’argent en centimes et effectue des arrondis à plusieurs opérations
du barème avant de multiplier par les parts. OpenFisca calcule en virgule flottante. Les sorties
de décote et de cotisation conservent une tolérance plus fine pour observer leurs conventions
d’arrondi. Les tests à revenus entiers couvrent les variations autour des seuils, avec une
résolution différente de celle des entrées au centime.

## Étude de faisabilité du code M de la DGFiP

- La DGFiP publie les sources du calcul de l’IR par millésime, dont les revenus 2025, sur
  Adullact. Le dépôt historique diffusé sur GitHub indique une licence CeCILL 2.1. Le dépôt
  Adullact a renvoyé un refus d’accès automatisé lors de cette étude. Il reste à relever le tag
  et la licence livrée avec le millésime 2025. [Publication DGFiP](https://www.impots.gouv.fr/ouverture-des-donnees-publiques-de-la-dgfip) · [Dépôt actuel](https://gitlab.adullact.net/dgfip/impots-nationaux-revenu-patrimoine-particuliers/calculette-ir) · [Dépôt historique](https://github.com/GouvernementFR/calculette-impots-m-source-code)
- Le compilateur amont Mlang est en OCaml, sous GPL-3.0. Son installation utilise opam,
  Dune et les bibliothèques GMP et MPFR. Son backend C génère des sources à compiler avec
  GCC ou Clang. Son interpréteur peut servir aux premiers essais. Les exemples documentés
  du dépôt amont concernent les campagnes 2020 et 2022. Il faut épingler une révision du
  compilateur compatible avec le code de la DGFiP pour les revenus 2025, le fichier cible pour
  les liquidations multiples, les dépendances et la convention numérique, puis rejouer les cas
  publics disponibles. [Mlang et ses instructions](https://github.com/MLanguage/mlang#the-mlang-compiler)
- Sur aarch64, essayer une compilation native à un seul job avec `nice`, puis conserver le binaire
  compilé par digest et traiter les foyers en lots. Le coût dominant attendu est l’installation
  froide d’OCaml et des dépendances, puis la compilation du C généré. Prévoir à titre de budget
  initial des dizaines de minutes et quelques Gio de disque pour le switch et les objets de
  compilation. Aucun temps ni pic mémoire n’a été mesuré. Avant intégration, mesurer la durée,
  la mémoire maximale et le débit, puis rejouer les mêmes foyers avec le binaire en cache.
- Les travaux d’Inria documentent l’usage de Mlang par la DGFiP en production en 2024. Un
  moteur fondé sur la version publiée pour les revenus 2025 apporterait une comparaison avec
  l’implémentation administrative de la campagne, sous réserve de reconstruire les entrées de
  déclaration et d’identifier des sorties comparables. Un accord entre moteurs aide à localiser
  un écart, et l’interprétation du texte reste à instruire. [Rapport d’activité Inria 2024](https://rex-radar.inria.fr/report/2024/prosecco/index.html)
