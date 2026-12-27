# Audit de 100 traductions tirées au hasard

Tirage figé au commit `74de446d` de `main`, comparaison directe aux XML LEGI de la DILA, contrôles mécaniques et lecture
du code face au texte. Aucun fichier du corpus n'a été modifié. Les constats ci-dessous sont des candidats de correction :
aucun n'est une qualification, et « texte conforme » ne dit rien du code Catala.

## Résultat

| Mesure                                                                 | Tirage |                             Corpus entier |
| ---------------------------------------------------------------------- | -----: | ----------------------------------------: |
| Traductions (titre `…\|LEGIARTI…`)                                     |    100 |                3 413, dans 3 408 fichiers |
| Texte, numéro et date de début identiques à LEGI                       |    100 |                                     3 413 |
| Écart de texte                                                         |      0 |                                         0 |
| Abstention                                                             |      0 |                                         0 |
| Fin de version datée dans LEGI et non assertée                         |      0 |                                        11 |
| Fichiers au code contraire au texte cité, défaut confirmé à la lecture |      5 | non mesuré (3 autres trouvés hors tirage) |

Le recopiage du texte est donc fiable. Les défauts sont dans le code, dans les essais et dans la fin des versions.

## Rejouer

    bun replications/audit-traductions/tirer.ts                        # refait le tirage, le compare au tirage figé
    bun replications/audit-traductions/comparer.ts --telecharger --corpus   # télécharge LEGI, écrit audit.csv
    bun replications/audit-traductions/comparer.ts --source ~/.cache/bugdeloi/dila --corpus   # archives déjà là
    bun replications/audit-traductions/pieces.ts --source ~/.cache/bugdeloi/dila   # versions citées ici et dans ANOMALIES.md
    bun replications/audit-traductions/controles.ts                    # contrôles hors LEGI ; --classe <nom> liste une classe
    bun test replications/audit-traductions

Le téléchargement fait 1,55 Go : stock du 08/11/2026 (1,26 Go) et 52 incréments jusqu'au 26/12/2026 (0,29 Go). Il a pris
environ 18 minutes ici, la lecture 80 secondes. Les empreintes des 53 archives sont dans `pieces-anomalies.json`
(`lectures`). Celle du stock est la même que dans `c0.2-dila-xml/REPORT.md`. Sans source, `comparer.ts` écrit 100
abstentions « source LEGI inaccessible » et sort en code 2.

| Fichier                                        | Contenu                                                                                         |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `population.tsv`, `tirage.json`                | population et tirage figés, empreinte de chaque fichier tiré                                    |
| `audit.csv`                                    | une ligne par article tiré : verdict, empreintes des deux textes, premier écart, dates, archive |
| `corpus-a-regarder.csv`                        | articles du corpus entier en écart, en abstention ou à fin de version non assertée              |
| `controles-tirage.csv`, `controles-corpus.csv` | constats mécaniques hors LEGI, avec fichier et ligne                                            |
| `pieces-anomalies.json`                        | textes, dates et notes LEGI des versions citées                                                 |

## Défauts confirmés

« Confirmé » : le texte cité ou LEGI suffit à montrer le défaut, ou une règle écrite du dépôt l'écarte. Catala n'a pas pu
être exécuté ici (Docker arrêté) : les contre-exemples se déduisent de la règle, ils n'ont pas été rejoués.

### Le code dit autre chose que le texte

