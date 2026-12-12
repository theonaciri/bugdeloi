# Relecture indépendante de la campagne SubQ (Code de la route)

> Avis d'un agent du droit : famille `anthropic`, modèle `claude-haiku-5-5`. Ce n'est pas une relecture
> indépendante au sens du §1.3 d'AGENTS.md : aucune seconde famille n'a relu ce travail. Aucun niveau
> n'est promu, aucun fichier `qualifications/verdicts/` n'est écrit, aucun statut `reproduced` ou
> `qualified` n'est attribué. Les résultats SubQ (`opencode/subq-savant-1.4-free`) restent des avis de
> LLM non qualifiés.

Branche : `feat/cr-verif-indep-subq`, depuis `origin/main` (`665e56e`). Le bundle
`replications/cr-subq-audit/` (commit `origin/wip/cr-subq-audit`) est lu hors dépôt dans `/tmp` et n'est
pas commité.

## 1. Préparation et écarts par rapport au brief

- **Patches absents du bundle.** Les 105 fichiers `subq/patches/<ARTICLE>.md` ne figurent pas dans le
  commit `wip/cr-subq-audit` ; seul `patches/commun-mutants.patch` y est. Les correctifs ont donc été lus
  dans `subq/verifications.jsonl` (champs `proposed_fix`, `counterexample`, `test_results`), qui couvrent les
  105 articles.
- **Image Catala.** `localhost/bugdeloi-catala:1.3.2` n'existe pas ; l'image
  `ghcr.io/theonaciri/bugdeloi-catala:1.3.2` est présente localement et a servi à tous les `clerk`.
  Les conteneurs ont tourné en séquence.
- **`scripts/check-oracles.ts` ne tourne pas sur cet hôte** : le runner exige une image verrouillée arm64,
  l'hôte est x86_64. Les oracles N3 touchés ont été contrôlés à la main (§2.3).
- **Formes des correctifs.** Sur les 105 `confirmed_clean`, 42 contiennent une paire « avant → après »
  exploitable ; les 63 autres sont en prose ou en pseudo-Python (`classe_contravention = 4`), et doivent être
  traduits en Catala et relus un par un.

## 2. Mission 1 : correctifs `confirmed_clean`

Bilan : **105 candidats, 4 appliqués, 1 écarté, 100 non traités.** Les 100 restants n'ont pas été relus
article par article ; ils ne doivent pas être considérés comme validés.

### 2.1 Appliqués sur la branche

| Article | Modification                                                                                                 | Test de régression ajouté                      |
| ------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| R413-19 | `classe_contravention` = 2 seulement si l'infraction (al. 1 ou al. 2) est établie, 0 sinon                   | `cas_7` : aucune infraction, classe 0          |
| R415-3  | `classe_contravention` = 4 seulement si `infraction_serrage_droite` ou `infraction_priorite_pistes`, 0 sinon | `cas_6` : aucune infraction, classe 0          |
| R416-6  | `classe_contravention` = 4 seulement si `infraction_feux_croisement_cyclo` ou `_vehicule`, 0 sinon           | `cas_7` : véhicule non soumis, classe 0        |
| R414-7  | classe, suspension et points conditionnés à `infraction_depassement_gauche`, 0 sinon                         | `cas_4` : aucune infraction, trois sorties à 0 |

Le texte de chacun décrit la sanction comme la conséquence d'un manquement (« Le fait … de contrevenir …
est puni de … »). La valeur 0 hors infraction est une sortie de convention, déjà retenue par la référence
Sol ; elle est écrite en commentaire au-dessus de la définition, sans constante nouvelle sans citation.

Contrôles mécaniques (sur ces 4 fichiers) :

