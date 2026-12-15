# Témoins discriminants du différentiel N4

Le nombre de témoins générés ne mesure pas leur sensibilité. Un contraste est retenu ici lorsque deux
cas valides, tous deux acceptés par la référence et la traduction, ne diffèrent que par une entrée,
et qu'au moins **une même sortie** change entre les deux. Les deux valeurs de cette sortie doivent
pouvoir être écrites dans un test Catala ; une différence en Python sur une sortie non assertable
ne compte pas. Une paire est conservée entière dans le budget. La diversité des autres résultats
ne remplit que les places restantes.

Exemple de régression synthétique : une garde fausse doit rendre une décision fausse, et la même entrée
avec garde vraie doit rendre une décision vraie. Les assertions produites réfutent les deux sorties
constantes et l'inversion de la garde. Le test Python exerce la sélection et l'émission, puis compare
ces valeurs à celle d'un mutant synthétique. Il n'exécute pas le compilateur Catala. Le contrôle réel
des mutations reste `bun scripts/run-n4.ts` avec l'image Catala épinglée.

Une paire discriminante n'apporte aucune garantie sur les règles non touchées par cette paire. On peut
ne pas en trouver pour une entrée constante, un domaine trop étroit, un type non représentable ou
un budget insuffisant. Dans ce cas, noter « aucun contraste trouvé dans ces conditions », pas
« couvert » ni « impossible ». Aucun témoin ni rapport historique n'est régénéré par ce changement.
