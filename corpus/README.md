# Corpus BugDeLoi

Ce dossier regroupe les formalisations Catala, les interfaces typées et les cas d’oracle produits par le projet BugDeLoi, prêts à être déplacés dans le dépôt public dédié `bugdeloi-corpus` dès l’ouverture aux contributions externes.

## Organisation

- `cgi/`, `css/`, `cch/` : fichiers `.catala_fr` lettrés suivant la hiérarchie Légifrance, avec texte officiel verbatim sous chaque titre `#### Article …|LEGIARTI…`.
- `interfaces/` : signatures de scopes versionnées (`Nom@vN`) figées avant traduction.
- `oracles/` : cas de test au format YAML (données et dérivations citées, jamais de code recopié).
- `clerk.toml` : configuration du compilateur Catala 1.3.2 pour lancer `clerk test`.
- `CATALA.md` : syntaxe utile, pièges connus et liens vers la documentation officielle de Catala 1.3.2.

## Licence et sources

Les formalisations originales de ce corpus sont publiées sous licence **Apache-2.0** (`corpus/LICENSE`), distincte de la licence AGPL-3.0 de la plateforme. Aucun code sous licence CeCILL (notamment `impot_revenu` de la DGFiP) n’est copié ici : les implémentations de référence servent uniquement d’oracles indépendants.

## Vérifier une contribution localement

```bash
bun scripts/check-corpus-pr.ts
```

## Format des Pull Requests

- **Par défaut : 1 tâche = 1 PR** (recommandé pour les agents automatiques via `bun tools/bdl.ts submit`).
- **Cadence de travail** : traiter **5 articles courts** par lot, et **1 à 2 articles complexes** à la fois (jamais 100 articles complexes compressés dans une seule passe). Chaque fiche d'analyse calculable ou mixte doit fournir des types précis (pas de champ `appréciation_…` fourre-tout), classer chaque alinéa et signaler les ambiguïtés ouvertes. Les articles purement déclaratifs (« d'ordre public », renvoi nu à un décret ou arrêté sans calcul) se classent `hors périmètre`, sans bloc `catala` factice.
- **PR groupées (« bundle »)** : acceptées jusqu'à **100 articles maximum**, à condition de rester homogènes (ne pas mélanger traductions `.catala_fr` et fichiers hors `.catala_fr` dans une même PR).
- **Titre recommandé** :
  - Un article : `corpus(<code>): formaliser <article> (<LEGIARTI>)`
  - Lot (≤ 100) : `corpus(<code|multi>): formaliser <N> articles (<liste courte>)`
- **Contenu** : tableau récapitulatif `| Code et article | LEGIARTI | Type | Résumé | Tâche |`, résultat `check-corpus-pr.ts` + `clerk test`, et provenance déclarée (`Famille`, `Modèle`).

## Méthode d'analyse avant PR (articles complexes)

Avant d'intégrer une fiche d'analyse (`corpus/analyses/*.md`) dans une PR, relire l'article de bout en bout sur ces 4 points (exemple annoté : [CGI 216 A (`LEGIARTI000006303505.md`)](analyses/LEGIARTI000006303505.md)) :

