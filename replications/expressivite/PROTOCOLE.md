# Épreuve d'expressivité : protocole

Étape 1 bis d'[ARCHITECTURE-IR.md](../../docs/ARCHITECTURE-IR.md), §5, qui fait foi. Ce fichier dit comment ce dossier l'exécute. Il est écrit avant tout inventaire et tout
encodage. L'épreuve mesure ce que le format de [packages/noyau/norme](../../docs/NORME.md) sait dire. Elle ne mesure ni un modèle, ni la fidélité à la loi, et ne
compte dans aucune épreuve aveugle future : les articles sont connus.

## Pièces

| Fichier                      | Rôle                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- |
| `lot.json`                   | Textes, versions, segments, renvois et réserves, extraits par `extraire.ts` de fichiers déjà versionnés |
| `politique.json`             | Seuils, catégories, cas structurants, capacités de calcul, seuils du rapprochement                      |
| `inventaire.schema.json`     | Forme fermée d'un inventaire                                                                            |
| `encodage.schema.json`       | Forme fermée d'un encodage et de ses cas                                                                |
| `engagements.json`           | Empreintes des pièces figées, inscrites avant tout échange                                              |
| `manifeste.json`             | Union des deux inventaires et vocabulaire commun, écrits par `rapprocher.ts`                            |
| `rapport.json`, `rapport.md` | Mesure, écrite par `mesurer.ts`                                                                         |
| `CONSIGNE-AUTRE-FAMILLE.md`  | Consigne remise à la famille qui fait le second inventaire                                              |

## Déroulé

1. Extraction du lot.
2. Deux inventaires, par deux familles, depuis le seul texte. Le premier est scellé par son empreinte avant que le second commence.
3. Rapprochement. Le manifeste épingle le lot, la politique, les schémas, les programmes et le format. Il ne change plus.
4. Deux encodages, par deux familles, depuis le manifeste et le lot. Chacun est scellé avant tout échange. Ni le format ni un opérateur ne change pendant la mesure.
5. Mesure. Aucun modèle n'intervient.

```bash
bun replications/expressivite/extraire.ts --verifier
bun replications/expressivite/rapprocher.ts controler <inventaire.json>
bun replications/expressivite/rapprocher.ts sceller <inventaire.json>
bun replications/expressivite/rapprocher.ts <inventaire-a.json> <inventaire-b.json>
bun replications/expressivite/mesurer.ts controler <encodage.json>
bun replications/expressivite/mesurer.ts sceller <encodage.json>
bun replications/expressivite/mesurer.ts <encodage-a.json> <encodage-b.json>
```

Une pièce scellée ne se remplace pas. Une nouvelle mesure se fait dans un nouveau dossier, sur le même lot : le dénominateur ne change pas pour faire passer un format.

## Faire un inventaire

On lit le texte des segments, rien d'autre. On n'y met ni ce que l'on sait du droit, ni ce que le format sait dire.

### Ce qui est un effet

Un effet est une norme que l'on peut interroger seule : « s'applique-t-elle ? », « est-elle respectée ? » ou « combien vaut-elle ? », avec une réponse qui peut différer de celle des autres.

1. Le délai, la condition, l'exception ou le champ écrits dans la même phrase que l'acte font partie de son effet, et de ses citations. Dans une phrase à part, ils font un effet à part.
2. Deux actes coordonnés que l'on peut accomplir l'un sans l'autre font deux effets.
3. Une liste introduite par une phrase est un seul effet, avec la phrase et tous ses éléments. Un élément n'est un effet à part que s'il a sa propre valeur, son propre taux ou sa propre condition.
   Un tableau dont chaque ligne donne la valeur d'une même grandeur est un seul effet ; les tranches d'un même barème aussi.
4. Un renvoi à un décret, à un arrêté ou à une autre disposition qui fixe la règle est un effet.
5. Une règle répétée n'est comptée qu'une fois par segment où elle est posée.

### Citations

Elles sont complètes : la phrase qui introduit une liste, l'antécédent d'un pronom et le renvoi nécessaire en font partie, même s'ils sont dans un autre segment. Elles recopient le texte de
`lot.json` au caractère près. `rang` donne l'occurrence si les mots reviennent dans le segment.

### Catégorie

