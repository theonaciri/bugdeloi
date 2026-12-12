# Relecture indépendante de la campagne SubQ (Code de la route)

> Avis d'un agent du droit : famille `anthropic`, modèle `claude-haiku-5-5`. Ce n'est pas une relecture
> indépendante au sens du §1.3 d'AGENTS.md. Aucun niveau
> n'est promu, aucun fichier `qualifications/verdicts/` n'est écrit, aucun statut `reproduced` ou
> `qualified` n'est attribué. Les résultats SubQ (`opencode/subq-savant-1.4-free`) restent des avis de
> LLM non qualifiés.
>
> Reprise le même jour par `claude-opus-5-5` (même famille) sur un hôte x86_64 : contrôles N3, N4 et
> différentiels lancés pour de bon, mutateur réécrit. Les affirmations fausses des versions précédentes sont
> corrigées ici et listées au §6.
>
> Une autre famille (`deepseek`, modèle `deepseek-v4.1-flash-free`) a ensuite relu les quatre corrections, le
> mutateur, cette note et les six conflits du §3.1. Elle n'a pas relu les §3.2 et §3.3. Ses constats sont
> intégrés ; les modifications qui en découlent n'ont pas été relues à leur tour.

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
- **`scripts/check-oracles.ts`** tourne depuis l'ajout du verrou d'image amd64 et réussit avec ces quatre
  corrections (§2.1).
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

| Contrôle                                                                                 | Résultat                                                                                |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `clerk test` sur la branche (4 fichiers, conteneur `--network=none`)                     | 4/4 réussis                                                                             |
| Même lot, toutes les sanctions mises à 0                                                 | 4/4 échecs : la sanction due en cas d'infraction est testée aussi                       |
| Même lot sur `origin/main` + les nouveaux cas, anciennes définitions réinjectées         | 4/4 échecs, aux écarts attendus : `2 ≠ 0`, `4 ≠ 0`, `3 ≠ 0`                             |
| `bun scripts/check-corpus-pr.ts` sur la branche                                          | OK, 1 652 fichiers                                                                      |
| Différentiel contre la référence Sol (`commun.differentiel`, 10 000 entrées par article) | R413-19 et R414-7 : 0 écart. R415-3 : 1 103 écarts. R416-6 : 86 écarts. Voir ci-dessous |
| `bun scripts/check-oracles.ts`                                                           | Réussi, ces 4 articles compris                                                          |
| `bun run lint`                                                                           | 0 erreur ; 13 avertissements hors de ces fichiers                                       |

Écarts restants, tous classés :

| Article | `main` | Branche | Origine des écarts restants                                                                                                                                                                                                                                                                                                                              |
| ------- | ------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R413-19 | 8 398  | 0       | —                                                                                                                                                                                                                                                                                                                                                        |
| R414-7  | 8 760  | 0       | —                                                                                                                                                                                                                                                                                                                                                        |
| R415-3  | 7 247  | 1 103   | Entrées contradictoires : `serre_bord_droit` et `emprunte_partie_gauche` vrais ensemble (1 103 sur 1 103)                                                                                                                                                                                                                                                |
| R416-6  | 6 494  | 86      | Deux ambiguïtés du II. 67 : en agglomération, « dès lors que cet éclairage est tel… » conditionne-t-il aussi la route « suffisamment éclairée » ? La traduction répond non, la référence oui. 19 : « cette disposition » (« Toutefois… ») vise-t-elle le 2° et le 3°, ou le seul 3° ? Le code porte un `# TODO juridique` pour ce second point seulement |

Quand la traduction et la référence retiennent les mêmes infractions, la sanction ne diffère jamais. Les écarts
restants existaient avant la correction et n'en dépendent pas. Ils empêchent R415-3 et R416-6 de passer N4 en
l'état : le premier demande une assertion d'exclusion dans l'interface, le second un candidat `AMBIGUITE`.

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

Les six conflits du §3.1 ont été confrontés au texte LEGI entier. Les classements des §3.2 et §3.3 reposent sur les
notes SubQ et sur les passages qu'elles citent : **ces textes n'ont pas été relus en entier**.

### 3.1 Six conflits `verif-04` (témoins d'auteur cassés)