| Contrôle                                                                                                                     | Résultat                                                       |
| ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `clerk test` sur la branche (4 fichiers, conteneur `--network=none`)                                                         | 4/4 réussis                                                    |
| Même lot sur `origin/main` + les nouveaux cas, anciennes définitions réinjectées                                             | 4/4 échecs, aux écarts attendus : `2 ≠ 0`, `4 ≠ 0`, `3 ≠ 0`    |
| `bun scripts/check-corpus-pr.ts` sur la branche                                                                              | OK, 1 652 fichiers                                             |
| Rejeu de la référence Sol (`sol/ref_01.py`, `r_r413_19`, `r_r415_3`, `r_r414_7`, `r_r416_6`) sur les entrées des cas ajoutés | 0 pour les 3 sorties concernées, écart nul                     |
| Oracles N3 de ces 4 articles (`corpus/oracles/cr/`) : sorties attendues 2, 4, 4, 4                                           | Entrées d'infraction : sorties inchangées (contrôle à la main) |
| `bun run lint`                                                                                                               | 0 erreur ; 13 avertissements hors de ces fichiers              |

Un défaut de contrôle a été corrigé en cours de route : une constante `3` de R414-7 n'avait pas de citation
dans les trois lignes au-dessus ; `check-corpus-pr.ts` l'a signalée et la citation a été ajoutée.

### 2.2 Écarté

- **R414-17 (non appliqué).** Le correctif proposé ne traite que les sanctions. Le contre-exemple montre une
  erreur de fond : pour un véhicule de 246,69 t en ensemble de 4,5 m, la traduction met le critère de poids à
  faux, alors que le texte et la référence Sol (`poids > 3,5 t ou (ensemble et longueur > 7 m)`) le retiennent.
  Le correctif de sanction seul laisserait cette erreur en place : à reprendre comme correction séparée.

### 2.3 Non traités (100)

Motif : les correctifs demandent une traduction en Catala et une lecture du texte article par article ; la
campagne ne les a pas fournis en Catala exécutable (63 sans paire exploitable). Liste exacte :
`/tmp/replications/cr-subq-audit/subq/ready-for-review.json`, groupe `confirmed_clean`, moins les 4 appliqués
et R414-17.

## 3. Mission 2 : arbitrage des cas sensibles

Les classements ci-dessous reposent sur les notes SubQ et sur les passages de texte qu'elles citent. **Je n'ai
pas relu chaque texte LEGI en entier** ; les niveaux de confiance le signalent.

### 3.1 Six conflits `verif-04` (témoins d'auteur cassés)

| Article  | Verdict                                                                  | Motif                                                                                                                                                                                                                                                                                    | Confiance                                    |
| -------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| R211-5-3 | **Erreur du test d'auteur**                                              | Le texte donne dix jours francs pour restituer le formulaire ; le test `cas_non_restitue` attend une sanction au jour 0, ce que le texte exclut. Borne `> 10` retenue.                                                                                                                   | Haute                                        |
| R222-1   | **Erreur du test d'auteur** (sur (b)) ; **erreur de traduction** sur (a) | L'alinéa 2 limite la reconnaissance à un an pour un permis échangé sans réciprocité : (a) est un vrai défaut. Le test `echange_sans_reciprocite_veille` lit « ce permis » comme un permis non UE, contraire au renvoi à l'alinéa 1. Borne d'un an à `<` ou `<=` : **ambiguïté** à noter. | Haute sur (b), moyenne sur la borne          |
| L121-6   | **Erreur du test d'auteur**                                              | La sanction suppose un manquement ; les deux tests posent toutes les obligations à faux à 0 jour et attendent 4. Le correctif « effectivement testé » retire le délai de l'excuse : à ne pas retenir sans revoir la règle.                                                               | Haute sur les tests, faible sur le correctif |
| L325-12  | **Erreur du correctif SubQ (forme)** ; défaut de fond réel               | L'initiative du maître des lieux est omise (erreur de traduction). Le correctif réunit la demande et l'initiative dans une seule entrée, ce qui modifie aussi l'alinéa 1. Il faut une entrée distincte `initiative_maitre_des_lieux` (interface v2).                                     | Haute                                        |
| R222-2   | **Erreur du test d'auteur** (obligation née de l'infraction)             | L'alinéa 2 rattache l'obligation à la commission de l'infraction, pas au défaut d'échange. Le nom `echange_obligatoire` reste à revoir.                                                                                                                                                  | Moyenne-haute                                |
| R223-8   | **Erreur du test d'auteur**                                              | Le test `non_assidu_sans_obligation` attend une transmission à temps quand l'assiduité n'est pas respectée, ce que son propre commentaire contredit.                                                                                                                                     | Haute                                        |

