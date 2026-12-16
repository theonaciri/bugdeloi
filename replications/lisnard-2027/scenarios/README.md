# Simulations contrefactuelles : propositions de David Lisnard

**Ces textes n’ont aucune portée juridique.** Ils sont écrits par BugDeLoi pour isoler
des effets reproductibles, pas par le candidat. Aucun scénario ne remplace le droit
du corpus, n’est un simulateur administratif, ni ne constitue un chiffrage du programme.

- [Textes simplifiés](textes-simplifies.md) : annonce, hypothèse et périmètre.
- [Modèles Catala](modeles.catala_fr) : scopes d’entrée `CsgFoyer`, `IfiSuppression` et `SuccessionEnfant`.
- [Cas et sources](fixtures.json) : profils fictifs, pas un échantillon de ménages.
- [Résultats](results.json) : sorties réellement interprétées sous Catala 1.3.2, affichées par la page.

## Rejouer sans base ni accès réseau

Depuis la racine du dépôt, avec Python 3 et Catala 1.3.2 :

```sh
python3 replications/lisnard-2027/scenarios/replay.py
# Alternative : --catala /chemin/vers/catala ou variable CATALA_BIN.
# Régénérer avec --write, puis relire le diff.
```

Le script appelle l’interpréteur CLI en JSON pour les trois scopes publics. Il vérifie chaque
résultat produit avec une implémentation arithmétique distincte en rationnels (pas de Catala
traduit caractère à caractère et pas de flottants dans le calcul). Le jeu vérifie 18 profils
affichés, 129 cas supplémentaires (bornes ±1, taux par tranche, arrondis, variations à graine
fixée) et le rejet de trois entrées invalides. Il ne constitue pas une certification juridique,
une validation N4 ou une preuve universelle.

Le rejeu initial a utilisé le binaire de l’image publique BugDeLoi Catala 1.3.2 amd64,
[digest verrouillé](../../../infra/catala/image.lock.amd64.json)
`sha256:5f3f6572d073596f3f2b4b3b3ac6205f3743a7bf9cf81720c4d46744f7e48328`.
Le script mesure la version et les empreintes des sources locales ; il ne certifie pas
l’identité de toute installation locale annonçant cette version.

## Vérification facultative avec les traductions du corpus

L’option `--corpus` contrôle en plus deux fragments déjà traduits : le salaire ordinaire
est soumis à 9,2 % selon le scope de L. 136-8, et 0,50 € est arrondi à 1 € selon
le scope du CGI 1724. Ce sont deux contrôles d’intégration, non la réutilisation de tout
le calcul de référence. Le rejeu refuse un article qui ne porte plus l’identifiant LEGI ciblé.

Après avoir préparé la bibliothèque standard avec la commande `clerk start` dans un dossier
de travail (ou dans le projet), fournir ce dossier via `--clerk-workdir` :

```sh
python3 replications/lisnard-2027/scenarios/replay.py \
  --corpus corpus --clerk-workdir /chemin/du/dossier-avec-_build
```

## À lire avec la page

- **Référence** : prélèvement reconstruit dans le périmètre décrit, règles 2026.
- **Proposition** : le même prélèvement, si l’on applique uniquement le paramètre annoncé ou
  la suppression isolée. Ce n’est ni un résultat net global ni une prévision budgétaire.
- **Différence** : référence moins proposition ; un nombre positif est une baisse de ce seul prélèvement.
- **Période** : annuel pour CSG et IFI ; par événement et par enfant pour la succession.
  Ne pas additionner ces trois montants.
- **Sources** : annonces politiques et textes légaux sont distincts. Les publications et
  sorties se comparent à la date du 15 décembre 2026.

Les cas familiaux ne sont associés à aucune personne réelle. Le SMIC de janvier, le
plafond de la Sécurité sociale 2026 et les barèmes sont des paramètres officiels.
L’assiette annuelle CSG n’est pas une reconstruction de bulletins de paie : les écarts
d’arrondi et effets fiscaux hors CSG ne sont pas estimés.

## Déplafonnement du quotient familial

Le quatrième scénario ne recopie pas le droit de référence : [quotient.catala_fr](quotient.catala_fr)
importe le `Noyau_ir` du corpus. Il compare ses sorties de cotisation _brute_ avec et sans plafond
pour les couples en imposition commune en métropole ; pas de variation d’impôt net ni de plafonds
spéciaux. Le [fichier de résultats](quotient.json) contient six profils. Le rejeu compare aussi
60 entrées aux bornes du barème avec un oracle par largeurs de tranches.

```sh
python3 replications/lisnard-2027/scenarios/quotient.py
```
