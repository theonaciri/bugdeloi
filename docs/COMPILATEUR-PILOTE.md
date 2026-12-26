# Pilote du compilateur : cinquante articles, résultats réels

26/12/2026. Voir [l'architecture](COMPILATEUR.md) et [la bascule](COMPILATEUR-BASCULE.md). Données et scripts :
`replications/compilateur-pilote`. Tout vient de vrais appels et du journal ; ce qui manque est dit.

## Verdict

**L'étape 1 de la bascule (mode ombre) est justifiée. La bascule elle-même ne l'est pas encore.**

- Ce qui est tenu : aucune réponse fausse sur les cas étiquetés, rejeu identique, coût par article inférieur, délai en minutes.
- Ce qui ne l'est pas : la couverture. Une règle sur trois est admise, un segment sur trois est couvert par une règle admise.
- Le critère fixé d'avance, à qualité au moins égale un coût et un temps nettement plus bas **par règle admise**, ne peut pas être
  tranché : l'ancien circuit n'admet pas des règles mais des articles, et son coût n'a jamais été enregistré.

## Protocole

- **Tirage.** 17 articles de l'audit, dont des erreurs avaient échappé à la CI, et 33 tirés par empreinte parmi les 408 articles
  que l'ancien guichet a menés jusqu'à une PR : calcul 8, délai ou seuil 6, exception 5, anomalie connue 4, sans règle 4,
  condition 3, renvoi 3. En tout 219 segments. La liste est figée dans `sources.json` : le vivier change à chaque fusion, un nouveau
  tirage donnerait d'autres articles.
- **Réglage séparé.** Le code a été réglé sur 28 autres articles. Les 50 ont servi trois fois : deux versions intermédiaires, dont
  seuls des comptes agrégés ont guidé la suite, puis la version finale ci-dessous.
- **Modèles.** Auteur Claude Sonnet 5.6 (low), essayeur Gemini Neon (low). L'ancien guichet a été mesuré avec les mêmes, dans une
  base isolée, sur son code inchangé.

## Nouveau système, version 4

| Mesure                                                        | Valeur                                                                                    |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Règles décrites, admises                                      | 254, 80 (31 %)                                                                            |
| Non admises                                                   | dépendance 57, contestée 33, à éprouver 32, refusée 31, ambiguë 21                        |
| Articles avec au moins une règle admise                       | 22 sur 50                                                                                 |
| Segments lus, avec une règle admise                           | 219 sur 219, 69 (32 %). Aucun segment ne disparaît                                        |
| Durée pour 50 articles, 8 appels en parallèle                 | 9,0 min                                                                                   |
| Coût Claude au prix public                                    | 3,32 $, soit 0,042 $ par règle admise et 0,066 $ par article. Gemini ne donne pas de prix |
| Appels et texte produit par règle admise                      | 2,4 appels, 7 262 tokens                                                                  |
| Reprises                                                      | 39 articles une fois, 29 deux fois                                                        |
| Situations calculées à la fois par Catala et par l'évaluateur | 6 010, aucun écart restant sur les règles admises                                         |
| Rejeu du lot, sans base ni modèle                             | 80 règles, 0 écart, 26 s ; 27 ms si rien n'a changé                                       |

## Ancien et nouveau sur les mêmes entrées

**Cas étiquetés.** 48 questions sur les 17 articles de l'audit, réponses fixées avant ce pilote. Un lecteur répond en appliquant
mot à mot soit la fiche telle qu'elle était lors de l'audit, soit les seules règles admises.

|                           | Juste | Faux | Abstention |
| ------------------------- | ----: | ---: | ---------: |
| Ancienne fiche            |    40 |    2 |          6 |
| Règles admises, version 3 |    17 |    0 |         31 |
| Règles admises, version 4 |     5 |    0 |         43 |

Le nouveau système se tait là où l'ancien se trompe, mais aussi presque partout où l'ancien répond juste. La version 4 est plus
stricte (chaque élément doit être mis en jeu, une note LEGI non lue bloque) et l'auteur n'est pas le même : l'écart entre les deux
versions mêle ces causes.

**Coût et délai.**

|                                  | Ancien guichet, analyse seule                                                         | Nouveau, chaîne complète               |
| -------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------- |
| Ce qui est produit               | fiche N1, en prose                                                                    | règles compilées, essayées, rejouables |
| Coût Claude par article          | 0,080 $ (2,24 $ pour 28 fiches retenues)                                              | 0,066 $                                |
| Reste à payer                    | traduction, essais, PR, CI, relecture                                                 | rien pour les règles admises           |
| Délai jusqu'au résultat admis    | médiane 3,7 h en production, 86 h au 9e décile, analyse seule, sur 37 de ces articles | 9 min pour les 50                      |
| Dépôts par article en production | 5,4                                                                                   | 3,8 appels                             |

Le délai de production comprend l'attente entre agents ; celui du pilote est mesuré sans file concurrente. Ce n'est donc pas un
rapport de vitesse, seulement un ordre de grandeur.

**Contre-exemples.** 121 altérations des 80 règles admises (condition ou exception retirée, borne changée, négation) : toutes
rejetées. C'est attendu, car l'admission l'exige désormais. En version 3, où elle ne l'exigeait pas, 278 sur 305 l'étaient, et
8 exceptions perdues sur 17 seulement : c'est ce résultat qui a créé le critère.

**Fausses alertes.** Les trois anomalies trouvées (un conflit, deux cas vides, sur R553-3-1 du CASF) sont toutes fausses : le solveur
suppose une propriété à la fois bâtie et non bâtie. Il manque un moyen de dire que deux faits s'excluent. **Le pilote n'a trouvé
aucune anomalie réelle de la loi.**

**Fidélité des règles admises.** Sur le lot de réglage difficile, un juge d'une troisième famille a contesté 6 règles admises sur
101 ; j'en ai retenu 4. Deux de ces causes sont devenues des contrôles. La même mesure sur la version finale reste à faire.

## Ce qui bloque les règles, et la suite

1. **Notes de LEGI non lues** : 42 règles. Sur 11 658 notes du droit en vigueur, 2 575 sont vides et 2 340 redisent la date d'effet
   déjà connue : depuis la version 5, elles ne bloquent plus. Les 6 743 autres restent à lire.
2. **Renvois vers un autre code**, surtout « du même code » : une quinzaine de règles. Lu depuis la version 5 quand un seul code
   est nommé avant.
3. **Essais manquants** : 32 règles que rien ne contredit.
4. **Faits exclusifs** et **événement qui n'a pas eu lieu** : absents du contrat, ils créent de fausses anomalies.

## Limites

- Cinquante articles, dont un tiers choisis parce qu'ils étaient difficiles : ces taux ne valent pas pour tout le droit.
- Deux modèles peuvent partager la même erreur de lecture. Aucune erreur vue ne veut pas dire aucune erreur.
- Le lecteur des questions est un modèle ; ses réponses varient de quelques unités d'un passage à l'autre.