Conséquence : la règle de non-affaiblissement (brief) interdit de modifier ces tests dans cette branche. Les
cinq tests d'auteur concernés sont à réécrire par leur auteur, sous revue ; **aucun n'est modifié ici**.

### 3.2 Les 22 correctifs réfutés

Tous restent **non appliqués**. Le classement distingue l'ambiguïté réelle du texte, l'erreur de témoin, et
l'erreur de référence Sol.

| Article   | Classement proposé                                                                | Motif (résumé)                                                                                                                           |
| --------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| R225-4    | Ambiguïté d'interface                                                             | Portée de `police_gendarmerie_securite_nationale` : l'entrée inclut-elle la mission ?                                                    |
| R313-19   | Ambiguïté juridique                                                               | EDPM comme « véhicule à moteur » ; l'interface autorise des entrées contradictoires                                                      |
| R317-9    | Correctif inutile sur entrées réalistes                                           | Les deux lectures coïncident sur les entrées réalistes ; l'écart ne vit que sur entrées incohérentes                                     |
| R411-19-1 | **Erreur de référence N4 probable**                                               | Le texte rattache l'immobilisation aux infractions « prévues au présent article » ; la référence N4 indépendante retient tout manquement |
| L325-1-2  | **Erreur de test d'auteur probable**                                              | Le texte du II (« décision prise en application du I ») suit le correctif ; deux tests encodent la lecture inverse. À confirmer          |
| R221-1-1  | Ambiguïté juridique                                                               | « en état de validité » : expiration de la date limite                                                                                   |
| R234-6    | Ambiguïté juridique                                                               | « préparation » autonome ou liée à l'objet de la contravention                                                                           |
| L224-1    | Ambiguïté d'interface                                                             | Qui est la personne retenue (accompagnateur ou élève) : non distingué par l'interface                                                    |
| R323-13-2 | Ambiguïté juridique                                                               | Borne de la prescription (anniversaire inclus ou non) ; plafond nul ou statutaire                                                        |
| R417-1    | Ambiguïté juridique                                                               | Portée du 1° quand le véhicule occupe un accotement                                                                                      |
| R433-2    | Ambiguïté juridique                                                               | Existence du réseau et validité de la déclaration                                                                                        |
| R433-3    | Ambiguïté juridique                                                               | « ce déplacement » : celui de l'arrêté ou tout déplacement                                                                               |
| R435-6    | Ambiguïté juridique                                                               | Cumul de trois contraventions pour un même fait                                                                                          |
| R223-1    | **Erreur de test d'auteur probable** (majoration) ; durée par défaut non tranchée | Le correctif suit le texte ; toute la suite encode l'ancien comportement. Réécriture des tests, à arbitrer                               |
| R312-20   | Ambiguïté juridique                                                               | Plafond absolu du tracteur ou max(2,55 ; tracteur)                                                                                       |
| R321-9    | Ambiguïté d'interface                                                             | Nom `refus_regulier` : propriété ou existence                                                                                            |
| R244-3    | Ambiguïté d'interface                                                             | « examen clinique … régulier » : le test lit l'examen requis comme fait                                                                  |
| R318-3    | Ambiguïté juridique                                                               | Portée de l'exclusion de l'alinéa 5 (toutes les dispositions ou les seules émissions)                                                    |
| R325-22   | Ambiguïté d'interface                                                             | III : ressort du préfet ou OU ; l'interface ne dit pas quelle entrée prime                                                               |
| R221-14-1 | Ambiguïté juridique                                                               | « les cas prévus aux alinéas précédents »                                                                                                |
| R343-2    | Ambiguïté juridique (lecture (a) probable)                                        | Sorties dérivées conditionnées à l'infraction ; la lecture (a) est la plus probable                                                      |
| R412-7    | Ambiguïté de fait                                                                 | Entrée générique pour les voies réservées                                                                                                |