|     | Fichier et ligne                               | Ce que dit le texte                                                                                              | Contre-exemple                                                                                                                                                                         |
| --- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | CCH `article_d481-5-2`, 44-46 (tiré)           | Le c) du 4° n'est dû que si le mandataire recouvre des recettes ou procède à des dépenses.                       | Sans ce pouvoir, mandant doté d'un comptable public, plafond absent, reste complet : `mandat_conforme` vaut faux. Les 11 essais mettent les deux entrées à vrai.                       |
| C2  | CR `article_r211-5-2`, 28 (tiré)               | L'autre rendez-vous a lieu « au cours de la période ». Seuls les 1° et 2° sont préalables.                       | Au premier jour, 1° et 2° remplis : `conduite_encadree_possible` vaut faux, donc la période ne peut jamais commencer.                                                                  |
| C3  | CR `article_r312-19`, 26 (tiré)                | Le V vise les véhicules qui contreviennent au « présent article », I compris. Le IV ne sanctionne que II et III. | Manquement au seul I : `immobilisation_possible` vaut faux, et aucune entrée ne permet de le dire.                                                                                     |
| C4  | CR `article_r242-3`, 21-22 (tiré)              | Seuls certains arrêtés sont signés, ou pris après avis, du ministre de l'outre-mer.                              | Un arrêté non visé sort « non conforme » deux fois. `article_r224-2`, ligne 18, traite bien ce cas (`non … ou …`).                                                                     |
| C5  | CMF `article_d214-206-1`, 9-12 et 42-43 (tiré) | Les a) et b) dépendent de la nature des associés. La mise à jour suppose une cession.                            | Associés tous personnes physiques : pas d'état « sans objet ». Il faut déclarer présente une mention qui n'existe pas, ou conclure `NonConforme`.                                      |
| C6  | CR `article_l321-2`, 22-23                     | « Punie des mêmes peines » que L321-1, à la date des faits.                                                      | Du 06/01/2006 au 07/03/2007, L321-1 (LEGIARTI000006841119) punit tout auteur de deux ans et 30 000 €. Pour un non-professionnel, le code donne six mois et 7 500 €.                    |
| C7  | CT ancien `article_l154-3`, 41 et 46           | L148-1 est en vigueur jusqu'au 01/05/2008 dans LEGI (LEGIARTI000006646547).                                      | Infraction du 15/03/2008 : le code répond `Abrogée`. La date du 01/03/2008 vient d'une note dépassée (voir #1644).                                                                     |
| C8  | CSS `article_l135-13`, 41                      | Dix-huit mois.                                                                                                   | Représentation le 01/07/2025, délibération le 31/12/2026 : 548 jours, donc autorisée, alors que les dix-huit mois finissent le 01/01/2027. L'approximation est écrite dans le fichier. |

### Défauts systémiques

|     | Constat                                                                                                  |      Tirage |                    Corpus | Contrôle                        |
| --- | -------------------------------------------------------------------------------------------------------- | ----------: | ------------------------: | ------------------------------- |
| S1  | Une entrée booléenne garde la même valeur dans tous les essais : la branche n'est jamais exécutée.       | 10 fichiers | 231 fichiers, 562 entrées | `--classe entree_jamais_variee` |
| S2  | Une sortie n'est lue par aucun essai.                                                                    |           2 |  65 fichiers, 149 sorties | `--classe sortie_non_essayee`   |
| S3  | Une sortie booléenne n'est essayée que dans un sens.                                                     |           0 |   52 fichiers, 76 sorties | `--classe booleen_un_seul_cote` |
| S4  | Une sortie affirme une infraction constituée, ce que `docs/agents/corpus.md` (§7 bis, 5) écarte (#1463). |           3 |               46 fichiers | `--classe conclusion_penale`    |
| S5  | La fin de version datée dans LEGI n'est pas assertée.                                                    |           0 |               11 articles | `corpus-a-regarder.csv`         |
| S6  | Une note de travail d'agent est restée dans le fichier (« rien n'a été compilé ni testé »).              |           1 |                8 fichiers | `--classe residu_agent`         |

- **S1 à S3 viennent surtout du code de la route** : 217 des 231 fichiers de S1, 58 des 65 de S2, 48 des 52 de S3, pour
  1 020 des 3 413 traductions. La CI exige une assertion par essai, pas un essai par sortie ni par condition. C1 est
  exactement ce que S1 laisse passer.
- **S5, urgent.** CT R1254-3, R1254-4 et R1255-9 sont abrogés depuis le 23/12/2026 (incrément du 22/12) et répondent encore.
  CSS L162-5-10 finit le 01/01/2027 : sa fiche le dit, la traduction écrit « sans date de fin connue ». Restent CGI 1693
  (`2222-02-22` dans LEGI, date non fixée) et six articles finissant le 01/01/2029.
- **S4** : tirage, CMF `article_l164-2`, 15 ; CMF `article_l231-19`, 16 ; CR `article_l329-48`, 12.

### Défauts isolés du tirage

- CR `article_r244-1`, 34 : le commentaire et la fiche citent « 7° de l'article 132-45 CP et les mesures listées ». Le texte
  ne les contient pas, et l'essai de la ligne 249 le dit. L'entrée `interdiction_peine_aménagée` ne sert à rien.
- CR `article_r422-4`, 19 et 36 : le commentaire limite les mesures provisoires à la voirie communale. Le code ne lit pas
  l'entrée `voirie_communale`, et aucun essai ne lit `mesures_provisoires_maire`.
- CT `article_l1442-16`, 11 : l'interface s'appelle `…1422_16`. Lignes 41 et 45 : une durée reçue est comparée à
  `6 mois`, sans dire l'unité. `corpus/CATALA.md` indique qu'une durée en jours fait alors échouer l'exécution.

## Candidats, à lire ou à trancher

|     | Constat                                                                                                    | Où                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| K1  | Peine d'un autre article recopiée en dur, sans borne ni identifiant de la version source (la cause de C6). | CR L317-6, L413-3, L237-2, L243-4, L244-4, L245-4. Pour L317-6, LEGI donne les mêmes montants depuis 2003 : pas d'effet sur la peine. |
| K2  | Même forme que C4 : une exigence qui ne joue pas sort « non conforme » ou « irrégulière ».                 | CR R235-7 (21, 22), R234-4 (24), R235-6 (27, 29, 30), R235-3 (24, 25), R245-3 (26), R244-3 (26), R243-3 (27)                          |
| K3  | Montant ou peine à zéro hors du cas visé, alors que le hors champ ne vaut jamais 0.                        | 102 fichiers, `--classe zero_hors_champ`. Certaines fiches l'ont choisi (CMF L231-19).                                                |
| K4  | Une donnée absente donne `faux` ou `0`, dans une sortie sans état inconnu.                                 | 29 fichiers, `--classe inconnu_en_faux`. Exemples : CR L223-6 (36, 37, 41), CMF R518-42 (51).                                         |
| K5  | Exclusion lue comme une règle positive : « non visé par l'exception » devient « applicable ».              | CR R317-14-1 (17), CR L342-2 (17)                                                                                                     |
| K6  | `Absent` réunit « rien n'est dû » et « montant inconnu ».                                                  | CGI 117 (56, 67), CGI 793 quater (31, 38)                                                                                             |
| K7  | Seuil d'un mètre appliqué à tout usager en agglomération, sans exposer l'autre lecture de l'énumération.   | CR R414-4 (31)                                                                                                                        |
| K8  | « Atteint sa quatre-vingtième année » lu comme 80 ans révolus, sans exposer 79 ans.                        | CR L225-2 (36)                                                                                                                        |
| K9  | Entrée jamais lue par une règle. Souvent voulu : le texte dit que le fait est sans effet.                  | 84 fichiers, `--classe entree_inutilisee`                                                                                             |
| K10 | Constante absente du texte cité.                                                                           | 66 fichiers, `--classe constante_absente`                                                                                             |

K10 : la liste a été parcourue, et les textes ouverts en cas de doute. Elle contient surtout des conversions (une heure trente en 90 minutes, trois quarts en
75), des codes internes, des seuils venus d'une note LEGI, K1 et C8. Aucune constante inventée n'y a été repérée.

Aucun cas sur cinq points : empreinte de la fiche, texte de la fiche, interface figée, date de début, essai sans assertion. Six fiches v2 attendent leur traduction, et le LEGIARTI d'un autre article est cité dans deux
fichiers, à juste titre.

## Limites

- Les règles et le texte des 100 traductions ont été lus par un seul agent, famille `anthropic`, qui est aussi celle d'une
  partie des traducteurs. Une relecture par une autre famille reste à faire. Les essais n'ont été lus que pour les défauts relevés.
- Un article non signalé n'est pas un article sans défaut. Cinq défauts de sens sur 100 est un relevé, pas un taux d'erreur.
- Les contrôles mécaniques lisent le code ligne à ligne, sans le compilateur. Ils peuvent manquer une forme inhabituelle.
- La comparaison à LEGI utilise la normalisation du dépôt (`normalizeLegalText`) : typographie et mise en page n'y
  comptent pas. Pour 12 articles (7 fichiers sans phrase « Interface » isolée, ou à plusieurs articles), elle demande que le
  texte LEGI entier ouvre le passage cité, sans contrôler la suite.
