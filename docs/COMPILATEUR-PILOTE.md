# Pilote du compilateur : cinquante articles, résultats réels

26/12/2026. Voir [l'architecture](COMPILATEUR.md) et [la bascule](COMPILATEUR-BASCULE.md). Données et scripts :
`replications/compilateur-pilote`. Tout vient de vrais appels et du journal ; ce qui manque est dit.

## Épreuve aveugle du 27/12/2026 : non réussie, et un défaut de représentation

Quarante articles jamais vus, seuils fixés le 26/12 avant tout résultat ([protocole](../replications/compilateur-pilote/EPREUVE.md)). Un seul
passage de la version 21, de 03:35 à 03:41 UTC. Les lectures ont été figées dans un commit avant le calcul du bilan. Rien n'a été corrigé ni relancé.
Rejeu, sans base ni modèle : `bun packages/compilateur/src/cli.ts verifier replications/compilateur-pilote/lot-epreuve`.

**L'épreuve n'est pas réussie : un critère sur quatre est manqué.** Aucune étape de la [bascule](COMPILATEUR-BASCULE.md) n'est franchie.

**Aucune faute observée sur 54 réponses n'est pas « 54 règles fidèles ».** La revue d'OpenAI (#1667) a reproduit les chiffres et démontré que des règles
admises ne permettent pas de décider : effet sans objet, ou deux obligations en une. Voir « Ce que la revue a démontré ». Pas de bascule ni de
reprise de la production avant une représentation atomique et un nouveau tirage (décision du mainteneur du 27/12/2026).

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
- **Comparaison question par question** (revue d'OpenAI) : 52 justes des deux côtés, 64 justes pour la fiche seule, 2 pour le compilateur seul, 1 abstention
  des deux côtés. Avec la première clé seule, sur les 160 questions : 156 contre 64, soit 41,0 %. La conclusion ne change pas.
- « Le texte ne permet pas d'affirmer X » et « X est faux » étaient confondus dans la première clé. C'est la cause de la plupart des questions écartées.

### Ce que la revue a démontré

Le protocole prévoyait un juge automatique. La lecture des 54 règles a été confiée à la revue de la PR par OpenAI, qui connaissait le résultat.

1. **Deux obligations en une réponse.** R182-2 : les suppléants siègent en l'absence des titulaires **et** remplacent ceux dont le siège devient vacant. La règle
   répond « Applicable » dans les deux cas, sans dire laquelle des deux obligations s'applique. Titulaire malade ou siège vacant : même réponse.
2. **Un effet sans objet.** L211-2 : « Il peut être créé », sans dire quoi. D432-7 : « peut décider ». R345-7 : « Le barème tient compte notamment ».

Les essais passaient, parce qu'ils demandaient la même étiquette. **Une suite d'essais verte ne prouve pas la fidélité du modèle.**

**Étendue**, lue ensuite par Anthropic, donc sans indépendance : 13 des 54 effets admis ne disent pas l'acte entier (R131-15 « lui interdit », D432-7, R182-2-4
« ne l'autorisent pas à se substituer » et « ni à annuler », L211-2, L422-8 deux fois, L421-7 « dissous » et « sont prononcés », L615-4-1 « les occupants sont », R345-7 trois
fois). Une règle réunit deux obligations (R182-2). Le lot historique reste tel quel.

### D'où viennent les 65 abstentions

Quarante-cinq viennent d'articles sans aucune règle admise, vingt d'articles où une partie seulement l'est. **Correction :** une première version disait qu'aucune
ne venait d'une règle admise trop pauvre. C'est faux : sur L211-2, D432-7 et L615-4-1, huit questions restent sans réponse alors qu'un fragment de la règle est
admis. Sur 101 règles, 54 sont admises.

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

### Suite : une représentation atomique

Les deux défauts ont la même cause : **l'effet est une phrase libre**. Elle est tantôt trop courte, tantôt double. Elle bloque aussi des règles justes : sur les
18 règles auxquelles un essai réclame des mots « absents », 11 les portent déjà, dans l'effet ou la personne ; 2 les ont dans un fait inutilisé ; 5 en manquent vraiment.
L'hypothèse d'abord écrite ici, deux formulations du même fait, était donc fausse pour l'essentiel.

1. **Un effet, un acte.** Sujet, modalité, acte, objet, bénéficiaire, lieu et moment sont des champs distincts, chacun cité. Deux actes font deux règles, chacune avec ses
   conditions et ses essais croisés.
2. **Un effet incomplet n'est pas exécutable.** Sans acte ou sans objet, c'est un fragment : ni admis, ni compté dans la couverture.
3. **Un changement de champ n'est pas toujours « non visé »** (relevé par OpenAI). « Non visé » seulement si l'exclusion est démontrée ; règle appliquée si le champ inclut le
   cas (L615-4-1 : un locataire est un occupant) ; « à qualifier » si la relation est inconnue. Un test pour chacun des trois.
4. **Altérations nouvelles** : objet retiré, deux actes réunis, champ remplacé. Les essais d'origine doivent les rejeter.
5. Ensuite seulement : ambiguïtés portées par la règle (14 règles), essai ciblé (6), conditions et délais.

Aucun contrôle n'est relâché pour gagner de la couverture. Une version corrigée demande **un nouveau tirage** : ces 40 articles ne serviront plus à mesurer.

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
