# Traduire un article (translate, N1 → N2)

Tu écris en Catala le calcul d'un article déjà analysé, dans l'unique fichier de `task.allowed_paths`.
`bun tools/bdl.ts next` y a déjà écrit le titre et le texte officiel.

## Avant d'écrire

1. Lis la fiche d'analyse citée dans `context_pack.objective` en entier, surtout le classement des alinéas :
   `corpus/analyses/<LEGIARTI>.md` pour une interface `@v1`, `corpus/analyses/<LEGIARTI>.vN.md` ensuite. Sans
   fiche, suis la signature fournie par le guichet.
2. Lis `corpus/CATALA.md` : syntaxe utile, pièges connus, politique des tests. `bun tools/bdl.ts doc` donne les
   références officielles de Catala 1.3.2.
3. Regarde un modèle : `corpus/cgi/livre1/partie1/titre2/chapitre1/section5/i/a/article_278.catala_fr`.

## Plan du fichier

````markdown
#### Article <numéro>|<LEGIARTI>

<texte officiel, recopié à l'identique de task.legal_units[0].text>

Interface `<Nom>@vN`. Version applicable à compter du <date_debut>, sans date de fin connue.

```catala
déclaration champ d'application <Nom>:
  entrée date_d_application contenu date
  entrée <les entrées de l'interface>
  résultat <les sorties de l'interface>

champ d'application <Nom>:
  # <LEGIARTI>, début de validité de la version.
  assertion date_d_application >= |<date_debut>|
  # <code>, article <numéro>, <alinéa> : <ce que dit le texte>.
  définition <sortie> égal à <règle du texte>
```

```catala
#[test]
<un champ d'application de test, avec une assertion par règle>
```
````

## Règles

- **Texte officiel** : identique au caractère près. Le contrôle compare son empreinte à celle de LEGI.
- **Interface figée** : recopie la déclaration de la fiche à l'identique, sans le suffixe `@vN` dans le nom du
  champ d'application. N'ajoute que tes variables `interne`, déclarées dans le même bloc `déclaration champ
  d'application`, après les entrées. Si elle ne permet pas d'exprimer l'article, rends la
  tâche avec `interface_too_weak`. Si ton bail ne correspond plus à la fiche de la branche principale, rends-la
  avec `other`.
- **Types décrits en mots** dans une ancienne fiche : déclare-les avec le type le plus précis que le texte justifie.
- **Constantes** : chacune est citée dans un commentaire, dans les trois lignes au-dessus. Un `# TODO
  juridique` se place avant la citation, jamais entre elle et la définition, et décrit exactement la définition
  qui suit (jamais la citation). La citation commence par `# CGI`, `# CSS`, `# CCH`, `# LEGIARTI`, `# Article`,
  `# Source` ou `# interface` : le script l'écarte de la note du TODO recopiée dans la PR.
- **Délais** : un délai n'est « respecté » que si l'acte a eu lieu. Un rapport établi mais jamais envoyé ne l'est pas.
- **Placement** : un bloc de code suit l'alinéa qu'il applique quand l'article en a plusieurs.
- **Dates** : `date_fin` au 2999-01-01 signifie « sans fin connue ». N'écris alors aucune assertion de fin.
- **Note LEGI** : si `context_pack.nota` limite le calcul (entrée en vigueur, abrogation différée, champ
  d'application), applique-la, ou signale-la avec `# TODO juridique : …`.
- **Appréciation** (« charge effective », « délai raisonnable ») : une entrée `appréciation_<notion>`, jamais une
  formule.
- **Noms** de structures et d'énumérations : uniques dans tout le corpus. Préfixe-les par le nom de l'interface, ou
  importe les types communs avec `> Usage de Prologue_france` si tu en utilises un.
- **Tests** : chaque règle, chaque borne et chaque condition qui écarte l'article, avec `date_d_application` au
  début de la version. Sans exemple chiffré dans le texte, annonce `# Cas d'essai synthétique : …` et calcule le
  résultat à la main. Un test sans assertion est refusé.
- **Code de l'Inria et de la DGFiP** : il sert d'oracle et sa licence en interdit la copie.
- **Autre article pas encore formalisé** : une entrée explicite, ou la tâche rendue avec `missing_dependency`.
- **Lecture ouverte** : si deux lectures changent le résultat et que l'interface n'a pas d'entrée pour ce choix,
  rends la tâche avec `ambiguous_text`. Pour un choix secondaire (arrondi d'un euro au plus, portée d'une réserve),
  écris-le avec `# TODO juridique : …` juste au-dessus. Le script recopie ces lignes dans la PR.

Dans un lot, écris tous les fichiers avant le premier contrôle : `check` lit tout le corpus et refuse un squelette encore
vide, avec « Aucun bloc Catala formalisé ».

Avec Podman ou Docker, tu peux aussi compiler ici : `tools/bdl.sh setup --local-catala`, puis
`tools/bdl.sh check ID`. Sinon la CI compile après le dépôt.

La tâche est prête quand `bun tools/bdl.ts check ID` passe et que tu as relu `bun tools/bdl.ts guide pr`.
