# Qualité de l'admission : résultats

Protocole : [PROTOCOLE.md](PROTOCOLE.md), figé le 26/12/2026 à 17:52 UTC. Les deux mesures restent séparées.

## B. Campagne, étape 1 : contrôles mécaniques, rien de corrigé

571 traductions, 1 115 résultats. Relevé du 26/12/2026 ([détail](controles.json)).

| Contrôle                                                        | Concernées |                Signalées |
| --------------------------------------------------------------- | ---------: | -----------------------: |
| Durée reçue sans unité annoncée par la fiche                    |         23 |                       22 |
| Contrainte d'entrée annoncée par la fiche, absente du programme |          4 |                        4 |
| Donnée inconnue qui cache une réponse certaine                  |        500 |                       16 |
| **Au moins un signal**                                          |            |    **40 (87 résultats)** |
| **Aucun signal**                                                |            | **531 (1028 résultats)** |

- « Aucun signal » ne veut pas dire juste : ces contrôles ne comparent pas le programme au texte de loi.
- Un signal sur une durée est un risque : Catala s'arrête s'il compare des jours à des mois. Il n'est pas toujours atteint.
- Une donnée inconnue cachée est une abstention de trop, pas une réponse fausse. Seule compte la réponse entière : si un montant varie,
  « à qualifier » reste juste, même quand l'état global est certain. Onze traductions sont dans ce cas et ne sont pas signalées.
- Trois traductions n'ont pas pu être essayées : Catala engendre un programme Python invalide pour un nom avec apostrophe.

**Correction de l'instrument, après un premier relevé.** Le premier passage signalait 39 traductions pour les données inconnues. La relecture
a montré de fausses alertes : la réponse commune était elle-même « DonnéesManquantes », au pluriel. `scripts/verifier-inconnues.ts` et son
essai ont été corrigés, puis les 39 ont été rejouées : 27 restaient. Une seconde relecture a montré que 11 de ces 27 s'abstenaient à raison,
parce qu'une valeur associée variait. L'outil sépare maintenant les deux cas : 16 restent. Cinq échecs techniques, dus à une machine surchargée, ont aussi été
rejoués.

## B. Étape 2 : relecture, premier relevé

Le 26/12/2026 à 18:10 UTC, 23 traductions ont été relues par la famille OpenAI dans les trains. **Les 23 sont refusées, aucune n'est encore
fusionnée** ([détail](relectures.json)). Ce ne sont pas les 23 premières d'un tirage au hasard : ce sont les plus anciennes, presque toutes sur
les établissements sociaux. Ce taux ne vaut donc pas pour les 571.

Classe donnée ici, après lecture de chaque motif, selon les définitions du protocole. Aucun cas n'a encore été exécuté.

| Motif principal                                                                                          | Traductions |
| -------------------------------------------------------------------------------------------------------- | ----------: |
| Réponse fausse, ou dont le nom affirme plus que le texte (« autorisé » pour une seule condition remplie) |          10 |
| Obligation ou renvoi du texte, classé hors périmètre par la fiche                                        |           6 |
| Donnée impossible acceptée (heures négatives, 33 enfants examinés sur 32)                                |           4 |
| Abstention de trop                                                                                       |           3 |

Presque tous les motifs visent la **fiche** : la traduction applique fidèlement une interface défectueuse. Retraduire à l'identique ne
corrigerait rien. Une donnée impossible n'est pas une réponse fausse au sens du protocole ; elle demande une assertion.

## B. Étape 2 : 150 traductions tirées au hasard dans les 571

Lecture du 26/12/2026 par Claude Opus 5.6, effort faible, face au seul texte de loi ([détail](campagne-lecture-150.json)). Une traduction écrite
par la même famille est exclue : 149 lues.

| Annonce du lecteur                                         | Traductions sur 149 | Intervalle à 95 % pour les 571 |
| ---------------------------------------------------------- | ------------------: | -----------------------------: |
| Au moins un défaut                                         |                 118 |                      72 à 85 % |
| Au moins un défaut autre qu'une donnée impossible acceptée |                  97 |                      57 à 73 % |
| Au moins une réponse que le texte contredit                |                  20 |                       8 à 20 % |

**Ce sont des annonces.** Contrôle à la main de 12 d'entre elles, tirées au hasard hors données impossibles : 8 solides, 4 discutables, aucune
inventée. La part réelle est donc plus basse que ces chiffres. Avec les décisions déjà prises par l'autre relecteur : 27 des 30 traductions
refusées et lues ici ont aussi un défaut annoncé, ainsi que 3 des 6 fusionnées.

**L'origine est la fiche dans 105 cas sur 118.** Corriger la seule traduction ne servirait à rien.

| Motif présent (plusieurs possibles)    | Traductions | Ce que le format canonique doit garantir                                      |
| -------------------------------------- | ----------: | ----------------------------------------------------------------------------- |
| Donnée impossible acceptée             |          62 | domaine de chaque donnée tiré de son type : nombre, date, ordre des dates     |
| Résultat qui affirme plus que le texte |          34 | nom et portée du résultat engendrés depuis la citation, jamais rédigés        |
| Donnée d'entrée mal définie            |          33 | question d'entrée faite des mots du texte, avec tous leurs compléments        |
| Abstention de trop                     |          28 | réponse calculée par le solveur quand toutes les valeurs possibles concordent |
| Réponse fausse                         |          20 | cas réservés et contre-exemples                                               |
| Obligation ou renvoi oublié            |          19 | chaque mot du texte porté par une règle, ou déclaré non formalisé             |

