# Propositions : des textes de qualité écrits par des modèles moins forts

État : **proposition**, à décider par le mainteneur. Rien n'est implémenté par ce document. [ARCHITECTURE.md](ARCHITECTURE.md)
puis [ARCHITECTURE-IR.md](ARCHITECTURE-IR.md) prévalent en cas d'écart.

But du mainteneur : qu'un modèle moins fort produise des textes qui passent la relecture directement et sans erreurs.
Aucun dispositif ne garantit « sans erreurs ». Ce qui se construit : des contrôles qui arrêtent les classes d'erreur
connues, et une mesure qui dit quand on peut relire moins.

## Constat

Les 27 et 28 décembre, la relecture a retiré des traductions surtout pour des erreurs répétitives (quantité négative,
fait à venir, inconnue mal traitée, renvoi oublié), voir le [journal](journal/2026-12-28-claude.md). Plusieurs viennent de
la fiche, avant toute ligne de Catala. Demander au modèle de « faire attention » ne suffit pas.

## Propositions, dans l'ordre

### 1. L'IR typé est le format fermé, la fiche en devient une vue

Pas de nouveau format de fiche ni de troisième moteur : l'IR des normes (étape 1) porte les entrées typées, les règles,
les sorties et leurs sources, et la fiche s'engendre depuis lui. Les contrôles refusent :

- deux réponses pour les mêmes faits, ou aucune ;
- une réponse ferme alors qu'une entrée inconnue la change ;
- une quantité hors de son domaine, un fait à venir tenu pour accompli.

Les nombres, dates et listes ne s'énumèrent pas tous : partition symbolique et solveur pour chercher un témoin, et
abstention si le solveur ne sait pas. Une entrée sans effet se justifie (précondition, date de version, provenance) au
lieu d'être refusée d'office. **Condition inchangée :** les seuils d'expressivité de l'étape 1 bis, non mesurés à ce jour.

### 2. En attendant, des sondes sur chaque programme nouveau

À partir de l'interface, engendrer et exécuter : chaque entrée optionnelle absente, chaque nombre à −1, chaque date au
lendemain de l'évaluation, chaque seuil à plus ou moins un, chaque booléen inversé. L'auteur reçoit la liste des réponses
suspectes et doit, pour chacune, corriger ou écrire sa raison. Prolonge la sonde « Inconnues sans effet » (#1459). Des
sondes finies complètent la recherche de l'IR ; elles ne prouvent rien sur l'ensemble des cas.

### 3. Des refus qui restent dans le dépôt

Catala 1.3.2 n'exprime pas un échec attendu. Un lanceur autour de clerk lit des cas « ces faits doivent être refusés » et
les rejoue en CI.

### 4. Le modèle remplit la forme fermée, le compilateur écrit le Catala

Un modèle moins fort choisit des champs typés au lieu d'écrire du code ; le compilateur produit le programme et les
essais de bornes. Même condition que la proposition 1.

### 5. Chaque retour de relecture devient un contrôle

Le relecteur marque chaque remarque d'une classe. Une classe vue trois fois doit recevoir un contrôle mécanique, ou une
raison écrite de ne pas pouvoir l'écrire. La liste des classes vit dans le dépôt.

### 6. Fusion après revue sans intermédiaire

Voir #1714 : verdict authentifié et fusion directe après la CI verte. Le brouillon #1710 ne doit pas être activé, faute
d'identité distincte pour le relecteur. #1715 détaille aussi les points 1 à 4.

## Comment savoir que ça marche

Deux tirages de 30 articles neufs, figés avant l'essai et relus en entier par une autre famille, font un **pilote**. Sans
défaut retenu, ils permettent seulement de continuer en mode ombre : zéro défaut sur 60 observations indépendantes laisse
une borne haute d'environ 4,87 % (95 %, unilatérale), et il en faudrait au moins 149 pour descendre sous 2 %.

Relire moins suit l'ADR : lots figés avant essai, deux évaluations aveugles indépendantes, paliers de 120 puis 240
articles par domaine, seuils de couverture et d'erreur fixés d'avance, incertitude calculée par grappes. Un défaut vérifié
dans une catégorie admise l'arrête jusqu'à correction et nouveau passage.

## Ce que je déconseille

- Des filtres de mots pour deviner un renvoi ou une exception : le compilateur pilote a montré qu'ils se contournent.
- Une note de confiance donnée par le modèle qui écrit.
- Retirer la relecture d'une autre famille avant la mesure ci-dessus.