Bilan : 0 correctif n'est classé « erreur de référence » de façon ferme. Une erreur de référence probable
(R411-19-1) et une erreur de test probable (L325-1-2, R223-1) sont à confirmer. Une part importante est une
ambiguïté d'interface : elle se résout par une entrée nommée, pas par un correctif de traduction.

### 3.3 Les candidats P3 (anomalies juridiques)

Contrôle mécanique : pour chaque note, le segment entre guillemets « … » (au moins 25 caractères) est
cherché dans le texte du fichier corpus. Résultat : 12 notes citent un texte présent ; 1 citation (R312-12)
est **absente** ; 13 notes ne citent pas entre guillemets et ne sont pas contrôlables ainsi.

| Article                                    | Classement SubQ          | Résultat de l'arbitrage                                                                                                      | Citation        |
| ------------------------------------------ | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- | --------------- |
| L235-1                                     | contradiction            | **Candidat retenu** : la seconde phrase du I vise une obligation que le 8° du II ne reprend pas                              | présente (2/2)  |
| L236-3                                     | contradiction            | À confirmer ; pas de guillemets                                                                                              | non contrôlable |
| R311-1                                     | contradiction            | À confirmer (huit ou neuf places) ; pas de guillemets                                                                        | non contrôlable |
| L411-4                                     | renvoi mort              | **Faux positif probable** : le renvoi vise le CGCT, hors des codes ingérés                                                   | —               |
| R342-2                                     | renvoi mort              | **À vérifier dans LEGI** : R318-7, R318-8 et R322-12 sont absents du corpus                                                  | présente (1/1)  |
| R312-24                                    | décret attendu           | À confirmer : le renvoi est à un arrêté ministériel, pas un décret                                                           | non contrôlable |
| R412-9                                     | exceptions chevauchantes | À confirmer                                                                                                                  | non contrôlable |
| L122-1                                     | cas non couvert          | À confirmer (victimes et accident)                                                                                           | présente (1/1)  |
| L233-1                                     | cas non couvert          | À confirmer                                                                                                                  | non contrôlable |
| L324-1                                     | cas non couvert          | **Faux positif probable** : texte d'une version de 2007 reproduisant le code des assurances                                  | non contrôlable |
| L342-2                                     | cas non couvert          | **Erreur de traduction**, pas une anomalie juridique : la condition « dispositions législatives du présent livre » est omise | présente (2/2)  |
| L442-1                                     | cas non couvert          | Même défaut que L342-2                                                                                                       | présente (2/2)  |
| R433-16                                    | cas non couvert          | **Candidat à confirmer** : les « ensembles de véhicules » ne sont pas représentés dans l'interface                           | présente (1/1)  |
| R312-12                                    | seuil ambigu             | **Citation non reproduite** : à corriger avant tout usage                                                                    | 0/1             |
| R312-17                                    | seuil ambigu             | À confirmer                                                                                                                  | non contrôlable |
| R412-1-1                                   | seuil ambigu             | À confirmer (nombre de places du certificat)                                                                                 | présente (1/1)  |
| R422-1                                     | seuil ambigu             | **Candidat retenu** : « véhicules lents » (vitesse propre ou vitesse de la section)                                          | présente (1/1)  |
| R325-45                                    | insuffisance             | **Candidat solide** : la version LEGI en vigueur contient « territoire de (...) », gabarit non rempli                        | présente (1/1)  |
| R130-4, R313-20, R412-42                   | erreur de traduction     | Correctifs de traduction, à traiter comme tels                                                                               | présente        |
| R312-13, R325-17, R411-19, R412-25, R418-3 | erreur de traduction     | À confirmer ; pas de guillemets                                                                                              | non contrôlable |

Bilan P3 : **3 candidats retenus** (L235-1, R422-1, R325-45), **1 candidat à vérifier dans LEGI** (R342-2),
**2 faux positifs probables** (L411-4, L324-1), **1 citation fausse** (R312-12), le reste à confirmer. Aucun
n'est qualifié ni publié.

## 4. Mission 3 : mutateur N4 (`replications/n4/commun.py`)