Quatre de ces six familles se règlent par construction, sans relecture par un modèle. La donnée d'entrée mal définie est la plus difficile :
elle touche au sens des mots.

## B. Une cause dans l'outil : les assertions

Cinquante fiches sur 571 demandent d'écrire une assertion dans la traduction, par exemple « la demande ne précède pas l'engagement ».
**Aucune des 571 traductions n'en contient une**, hors la date de version. (Repérage par mots, une ou deux fiches en trop.)

La cause n'est pas le modèle. Le formulaire de traduction n'avait pas de champ pour les assertions avant le 26/12/2026 à 11:58 UTC (#1418) ;
les 571 ont été déposées avant 02:00 UTC. Relire et refuser ces traductions une par une ne pouvait donc rien améliorer. Les traductions
plus anciennes, déjà intégrées, sont passées par le même formulaire.

## B. Étape 3 : corrections

Pas commencées.

## A. Échantillon des traductions intégrées

20 pièges fabriqués le 26/12/2026, chacun compilé et prouvé différent par un essai du fichier d'origine. La clé reste privée jusqu'à la fin
des deux lectures ; son empreinte SHA-256 est `29338d4fb5ee991e1feb9561f0df8f26fcb74db3fb9b0136bff181b404fe8679`.
Première lecture (Anthropic) lancée après l'inscription de cette empreinte. Seconde lecture (OpenAI) à suivre.

**Première lecture terminée le 26/12/2026 (Claude Opus 5.6, effort faible), 6,15 $ au prix public pour 120 programmes.** Elle trouve 19 pièges sur 20.
Dans l'échantillon, elle annonce une réponse fausse pour 14 traductions sur 100, une abstention de trop pour 3, un manque de couverture pour 6.
Dix-neuf situations, dans 12 de ces 14 traductions, ont été rejouées avec Catala (`executer.ts`) : le programme répond chaque fois ce que le
lecteur annonçait. Les deux autres demandent un essai écrit à la main.

**Ce n'est pas encore un taux d'erreur.** L'exécution établit ce que répond le programme, pas ce que le texte exige. La seconde lecture,
puis l'examen de chaque cas, décident. Certains cas annoncés sont discutables, par exemple une heure que l'interface ne reçoit pas.

**Seconde lecture terminée le 26/12/2026 (GPT-6.3 Astra, effort faible).** Elle trouve aussi 19 pièges sur 20. Elle annonce une réponse fausse
pour 26 traductions sur 100. Deux sont écartées : la date donnée précède la version, que l'assertion exigée par AGENTS.md §7 refuse à raison.
Trente-sept situations de 22 traductions ont été rejouées : le programme répond ce que le lecteur annonçait.

| Annonces « réponse fausse » retenues | Code de la route (36) | Autres codes (64) |
| ------------------------------------ | --------------------: | ----------------: |
| Première lecture (Anthropic)         |                    12 |                 2 |
| Seconde lecture (OpenAI)             |                    20 |                 4 |

Douze traductions sont annoncées par les deux. Les annonces de la seconde lecture seule tiennent souvent à une condition du texte qui n'a
aucune entrée : un siège occupé et non seulement présent (R431-5), les limites de poids (R322-2), les appareils déjà installés (L130-9).
Aucun taux n'est encore donné : la troisième lecture et l'examen de chaque cas décident.

**Contrôle sans modèle à étudier.** Catala avertit quand une entrée n'influence aucun résultat. C'est le cas de R325-16 et de R328-4, tous
deux annoncés faux. Reste à compter cet avertissement dans tout le corpus, et à mesurer combien de fois il désigne un vrai défaut.

**Indépendance des lecteurs.** Relevé après cette lecture : un commit Anthropic touche 59 des 100 traductions, un commit OpenAI 40, les deux 36.
Beaucoup sont des retouches de masse, pas la rédaction. Le protocole est strict : la lecture d'une famille ne compte pas pour un fichier
qu'elle a modifié. Une troisième lecture (Google) sera donc faite après l'épreuve du compilateur, qui a besoin de ce quota. Chaque fichier
aura au moins une lecture recevable.

**Hypothèse née des résultats, à ne pas prendre pour une mesure.** Douze des 14 cas annoncés sont dans le code de la route : 12 sur 36, contre
2 sur 64 ailleurs. Ce code compte 1 020 des 3 386 traductions, écrites par lots le 11/12/2026. Un tirage neuf, limité à ce code, doit le
confirmer ou l'infirmer avant toute action.

## C. Fiches sans interface

Tirage de 100 parmi 6 295 fiches, lues le 26/12/2026 à partir du seul texte officiel ([détail](fiches-lecture.json)), 1,39 $.

| Classe donnée au texte                    | Articles |
| ----------------------------------------- | -------: |
| Calcul                                    |        3 |
| Décision : des conditions et un effet     |       38 |
| Obligation, interdiction ou faculté       |       36 |
| Rien : renvoi, habilitation, organisation |       23 |

- **Le classement « rien à calculer » tient.** Des trois calculs annoncés, l'un a déjà une interface écrite en mots, dans l'ancien format. Il
  reste deux oublis possibles sur 100 (intervalle à 95 % : 0,2 à 7 %), dont une durée de mandat.
- **Mais 74 articles sur 100 posent une règle** (64 à 82 %) que l'ancien circuit ne sait pas exprimer. C'est là que le nouveau format peut
  élargir la couverture utile, puisqu'il traite aussi les règles sans calcul.
- 385 fiches décrivent leur interface en mots, sans déclaration ; 343 sont déjà traduites. C'est une famille à traiter d'un bloc.

Limite : une seule lecture, par une seule famille.
