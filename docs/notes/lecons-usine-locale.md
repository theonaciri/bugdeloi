# Leçons partagées de l'usine locale (auto-entretenu)

> Fichier mis en commun entre les agents rédacteurs et relecteurs (`scripts/local-factory.ts`).
> Plafonné à 25 règles concrètes et dédupliquées. Mis à jour automatiquement en fin de lot à partir des
> rejets mécaniques (`check-sheets`, `catala typecheck`), des retries rédacteurs et des remarques de revue.

## Syntaxe Catala

- Dans une `déclaration structure`, chaque champ **doit** commencer par `donnée` (`donnée identifiant contenu entier`, jamais `identifiant contenu entier`).
- Jamais de `:` entre le nom d'un champ et `contenu` (`résultat x contenu entier`, jamais `résultat x: contenu entier`).
- Jamais d'`assertion` dans un bloc `déclaration champ d'application` (elle appartient au corps du champ d'application en N2).
- Identifiants strictement français sans `°`, `§` ni `-` : variables/champs en `minuscule_snake_case`, types/variantes en `MajusculePascalCase` ; vérifier l'orthographe et l'accentuation avant gel de l'interface (`bénéficiaires`, `prescrite`) et ne jamais donner à une variante le même nom que son énumération.
- Mots-clés français uniquement : `donnée`, `entrée`, `résultat`, `optionnel de`, `liste de`, `Présent contenu vrai`/`Présent contenu faux`/`Absent` (jamais `data`/`entrada`/`Some true`).
- Ne jamais détourner `argent` pour modéliser des masses, distances ou quantités physiques (utiliser `décimal` ou `entier` documenté).

## Pièges juridiques et modélisation

- **Préconditions et inconnues d'abord** : tester toutes les préconditions et les états `Inconnu`/`Absent` avant de conclure `Respecté`, `Engagé` ou `Applicable` ; un `sinon` ne doit jamais transformer une donnée inconnue (majoration, coefficient de revalorisation, hauteur) en valeur par défaut (0 € ou 1,00).
- **Ne pas effacer une sortie indépendante ni les cas concordants** : si une date limite ou un plafond est calculable malgré une autre donnée inconnue, la conserver ; quand une appréciation est `Absent` (ou une échéance `ÀQualifier`), évaluer toutes les lectures admises (bornes `min`/`max`) et retourner le résultat ferme dès qu'elles coïncident, en réservant `ÀQualifier` (jamais `DonnéesManquantes`) au seul intervalle divergent.
- **Chronologie et borne inférieure des délais** : vérifier explicitement `fait_déclencheur <= acte <= date_limite` et rejeter ou qualifier tout fait antérieur à la notification/demande ou postérieur à `date_d_évaluation` ; deux dates égales ne prouvent pas l'ordre dans la journée.
- **Délai en cours ≠ conforme et obligation conditionnelle** : un acte `NonFait` pendant que le délai court vaut `EnCours` (avec `date_d_évaluation`), jamais `Conforme` ni `NonConforme` ; une obligation conditionnelle (« s'il considère que les conditions sont remplies ») vaut `SansObjet` quand sa condition est fausse ; distinguer « sans délai » / « immédiat » d'un envoi tardif.
- **Candidat AMBIGUITE obligatoire sur les délais ouverts** : ne jamais écrire « Aucune ambiguïté » (ni se contenter d'un `# TODO juridique`) face à un terme sans durée chiffrée (« immédiatement », « sans délai »), un ajout de mois en fin de mois ou un décompte du jour initial ; exposer un `### Candidat AMBIGUITE` avec un cas daté par lecture et une entrée `appréciation_…` optionnelle.
- **Durées calendaires exactes** : ne jamais convertir `N mois` en `30 × N jours` (ex. 4 mois ≠ 120 jours) ; ancrer toute comparaison de durées sur une date.
- **Fait daté manquant = 3 variantes** : utiliser une énumération (`FaitLe contenu date` / `NonFait` / `DateInconnue`), jamais `optionnel de date`.
- **Faculté, exceptions et restrictions ciblées** : « peut se borner à… » ou « notamment » n'exclut ni la forme complète ni d'autres cas ; une restriction ciblée (« Seuls peuvent être remboursés les X exécutés avec Y ») ne régit que X (les actes hors X sont `HorsChamp`, jamais `Exclue`) ; ne jamais transformer une restriction d'accès en droit d'entrée, ni « prévu » en « effectivement réalisé ».
- **Calculs financiers** : appliquer les taux de barème sur la **fraction au-delà du seuil** (jamais en taux global sauf texte exprès), borner toute soustraction de plafond par `max(0, …)`, plafonner les remboursements au versé, distinguer total à répartir et total effectivement attribué (reliquat isolé), et maintenir chaque part répartie au centime entre ses arrondis inférieur et supérieur sans abaisser un minimum légal.
- **Collèges, quorums et rattachement au bon sujet** : 0 présent ou 0 suffrage ne valide aucune délibération ni attribution de siège ; distinguer majorité des inscrits, des présents et des exprimés ; rattacher chaque condition à la même personne/entité (structure par élément plutôt que booléens globaux séparés).
- **Cohérence globale** : aligner exactement `Nom@v1` en prose, `déclaration champ d'application Nom:` et le préfixe code/lettre (`Css`/`Cgi`/`Cmf`/`Trav` + `L`/`R`/`D`) ; ne jamais déduire un droit actuel d'un renvoi abrogé ou d'une disposition historique.