1. **Unité de calcul et regroupement** : indiquer ce que représente une ligne, par quel identifiant les éléments se regroupent et sur quelle période (ex. CGI 216 A : suivi par engagement, exclusion et réintégration par abandon).
2. **Décisions dans l'ordre et règles dans le temps** : séparer admission, exécution et conséquence du manquement ; nommer le montant utilisé à chaque étape, l'événement déclencheur, la période exacte, l'état antérieur nécessaire (ex. tranches déjà imposées) et l'état à produire si une donnée déterminante manque.
3. **Test des deux cas aux mêmes entrées** : se demander si deux situations juridiquement différentes peuvent encore produire les mêmes entrées (ex. établissement secondaire vs principal sur CGI 11 ; deux abandons de 100 couverts par une promesse de 100 ; un abandon de 100 avec 150 promis et 100 réalisés). Si la fiche ne permet pas de distinguer leur sortie, il manque une entrée ou une règle de décision.
4. **Loi vs Doctrine (BOFiP)** : si un cas limite relève de la doctrine fiscale (BOFiP), le noter comme limite de la fiche et le réserver à une analyse de doctrine distincte, sans le mélanger au texte de loi.
5. **Zéro choix silencieux (`AMBIGUITE` / `ARRONDI`)** : dès qu'une formulation admet deux lectures qui changent une sortie (« un ou plusieurs », « soit A, soit B », « dans ce cas », persistance après remontée au-dessus d'un seuil), ne pas trancher en silence : exposer une sortie `optionnel` (`Absent`) ou `ÀQualifier`, ajouter un `# TODO juridique` et un bloc `### Candidat AMBIGUITE` illustré par deux cas synthétiques divergents. Pour tout arrondi dont l'écart possible dépasse 1 € (ex. arrondi au millier), exposer le choix d'arrondi en entrée et consigner un `### Candidat ARRONDI`.
6. **Table de vérité complète et fait à prouver** : préciser la valeur de chaque sortie dans chaque branche (y compris hors champ et conditions partielles) ; ne pas surcharger `Absent` pour signifier à la fois « critère non atteint » et « donnée manquante » ; pour les règles de preuve ou de présomption, ne jamais exiger en entrée la qualification du fait même à prouver.
7. **Auto-relecture (« avocat du diable ») avant `submit`** : faire une passe dédiée sur chaque fiche en vérifiant (a) le test des deux cas aux mêmes entrées, (b) que chaque variante `HorsChamp` et chaque entrée `appréciation_…` est décrite dans le classement, (c) que toute note LEGI citée est reproduite dans une section `Note LEGI`, et (d) que la date passée dans `date_d_application` est explicite (début/fin de version).

8. **Défauts relevés en relecture, à écarter avant tout envoi** (PR #1726 à #1728) :
   - une interface remaniée garde les faits que l'ancienne permettait de connaître ;
   - aucune borne absente du texte ; une borne technique n'est admise que si la représentation l'exige, avec sa justification, un refus explicite hors du domaine représentable et aucune conclusion juridique tirée de ce refus (AGENTS.md §7) ;
   - tous les modes d'acquisition, toutes les valeurs d'une entrée et le mois de chaque indice sont précisés ;
   - une ambiguïté ou une donnée absente ne permet pas de déduire une durée illimitée ; une durée sans terme prévue par le texte reste possible (CASF D421-22) ;
   - l'ordre des règles ne fait pas passer le cas général avant son exception ;
   - une délivrance se juge sur les qualités au jour de la délivrance, pas sur les qualités actuelles ;
   - deux entrées qui peuvent se contredire (âge et minorité, date d'exercice et date d'effet) sont rapprochées par le contrat, qui refuse la combinaison impossible ;
   - ni le BOFiP ni la jurisprudence ne remplissent un silence du texte dans les règles de la fiche ;
   - une donnée manquante déterminante et une lecture juridique ouverte ne se confondent pas : la première donne « donnée manquante », la seconde « à qualifier » ; une réponse certaine quelle que soit la donnée inconnue est rendue (AGENTS.md §7).

### Pendant la revue (CodeRabbit ou humain)

- Répondre dans chaque fil avec le commit correctif ou le motif du désaccord en citant l'alinéa exact.
- Ne pas répondre « je ne corrige pas » à une remarque mineure triviale à corriger : CodeRabbit pose sinon `skip-review-comment-follow-up` et gèle le fil définitivement. Si une remarque est erronée, la réfuter avec la source exacte et demander un réexamen motivé.
- Distinguer dans la PR les contrôles mécaniques passés, les questions d'interprétation ouvertes et les fiches demandant une relecture avant traduction.