La première ligne qui convient, dans cet ordre.

| Catégorie             | L'effet                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| `calcul`              | fixe une valeur, un taux, un montant, un nombre ou un arrondi, ou la façon de les calculer       |
| `temporalite`         | fixe un délai, une durée, une date d'effet ou un ordre entre deux actes                          |
| `condition_exception` | écarte une règle, y déroge, ou n'ouvre un droit ou un devoir que dans un cas énoncé              |
| `portee_renvoi`       | dit à quoi ou à qui une règle s'applique, définit, assimile, ou laisse la règle à un autre texte |
| `modalite_acte`       | oblige, interdit, permet, ou donne une compétence, sans rien de ce qui précède                   |

Dans le volet fiscal, `capacites` relève les capacités de calcul en jeu : `parts`, `bareme`, `decote`, `plafonnement`, `arrondi`.

### Faits

Chaque article relève aussi les données observables dont ses effets dépendent : un événement, une quantité, un état énuméré ou une appréciation. Ce qu'une règle décide n'est pas un fait.
Ces faits deviennent le **vocabulaire commun** du manifeste. Sans lui, les cas d'une famille ne seraient pas rejouables sur l'encodage de l'autre. Dans le volet fiscal, un fait n'est déclaré qu'une
fois pour les quatre articles.

### Segments sans norme

Un segment est cité par un effet ou justifié dans `sans_norme`, jamais les deux. Un titre, un numéro seul ou « (Abrogé) » n'a pas d'effet ; un titre nécessaire pour comprendre un effet se cite avec lui.
Un segment omis, un identifiant en double ou une citation introuvable font refuser l'inventaire entier.
De même pour un segment nommé par un cas structurant de `politique.json` et dit sans norme : l'épreuve porte sur la norme qu'il pose.

## Rapprocher

Le programme compare les lettres et les chiffres cités, article par article. Les pourcentages sont dans `politique.json`.

1. **Paire** : mots communs sur mots cités par l'un ou l'autre, à 80 % puis à 50 % au moins. Les plus ressemblants d'abord.
2. **Découpage** : une lecture a fait un effet de ce que l'autre a découpé en plusieurs, dont chacun est contenu à 80 % dans le premier et qui en couvrent ensemble 80 %. Les effets fins sont retenus.
   Le dénominateur ne fait qu'augmenter. Les mots que seule la lecture large cite sont le **résidu** : rien ne dit auquel des effets fins ils reviennent, donc chacun les porte, avec leurs renvois.
3. **Divergence** : tout le reste. L'effet garde sa place dans le manifeste et ne pourra jamais être complet. Cause `absent` si l'autre lecture ne cite presque pas ces mots, `granularite` sinon.

Une catégorie différente ne rend pas un effet divergent : il compte dans **les deux** catégories, qui doivent chacune passer. Une capacité de calcul n'est retenue que si les deux lectures la
relèvent. Les mots qu'aucun effet du manifeste ne cite sont publiés dans `non_cites`. Un mot cité par un inventaire et absent du manifeste fait échouer le rapprochement.

Deux faits de même genre se réunissent aux mêmes conditions qu'une paire ; sinon les deux restent. Deux états demandent en plus que leurs valeurs se répondent une à une : un même identifiant doit citer
les mêmes mots, et une valeur nommée autrement ne doit avoir qu'une correspondante possible. Le manifeste garde les valeurs de chaque lecture, avec la valeur commune qui leur correspond.

## Encoder

Un document par article, au format de `packages/noyau/norme` ; un seul pour les quatre articles du volet fiscal. Ses faits portent l'identifiant, le genre, l'unité et les valeurs du manifeste. Un fait hors
de ce vocabulaire fait refuser le document. Pour chaque effet, l'encodeur donne :

- son statut : `exprime`, `partiel` ou `impossible`, avec les obstacles du format dans les deux derniers cas ;
- le nœud témoin, dont la réponse est comparée, et tous les nœuds qui portent l'effet. Leurs passages, avec ceux des faits et concepts qu'ils consultent, couvrent tous les mots de l'effet ;
- l'état de chaque renvoi du manifeste : représenté, sans effet sur la réponse, ou non résolu ;
- `reponse_unique`, si le texte n'admet qu'une réponse déterminée : laquelle, sur quelle sortie, et pourquoi. `null` sinon ;
- au moins un cas, et des cas aux réponses différentes si le texte en permet. Un cas donne les faits, la réponse que **le texte** impose et ses sources. Il renseigne aussi les faits `proches`.