- **Patch appliqué** tel quel (`git apply --check` puis `git apply`).
- **Filtre de compilation rendu strict.** Avant, `compilables()` rendait tous les mutants sans filtrage
  dès que `/tmp/work` était absent : un échec silencieux, contraire au §4 d'AGENTS.md. Il lève maintenant
  une erreur dans ce cas. `run-n4.ts` contrôlait déjà chaque mutant avec `clerk typecheck` ; cette
  modification ne change que le cas où le filtre est appelé sans contexte.
- **Tests unitaires** : `replications/n4/test_commun.py` (5 tests sur le cadrage des opérandes). Ils passent
  (`python3 replications/n4/test_commun.py`).

### 4.1 Dix articles `mutation_non_compilable`

Mesure dans le conteneur Catala (`--network=none`), en séquence, avec `clerk typecheck` sur chaque mutant.

| Article | `origin/main` | Avec le patch      |
| ------- | ------------- | ------------------ |
| A325-12 | 0             | 15                 |
| L130-4  | 0             | 3                  |
| L221-8  | 0             | 3                  |
| L223-11 | 0             | 0 (aucun candidat) |
| L225-5  | 0             | 24                 |
| L231-3  | 0             | 0 (aucun candidat) |
| L326-8  | 0             | 2                  |
| L329-10 | 0             | 2                  |
| L329-16 | 0             | 6                  |
| L329-2  | 0             | 5                  |

Le filtre fonctionne (un `clerk typecheck` sur l'original passe). Neuf articles sur dix produisent désormais des
mutants compilables (60 au total). **Deux articles (L223-11, L231-3) ne génèrent aucun candidat** : c'est un
état du harnais, pas un succès, et ils ne doivent pas compter comme N4.

### 4.2 Absence de régression

Sur 8 articles qui produisaient déjà des mutants compilables sur `origin/main` :

| Article  | Avant | Après | Jeu de mutants |
| -------- | ----- | ----- | -------------- |
| L212-4   | 24    | 24    | identique      |
| L213-6   | 24    | 24    | identique      |
| L221-2-1 | 10    | 12    | différent      |
| L223-1   | 5     | 10    | différent      |
| L223-5   | 24    | 24    | différent      |
| L223-6   | 24    | 24    | différent      |
| L224-1   | 8     | 24    | différent      |
| L224-16  | 8     | 11    | différent      |

Aucun mutant compilable n'est perdu. Les jeux diffèrent parce que l'échantillonnage à pas fixe
(`MAX_MUTANTS = 24`) change quand le nombre de candidats change.

**Conséquence à traiter :** les scores de mutation des dossiers N4 déjà publiés ont été calculés avec
l'ancien jeu de mutants. Ils doivent être recalculés avant toute reconduction. Rien n'a été recalculé ni
promu ici.

## 5. Ce qui reste

1. Relire et appliquer les 100 `confirmed_clean` non traités (Catala, un par un, avec le même protocole).
2. Corriger R414-17 comme correction séparée (critère de poids).
3. Faire trancher par l'auteur les cinq tests d'auteur cassés (§3.1) et les candidats P3 à confirmer (§3.3).
4. Une seconde famille de modèles relit cette branche (§1.3, §10 d'AGENTS.md). Pas faite.
5. Recalculer les scores de mutation des dossiers N4 existants avec le mutateur corrigé.
6. Exécuter `scripts/check-oracles.ts` sur une image arm64 (non fait ici).

## Fichiers touchés

- `corpus/cr/partie-reglementaire/livre4/titre1/chapitre3/section2/article_r413-19.catala_fr`
- `corpus/cr/partie-reglementaire/livre4/titre1/chapitre5/article_r415-3.catala_fr`
- `corpus/cr/partie-reglementaire/livre4/titre1/chapitre6/section2/article_r416-6.catala_fr`
- `corpus/cr/partie-reglementaire/livre4/titre1/chapitre4/section2/article_r414-7.catala_fr`
- `replications/n4/commun.py`, `replications/n4/test_commun.py`
- `docs/notes/cr-verif-indep-subq.md`, `docs/STATUS.md`
