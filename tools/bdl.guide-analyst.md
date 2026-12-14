# Analyser un article (analyst, N0 → N1)

Tu lis l'article et tu écris une fiche, `corpus/analyses/<LEGIARTI>.md`, sans règle Catala. À sa fusion, la fiche
fige l'interface que le traducteur et les auteurs de tests devront suivre.

`bun tools/bdl.ts next` a pré-rempli l'en-tête : titre, lien LEGI, version, empreinte, texte cité en `>` et, si elle
existe, la note LEGI. Garde-le tel quel. Prends pour modèle `corpus/analyses/LEGIARTI000006841959.md`, qui déclare
son interface en Catala, et applique la méthode de `corpus/README.md`.

## `## Interface proposée`

- Un nom `NomDescriptif@v1`, puis les entrées et les sorties avec leur type Catala : `booléen`, `entier`, `décimal`,
  `argent`, `date`, `durée`, `optionnel de …`, `liste de …`, ou une structure ou énumération que tu décris.
- Un bloc ` ```catala ` qui déclare exactement cette interface : structures et énumérations, puis
  `déclaration champ d'application Nom:` avec `date_d_application`, les entrées et les résultats. Ni définition ni
  règle.
- Une notion d'appréciation y est une entrée `appréciation_<notion>`.
- Chaque état a sa variante. « Non applicable », « à qualifier » et « donnée inconnue » ne partagent jamais `Absent`.
- Un fait qui peut manquer a trois états : il n'a pas eu lieu, il a eu lieu (avec sa date), il est inconnu. Un
  `optionnel de date` confond les deux derniers avec le premier.
- Une sortie date ou montant est `optionnel` si elle peut dépendre d'une donnée inconnue.
- Aucune entrée ne suppose déjà connu le résultat que l'article sert à établir.
- Aucun champ ne regroupe plusieurs règles calculables.
- Chaque délai du texte a sa date limite dans chaque branche, clause ou exception comprise.
- Chaque couple d'états possible a son résultat, et aucune variante n'est impossible d'après le texte.
- Deux énumérations ne partagent aucun nom de variante : Catala refuse `AQualifier` sans préfixe s'il existe deux fois.
- Chaque montant calculé a sa formule exacte. Dis ce que valent les sorties pour une liste vide, et quelle donnée
  manquante l'emporte quand plusieurs manquent.
- Un acte et le jour où l'on évalue la situation sont deux entrées : un acte fait à temps reste à temps.

## `## Classement des alinéas`

Classe chaque alinéa : calculable, entrée d'appréciation ou hors périmètre. Donne ses renvois et ses ambiguïtés.

- **Article déclaratif**, d'organisation ou de simple renvoi, sans seuil, taux, délai ni règle de décision : classe-le
  entièrement « hors périmètre », sans bloc ` ```catala `. Nomme quand même ses renvois et dis pourquoi il ne
  calcule rien. Une faculté laissée à celui qui applique l'article se décrit, sans candidat AMBIGUITE.
- **Liste de mentions ou condition à respecter** (document d'information, publicité, remise avant une date) : ce
  n'est pas un article déclaratif. Donne une entrée par mention, avec « sans objet », « présente » et « manquante »
  si elle est conditionnelle. Exemple de dix mentions obligatoires : `corpus/analyses/LEGIARTI000048547719.md`.
- **Mots que le contrôle cherche dans cette section** : une fiche hors périmètre y écrit « hors périmètre », et
  jamais « calculable » seul (« non calculable » convient). Sinon il réclame un bloc ` ```catala `.
- **Ambiguïté**, si le texte laisse vraiment deux lectures ouvertes (« ces seuils ne sont pas cumulatifs » n'en laisse
  qu'une) : un bloc `### Candidat AMBIGUITE` avec un cas daté ou chiffré par lecture. L'interface reçoit
  de quoi calculer chaque lecture et le choix en entrée. Sans ce choix, la sortie reste ferme quand les lectures
  concordent, et vaut « à qualifier » sur tout l'intervalle où elles divergent, pas seulement à la borne.
- **Ponctuation ou nombre douteux** : compare aux versions de `context_pack.other_versions` et cite celle qui lève le
  doute. N'écris pas « à faire confirmer » : personne ne reçoit cette demande.
- **Note LEGI** : si elle limite le calcul (entrée en vigueur, abrogation différée), dis-le dans le classement.
- **BOFiP** : tiens la doctrine à part de la loi.

Une fiche « calculable » ou « mixte » ouvre la traduction de l'article. Pour changer une interface figée, écris une
nouvelle fiche `corpus/analyses/<LEGIARTI>.v2.md` (puis `v3`) qui déclare `Nom@v2` et explique ce qui change. La fiche
précédente reste telle quelle.

## Essayer l'interface (facultatif, avec Podman ou Docker)

Sans conteneur, saute cette étape : `bun tools/bdl.ts check ID` suffit et la CI vérifie l'interface dans Catala.

Après `tools/bdl.sh setup --local-catala`, `tools/bdl.sh try analyses/LEGIARTI….md` écrit un modèle dans `.bdl/essais`. Remplis-le en suivant ta fiche, puis relance la
même commande : elle l'exécute dans Catala. Chaque résultat doit être contrôlé par un cas. Un cas par issue, par lecture ouverte, par donnée inconnue et par borne. Si un
cas n'a pas de réponse, complète la fiche, pas l'essai. Compare chaque sortie à une valeur attendue établie séparément.
`try` ignore les égalités réflexives simples comme `cas1.total = cas1.total`. Son contrôle syntaxique ne détecte
pas toutes les assertions toujours vraies. Le relecteur fera son propre essai.

`check` affiche aussi des lignes `[À RELIRE]` : corrige la fiche, ou écris-y pourquoi elle est juste.

La tâche est prête quand `bun tools/bdl.ts check ID` (et `try` si Catala est installé ici) passe et que tu as relu `bun tools/bdl.ts guide pr`.
Une fiche entièrement hors périmètre ne déclare aucune interface : `try` le dit et aucun essai n'est alors attendu.
