# Second audit : 200 traductions tirées au hasard

Même méthode que le [premier audit](../audit-traductions/README.md), sur 200 autres articles. Chaque programme est comparé au
texte LEGI, et ses essais sont rejoués avec Catala 1.3.2. Aucun fichier du corpus n'est modifié ici. Les défauts sont des candidats
de correction ; aucun n'est une qualification.

## Résultat

| Mesure                                                      | Nombre |
| ----------------------------------------------------------- | -----: |
| Articles tirés, sur 3 313                                   |    200 |
| Texte identique à LEGI                                      |    200 |
| Date de début assertée, identique à LEGI                    |    199 |
| Essais exécutés et réussis, relevés dans `rejeu.json`       |    975 |
| **Conforme** : aucun défaut relevé à la lecture             |    166 |
| **Défaut** : le code contredit le texte, contre-cas exécuté |     19 |
| **Abstention** : lecture ou choix à trancher                |     15 |

- La date qui manque est celle de CSS R161-9, assertée sur `date_de_calcul`, comme le premier audit l'avait déjà relevé.
- Onze des dix-neuf défauts viennent du code de la route, qui compte 62 des 200 articles.
- Les 975 essais réussissent, y compris dans les dix-neuf fichiers en défaut : ils confirment la lecture du code, pas celle du texte.
  CT L1251-28 et CCH L222-4 affirmaient même la réponse contraire au texte.
- `audit.csv` donne une ligne par article, avec sa preuve ou le motif de l'abstention.

## Défauts corrigés dans une PR séparée

| Article           | Contre-cas exécuté                                                                                 | Réponse du code                                                        | Réponse du texte                           |
| ----------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------ |
| CSS D761-16       | Agent de D. 761-10 sans assiette de Paris connue : la règle générale est écartée par « Toutefois » | `assiette_des_cotisations = 2 300 €`                                   | aucune assiette, la donnée manque          |
| CR R421-2         | 9° : l'ensemble soumis à autorisation est interdit d'autoroute, même autorisé                      | `acces_interdit = faux`, `contravention_deuxieme_classe = faux`        | accès interdit, contravention de 2e classe |
| CR L233-1-2       | Condamnation en récidive pour les deux délits : le III porte le plafond à dix ans                  | `plafond_interdiction_ans = 3`                                         | 10                                         |
| CR R312-2         | Dépassement à l'essieu seul : le e) fixe des tranches de 0,3 tonne                                 | `infraction_poids = vrai`, `tranche_dépassement_tonnes = 1,0`          | 0,3                                        |
| CR L325-1-2       | 4° bis (L. 237-1) seul : la levée immédiate ne vise que les vérifications de L. 235-2              | `immobilisation_possible = vrai`, `levee_immediate_stupefiants = vrai` | faux                                       |
| CSS L766-10       | Jour de l'échéance compris dans le délai : une opposition est encore possible                      | `état_d_exécution = Exécutoire`, `délibération_exécutoire = vrai`      | EnAttenteDeLExpirationDuDélai              |
| CGI 298 quinquies | Au 1er septembre 2026, le I est abrogé (note LEGI)                                                 | `éligibilité_voie_a_ou_b = Présent contenu VoieA`                      | aucune réponse, version refusée            |
| CCH L222-4        | Paiement inconnu : on ne sait pas si la mise en demeure est restée infructueuse                    | `effet_de_la_résolution = RésolutionPeutProduireEffet`                 | RésolutionInconnue                         |
| CT L1251-28       | Préavis dû quand le salarié justifie d'un CDI (« alors »)                                          | `préavis_dû = AucunPréavis`                                            | PréavisDeJours contenu 4                   |

- Pour D761-16 et 298 quinquies, le programme corrigé s'arrête en erreur : la sortie n'a pas d'état inconnu.
- La fiche de L1251-28 porte la même erreur de lecture ; elle reste à reprendre.

## Défauts non corrigés : il faut une nouvelle fiche

Il manque une entrée ou un état de sortie. Corriger le code seul changerait une réponse fausse en une autre.

| Article      | Contre-cas exécuté                                                                         | Réponse du code                                                                                                         | Réponse du texte                                                   |
| ------------ | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| CR R226-2    | Médecin non agréé, qui n'est pas le médecin traitant                                       | `medecin_habilite_controle = vrai`                                                                                      | faux, et aucune entrée ne permet de le dire                        |
| CT L4111-3   | Établissement du 4° du I de L. 312-1 : visé sans condition d'accueil de jeunes handicapés  | `atelier_soumis_aux_dispositions_de_la_présente_partie = faux`                                                          | vrai                                                               |
| CR R326-6    | Documents en langue étrangère fournis sans traduction                                      | `documents_réguliers = vrai`                                                                                            | faux, et aucune entrée ne permet de le dire                        |
| CR R327-1    | Rapport de L. 327-1 non envoyé : l'envoi ne vise que les rapports de L. 327-2 et L. 327-3  | `rapport_régulier = faux`                                                                                               | vrai, et aucune entrée ne permet de le dire                        |
| CR R313-5    | Remorque de cycle de 0,80 m qui ne masque pas les feux : le VI n'exige alors aucun feu     | `seuil_requis_feux_position_arrière = 2`, `infraction_position_arrière = vrai`, `contravention_troisième_classe = vrai` | aucune infraction                                                  |
| CR R411-7    | Hors agglomération, route nationale et route départementale : arrêté conjoint (1°, e)      | `arrêté_du_préfet = vrai`, `arrêté_du_président_du_conseil_départemental = vrai`                                        | arrêté conjoint du préfet et du président du conseil départemental |
| CR R433-2-1  | Réseaux départementaux définis, aucun arrêté ministériel pris                              | `reseau_national_defini = vrai`                                                                                         | faux, et aucune entrée ne permet de le dire                        |
| CR R321-27   | Mesures adéquates, mais risque exigeant une réaction rapide (« ou lorsque »)               | `mesures_restrictives_possibles = faux`                                                                                 | vrai, et aucune entrée ne permet de le dire                        |
| CCH R822-3   | Réexamen de l'APL le 1er avril 2026, bénéficiaire du RSA réexaminé le 1er mai (R. 823-6-1) | `périodicité_appréciation_mois = 3`                                                                                     | échéance avancée à un mois, et aucune entrée ne permet de le dire  |
| CSS L111-2-2 | Activité en France soumise, par un règlement européen, à la législation d'un autre État    | `affilié_à_un_régime_obligatoire = vrai`                                                                                | pas d'affiliation affirmée, et aucune entrée ne permet de le dire  |

