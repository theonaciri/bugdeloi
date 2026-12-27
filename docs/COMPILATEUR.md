# Le compilateur : une règle, une source, un état

Statut : **prototype isolé**. Rien n'est branché sur la production. Résultats du pilote : [COMPILATEUR-PILOTE.md](COMPILATEUR-PILOTE.md).
Audit et bascule : [COMPILATEUR-BASCULE.md](COMPILATEUR-BASCULE.md). Code : `packages/compilateur`.

```
LEGI épinglé ─┬─→ proposer (famille A) ──→ représentation ─→ contrôles ─→ Z3 ─→ Catala engendré ─┐
              └─→ éprouver (famille B) ──→ essais écrits du seul texte ──────────────────────────┴─→ état de chaque règle
                                                                                                        │ admise
                                                                                                        ↓
                                                                                             lot rejouable, sans base ni modèle
```

L'unité de travail est la **règle**, pas l'article. Une règle douteuse ne bloque que ce qui dépend d'elle.

## Contrat minimal de la représentation

Une proposition a trois listes ([contrat.ts](../packages/compilateur/src/contrat.ts)). Tout champ inconnu est refusé.

| Élément   | Contenu                                                                                                                                                        |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `segment` | Passage du découpage officiel et sa lecture : `regle`, `sans_effet`, `ambigu`, `non_formalisable`, avec le motif                                               |
| `fait`    | Donnée fournie par l'appelant : citation exacte, nature (`oui_non`, `montant`, `taux`, `nombre` et son unité, `date`), appréciation ou non                     |
| `regle`   | Genre, effet cité, **acte** (verbe, objet, acteur, bénéficiaire, lieu, moment, manière), destinataire, condition, exceptions, calcul et sa borne, incertitudes |

- **Une citation est la seule façon de désigner quelque chose** : `{s: "A2.1", t: "mots exacts", n: rang}`.
- **Un effet, un acte** (version 22). Le verbe et l'objet sont obligatoires, sauf pour une valeur. « Il peut être créé », sans dire quoi, est un fragment : il
  n'est ni admis, ni compté dans la couverture. « Siéger en l'absence des titulaires et remplacer ceux dont le siège est vacant » fait deux règles. Chaque
  mot plein de l'effet a un seul rôle. Contrôle sans modèle : [`acte.ts`](../packages/compilateur/src/acte.ts). Raison : [l'épreuve](COMPILATEUR-PILOTE.md) et #1667.
- Les **constantes** ne sont jamais écrites par l'agent : il cite « dix-huit mois », le programme lit le nombre.
- Les **renvois** ne sont jamais déclarés par l'agent : le programme les relève et les relie à une version de LEGI.
- Les conditions n'ont que `vrai`, `non`, `et`, `ou`, `cmp` ; les calculs, que `+ - × min max` et le décalage d'une date. Tout ce
  qui demanderait plus est `non_formalisable` : **ce n'est pas un second Catala**, et cette liste ne doit pas grandir sans mesure.

Trois situations restent distinctes : le segment ne pose **pas de règle** (`sans_effet`, contredit par le programme si ses mots en
posent souvent une), le texte est **ambigu** (deux lectures écrites, règle jamais admise), le format **ne sait pas** porter la règle.

## États d'une règle

| État         | Sens                                                                                                                                                                       | Sortie                                 |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `refusee`    | Un contrôle sans modèle échoue                                                                                                                                             | reprise, deux fois au plus             |
| `ambigue`    | Deux lectures du texte changent la réponse                                                                                                                                 | décision d'interprétation, hors chaîne |
| `contestee`  | Un essai indépendant, ou une autre règle, la contredit                                                                                                                     | reprise, puis arbitrage                |
| `reservee`   | Tous les critères sont réunis, mais une note de LEGI ou un article visé n'a pas été lu, ou la réponse ignore un moment, un lieu ou une portée. Jamais comptée comme admise | source lue, ou élément calculé         |
| `a_eprouver` | Rien ne la contredit, mais un de ses éléments n'est mis en jeu par aucun essai indépendant                                                                                 | complément d'essais, deux fois au plus |
| `admise`     | Tous les critères ci-dessous                                                                                                                                               | lot publié                             |
| `perimee`    | Sa source, un renvoi ou un contrôle a changé                                                                                                                               | nouvelle proposition                   |

