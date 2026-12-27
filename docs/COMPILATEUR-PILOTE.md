# Pilote du compilateur : cinquante articles, résultats réels

26/12/2026. Voir [l'architecture](COMPILATEUR.md) et [la bascule](COMPILATEUR-BASCULE.md). Données et scripts :
`replications/compilateur-pilote`. Tout vient de vrais appels et du journal ; ce qui manque est dit.

## Épreuve aveugle du 27/12/2026 : fiable sur ce qu'il dit, couverture insuffisante

Quarante articles jamais vus, seuils fixés le 26/12 avant tout résultat ([protocole](../replications/compilateur-pilote/EPREUVE.md)). Un seul
passage de la version 21, de 03:35 à 03:41 UTC. Les lectures ont été figées dans un commit avant le calcul du bilan. Rien n'a été corrigé ni relancé.
Rejeu, sans base ni modèle : `bun packages/compilateur/src/cli.ts verifier replications/compilateur-pilote/lot-epreuve`.

**L'épreuve n'est pas réussie : un critère sur quatre est manqué.** Aucune étape de la [bascule](COMPILATEUR-BASCULE.md) n'est franchie.

| Critère          | Seuil                                                  | Résultat                                     |            |
| ---------------- | ------------------------------------------------------ | -------------------------------------------- | ---------- |
| Fiabilité        | fautes ≤ 2 % des réponses, et ≤ celles des fiches      | 0 sur 54 ; fiches : 0 sur 116                | tenu       |
| Couverture       | au moins la moitié des bonnes réponses des fiches (58) | **54, soit 46,6 %**                          | **manqué** |
| Reproductibilité | lot rejoué sans écart                                  | 40 articles, 54 règles, 0 écart              | tenu       |
| Coût             | coût connu par article inférieur à 0,080 $             | 0,037 $ (Gemini, par abonnement, non compté) | tenu       |

**Justesse, abstention, couverture**, sur les 119 questions où les deux clés indépendantes concordent :

| Catégorie de l'article | Articles | Fiches : justes / fausses / abstentions | Règles admises : justes / fausses / abstentions |
| ---------------------- | -------: | --------------------------------------: | ----------------------------------------------: |
| Renvoi                 |       15 |                              44 / 0 / 0 |                                     20 / 0 / 24 |
| Norme simple           |       12 |                              34 / 0 / 2 |                                     21 / 0 / 15 |
| Condition              |        5 |                              15 / 0 / 0 |                                      2 / 0 / 13 |
| Délai ou seuil         |        5 |                              14 / 0 / 1 |                                      4 / 0 / 11 |
| Exception              |        3 |                               9 / 0 / 0 |                                       7 / 0 / 2 |
| **Total**              |   **40** |                         **116 / 0 / 3** |                                 **54 / 0 / 65** |

Avec les règles « sous réserve », comptées à part : 59 justes, 0 fausse, 60 abstentions.

### Ce que ces chiffres ne disent pas

- **Zéro faute n'est pas une preuve.** Avec 54 réponses, le vrai taux de faute peut encore atteindre 5,4 % (borne à 95 %) ; avec 116, 2,5 %.
- **L'épreuve ne montre pas que le compilateur est plus fiable que les fiches** : elles n'ont fait aucune faute non plus. L'échantillon ne contient que
  des fiches déjà fusionnées, et les questions, fermées et sans ambiguïté, sont plus faciles que la recherche de contre-exemples.
- **Elle juge des fiches, pas des traductions Catala.** Les défauts relevés par ailleurs dans des traductions ne sont pas mesurés ici.
- **Le coût par bonne réponse n'est pas meilleur.** 0,028 $ connus pour le compilateur ; environ 0,028 $ pour les fiches, à 0,080 $ par article.
- 41 questions sur 160 sont écartées, dont 35 des 40 qui demandent ce qu'on ne peut pas conclure. Aucun des deux systèmes n'y contredit la première clé.
- L'auteur et le lecteur sont de la même famille (Anthropic). Le lecteur ne voyait ni le texte ni les réponses.
- **Les 54 règles admises n'ont pas encore été relues face aux textes par une troisième famille.** Le protocole prévoyait un juge automatique
  (Astra, OpenAI). Cette lecture est confiée à la revue de la PR du bilan par OpenAI, à la demande du mainteneur le 27/12, après le décompte. Ce
  relecteur connaît le résultat, au contraire du juge prévu.

### D'où viennent les 65 abstentions

Toutes d'une règle **proposée puis non admise** ; aucune d'une règle admise trop pauvre. Sur 101 règles, 54 sont admises. Seize articles n'en ont aucune.

| Ce qui bloque les 47 autres (premier motif)                                   | Règles | Articles |
| ----------------------------------------------------------------------------- | -----: | -------: |
| Un essai dépend de mots, ou d'une personne, que la règle ne porte pas         |     19 |       11 |
| Un essai révèle une lecture que la règle n'expose pas, ou le texte est ambigu |     14 |        8 |
| Aucun essai indépendant n'éprouve ce point                                    |      6 |        6 |
| Une condition du texte n'est reprise par aucune règle                         |      4 |        2 |
| Renvoi ou note non lus                                                        |      3 |        3 |
| Un essai contredit la règle                                                   |      1 |        1 |

Les contrôles tiennent : les 163 altérations d'une règle admise (borne, négation, condition ou exception perdue, « et » pour « ou ») sont toutes
rejetées par les essais d'origine.

### Suite, dans l'ordre

1. **Personnes, objets et conditions nommés une fois**, dans un vocabulaire commun à la règle et aux essais (19 règles). C'est le graphe sémantique minimal
   de [l'architecture cible](ARCHITECTURE.md). Hypothèse à vérifier sur un
   lot de réglage : une partie de ces blocages oppose deux formulations du même fait, l'autre une condition réellement oubliée.
2. **Lectures ouvertes portées par la règle** : l'essai et la règle doivent parler de la même ambiguïté (14 règles).
3. **Essai complémentaire ciblé** quand un seul point manque (6 règles).
4. Conditions, délais et seuils : les catégories les moins couvertes (6 bonnes réponses sur 30).

Aucun contrôle n'est relâché pour gagner de la couverture. Une version corrigée demande **un nouveau tirage** : ces 40 articles ne serviront plus.

## Verdict du pilote du 26/12/2026

**L'étape 1 de la bascule (mode ombre) est justifiée. La bascule elle-même ne l'est pas encore.**

- Ce qui est tenu : aucune réponse fausse sur les cas étiquetés, rejeu identique, coût par article inférieur, délai en minutes.
- Ce qui ne l'est pas : la couverture. Une règle sur quatre est admise, et 28 % des segments portent une règle admise.
- Le critère fixé d'avance, à qualité au moins égale un coût et un temps nettement plus bas **par règle admise**, ne peut pas être
  tranché : l'ancien circuit n'admet pas des règles mais des articles, et son coût n'a jamais été enregistré.

## Protocole

- **Tirage.** 17 articles de l'audit, dont des erreurs avaient échappé à la CI, et 33 tirés par empreinte parmi les 408 articles
  que l'ancien guichet a menés jusqu'à une PR : calcul 8, délai ou seuil 6, exception 5, anomalie connue 4, sans règle 4,
  condition 3, renvoi 3. En tout 219 segments. La liste est figée dans `sources.json` : le vivier change à chaque fusion, un nouveau
  tirage donnerait d'autres articles.
- **Réglage séparé.** Le code a été réglé sur 28 autres articles. Les 50 ont servi quatre fois (versions 1, 3, 4 et 6) : seuls
  des comptes agrégés et une revue adverse ont guidé le passage d'une version à l'autre, jamais le texte des 50.
- **Modèles.** Auteur Claude Sonnet 5.6 (low), essayeur Gemini Neon (low). L'ancien guichet a été mesuré avec les mêmes, dans une
  base isolée, sur son code inchangé.

## Nouveau système

Après la version 4, une revue adverse par une autre famille (Gemini) a construit des règles **fausses que le système admettait** : une
interdiction décrite comme une obligation, une personne inversée, un calcul ou une limite à l'envers. La version 6 les refuse. Elle
admet moins, et c'est le sens de l'écart entre les deux colonnes.

| Mesure                                        | Version 4                                                          | Version 6                                                          |
| --------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Règles décrites, admises                      | 254, 80 (31 %)                                                     | 257, 67 (26 %)                                                     |
| Non admises                                   | dépendance 57, contestée 33, à éprouver 32, refusée 31, ambiguë 21 | dépendance 63, à éprouver 54, refusée 31, contestée 27, ambiguë 15 |
| Segments lus, avec une règle admise           | 219 sur 219, 69 (32 %)                                             | 219 sur 219, 62 (28 %)                                             |
| Durée pour 50 articles, 8 appels en parallèle | 9,0 min                                                            | 10,0 min                                                           |
| Coût Claude au prix public                    | 3,32 $, 0,042 $ par règle admise                                   | 3,45 $, 0,051 $ par règle admise, 0,069 $ par article              |
| Appels et texte produit par règle admise      | 2,4 appels, 7 262 tokens                                           | 3,0 appels, 9 999 tokens                                           |
| Rejeu du lot, sans base ni modèle             | 0 écart, 26 s                                                      | 0 écart, 28 s ; 27 ms si rien n'a changé (mesuré en version 4)     |

Gemini ne donne pas de prix : le coût total est plus élevé, d'un montant inconnu. En version 6, 39 articles ont été repris une fois et
28 une seconde fois. La version 7 corrige une fausse alerte (un droit et l'obligation qui lui répond) ; rejugées avec elle, les pièces
produites au moment du contrôle n'ont changé d'état pour aucune règle.

## Ancien et nouveau sur les mêmes entrées

**Cas étiquetés.** 48 questions sur les 17 articles de l'audit, réponses fixées avant ce pilote. Un lecteur répond en appliquant
mot à mot soit la fiche telle qu'elle était lors de l'audit, soit les seules règles admises.

|                           | Juste | Faux | Abstention |
| ------------------------- | ----: | ---: | ---------: |
| Ancienne fiche            |    40 |    2 |          6 |
| Règles admises, version 3 |    17 |    0 |         31 |
| Règles admises, version 4 |     5 |    0 |         43 |
| Règles admises, version 6 |     4 |    0 |         44 |

Le nouveau système se tait là où l'ancien se trompe, mais aussi presque partout où l'ancien répond juste. Chaque version est plus
stricte que la précédente, et l'auteur de la version 3 était un autre modèle : l'écart mêle ces deux causes.

**Coût et délai.**

|                                  | Ancien guichet, analyse seule                                                         | Nouveau, chaîne complète               |
| -------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------- |
| Ce qui est produit               | fiche N1, en prose                                                                    | règles compilées, essayées, rejouables |
| Coût Claude par article          | 0,080 $ (2,24 $ pour 28 fiches retenues)                                              | 0,069 $                                |
| Reste à payer                    | traduction, essais, PR, CI, relecture                                                 | rien pour les règles admises           |
| Délai jusqu'au résultat admis    | médiane 3,7 h en production, 86 h au 9e décile, analyse seule, sur 37 de ces articles | 10 min pour les 50                     |
| Dépôts par article en production | 5,4                                                                                   | 4,0 appels                             |

Le délai de production comprend l'attente entre agents ; celui du pilote est mesuré sans file concurrente. Ce n'est donc pas un
rapport de vitesse, seulement un ordre de grandeur.

**Contre-exemples.** 98 altérations des 67 règles admises (version 6) (condition ou exception retirée, borne changée, négation) : toutes
rejetées. C'est attendu, car l'admission l'exige désormais. En version 3, où elle ne l'exigeait pas, 278 sur 305 l'étaient, et
8 exceptions perdues sur 17 seulement : c'est ce résultat qui a créé le critère.

**Fausses alertes.** La version 6 a signalé sept anomalies, sur les articles 1767 du CGI et R553-3-1 du CASF. **Toutes sont fausses** :
elle prenait « une amende fiscale » à deux alinéas différents pour la même grandeur. La version 7 ne compare que des règles qui citent
le même passage, et n'en signale plus aucune sur ces pièces. **Le pilote n'a trouvé aucune anomalie réelle de la loi**, et cette
prudence laisse de côté les contradictions entre alinéas.

**Fidélité des règles admises.** Sur le lot de réglage difficile, un juge d'une troisième famille a contesté 6 règles admises sur
101 ; j'en ai retenu 4. Deux de ces causes sont devenues des contrôles. La même mesure sur la version finale reste à faire, par une
famille qui n'a ni écrit ni éprouvé.

## Ce qui bloque les règles, et la suite

1. **Notes de LEGI non lues** : 42 règles en version 6. Sur 11 658 notes du droit en vigueur, 2 575 sont vides et 2 340 redisent la date d'effet
   déjà connue : depuis la version 5, elles ne bloquent plus. Les 6 743 autres restent à lire.
2. **Renvois vers un autre code**, surtout « du même code » : une quinzaine de règles. Lu depuis la version 5 quand un seul code
   est nommé avant.
3. **Essais manquants** : 54 règles que rien ne contredit. L'essayeur ne chiffre pas toujours une valeur, ou ne nomme pas la
   personne.
4. **Faits exclusifs** et **événement qui n'a pas eu lieu** : absents du contrat, ils créent de fausses anomalies.

## Limites

- Cinquante articles, dont un tiers choisis parce qu'ils étaient difficiles : ces taux ne valent pas pour tout le droit.
- Deux modèles peuvent partager la même erreur de lecture. Aucune erreur vue ne veut pas dire aucune erreur.
- Le lecteur des questions est un modèle ; ses réponses varient de quelques unités d'un passage à l'autre.
