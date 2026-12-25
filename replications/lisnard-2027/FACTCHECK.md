# Dossier de preuve · Exemples de contradictions dans le Livre noir

## Ce qui a été étudié

- Les **huit témoignages** de la section sur les règles qui se contredisent, à la **page 15 du PDF**. Deux témoignages parlent de prises électriques : la règle nationale alléguée et le cas local sont traités séparément.
- **Les vingt exemples des p. 10–12** sont documentés, même lorsque le verdict reste indéterminé. Le barrage de la p. 11 recoupe le témoignage de la p. 15 et n’est pas compté deux fois.
- **Un contrepoint indépendant**, R. 843-6, 4° du CCH, version du 1er janvier 2027. Ce cas ne vient pas du candidat.
- Ce dossier ne vérifie pas les 30 normes recensées ailleurs dans la brochure, ses estimations macroéconomiques, et ses autres témoignages. Il n’établit pas un taux général d’erreurs dans les récits ni dans les textes.

Les formulations en page sont des paraphrases de ce que la brochure **publie**. L’attribution au mouvement ne suffit ni à établir qu’un témoin existe, ni à certifier une déclaration personnelle de David Lisnard.

## Méthode de preuve

1. Relever séparément **affirmation normative**, **fait allégué** et **conséquence attribuée** : ces trois énoncés peuvent avoir des verdicts différents.
2. Pour une possible contradiction, comparer le **même fait et le même objet**, à la même **date** et dans le même **champ d’application** ; identifier précisément qui impose quoi. La même expression ne désigne pas nécessairement le même objet. La distinction « prise de courant / commande manuelle / élément combiné » en est un test.
3. Lire le texte primaire et ses renvois, exceptions, unités et transitions. Une notice administrative prouve ce que l’administration demande dans une campagne donnée ; elle ne vaut pas règlement et ne renseigne pas tous les montants.
4. Chercher un contre-exemple. Un cas artificiel **compatible** suffit à réfuter une impossibilité générale dans le modèle, mais ne résout pas un litige réel. Un modèle exécutable teste une traduction, pas la véracité d’un témoignage.
5. Vérifier l’état du corpus. Un texte présent N0 est consultable, une fiche N1 ne vaut pas traduction et une traduction ne vaut pas validation juridique.
6. Rapporter les pièces qui changeraient le verdict : version d’un texte, parcelle, avis écrit, date de contrôle, décision réelle ou données techniques. Aucune pièce locale de ces témoignages n’a été vérifiée ni demandée.

## Repères dans les données

| Verdict       | Ce qu’il signifie ici                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `refute`      | La généralisation précise n’est pas conforme aux textes cités, ou un contre-exemple réfute l’incompatibilité modélisée. Ne réfute pas tout récit local. |
| `partiel`     | Un sous-énoncé est étayé, mais un autre est faux, imprécis ou indéterminé. Lire le libellé, pas seulement le badge.                                     |
| `tension`     | Deux règles peuvent réduire les options sans être logiquement incompatibles ; nécessité d’un dossier local.                                             |
| `indetermine` | Pièce indispensable manquante. Le doute n’est pas un refus, une autorisation ni la preuve d’un récit inventé.                                           |
| `confirme`    | Constat textuel précisément délimité. Pour le renvoi de 2027, aucun effet sur une allocation réelle n’est établi.                                       |

Les clés `scenario.inputs` décrivent des **cas synthétiques**, explicitement distincts de toute enquête auprès d’un témoin. `scenario.expected` désigne l’assertion ou l’observation attendue dans ce périmètre ; ce champ ne signifie pas que toutes les cartes sont déjà exécutées dans Catala. Ne marquer comme « rejoué » que les cas reliés à un programme testé. Pour changer d’hypothèses ou de millésime, rejouer le calcul et relire les sources applicables.

## Reproduction de la collecte

Date de vérification : **16 décembre 2026**. Le sous-ensemble étudié cite le fichier que [la page programme de Nouvelle Énergie](https://www.unenouvelleenergie.fr/notre-programme/) présente comme Livre noir. Conserver le lien et l’empreinte ; ne pas recopier le document complet dans le dépôt.

```sh
curl -fLsS 'https://www.unenouvelleenergie.fr/api/media/file/Nouvelle_energie_Livre_noir_pages_20_24_inversees.pdf' -o /tmp/bugdeloi-livre-noir.pdf
sha256sum /tmp/bugdeloi-livre-noir.pdf
# a074a50031da9bef4650560bf6d9881ea35864609a896b274586e6ded24b00ca
pdftotext -f 15 -l 15 -layout /tmp/bugdeloi-livre-noir.pdf -
```

Les références Légifrance sont détaillées dans `fact-check.json`, souvent avec l’identifiant de version `LEGIARTI`. Utiliser ChronoLégi pour une date particulière et consigner tout changement. La preuve du renvoi compare les trois articles consolidés **au 1er janvier 2027**, pas un droit en vigueur au 16 décembre 2026. L’ancien article reste pertinent selon les dispositions transitoires.

Le SHA du corpus de référence est `1129ae302132cce4c7f27722a9de821086c939b3` ; les liens GitHub des fiches N1 pointent sur ce SHA. Les niveaux publics relevés le 16 décembre 2026 sont N1 pour R. 4214-3 et R. 4225-5, N0 pour L. 302-5, L. 302-8, D. 4625-22, les quatre articles L. 3141 cités et les trois articles du renvoi. Un nouveau commit de traduction peut faire évoluer ces niveaux sans changer l’état historique du dossier.

## Qualité et limites

- Un contre-exemple de compatibilité n’est pas une attestation technique : aucun revêtement, câblage, ouvrage hydraulique ou projet immobilier réel n’a été certifié ici.
- Les seuils de surface de deux règles d’urbanisme peuvent être comparés, mais ne remplacent pas une étude de dimensionnement.
- SRU et ZAN : quota et trajectoire d’un côté, objectifs et planification de l’autre ; ne pas fusionner l’inventaire SRU avec l’artificialisation de chaque parcelle. DDT et ABF : ne pas confondre compétence et avis réellement rendu.
- Les preuves sont en lecture statique des sources et cas limites. Le fichier de données structure la possibilité de les contredire ou d’ajouter une pièce publique.

## Relecture du 25 décembre 2026

Les 27 témoignages recensés ont été confrontés au PDF de 24 pages dont l’empreinte
SHA-256 correspond à celle du dossier. Chaque fiche indique la portée de la
relecture. Les extraits officiels indexés établissent les clauses citées, sans
attester la réalité des situations rapportées ni une certification juridique.
Les liens directs Légifrance ont parfois été inaccessibles depuis l’environnement
de vérification ; aucune disponibilité permanente des URL n’est garantie.
Trois fiches (facteur solaire, ventilation SPANC, aide à la pompe à chaleur)
restent à compléter : leurs conclusions de travail sont conservées dans les
données mais ne sont pas publiées comme verdicts de l’étude.
Le compte rendu de Lyon publié le 18 décembre annonce 6,2 % de CSG ; l’expérience
à 6,6 % reste attachée à l’annonce du 2 décembre, hors de cette variante.
