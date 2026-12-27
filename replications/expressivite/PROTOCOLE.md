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

## Rapprocher

Le programme compare les lettres et les chiffres cités, article par article. Les pourcentages sont dans `politique.json`.

1. **Paire** : mots communs sur mots cités par l'un ou l'autre, à 80 % puis à 50 % au moins. Les plus ressemblants d'abord.
2. **Découpage** : une lecture a fait un effet de ce que l'autre a découpé en plusieurs, dont chacun est contenu à 80 % dans le premier et qui en couvrent ensemble 80 %. Les effets fins sont retenus.
   Le dénominateur ne fait qu'augmenter.
3. **Divergence** : tout le reste. L'effet garde sa place dans le manifeste et ne pourra jamais être complet. Cause `absent` si l'autre lecture ne cite presque pas ces mots, `granularite` sinon.

Une catégorie différente ne rend pas un effet divergent : il compte dans **les deux** catégories, qui doivent chacune passer. Une capacité de calcul n'est retenue que si les deux lectures la
relèvent. Les mots qu'aucune lecture ne cite sont publiés dans `non_cites`. Deux faits de même genre se réunissent aux mêmes conditions qu'une paire ; sinon les deux restent.

## Encoder

Un document par article, au format de `packages/noyau/norme` ; un seul pour les quatre articles du volet fiscal. Ses faits portent l'identifiant, le genre, l'unité et les valeurs du manifeste. Un fait hors
de ce vocabulaire fait refuser le document. Pour chaque effet, l'encodeur donne :

- son statut : `exprime`, `partiel` ou `impossible`, avec les obstacles du format dans les deux derniers cas ;
- le nœud témoin, dont la réponse est comparée, et tous les nœuds qui portent l'effet. Leurs passages, avec ceux des faits et concepts qu'ils consultent, couvrent tous les mots de l'effet ;
- l'état de chaque renvoi du manifeste : représenté, sans effet sur la réponse, ou non résolu ;
- au moins un cas, et des cas aux réponses différentes si le texte en permet. Un cas donne les faits, la réponse que **le texte** impose et ses sources. Il renseigne aussi les faits `proches`.

## Mesurer

Un effet est **complet** si les deux inventaires le confirment, si les deux documents sont lus sans défaut, si les deux encodages l'expriment en entier, si aucun renvoi n'est passé sous silence, et si
chacun des deux documents donne la réponse attendue à **tous** les cas des deux familles, dont deux au moins se distinguent. Sinon :

- `partiel` ou `impossible` : les deux encodages le déclarent. `partiel` aussi si tous les cas passent alors que des mots de l'effet ne sont portés par aucun nœud ;
- `non_concluant` : tout le reste. Désaccord, réponse inconnue, pièce refusée, cas manquant, erreur technique.

| Critère             | Seuil                                                                              |
| ------------------- | ---------------------------------------------------------------------------------- |
| Articles connus     | 80 % des effets complets                                                           |
| Chaque catégorie    | 60 % dans chacune des catégories présentes                                         |
| Cas structurants    | 100 % des effets de R131-44, D634-2-4, R246-1, L512-5 et R182-2                    |
| Volet fiscal        | 80 % des effets complets, compté à part                                            |
| Capacités de calcul | chacune des cinq, par un effet complet dont les deux familles attendent une valeur |

Un seul critère manqué arrête. Aucun volet n'en compense un autre. Une famille absente donne « non concluant ».

## Choix faits ici, à contester avant le gel du manifeste

- **Cas structurants.** Le critère porte sur tous les effets des cinq articles, lecture la plus stricte. ARCHITECTURE-IR peut aussi se lire comme visant les seuls cas qu'elle décrit. Le rapport publie
  les deux ; seule la première décide.
- **Catégories doubles** et **découpage** : deux désaccords de forme que la politique résout au prix d'un critère plus dur. Les autres désaccords restent non complets, même si le format n'y est pour
  rien. Le rapport sépare les causes : un échec dû aux inventaires ne dit rien du format.
- **Vocabulaire commun** : il vient des inventaires. S'il manque un fait, l'effet n'est pas complet, et la cause le montre.

## Limites

- Deux lectures qui se trompent ensemble passent. L'épreuve établit une capacité observée, non la justesse juridique.
- Les empreintes prouvent qu'une pièce n'a pas changé depuis son gel, pas que son auteur n'a rien lu d'autre. Il le déclare.
- Le compte des lettres citées contrôle une présence, pas un sens.
- LEGI n'a pas été réinterrogé : les réserves du lot disent ce qui n'est pas établi.