`mesurer.ts controler` montre à l'encodeur, avant le scellé, les cas non tenus, les pièces que ses propres cas n'éprouvent pas, et les capacités et cas structurants qu'ils ne démontrent pas.

## Mesurer

Un effet est **complet** si les deux inventaires le confirment, si les deux documents sont lus sans défaut, si les deux encodages l'expriment en entier, si aucun renvoi n'est passé sous silence, et si
chacun des deux documents donne la réponse attendue à **tous** les cas des deux familles, et si ces cas éprouvent l'effet. Sinon :

- `partiel` ou `impossible` : les deux encodages le déclarent. `partiel` aussi si tous les cas passent alors que des mots de l'effet ne sont portés par aucun nœud ;
- `non_concluant` : tout le reste. Désaccord, réponse inconnue, pièce refusée, cas manquant, erreur technique.

### Ce que des cas doivent éprouver

Des cas qui concordent ne prouvent rien s'ils ne regardent pas ce que l'effet annonce. Deux contrôles, dans `eprouver.ts`.

1. **La catégorie.** Deux réponses déterminées diffèrent sur la sortie qui la concerne. Un effet classé dans deux catégories satisfait les deux.

| Catégorie             | Réponses différentes sur                                                                                        | Réponse unique admise sur           |
| --------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `calcul`              | la valeur, ou toute sortie entre deux cas qui ne diffèrent que par des quantités                                | valeur                              |
| `temporalite`         | l'échéance, la conformité (sauf « non pertinent »), le préalable, ou toute sortie si seules des dates diffèrent | jamais                              |
| `condition_exception` | l'applicabilité ou la valeur                                                                                    | jamais                              |
| `portee_renvoi`       | toute sortie                                                                                                    | applicabilité, conformité ou valeur |
| `modalite_acte`       | la conformité ou le préalable                                                                                   | conformité                          |

2. **Les pièces.** Le programme neutralise une à une les pièces des nœuds de l'effet dont dépend le témoin : délai, durée d'une unité en plus ou en moins, déclencheur, condition, exception, restriction de champ,
   objet, élément d'un « et » ou d'un « ou », terme d'un minimum ou d'un maximum, arrondi, tranche, branche. Un cas au moins doit alors échouer. Sinon l'autre encodage aurait pu l'oublier sans que rien
   ne le montre.

Une réponse unique est une dérogation au premier contrôle. Elle tient si les deux familles déclarent la même, si chacune a un cas qui l'attend, si aucun cas n'en attend une autre, et si aucun des deux
nœuds témoins ne peut répondre autrement.

### Ce qu'une capacité doit démontrer

Une étiquette et une valeur ne suffisent pas. L'effet est complet, les deux inventaires lui reconnaissent la capacité, chaque famille attend une valeur, et dans **chacun** des deux encodages
l'opération figure dans un nœud déclaré pour l'effet, dont le témoin dépend. Les cas la font jouer (`demontrer.ts`).

| Capacité       | Opération cherchée                                                                                            | Ce que les cas montrent                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `bareme`       | `bareme`, deux tranches et deux taux au moins                                                                 | des bases dans deux tranches ; aucun taux unique ne donne les mêmes réponses |
| `arrondi`      | `arrondi`                                                                                                     | une valeur arrondie vers le haut, une vers le bas, une au milieu exact       |
| `plafonnement` | `min` avec un montant du texte, ou `max` avec une valeur moins un montant du texte                            | des cas des deux côtés du plafond. Un plancher à zéro n'est pas un plafond   |
| `decote`       | montant du texte moins une fraction de l'impôt                                                                | une décote partielle, une limitée au montant de l'impôt, une éteinte         |
| `parts`        | nœud en parts calculé depuis les faits bruts, ou division par ce nœud ; un nombre de parts reçu ne compte pas | aucun nombre de parts fixe ne donne les mêmes réponses                       |

Une écriture équivalente mais différente, comme un barème fait de minimums, n'est pas reconnue : la capacité est dite non démontrée, avec cette raison.

