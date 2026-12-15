# Leçons partagées de l'usine locale (auto-entretenu)

> Fichier mis en commun entre les agents rédacteurs et relecteurs (`scripts/local-factory.ts`).
> Plafonné à 25 règles concrètes et dédupliquées. Mis à jour automatiquement en fin de lot à partir des
> rejets mécaniques (`check-sheets`, `catala typecheck`), des retries rédacteurs et des remarques de revue.

## Syntaxe Catala
- Dans une `déclaration structure`, chaque champ **doit** commencer par `donnée` (`donnée identifiant contenu entier`, jamais `identifiant contenu entier`).
- Jamais de `:` entre le nom d'un champ et `contenu` (`résultat x contenu entier`, jamais `résultat x: contenu entier`).
- Jamais d'`assertion` dans un bloc `déclaration champ d'application` (elle appartient au corps du champ d'application en N2).
- Identifiants strictement français sans `°`, `§` ni `-` : variables/champs en `minuscule_snake_case`, types/variantes en `MajusculePascalCase`.
- Mots-clés français uniquement : `donnée`, `entrée`, `résultat`, `optionnel de`, `liste de`, `Présent vrai`/`Présent faux`/`Absent` (jamais `data`/`entrada`/`Some true`).

## Pièges juridiques et modélisation
- Tester **d'abord** toutes les préconditions et les états `Inconnu`/`Absent` avant de conclure `Respecté`, `Engagé` ou `Applicable`.
- Tout fait daté qui peut ne pas avoir eu lieu exige une énumération à **3 variantes** (`FaitLe contenu date` / `NonFait` / `DateInconnue`), jamais `optionnel de date`.
- Une faculté (« peut se borner à… », « notamment ») n'exclut jamais la forme complète ni les autres cas légaux.
- Borner toute soustraction de plafond par `max(0, …)` et plafonner tout remboursement au montant effectivement versé.
- Dans une répartition proportionnelle au centime, conserver le montant total et maintenir chaque attribution entre les arrondis inférieur et supérieur de sa quote-part exacte. Préserver les quotes-parts nulles et traiter explicitement les égalités qui empêchent une attribution unique du reliquat.
- Aligner exactement le nom `Nom@v1` de la prose, le `déclaration champ d'application Nom:` et le préfixe de code/lettre de l'article (`Css`/`Cgi`/`Cmf`/`Trav` + `L`/`R`/`D`).
