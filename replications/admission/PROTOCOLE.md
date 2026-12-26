# Qualité de l'admission : protocole fixé avant les mesures

Écrit le 26/12/2026, avant tout contrôle et toute relecture de ces ensembles. Le commit de ce fichier fait foi.
Aucune production nouvelle pendant ces mesures : le guichet reste fermé.

## Deux mesures séparées

| Ensemble                                | Question                                                    | Contenu                                                                          |
| --------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **A. Échantillon** (`echantillon.json`) | Quelle part des traductions **déjà intégrées** est fausse ? | 100 traductions tirées par empreinte parmi 3 386, au commit noté dans le fichier |
| **B. Campagne** (`campagne.json`)       | Que coûte une règle fiable en vidant la file de relecture ? | les 571 traductions retenues ou en PR au moment du relevé, 1 115 résultats       |

Aucune traduction n'est dans les deux. Leurs chiffres ne se mélangent jamais : A mesure le stock, B mesure un procédé.

## A. Échantillon

- **Relecture.** Deux familles absentes de l'écriture (Anthropic et OpenAI) lisent chacune les 100, séparément. Si l'une a écrit la
  traduction, elle ne compte pas pour ce fichier. Elles reçoivent le texte officiel, la fiche et le programme sans ses tests.
- **Pièges.** 20 traductions modifiées à dessein, issues des 40 suivantes du même tirage, sont mélangées aux 100. Une modification
  change une réponse sur une situation possible. La part des pièges trouvés mesure ce que la relecture sait voir. Ils ne comptent
  jamais dans le taux de défauts.
- **Défaut.** Une situation réalisable où le programme répond autrement que le texte. Chaque défaut annoncé est **exécuté** avec Catala
  avant d'être compté. Une remarque de style ou de couverture n'en est pas un.
- **Trois mesures distinctes.** Justesse : réponses fausses. Abstention : « à qualifier » ou « donnée manquante » alors que le texte et
  les données suffisent. Couverture : passages calculables du texte sans règle.
- **Résultat.** Nombre de traductions fausses sur 100, avec l'intervalle exact à 95 %. Zéro défaut ne prouve pas l'absence d'erreur :
  la borne haute resterait de 3 %, et de plus si les pièges ne sont pas tous trouvés.

## B. Campagne

1. **Contrôles mécaniques** sur les 571, sans rien corriger : unité des durées, contraintes d'entrée annoncées par la fiche, donnée
   inconnue qui cache une réponse certaine. Résultats enregistrés par traduction.
2. **Relecture** par une famille absente de l'écriture, défauts vérifiés dans le texte.
3. **Une seule correction ciblée** par défaut, relue par une autre famille. Si la fiche est en cause, la fiche est réparée. En cas de
   nouvel échec : abstention motivée. Jamais de nouvelle traduction à l'identique.

Pour chaque traduction : contrôles, défauts, correction réussie ou non, abstention et motif, coût au prix public, temps machine et
durée. **Règle fiable** : un résultat déclaré par une traduction qui a passé les contrôles et la relecture indépendante, puis a été
fusionnée avec une CI verte. Ce n'est pas un niveau de preuve.

Indicateurs : règles fiables par heure, coût par règle fiable, part de corrections réussies, part d'abstentions. Le nombre de tâches
terminées n'en est pas un.

## Suite

L'épreuve du compilateur (`../compilateur-pilote/EPREUVE.md`) garde ses seuils. Une réussite ouvre le mode ombre, pas la bascule. La
bascule demande un nouveau lot aveugle : davantage de réponses justes que l'ancien circuit, coût total inférieur, erreurs non
augmentées. Une catégorie où le compilateur semble bon sur 40 articles est une hypothèse, à confirmer sur un autre tirage.

## C. Fiches sans interface (ajouté le 26/12/2026 à 19:15 UTC, avant toute lecture)

**Question.** Les 6 295 fiches sans interface de calcul sont-elles bien classées ? `fiches-sans-interface.json` en tire 100 par empreinte.

Le lecteur reçoit le texte officiel **sans la fiche**, puis classe l'article :

| Classe       | Sens                                                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------------- |
| `calcul`     | le texte fixe lui-même un montant, un taux, un seuil, un délai ou une quantité que l'on peut calculer ou comparer |
| `decision`   | le texte pose des conditions vérifiables et un effet, sans rien chiffrer                                          |
| `obligation` | il impose, interdit ou permet quelque chose sans condition à combiner                                             |
| `rien`       | il ne fait que renvoyer, habiliter, organiser, nommer ou définir                                                  |

Seule la classe `calcul` contredit la fiche dans l'ancien circuit. Les classes `decision` et `obligation` mesurent ce que le nouveau format,
qui traite aussi les règles sans calcul, pourrait reprendre. Chaque `calcul` annoncé est relu à la main.
