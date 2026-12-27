# CI sans multiplication des machines (#1560)

Chaque PR déclenche toujours les contrôles obligatoires `verify` et `corpus-check`, chacun sur une
machine. Le commentaire de verdict est un troisième job, sans checkout ni exécution d'un artefact de
la PR. Les noms de workflows et des contrôles de branche ne changent pas.

Le premier parent du commit de fusion GitHub doit être la base et le second la tête annoncée. Une
lecture incertaine ou une modification autre que des ajouts autonomes impose le contrôle complet.
Sur main, la CI générale reste complète ; le contrôle de corpus d'une fusion utilise la dernière
base réussie (#1527), et la minuterie horaire contrôle toujours tout. Les nouvelles analyses
et traductions autonomes ne reconstruisent pas les pages d'exemples. Le lot corpus exige les trois
verdicts (intégrité, traductions, oracles) et leurs codes de sortie, même pour une partie sans texte.

Le gain immédiatement démontrable est le nombre de démarrages : 20 jobs affichés pour les deux
workflows deviennent 3 (dont le commentaire), sans changer les contrôles utiles : une seule
installation des dépendances, une seule base PostgreSQL, un seul téléchargement de l'image Catala épinglée.
Le lot N1 n'exécute aucune traduction ni oracle ; N2 ne teste que les nouvelles traductions.
Pour le corpus complet, les quatre lots N2 et deux lots N3 restent bornés, mais séquentiels sur la
même machine ; le staging N2 est réutilisé. Le premier refus ou la première panne arrête le lot.
Les pages utilisent une base réinitialisée après les tests, dans le même conteneur.
Les autres changements vérifient tout. Les parties sans travail n'allouent plus de runner.

La suite Bun complète reste obligatoire, même pour un ajout au corpus : des tests lisent des fiches
et traductions, parfois indirectement. Ne pas déduire l'indépendance d'un test de son nom. Étape
suivante éventuelle : manifeste exhaustif des dépendances de tests, preuve de la réussite du workflow
sur un ancêtre de main dont l'arbre hors corpus est identique, exécution des tests dépendant du
corpus et retour au contrôle complet dès qu'une preuve manque. Aucun cache de verdict n'est
introduit ici. Le gain de temps réel en CI publique sera mesuré après admission.

Mesure avant changement (#1551, 4 traductions) : 393 s de jobs Vérification, dont 106 s de pages
vides ; 138 s de jobs corpus. Total 531 s cumulées sur 19 jobs exécutés, hors base sautée.
#1552 (4 analyses) : 383 s de jobs Vérification, dont 106 s de pages vides.
Les temps après changement restent à mesurer sur GitHub, à charge comparable.

## Où va le temps (mesure du 27/12/2026)

Médiane des 40 derniers passages réussis, lue dans l'API GitHub : `verify` 277 s, `corpus-check` 225 s. Dans `verify`, sur
huit journaux, `bun test` prend 150 s, dont `test-safeguards` 44 s, `tools/bdl` 27 s (surtout des attentes voulues) et le noyau
21 s ; les pages rendues prennent environ 90 s. Dans `corpus-check`, les quatre lots Catala prennent l'essentiel.

`test-safeguards` passait une grande part de son temps à préparer ses quatre copies du corpus, pas à juger des mutants : Git
compressait les 19 784 fichiers, puis chaque copie les emportait deux fois. Les copies lisent maintenant les objets du dépôt et sont
doublées par `cp`. Les mutants, les contrôles et les motifs de rejet sont les mêmes. En local (4 cœurs, trois essais) :
médiane de 20,6 s à 12,9 s. Le gain en CI reste à lire après fusion.

L'exécution sélective de #1585 n'est pas activée : elle attend sa comparaison en mode ombre sur 20 à 30 PR.
