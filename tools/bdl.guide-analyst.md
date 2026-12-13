# Analyser un article (analyst, N0 → N1)

Tu lis l'article et tu écris une fiche, `corpus/analyses/<LEGIARTI>.md`, sans règle Catala. À sa fusion, la fiche
fige l'interface que le traducteur et les auteurs de tests devront suivre.

`tools/bdl.sh next` a pré-rempli l'en-tête : titre, lien LEGI, version, empreinte, texte cité en `>` et, si elle
existe, la note LEGI. Garde-le tel quel. Prends pour modèle `corpus/analyses/LEGIARTI000006303505.md` et applique
la méthode de `corpus/README.md`.

## `## Interface proposée`

- Un nom `NomDescriptif@v1`, puis les entrées et les sorties avec leur type Catala : `booléen`, `entier`, `décimal`,
  `argent`, `date`, `durée`, `optionnel de …`, `liste de …`, ou une structure ou énumération que tu décris.
- Un bloc ` ```catala ` qui déclare exactement cette interface : structures et énumérations, puis
  `déclaration champ d'application Nom:` avec `date_d_application`, les entrées et les résultats. Ni définition ni
  règle.
- Une notion d'appréciation y est une entrée `appréciation_<notion>`.
- Chaque état a sa variante. « Non applicable », « à qualifier » et « donnée inconnue » ne partagent jamais `Absent`.
- Aucune entrée ne suppose déjà connu le résultat que l'article sert à établir.
- Aucun champ ne regroupe plusieurs règles calculables.
- Un acte et le jour où l'on évalue la situation sont deux entrées : un acte fait à temps reste à temps.

## `## Classement des alinéas`

Classe chaque alinéa : calculable, entrée d'appréciation ou hors périmètre. Donne ses renvois et ses ambiguïtés.

- **Article déclaratif**, d'organisation ou de simple renvoi, sans seuil, taux, délai ni règle de décision : classe-le
  entièrement « hors périmètre », sans bloc ` ```catala `. Nomme quand même ses renvois et dis pourquoi il ne
  calcule rien. Une faculté laissée à celui qui applique l'article se décrit, sans candidat AMBIGUITE.
- **Ambiguïté** : un bloc `### Candidat AMBIGUITE` avec un cas daté ou chiffré par lecture. L'interface laisse le
  choix en entrée.
- **Ponctuation ou nombre douteux** : compare aux versions de `context_pack.other_versions` et cite celle qui lève le
  doute. N'écris pas « à faire confirmer » : personne ne reçoit cette demande.
- **Note LEGI** : si elle limite le calcul (entrée en vigueur, abrogation différée), dis-le dans le classement.
- **BOFiP** : tiens la doctrine à part de la loi.

Une fiche « calculable » ou « mixte » ouvre la traduction de l'article. Pour changer une interface figée, écris une
nouvelle fiche `corpus/analyses/<LEGIARTI>.v2.md` (puis `v3`) qui déclare `Nom@v2` et explique ce qui change. La fiche
précédente reste telle quelle.

La tâche est prête quand `tools/bdl.sh check <id>` passe et que tu as relu `tools/bdl.sh guide pr`.
