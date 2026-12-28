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

### 1. La fiche s'exécute avant d'être traduite

Chaque fiche porte sa table de décision dans un format fermé : entrées typées, règles, sorties, source de chaque règle.
Un programme énumère les combinaisons et les bornes, puis refuse :

- deux réponses pour les mêmes faits ;
- aucune réponse ;
- une réponse ferme alors qu'une entrée inconnue la change ;
- une entrée qui ne change jamais rien.

Coût : un format et un énumérateur. Gain attendu : les défauts de fiche sont vus avant la traduction.

### 2. Des sondes sur chaque programme nouveau

À partir de l'interface, engendrer et exécuter : chaque entrée optionnelle absente, chaque nombre à −1, chaque date au
lendemain de l'évaluation, chaque seuil à plus ou moins un, chaque booléen inversé. L'auteur reçoit la liste des réponses
suspectes et doit, pour chacune, corriger ou écrire sa raison. Prolonge la sonde « Inconnues sans effet » (#1459).

### 3. Des refus qui restent dans le dépôt

Catala 1.3.2 n'exprime pas un échec attendu. Un lanceur autour de clerk lit des cas « ces faits doivent être refusés » et
les rejoue en CI.

### 4. Le modèle remplit une forme fermée, le compilateur écrit le Catala

Avec le format des normes (étape 1, fusionnée), un modèle moins fort choisit des champs typés au lieu d'écrire du code.
Le compilateur produit le programme et les essais de bornes. **Condition inchangée :** les seuils d'expressivité de
l'étape 1 bis, non mesurés à ce jour.

### 5. Chaque retour de relecture devient un contrôle

Le relecteur marque chaque remarque d'une classe. Une classe vue trois fois doit recevoir un contrôle mécanique, ou une
raison écrite de ne pas pouvoir l'écrire. La liste des classes vit dans le dépôt.

### 6. Fusion après revue sans intermédiaire

Voir #1710.

## Comment savoir que ça marche

Avant de laisser un modèle moins fort publier avec moins de relecture :

1. tirer 30 articles neufs, figés avant l'essai ;
2. les faire écrire par ce modèle avec les propositions 1 à 3 en place ;
3. les faire relire en entier par une autre famille, et compter les défauts ;
4. recommencer sur un second tirage.

Tant que les deux tirages ne sont pas sans défaut retenu, la relecture complète reste. Un tirage sans défaut montre ce
que la relecture n'a pas trouvé, pas que les textes sont justes.

## Ce que je déconseille

- Des filtres de mots pour deviner un renvoi ou une exception : le compilateur pilote a montré qu'ils se contournent.
- Une note de confiance donnée par le modèle qui écrit.
- Retirer la relecture d'une autre famille avant la mesure ci-dessus.