Le travail passe par une seule file persistante (`proposer`, `eprouver`, `verifier`, `reparer`). La clé d'un travail est l'empreinte
de son entrée : le demander deux fois ne le crée qu'une fois. Trop de vérifications en attente ferment les nouvelles propositions.
Un quota atteint reporte le travail sans lui coûter d'essai.

## Critères d'admission

1. Chaque citation est dans le texte, chaque constante est relue, les types et les unités concordent. « Cinq jours ouvrables » n'est
   pas « cinq jours ».
2. Dans les segments cités, aucun nombre, aucun « si », « sauf », « sous réserve », « après »… n'est laissé sans règle.
   Un effet sans objet, ou qui réunit deux actes, est refusé. Une forme qui ne tranche pas (« accorde réparation ») est un doute, pas un refus.
3. Z3 : la règle peut s'appliquer, peut être écartée, et n'en contredit aucune autre de l'article.
4. Catala et l'évaluateur, écrits séparément, donnent la même réponse sur chaque situation engendrée (seuils, voisins, inconnues).
5. **Une lecture indépendante donne le même verbe, le même objet et le même bénéficiaire**, au même passage du texte, « et » et « ou » compris. Une citation
   introuvable ne confirme rien. Chaque négation, restriction ou quantité de l'effet (« ne », « que », « seul », « sans ») est citée par un rôle et relue à la même place. Un échange ou un second acte dans l'objet n'est pas confirmé.
   Des essais d'une **autre famille**, écrits depuis le seul texte, la voient s'appliquer et, si elle a une condition, être écartée.
   Ils confirment aussi le genre de l'effet (interdire n'est pas obliger), la personne visée et, pour une valeur, le montant obtenu
   et le sens de la limite.
6. **Aucune règle voisine ne passe ces mêmes essais** : une condition ou une exception retirée, une borne décalée, une opération
   échangée ou une date comptée dans l'autre sens doit être rejetée.
7. Aucune incertitude n'est déclarée. Si un renvoi n'est pas résolu ou si une note n'est pas lue, la règle reste **sous réserve**.
8. **Rien de décoratif visible** (version 23). Chaque règle rend compte elle-même de toute sa phrase, et chaque rôle a un **type** :

   | Rôle                          | Type                                                                                                           |
   | ----------------------------- | -------------------------------------------------------------------------------------------------------------- |
   | verbe                         | un seul verbe, ses auxiliaires et sa négation, ou une locution connue (« prend effet »)                        |
   | objet, bénéficiaire, personne | un nom, ses adjectifs, ses compléments en « de » et ses renvois ; aucune autre préposition, relative ou incise |
   | manière                       | la forme de l'acte : « par arrêté », « en public »                                                             |
   | moment, lieu, portée          | jamais comptés, sauf s'ils sont repris par une condition ou une mesure, ou si le lieu est universel            |

   Un rôle que la seconde lecture ne relit pas ne compte pas. Un mot plein ou un nombre qui n'est ni dans un rôle de son type, ni dans une condition ou une mesure de la règle, ni dans l'acte d'une autre règle la laisse **réservée**. Ce que
   le format ne sait pas typer est donc réservé, pas admis. Une valeur séparée (« pendant deux ans ») ne suffit pas : rien ne la relie à l'acte. Une assimilation sans champ
   déclaré en condition est réservée ; au participe (« étant assimilé »), elle est refusée. « Après agrément » peut limiter l'acte ou déclencher le devoir : la règle est réservée.

Un essai mal formé peut encore contredire une règle ou la retenir, **jamais la confirmer** : le jeter effacerait une objection. Le journal compte les essais reçus et
illisibles.

Un essai montré à l'auteur pour une reprise peut encore le contredire ; il ne compte plus comme accord.

## Ce qu'« admise » ne veut pas dire

- « Applicable » dit que l'obligation, le droit ou le statut existe dans ce cas. Cela ne dit **jamais qu'il est respecté** : ni la forme de l'acte (« par arrêté », « en public »), ni
  son accomplissement ne sont vérifiés.
- **Pas une preuve de fidélité à la loi.** Z3 et Catala établissent des propriétés du programme. Le lien avec la loi repose sur deux
  lectures concordantes, qui peuvent partager la même erreur. Le mot « certifié » reste réservé au [noyau](NOYAU.md).