## Abstentions

Le détail est dans `audit.csv`.

- **Choix de lecture ou d'interface à trancher (9)** : CT D5132-41, CR R325-6, CR R244-3, CSS D712-46, CSS D712-23-1, CR R235-7,
  CR L225-3, CT L5134-56, CCH R461-16. Pour D712-23-1, deux lectures donnent deux montants et la fiche n'en signale qu'une.
- **Lecture retenue par un simple `TODO juridique` (6)** : CSS D325-17, CGI 1826, CR R413-8, CR R317-5, CGI 220 E, CSS D712-56.
  `docs/agents/corpus.md` (§7 bis, 1) demande d'exposer l'autre lecture.

## Reprise après relecture

- **CCH R822-3** était classé « conforme » à tort : la relecture a relevé que « tous les trois mois » est réservé par R. 823-6-1.
- Les 37 autres articles classés « conforme » dont le texte porte une réserve ou une exception (« sous réserve », « sauf »,
  « toutefois », « par dérogation »…) ont été relus. CCH R461-16 passe en abstention ; les 36 autres verdicts ne changent pas.
- `audit.csv` comptait les essais écrits, pas les essais exécutés. Il lit maintenant `rejeu.json`, que `rejouer.sh` écrit à partir du
  résultat de clerk. Une empreinte différente, un essai manquant, un échec ou un code de sortie non nul de
  clerk arrête le programme.

## Hors tirage, à traiter avant le 1er janvier 2027

CGI 286 bis, 290 bis, 290 quinquies, 297 E, 297 F et 1693 sont bornés à la date fictive `2222-02-22`. Leur note LEGI les abroge au
1er janvier 2027, sauf exceptions qu'elle cite. Leurs traductions répondront encore après cette date. C'est la forme de 298 quinquies.

## Méthode

- **Population** : les traductions présentes au dernier commit de `main` avant le 27/12/2026, heure de Paris (`845a45bf`), encore
  présentes au commit lu (`8d408ecd`), moins les 100 du premier audit. Le commit lu contient les corrections de la PR #1683.
- **Tirage** : graine « audit-2026-12-28 », les 200 plus petites empreintes. Il est figé dans un premier commit, avant toute lecture.
- **Texte** : base SQLite construite depuis les archives de la DILA, du stock du 08/11/2026 à l'incrément du 26/12/2026.
- **Défaut retenu** : le texte ou sa note LEGI suffit à montrer que la réponse est fausse, et un cas exécuté l'obtient. Le style, les
  entrées inutilisées, les noms de sortie et les zéros hors champ (K3 du premier audit) ne sont pas relevés. Les données impossibles
  que le code accepte (montant ou durée négatifs, fait daté après l'évaluation) n'ont pas été cherchées.

## Rejouer

    bun replications/audit-traductions-2/tirer.ts                          # refait le tirage, le compare au tirage figé
    replications/audit-traductions-2/rejouer.sh <dossier vide>             # 975 essais, relevés dans rejeu.json
    replications/audit-traductions-2/rejouer.sh <dossier vide> contre-cas  # 73 essais des fichiers en défaut et 19 contre-cas
    bun replications/audit-traductions-2/comparer.ts --base <legi.db>      # récrit audit.csv, d'après rejeu.json
    bun test replications/audit-traductions-2

Un contre-cas affirme la réponse actuelle du code. Il réussit au commit lu et échoue après correction : les neuf corrigés ont été
rejoués ainsi.

## Limites

- Un seul agent, de famille `anthropic`, a lu les 200 règles. « Conforme » veut dire « aucun défaut relevé », rien de plus. La lecture
  est une déclaration : aucun relevé ne l'atteste. La relecture a trouvé un défaut manqué ; il peut en rester.
- Les fiches n'ont été ouvertes que pour les cas douteux, et les articles cités par renvoi ne l'ont presque jamais été.
- La base LEGI n'est pas publiée. Le premier audit donne le moyen de la reconstituer depuis les archives.
- Dix-neuf défauts sur 200 est un relevé, pas un taux d'erreur du corpus.