### Ce qu'un cas structurant doit démontrer

En plus de tous ses effets complets, chaque segment nommé dans `politique.json` est cité en entier par des effets complets (seuls « et », « ou », « ni » peuvent manquer), n'est dit sans norme par
aucune lecture, et porte ce qu'ARCHITECTURE-IR en dit, dans les deux encodages.

| Segment                 | `exige`           | Ce que les cas montrent                                                                              |
| ----------------------- | ----------------- | ---------------------------------------------------------------------------------------------------- |
| R131-44 A1              | `ordre`           | un préalable respecté, puis violé, selon les seules dates                                            |
| R131-44 A2, D634-2-4 A1 | `terme`           | une obligation à durée respectée, puis violée, selon les seules dates                                |
| R246-1 A2               | `champ`           | une assimilation applicable, puis hors de son champ, selon la seule disposition en jeu               |
| L512-5 A4.2             | `prealable_seul`  | l'agrément donné sans modification n'est pas un manquement ; la modification sans agrément en est un |
| R182-2 A2               | `actes_distincts` | deux effets sur deux actes, chacun applicable dans un cas où l'autre ne l'est pas                    |

L'interprète reçoit aussi un extrait de LEGI, `packages/noyau/norme/contexte.json`, épinglé avec les programmes. Il donne le jour du dernier contrôle et la place des articles. Un cas posé après ce jour
est refusé. Une réponse inconnue porte la cause `disposition_non_situee` seulement si compléter
ce que l'extrait ignore de la disposition en jeu donnerait la réponse attendue. Sinon elle reste `reponse_inconnue`. Dans les deux cas l'effet n'est pas complet et compte dans le total.

### Seuils

| Critère             | Seuil                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------- |
| Articles connus     | 80 % des effets complets                                                               |
| Chaque catégorie    | 60 % dans chacune des catégories présentes                                             |
| Cas structurants    | 100 % des effets de R131-44, D634-2-4, R246-1, L512-5 et R182-2, cas décrits démontrés |
| Volet fiscal        | 80 % des effets complets, compté à part                                                |
| Capacités de calcul | chacune des cinq, démontrée par un effet complet au moins                              |

Un seul critère manqué arrête. Aucun volet n'en compense un autre. Une famille absente donne « non concluant ».

## Choix faits ici, à contester avant le gel du manifeste

- **Cas structurants.** Le critère porte sur tous les effets des cinq articles, lecture la plus stricte. ARCHITECTURE-IR peut aussi se lire comme visant les seuls cas qu'elle décrit. Les deux
  lectures décident : tous les effets complets, et les cas décrits démontrés.
- **Catégories doubles** et **découpage** : deux désaccords de forme que la politique résout au prix d'un critère plus dur. Les autres désaccords restent non complets, même si le format n'y est pour
  rien. Le rapport sépare les causes : un échec dû aux inventaires ne dit rien du format.
- **Vocabulaire commun** : il vient des inventaires. S'il manque un fait, l'effet n'est pas complet, et la cause le montre.

- **Pièces éprouvées** : plus strict que « un cas discriminant ». Un effet peut échouer faute de cas, et la cause le dit. Les seuils ne changent pas.
- **Démonstrations** : `demontrer.ts` écrit ce qu'est un barème, une décote ou un terme montré. ARCHITECTURE-IR demande de « démontrer » sans dire comment ; cette précision est la nôtre.

## Limites

- Un nœud déclaré pour un effet mais dont le témoin ne dépend pas n'est contrôlé que par ses citations. Une borne stricte prise pour une borne large ne se voit que si un cas tombe dessus.
- L'extrait de LEGI ne situe aujourd'hui que les articles des exemples du noyau. Il faut l'étendre à ceux que le lot vise avant le gel, sinon leurs effets resteront sans réponse.
- Deux lectures qui se trompent ensemble passent. L'épreuve établit une capacité observée, non la justesse juridique.
- Les empreintes prouvent qu'une pièce n'a pas changé depuis son gel, pas que son auteur n'a rien lu d'autre. Il le déclare.
- Le compte des lettres citées contrôle une présence, pas un sens.
- LEGI n'a pas été réinterrogé : les réserves du lot disent ce qui n'est pas établi.
