# Analyser un article (analyst, N0 → N1)

Tu lis l'article et tu écris une fiche `corpus/analyses/<LEGIARTI>.md`, **sans règle Catala exécutable**. À sa fusion,
la fiche fige l'interface que le traducteur et les auteurs de tests devront suivre.

> **RÈGLE ABSOLUE** : `bun tools/bdl.ts next` pré-remplit l'en-tête (titre, lien LEGI, version, empreinte SHA-256,
> texte cité en `>` et note LEGI éventuelle). **NE MODIFIE JAMAIS une seule lettre du texte en `>` ni son empreinte** :
> tout changement de ponctuation, d'apostrophe ou de saut de ligne fait rejeter la fiche.

Modèle de référence : `corpus/analyses/LEGIARTI000006841959.md`. Méthode : `corpus/README.md`.

## `## Interface proposée`

Annonce d'abord le nom exact `` `NomDescriptif@v1` `` (avec le bon préfixe de code et la bonne lettre d'article :
`CssL…`, `Cgi…`, `CmfR…`, `TravD…`), puis un bloc ` ```catala ` qui déclare **exactement** cette interface
(même nom `NomDescriptif` sans `@v1`), **sans définition, sans règle et sans `assertion`** :

```catala
déclaration énumération MonCodeFaitDaté:
  -- MonCodeFaitLe contenu date
  -- MonCodeNonFait
  -- MonCodeDateInconnue

déclaration structure MonCodeLigne:
  donnée montant contenu argent

déclaration champ d'application NomDescriptif:
  entrée date_d_application contenu date
  entrée fait_daté contenu MonCodeFaitDaté
  entrée appreciation_notion contenu optionnel de booléen
  résultat issue contenu optionnel de argent
```

### Syntaxe Catala obligatoire (vérifiée hors ligne par `check`)

- Mots-clés **français uniquement** : `déclaration énumération`, `déclaration structure`, `donnée`, `déclaration champ d'application`, `entrée`, `résultat`, `contenu`, `optionnel de`, `liste de`, `Présent contenu vrai`/`Présent contenu faux`/`Absent` (jamais `data`/`input`/`Some true`).
- **Jamais `:`** entre un nom et `contenu` (`entrée x contenu entier`, pas `entrée x: contenu entier`).
- **Jamais d'`assertion`** dans `déclaration champ d'application`.
- **Casse et caractères** : variables/champs en `minuscule_snake_case`, types/variantes en `MajusculePascalCase` ; **uniquement** lettres, chiffres, `_` et `'` (jamais `°`, `§`, `-`).
- **Unicité** : pas deux variables du même nom (`entrée` + `résultat`), pas deux variantes du même nom dans deux énumérations, pas de type récursif, tout type personnalisé utilisé dans `contenu` doit être déclaré dans le bloc.

### Les 8 pièges de fond à vérifier avant `check`

1. **Préconditions et inconnues EN PREMIER** : ne conclus jamais `Respecté`, `Engagé` ou `Applicable` avant d'avoir vérifié toutes les préconditions ; un `sinon` ne transforme jamais une donnée inconnue (majoration, revalorisation, mesure) en valeur par défaut (0 € ou 1,00). Inversement, conserve une date limite calculable même si une autre date manque.
2. **Chronologie, borne basse et délai en cours** : vérifie `fait_déclencheur <= acte <= date_limite` (rejette un acte antérieur à la saisine ou futur par rapport à `date_d_évaluation`). Un acte pas encore fait pendant que le délai court vaut « en cours », jamais `Régulier` ni `AutorisationTacite`. Distingue « sans délai » / « immédiat » d'un envoi tardif.
3. **Durées calendaires exactes et fait daté = 3 variantes** : ne convertis jamais `N mois` en `30 × N jours` (4 mois ≠ 120 jours). Pour tout fait daté qui peut manquer, utilise une énumération à 3 variantes (`FaitLe contenu date` / `NonFait` / `DateInconnue`), jamais `optionnel de date`.
4. **Faculté ≠ obligation exclusive, prévu ≠ réalisé** : « peut se borner à… » ou « notamment » garde la forme complète valide ; une restriction d'accès n'est pas un droit d'entrée ; vérifie la réalisation effective (réunion tenue, direction effective), pas la seule prévision.
5. **Calculs financiers exacts** : barème par tranches sur la _fraction au-delà du seuil_ (pas en taux global), plancher `max(0, …)` sur toute soustraction de plafond, remboursement plafonné au versé, total à répartir distingué du total effectivement attribué (reliquat isolé).
6. **Collèges vides, unités et rattachement au bon sujet** : 0 présent ou 0 suffrage ne valide aucune délibération ; n'utilise pas `argent` pour des masses/distances ; regroupe les attributs d'une même personne/pièce dans une structure plutôt que des booléens séparés.
7. **Cohérence totale prose ↔ bloc `catala`** : même nom que `Nom@v1`, chaque `entrée` utilisée, chaque sortie date/montant pouvant être indéfinie en `optionnel de …`, variantes `HorsChamp` définies en prose, bon préfixe de code (`Css`/`Cgi`/`Cmf`/`Trav` + bonne lettre `L`/`R`/`D`).
8. **Aucune entrée circulaire ni droit déduit d'un renvoi abrogé** : n'exige jamais en entrée le résultat que l'article sert à décider ; une entrée `appréciation_<notion>` par notion non calculable ; ne déduis aucun droit actuel d'un régime historique clos.

## `## Classement des alinéas`

Classe chaque alinéa : calculable, entrée d'appréciation ou hors périmètre. Donne ses renvois et ses ambiguïtés.

- **Article déclaratif**, d'organisation ou de simple renvoi, sans seuil, taux, délai ni règle de décision : classe-le
  entièrement « hors périmètre », sans bloc ` ```catala `. Nomme ses renvois et dis pourquoi il ne calcule rien.
- **Liste de mentions ou condition à respecter** (document, publicité, remise avant une date) : **non déclaratif** — une entrée par mention (« sans objet » / « présente » / « manquante » si conditionnelle). Exemple : `corpus/analyses/LEGIARTI000048547719.md`.
- **Mots-clés du contrôle** : une fiche hors périmètre écrit « hors périmètre » et jamais « calculable » seul (« non calculable » convient).
- **Ambiguïté** réelle : bloc `### Candidat AMBIGUITE` avec un cas daté/chiffré par lecture, choix en entrée, sortie ferme quand les lectures concordent et `ÀQualifier` sur tout l'intervalle où elles divergent.
- **Note LEGI** : si elle limite le calcul (entrée en vigueur, abrogation différée), dis-le dans le classement. Sans note, n'écris pas « note LEGI ».
- **BOFiP** : tiens la doctrine à part de la loi.

Pour modifier une interface déjà fusionnée, crée `corpus/analyses/<LEGIARTI>.v2.md` (`Nom@v2`) en expliquant ce qui change par rapport à la v1.

## Vérifier avant de déposer

Lance `bun tools/bdl.ts check ID` :

- Corrige **tous** les `[N1 ECHEC]`.
- Relis **chaque** `[À RELIRE]` : corrige la fiche, ou écris-y explicitement pourquoi elle est juste.
- Pour un essai Catala local facultatif (si Podman/Docker est installé) : `tools/bdl.sh try analyses/LEGIARTI….md`.

Relis `bun tools/bdl.ts guide pr` avant de déposer.
