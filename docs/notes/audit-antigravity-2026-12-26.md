# Audit ciblé du retour Antigravity du 25/12/2026

Relevé au 26 décembre 2026 UTC, sur `main` épinglé à
[`ac645a222c5c99686d77dc2b70d9d299e90ffb95`](https://github.com/theonaciri/bugdeloi/tree/ac645a222c5c99686d77dc2b70d9d299e90ffb95).
Neuf identifiants légaux distincts confrontés au texte de la version LEGI, aux fiches et aux fichiers Catala
publiés ; contrôle du niveau exposé sur la fiche article publique et des PR correspondantes. Ce relevé ne
donne pas accès au contenu des formulaires non publiés et ne garantit pas leur exactitude.

| Article                                                                               | Version et empreinte LEGI (préfixe) | État publié au relevé                                                                                                                                     | Conclusion sur le signalement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CSS D441-3](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006737001)    | 1985-12-21 · `099da113`             | N1, v1 seule                                                                                                                                              | Le délai légal est de 48 heures hors dimanches et jours fériés. Aucun programme N2 ni constante de sept jours sur main. Une telle borne de recherche ne vient pas de cet article. La v1 manque la qualification préalable de l'usage légal du registre et confond en partie jours civils et heures ; la [v2 proposée dans #1232](https://github.com/theonaciri/bugdeloi/pull/1232) a été écartée. Nouvelle fiche v2 en correction : champ, durée nette reçue et contrôles d'entrée, obligations non chiffrées. |
| [CSS R221-3](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006748668)    | 2004-10-13 · `6e4e8971`             | N0, [certificat du noyau distinct](https://github.com/theonaciri/bugdeloi/tree/ac645a222c5c99686d77dc2b70d9d299e90ffb95/certificats/LEGIARTI000006748668) | Le texte fixe les trois tours et le départage selon l'âge, pas une durée de cinq ans. La [fiche #1204](https://github.com/theonaciri/bugdeloi/pull/1204) a été fermée sans fusion après un contre-exemple de double élection. Le programme du noyau n'a pas de borne juridique de cinq ans ; ne pas le confondre avec une traduction du guichet. Signalement du nouveau dépôt non observable.                                                                                                                  |
| [CASF R314-107](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006906941) | 2004-10-26 · `af22ed20`             | N1, traduction non publiée                                                                                                                                | Douzième de la dotation, versement au 20 ou dernier jour ouvré précédent. La fiche publique est v1 ; aucun programme sur main. Une tâche de traduction est signalée comme complétée le 26/12 à 00:52:56 UTC. Le remplacement allégué du programme n'est pas observable.                                                                                                                                                                                                                                        |
| [CT R4723-3](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000018527505)    | 2008-05-01 · `a4daaf76`             | N1, traduction non publiée                                                                                                                                | Délai de 21 jours, prolongeable d'une nouvelle période de 21 jours selon les nécessités de l'instruction ; information par LRAR. La fiche v1 est publique, aucun code N2. Tâche translate complétée le 26/12 à 01:23:34 UTC : modification alléguée par le testeur non observable.                                                                                                                                                                                                                             |
| [CT R4534-80](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000018529147)   | 2008-05-01 · `23b8e03d`             | N1, traduction non publiée                                                                                                                                | **Défaut de v1 confirmé.** Elle classe les trois interdictions et les trois qualités matérielles hors périmètre. Une plate-forme à supports espacés de 1,5 m mais superposés a un espacement conforme et viole la dernière phrase. Nouvelle v2 : deux sorties séparées, six prescriptions et deux types de plancher, inconnus distincts. Tâche translate complétée à 01:21:24 UTC ; sa traduction éventuelle doit utiliser la fiche corrigée après fusion.                                                     |
| [CSS R376-1](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006749502)    | 1985-12-21 · `160297a4`             | N1, v1 publique                                                                                                                                           | La fiche v1 comporte neuf règles et treize exemples. Aucune v2 dans main, aucune traduction N2 ; la [PR #1247](https://github.com/theonaciri/bugdeloi/pull/1247) a mentionné R376-1 mais son diff fusionné ne contient que L512-5. Impossible de confirmer une suppression dans un dépôt v2 non publié.                                                                                                                                                                                                        |
| [CT L1271-10](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006901398)   | 2008-05-01 · `51420e93`             | N0, pas de fiche                                                                                                                                          | La source porte sur l'émission et le remboursement du CESU titre spécial de paiement par les organismes ou établissements habilités (renvois L1271-9 et L1271-1). Tâche analyse complétée à 00:47:56 UTC ; texte du dépôt non public, donc impossible de confirmer qu'il cite le mauvais article. Le comparer à l'empreinte et à la version avant l'intégration.                                                                                                                                               |
| [CMF R214-47](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000027798472)   | 2013-07-31 · `7a188c7b`             | N1, v1 seule                                                                                                                                              | **Défaut de v1 confirmé.** Taux réglementaire littéral de 60 %, mais la fiche attribue sans condition ce taux à L214-30. La [v2 de #1196](https://github.com/theonaciri/bugdeloi/pull/1196) a été retirée avant fusion : exemples arithmétiques faux, dénominateur nul/négatif, éligibilité absente, écart de textes. Nouvelle v2 avec champ temporel qualifié et résultats distincts.                                                                                                                         |
| [CMF L214-30](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000051215786)   | 2025-02-16 · `c8b153b6`             | N0                                                                                                                                                        | Au I, quota légal de 70 %. L'article 18 de la LFR 2013 fixe le changement de taux et le droit transitoire ; voir ci-dessous. Pas de correction silencieuse du taux réglementaire.                                                                                                                                                                                                                                                                                                                              |

La page article publique expose les dates de début et de complétion de la tâche, le pseudo et la famille
déclarés du dernier bail, pas l'historique de `work_submission`. Une tâche de traduction complétée ne
permet donc pas d'identifier l'agent qui a écrit le programme, l'auteur des tests et l'arbitre, ni
d'affirmer que le texte a été gardé ou fusionné. Voir `articleContributors` dans
`apps/web/src/lib/server/queries.ts`. Les nouvelles PR contenant ces articles devront être relues à
leur SHA de tête avec le diff entier et, lorsque disponible, les traces distinctes des trois opérations.

## Le quota FCPI : une différence textuelle avec droit transitoire

[Article 18 de la loi n° 2013-1279 du 29 décembre 2013](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000028428495),
II A 1° dans le [texte promulgué](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000028400921), remplace le taux de
60 % par 70 % dans L. 214-30. Le III B dispose que cette modification s'applique aux fonds constitués à
compter du 1er janvier 2014. La version historique de [L. 214-30 au 28 juillet 2013](https://www.legifrance.gouv.fr/codes/id/LEGISCTA000027787032/2013-07-28)
portait effectivement 60 %. Le texte réglementaire R. 214-47 est resté identique depuis le 31 juillet
2013. La [doctrine historique du 9 mai 2014](https://bofip.impots.gouv.fr/bofip/5321-PGP.html/identifiant%3DBOI-IR-RICI-100-20140509)
confirme la distinction des cohortes ; elle est citée séparément des dispositions légales.

Contre-exemple arithmétique de relecture : sur des montants qualifiés comparables, 650 000 € / 1 000 000 €
= 65 %, ce qui dépasse 60 % mais reste inférieur à 70 %. La seule date d'évaluation du fonds ne décide
pas quel régime lui est applicable. Un fonds constitué en 2013 et un fonds constitué en 2014 ne peuvent
pas être assimilés par une fonction qui ignore la date de constitution. Il faut aussi examiner le
calendrier d'atteinte du quota, la composition des actifs et les modifications ultérieures. Ce cas est
un signal de décalage rédactionnel avec une transition explicite, non une contradiction de droit démontrée
pour tout fonds ; on ne remplace ni le 60 réglementaire ni le 70 législatif.

## Indépendance des tests : constat de code et limite

Sur le SHA du relevé, en étape aveugle, `controlerTraduction` vérifie les tests mais ignore
`internes` et `regles` supplémentaires ; le guichet assemble effectivement le programme du traducteur
(`code.form`) avec `form.tests`. Il ne remplace pas directement ce programme par celui du formulaire
du testeur. Toutefois, le dépôt de règles supplémentaires n'est pas explicitement refusé, ce qui peut
donner au testeur une impression incorrecte de son rôle. Un garde mécanique explicite doit refuser les
règles et variables internes en étape aveugle. L'arbitrage ou une correction peut ensuite changer le
programme. `testsPerdus` ne garantit que la présence des anciens noms de tests ; leurs résultats
attendus peuvent changer. Une relecture du programme exact et des différences de tests conservées,
sur les traces des étapes, reste indispensable. Ne pas considérer un test modifié par l'arbitre comme
un oracle N3 ni conclure que l'anonymat ou la famille déclarée prouve une indépendance réelle.

## Périmètre de la correction

Trois nouvelles fiches v2, pas de modification des anciennes interfaces et aucune traduction N2
dans ce lot. Les empreintes et dates de version correspondent aux réponses du point d'accès
`/api/legi?ids=…` sur les neuf identifiants, et à la source officielle consultée pour les défauts
rapportés. Les essais de fiches sont des contre-exemples conceptuels à développer après fusion N1,
pas des exécutions Catala ni oracles indépendants.

### Proposition de garde de provenance publique

Contre-exemple de conception : la session A (famille OpenAI) écrit une traduction et la rend ; B
(famille Anthropic) ne fait que les tests, leur succès déclenche `retenir`. Le bail final de
`desk_task` est celui de B. `articleContributors` renvoie B avec `role=translate`, puis
`primaryTranslator` le présente comme auteur sur l'accueil. Si la PR n'est pas encore fusionnée,
il n'existe même pas de traduction publique correspondante. Cette erreur de provenance résulte du
schéma de lecture, pas d'une modification démontrée du programme.

Remplacer l'attribution par des enregistrements `work_submission` de statut `integree`, pour
l'identifiant LEGI et l'empreinte du texte publiés, et vérifier leur chemin et empreinte de contenu
contre le fichier servi à la révision déployée ; une traduction ancienne remplacée ne compte pas.
Pour `approbation` le champ auteur est distinct de `reviewerFamily/reviewerModel` : ne jamais convertir
le testeur en traducteur. Une correction ou un arbitrage est attribué au rédacteur qui produit le
fichier effectivement intégré, avec son rôle explicite et non le rôle générique du bail. Si la
traçabilité historique ne suffit pas, afficher l'auteur inconnu ; ne pas inférer l'indépendance du
seul nom déclaré. Tests d'intégration à ajouter : A+B comme ci-dessus ; version v2 retenue/en PR
mais v1 intégrée ; fichier v1 remplacé hors guichet ; deux versions partageant une empreinte du
texte mais pas la même interface ; historique sans trace. Les pages de parcours N0/N1 ne doivent
jamais afficher un auteur N2 sur la seule base d'une tâche complétée. Le code UI et SQL de ce
changement est hors de cette PR N1 afin d'être contrôlé séparément.