- Pas un niveau N0 à N4. L'accord de deux modèles n'est pas un marqueur (AGENTS.md §4.2).
- Un fait `oui_non` porte le sens des mots cités, renvoi compris. La règle ne dit pas s'il est réuni.
- Une date limite tombant un jour férié, un événement qui n'a pas eu lieu (distinct d'une date inconnue), une liste de personnes, une
  somme sur plusieurs éléments ne sont pas représentés. La fin de mois suit `Date.ajout_arrondi_inférieur`.
- Les contradictions sont cherchées entre règles d'un même article dont l'effet cite le même passage. Entre deux alinéas ou deux articles, rien n'est cherché.
- Une note de LEGI n'est écartée que si elle est vide ou redit la date d'effet déjà connue. Toute autre bloque les règles de l'article.
- Une citation d'essai répétée dans le segment sans rang est ignorée : elle ne prouve ni n'infirme rien.
- Un lot prouve qu'il se rejoue, pas qui l'a écrit : les familles et les essais montrés à l'auteur sont déclarés, non attestés.
- Une anomalie trouvée vaut pour la représentation. C'est un candidat sur la loi, à confronter au texte.

## Invariants

- Le découpage reconstruit tout le texte, sinon l'article est refusé. Un segment sans lecture est un défaut visible.
- Artefacts immuables, adressés par leur contenu ; journal en ajout seul, imposé par la base.
- L'auteur et l'essayeur ne sont jamais de la même famille. L'essayeur ne voit que le texte ou, pour un complément, des mots de la loi :
  ceux de l'effet et ceux à renseigner, sans leur rôle.
- Un changement d'état et sa trace sont une seule transaction.
- Un lot se rejoue à l'identique, octet pour octet. Une règle non admise n'y figure que par les mots de la loi et son motif.
- Ce que Z3 dit impossible est confronté à l'évaluateur sur 1 200 règles tirées au hasard (`logique.hasard.test.ts`). Ce test a
  montré que la version 8 déclarait mortes des règles valables (dates avant 2020, montants au-delà de 10 millions d'euros).
- Un essai qui contredit la règle empêche l'admission, même quand on ne sait pas laquelle des deux lectures est en cause.
  Quand une donnée de l'essai ne se rattache pas, la règle n'attend pas si une façon de la rapprocher redonne la réponse de l'essai.
- Plusieurs règles peuvent répondre au même effet : chacune est jugée sur sa propre valeur et sa propre condition.
- Une vérification installe ses états et se termine dans la même transaction. Si son bail a été repris, ou si une plus récente a fini,
  elle ne change rien.
- Un essai concordant qui repose sur un fait que la règle ignore empêche l'admission. Chaque mot de condition, et chaque cas joint
  par « ou », « et » ou une virgule, doit être repris par une règle.
- Un essai plus précis que la règle ne la confirme pas : chaque mot plein qu'il cite doit être couvert, à sa place dans le texte,
  par une citation de la règle. « Faute grave du tuteur » ne confirme pas « faute grave ». La personne se compare par son nom et ses
  compléments, le genre par égalité, et une négation présente d'un seul côté interdit l'accord.
- Rien ne se perd dans la proposition qui porte l'effet : un mot plein qu'aucune citation ne reprend fait refuser la règle
  (« sont transmises » sans dire quoi). Ce contrôle ne dépend pas des essais.
- L'effet cité s'arrête avant la condition : « doit agir si la crue est grave » est refusé comme effet.
- Un lot se rejoue, il ne prouve pas que tous les essais reçus y figurent : le journal de la base garde la liste complète.
- Une règle sous réserve reste réservée. `replications/compilateur-pilote/tronquer.ts` retire un mot à chaque citation d'une règle
  admise et compte celles qui survivent.
- Dans un lot, l'état et les motifs d'une règle en attente sont annoncés, pas rejoués : seules les règles admises se rejouent.
- Changer le sens d'un contrôle ou du Catala engendré change `VERSION` : tout est alors recalculé.

## Un essai qui change d'acte

L'épreuve du 27/12/2026 a retenu 11 règles parce qu'un essai niait leur objet, leur lieu ou leur moment. Mais une règle qui répond « Applicable » sans demander si le
salarié travaille de nuit a **perdu une condition**. Rien dans la forme ne sépare « au salarié de nuit » de « au comité d'entreprise ».

Un essai ne vaut donc `non_vise` que dans deux cas étroits : il nie un objet ou un bénéficiaire fait **d'un seul nom**, ou un lieu **universel** (« dans chaque
département »). Un lecteur indépendant doit avoir conclu lui-même que l'effet ne s'applique pas. Il ne retient pas la règle et **ne la confirme jamais**. Partout
ailleurs, l'essai garde son poids. Le gros du gain doit venir de la consigne donnée à l'essayeur : ne pas nier ce qui identifie l'acte. Il reste à mesurer.