| Article  | Verdict                                                         | Motif                                                                                                                                                                                                                                                                                                                                                                                                                         | Confiance                           |
| -------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| R211-5-3 | **Erreur de traduction et du test d'auteur**                    | Le texte laisse dix jours francs pour restituer le formulaire. La règle `notifie et (non formulaire_restitue ou jours > 10)` sanctionne dès le jour 0 tant que le formulaire n'est pas rendu, et `cas_non_restitue` encode cette erreur. Lecture conforme : `notifie et jours > 10`, le compteur allant jusqu'à la restitution ou au constat.                                                                                 | Haute                               |
| R222-1   | **Erreur de traduction** (deux points) et **du test d'auteur**  | L'alinéa 2 limite à un an la reconnaissance d'un permis échangé sans réciprocité : `reconnu_ue_eee` l'ignore. « Ce permis » renvoie au permis UE ou EEE de l'alinéa 1 : `reconnu_echange_sans_reciprocite` devrait exiger `delivre_par_etat_ue_eee`, et `echange_sans_reciprocite_veille` le met à faux. Borne d'un an à `<` ou `<=` : **ambiguïté** à exposer.                                                               | Haute, moyenne sur la borne         |
| L121-6   | **Erreur de traduction et du test d'auteur**                    | Le texte punit « le fait de contrevenir ». `classe_contravention_sanction` vaut 4 ou 5 sans regarder aucun manquement, et les deux tests l'exigent à 0 jour pour une personne que l'article ne vise pas. Il faut conditionner la sanction au manquement constitué après 45 jours. Le correctif SubQ « effectivement testé » retire le délai de l'excuse : à ne pas retenir.                                                   | Haute, faible sur le correctif SubQ |
| L325-12  | **Erreur du correctif SubQ (forme)** ; défaut de fond réel      | L'initiative du maître des lieux est omise (erreur de traduction). Le correctif réunit la demande et l'initiative dans une seule entrée, ce qui modifie aussi l'alinéa 1. Il faut une entrée distincte `initiative_maitre_des_lieux` (interface v2).                                                                                                                                                                          | Haute                               |
| R222-2   | **Erreur du test d'auteur** ; condition de résidence à trancher | L'alinéa 2 rattache l'obligation à la commission de l'infraction, pas au défaut d'échange ; le nom `echange_obligatoire` reste à revoir. Les deux sorties d'obligation ignorent `residence_normale_france` : un titulaire qui ne réside pas en France serait sanctionné. L'alinéa 1 vise les seuls résidents ; « un tel permis » reprend sans doute cette condition, sans le dire. `sans_residence` ne teste pas ces sorties. | Moyenne                             |
| R223-8   | **Défaut d'interface**, encodé par le test d'auteur             | Sans assiduité, aucune attestation n'est due. La règle et le test `non_assidu_sans_obligation` rendent alors « transmise à temps » : « non applicable » est confondu avec « respecté » (AGENTS.md §7 bis, point 2). Il faut une sortie distincte, par exemple `attestation_due` (interface v2).                                                                                                                               | Haute                               |

Conséquence : la règle de non-affaiblissement (brief) interdit de modifier ces tests dans cette branche. Pour
R211-5-3, R222-1, L121-6, R222-2 et R223-8, la règle et le test d'auteur sont à reprendre ensemble, sous revue ;
**aucun n'est modifié ici**. Ces cinq défauts et celui de L325-12 sont corrigés, avec leurs tests, dans la PR #362.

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

Le correctif SubQ n'est pas retenu tel quel. Il encadre l'atome voisin du connecteur : `a >= 5 et b` devient
`a >= (5 ou b)`, que Catala refuse, alors que le mutateur de `main` produisait ce mutant. La première version de
cette note concluait à l'absence de perte, sur huit articles où le cas ne se présentait pas.

Version retenue :

- chaque connecteur a deux écritures, essayées dans l'ordre : la substitution simple de `main`, puis la
  substitution encadrée. Chaque mutant compilable de `main` reste donc candidat ;
- l'opérande encadré va jusqu'au connecteur ou au mot clé voisin, au même niveau de parenthèses : une comparaison,
  un `non` ou un groupe reste entier, y compris sur plusieurs lignes ;
