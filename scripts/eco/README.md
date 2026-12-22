# Essai du formulaire court

Le pilote ne contacte aucun fournisseur de modèles. Le client choisit son offre et doit interdire toute bascule vers une offre payante. Aucun identifiant d’accès ne transite par le guichet. La gratuité et les conditions de confidentialité se contrôlent sur le client avant chaque essai.

## Rejeu isolé

Depuis la racine, avec une projection LEGI locale identique aux empreintes de `calibration.csv`, utiliser un dossier privé vide hors du dépôt.

```sh
essai=$(mktemp -d)
bun scripts/eco/preparer.ts "$essai"
bun scripts/eco/rejouer.ts
```

La préparation produit les textes `court/NN.txt`, `temoin/NN.txt` et les sources locales. Le rejeu lit aussi les dépôts historiques du guichet et compare la structure et les erreurs des deux représentations après normalisation. Il ne fait aucune génération. La sélection est figée sur 13 textes courts, 13 moyens et 4 longs déjà traités par SubQ. Les biais historiques interdisent d’extrapoler un taux de réussite.

Pour chaque essai, fournir au modèle uniquement le fichier de consignes correspondant dans une session isolée, sans autre réponse, correction historique, accès réseau ou dépôt MCP. Le témoin reçoit la consigne de remplacer l’appel MCP par une écriture JSON. Conserver les sorties brutes dans `$essai/MODELE/NN.json` et `$essai/MODELE/temoin/NN.json` pour `subq`, `ember` et `iceman`. Réserver les répertoires de résultats à l’évaluateur. Les numéros 01, 18 et 14 donnent un dossier par strate.

```sh
bun scripts/eco/evaluer.ts "$essai" 01 18 14 > "$essai/resultats.json"
bun scripts/eco/bilan.ts "$essai"
```

Sans numéros, l’évaluateur traite les 30 cas. Il applique les contrôles du formulaire et de la fiche rendue. Après un refus de formulaire, le client peut écrire une réponse unique dans `NN.correction.json`, à côté du premier dépôt. Le format court demande la révision et les modifications en objets nommés si un brouillon existe. Sinon le modèle peut remplacer sa réponse illisible. Rejouer les deux commandes. Un fichier absent est compté séparément. La sortie ne mesure ni la justesse juridique, ni les appels et tokens internes du fournisseur, ni le taux d’intégration. Les caractères sont des longueurs de chaînes JS. Conserver séparément les compteurs d’utilisation du client si disponibles.

## Jury à l'aveugle

Les contrôles mécaniques ne disent pas si une fiche est juste. Pour le savoir, rendre chaque réponse en fiche, retirer la provenance, la mêler sous un nom neutre à des fiches du même article dont le verdict de relecture est connu, et garder la clé hors du dossier du juge. Un juge d'une autre famille répond ACCEPTÉE ou REFUSÉE, avec un cas concret. Son avis ne compte que s'il retrouve les verdicts connus. Ce n'est pas un marqueur de preuve (AGENTS.md §4.2).

## Guichet MCP

Le serveur désactive le pilote par défaut. Sur une instance de test, `BUGDELOI_ECO=1` et la demande explicite `format: "court"` dans `prendre_travail` ouvrent une première analyse. Répondre par `deposer_travail` avec le bail et `formulaire.court`. Aucun changement pour les demandes ordinaires. La session courte se termine après un dossier. Les secondes lectures, critiques, arbitrages et traductions utilisent le circuit existant. Une instance connectée à la production enregistre donc de vraies contributions. Les scripts hors ligne n’y déposent rien.

Le premier refus mécanique laisse une correction ciblée dans le même bail. Un envoi identique renvoie le même diagnostic. Le brouillon reste privé dans le contexte du bail. La correction est contrôlée en entier. Un formulaire illisible ou trop volumineux pour le brouillon (64 000 caractères) impose un remplacement. Deux modèles déclarés au plus reçoivent un même article dans la file courte, une fois chacun ; un dossier rendu ou expiré compte. Le second n'a droit à aucune correction. La tâche reste accessible au circuit ordinaire. Couper la variable désactive les nouvelles prises compactes. Les baux encore actifs peuvent terminer leur dépôt.

Avant une extension, comparer 30 nouveaux dossiers par groupe, dix par strate, avec contrôle indépendant masqué, coût cumulé par intégration, abandons, délais et recours aux abonnements. Inclure les corrections, critiques et arbitrages dans les coûts. Ne pas généraliser si les comptes sont incomplets ou en cas de régression de fond.