## Ce que la version 23 ne fait pas encore

- L'assimilation n'a pas de type propre (source, cible, champ). Sans son champ en condition, elle est réservée ou refusée (#1672). Le rôle `beneficiaire` d'un statut désigne sa cible.
- **Une obligation et son délai ne sont pas reliés.** « Conserver pendant deux ans » donne une obligation réservée et une valeur de 24 mois, sans lien exécutable entre les deux.
  C'est la prochaine étape : une échéance rattachée à l'acte, calculée et éprouvée avec lui.
- **Le contrôle s'arrête à la phrase.** « Le maire notifie la décision. Ce délai est de trois jours. » : la seconde phrase ne réserve pas la première.
- **Ces contrôles sont des garde-fous du prototype, pas un invariant de fidélité.** Quatre relectures de #1673 ont chacune trouvé une façon de déplacer un délai ou une condition.
  La correction de fond est une représentation où chaque qualifiant est lié à son concept (#1674). Aucune autre série de règles de langue ne sera ajoutée ici.
- **Le typage est grammatical, pas sémantique.** Il lit des mots, pas une analyse de la phrase. Un adjectif peut restreindre (« le salarié étranger ») : seule la seconde lecture le voit.
  Le prix est une couverture plus faible : l'obligation de L512-5 sur le capital, jugée fidèle, est réservée parce que son objet contient des relatives.
- Ce contrôle a été écrit d'après les cas relevés sur les articles de
  réglage, et rejugé sur eux : **ce rejeu n'est pas une mesure**. Seule une nouvelle épreuve en sera une.

- Aucune altération n'échange encore l'objet ou ne réunit deux actes.
- **La forme ne démontre pas « un effet, un acte ».** Elle écarte les fragments et les doubles visibles. Le reste repose sur la seconde lecture : si les deux
  modèles se trompent de la même façon, la règle passe. Voir la mesure ci-dessous.
- Lieu, moment, manière et acteur ne sont pas relus par l'essayeur. Le moment et le lieu réservent la règle ; la manière et l'acteur restent sans seconde lecture.
- Un lot de version 21 se rejoue avec le code de la version 21, dans un autre dossier, sans toucher au dossier courant qui contient le lot :

```bash
git worktree add ../compilateur-v21 845a45bff469ec829c8c2916368143b4a62b2470 && (cd ../compilateur-v21 && bun install --frozen-lockfile)
bun ../compilateur-v21/packages/compilateur/src/cli.ts verifier "$PWD/replications/compilateur-pilote/lot-epreuve"
```

### Effet des contrôles, à réponses identiques

Mesure du 27/12/2026 sur 14 articles de réglage : les mêmes propositions et les mêmes essais, rejugés avec les contrôles des versions 21 et 22.

| Essayeur | Cas | Règles | Admises en 21 | Admises en 22 | Dans les deux | Perdues | Nouvelles |
| -------- | --: | -----: | ------------: | ------------: | ------------: | ------: | --------: |
| Muse     |  14 |     30 |             5 |             5 |             3 |       2 |         2 |
| DeepSeek |  13 |     27 |             3 |             3 |             2 |       1 |         1 |

- **Les totaux sont égaux, pas les règles.** La version 22 perd L132-12 (dans les deux lots) et l'assimilation du débiteur de R246-1 ; elle gagne R821-3 (dans les deux
  lots) et l'interrogation de la Banque de France de R131-44. Les contrôles changent donc la sélection.
- **Ce que cela permet de dire :** sur ces réponses, le nombre d'admissions ne baisse pas avec les nouveaux contrôles. Les versions 20 et 21 en admettaient 10 à 12 sur les mêmes
  articles, avec un autre essayeur et des propositions écrites au format précédent. Cet écart peut venir de l'essayeur, du format, ou de l'effet des contrôles sur ces anciennes
  réponses. La mesure ne les sépare pas.
- DeepSeek n'a que 13 cas : un article n'a pas été mené au bout.
- Rejeu, qui échoue si le lot, le commit, un fichier du dépôt ou une règle diffère. Le dépôt épingle son code, `bun.lock`, Z3 et l'image Catala. La version de Bun et le
  contenu de `node_modules` viennent de la machine : la version est affichée, rien n'est contrôlé. Podman est requis :

```bash
git worktree add ../compilateur-v22 d4bde84cc6b06f0052e5c7a18fb951b2aa9019a8 && (cd ../compilateur-v22 && bun install --frozen-lockfile)
bun replications/compilateur-pilote/comparer-controles.ts ../compilateur-v22 v22
bun replications/compilateur-pilote/comparer-controles.ts ../compilateur-v21 v21
```

### Même mesure avec Codex pour écrire les essais

Mêmes 14 articles, le 27/12/2026, essais écrits par `gpt-6.3-astra` (`reglage-astra.json`). Un passage par version, chacun avec ses propres propositions et ses propres essais :
**11 règles admises sur 31 en version 22, 11 sur 31 en version 21**. Les règles ne sont pas les mêmes : chaque passage découpe les articles à sa façon.

À réponses identiques (celles du passage 22), les contrôles 21 en admettent 9 et les contrôles 22 en admettent 11 : 7 dans les deux, 2 perdues (l'application au
recouvrement de R246-1, les modalités des articles visés de L132-12), 4 nouvelles (R131-44, R821-3, deux dans D634-2-4).

- **Ce que cela permet de dire :** avec cet essayeur, le nombre d'admissions en version 22 est plus élevé qu'avec Muse (5 sur 30) ou DeepSeek (3 sur 27). Les propositions
  diffèrent aussi d'un passage à l'autre, et il n'y a qu'un passage par essayeur : l'écart n'est pas attribué au seul essayeur.
- **Lecture face au texte** des 22 règles admises (`lecture-reglage.md`), par Dot, de la famille OpenAI comme l'essayeur, donc pas un tiers complet
  ([relecture de #1671](https://github.com/theonaciri/bugdeloi/pull/1671)) :

| Version | Fidèles dans leur périmètre | Douteuses ou incomplètes |    Sens faux ou trop large |
| ------- | --------------------------: | -----------------------: | -------------------------: |
| 22      |                           5 |                        5 | 1 (assimilation de R246-1) |
| 21      |                           4 |                        6 |     1 (agrément de L512-5) |

- **Défaut commun en version 22 :** le moment, la manière et la portée sont cités, mais la réponse n'en tient pas compte. Un versement fait après cinq mois donne la même réponse
  qu'un versement fait après un mois, alors que D634-2-4 fixe trois mois. L'assimilation de R246-1 vaut seulement dans le champ des
  dispositions et du recouvrement expressément énumérés, et la règle ne le demande pas.
- L'auteur du compilateur avait lu les 11 règles de la version 22 avant Dot. Il n'avait relevé qu'un passage coupé dans R131-44, et il n'avait pas vu l'erreur de R246-1. Une
  admission ne vaut donc pas lecture, et la lecture de l'auteur ne suffit pas.
- Ces articles servent à régler le système. Ils ne remplacent pas une épreuve.

```bash
bun replications/compilateur-pilote/comparer-controles.ts ../compilateur-v22 v22 reglage-astra
bun replications/compilateur-pilote/comparer-controles.ts ../compilateur-v21 v21 reglage-astra
bun replications/compilateur-pilote/fiche-lecture.ts > replications/compilateur-pilote/lecture-reglage.md
```

**Avec les contrôles de la version 23**, les mêmes réponses donnent 5 règles admises au lieu de 11 : la règle fausse est refusée, quatre des cinq douteuses et une des cinq fidèles
sont réservées, et une douteuse (L132-12) reste admise. Ces contrôles ont été écrits d'après ces cas : ce n'est pas une mesure.

La version 23 ne sera pas éprouvée avant que ces points soient fermés, sur un nouveau tirage.

## Commandes

```bash
export PILOTE_DATABASE_URL=…                                  # base isolée, jamais celle du site
bun replications/compilateur-pilote/lancer.ts                 # vide la file, reprend où elle s'est arrêtée
bun replications/compilateur-pilote/voir.ts LEGIARTI…         # texte, règles, essais et verdicts d'un article
bun replications/compilateur-pilote/synthese.ts <nom>         # chiffres tirés du journal
bun packages/compilateur/src/cli.ts exporter <dossier>        # lot des règles admises
bun packages/compilateur/src/cli.ts verifier <dossier> [base] # rejoue le lot, ou seulement ce qui diffère de `base`
```