- `compilables()` échoue si `/tmp/work` est vide au lieu de rendre tous les mutants sans les compiler ;
- `replications/n4/test_commun.py` contient 10 tests, lancés par `bun test` (`commun.test.ts`) et donc par la CI.

Mutants compilables, comptés avant échantillonnage. Un dossier en retient au plus 24 (`MAX_MUTANTS`), répartis sur
la liste : au-delà, l'échantillon peut différer de celui de `main`.

| Articles                                                   | `main` | Correctif SubQ | Version retenue |
| ---------------------------------------------------------- | ------ | -------------- | --------------- |
| 58 articles `mutation_non_compilable`                      | 0      | 182            | 182             |
| dont articles sans aucun mutant                            | 58     | 8              | 8               |
| 20 dossiers N4 tirés au sort                               | 125    | 154            | 172             |
| dont dossiers qui perdent des mutants par rapport à `main` | —      | 3              | 0               |

Les trois dossiers qui perdaient des mutants sont R313-12, R316-1 et R316-5. Les huit articles toujours sans
mutant (L223-11, L231-3, R234-7, R312-1, R313-29, R313-35, R329-7, R329-9) n'ont ni connecteur ni seuil à modifier
sur une ligne de règle. Ajouter un opérateur « nier la définition » leur en donnerait un, facile à détecter. Ce
choix touche l'exigence du niveau N4 : il n'est pas fait ici.

### 4.1 Dossiers N4 déjà publiés

`bun scripts/run-n4.ts replay` a relancé le différentiel et les mutations des 234 dossiers qui ont une
spécification (les 4 autres, plus anciens, n'en ont pas) :

- tous gardent 0 écart au différentiel et un score d'au moins 80 %. Aucun niveau acquis n'est remis en cause ;
- 120 dossiers ont un jeu de mutants différent, jamais plus petit. Au total, 2 066 mutants détectés sur 2 092, contre
  1 584 sur 1 606 ;
- les rapports de ces dossiers sont remplacés par `replay --update`. Les dossiers, leurs contre-exemples et leur
  date d'ouverture ne changent pas.

## 5. Ce qui reste

1. Relire et appliquer les 100 `confirmed_clean` non traités, un par un, avec le différentiel complet de 10 000
   entrées et non la seule entrée du contre-exemple.
2. Corriger R414-17 à part (critère de poids).
3. Trancher les candidats du §3.3. Les six articles du §3.1 sont corrigés dans la PR #362.
4. Ouvrir un candidat `AMBIGUITE` pour R416-6 et prévoir une assertion d'exclusion pour R415-3 (§2.1).
5. Décider si un opérateur de négation est admis pour les huit articles sans mutant (§4).

## 6. Corrections apportées à la première version de cette note

- « Écart nul » pour les quatre articles : la référence n'avait été lancée que sur l'entrée du cas ajouté. Sur
  10 000 entrées, R415-3 et R416-6 gardent des écarts (§2.1).
- « Neuf articles sur dix » produisent des mutants : le tableau en montrait huit, pour 60 mutants.
- « Aucun mutant perdu » avec le correctif SubQ : faux sur 3 des 20 dossiers tirés au sort (§4).
- Conflits `verif-04` : R211-5-3, L121-6, R222-2 et R223-8 étaient classés « erreur du test d'auteur » seule. La
  règle ou l'interface est en cause aussi (§3.1).
- Tests des quatre corrections : ils n'affirmaient la sanction que hors infraction. Des sanctions toujours nulles
  les auraient fait réussir (§2.1).

## Fichiers touchés

- `corpus/cr/partie-reglementaire/livre4/titre1/chapitre3/section2/article_r413-19.catala_fr`
- `corpus/cr/partie-reglementaire/livre4/titre1/chapitre5/article_r415-3.catala_fr`
- `corpus/cr/partie-reglementaire/livre4/titre1/chapitre6/section2/article_r416-6.catala_fr`
- `corpus/cr/partie-reglementaire/livre4/titre1/chapitre4/section2/article_r414-7.catala_fr`
- `replications/n4/commun.py`, `replications/n4/test_commun.py`, `replications/n4/commun.test.ts`
- `corpus/redteam/reports/` : rapports des dossiers dont le jeu de mutants a changé
- `docs/notes/cr-verif-indep-subq.md`, `docs/STATUS.md`
