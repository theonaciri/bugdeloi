# Domaines comparés dans le différentiel N4

Le différentiel générique (`replications/n4/commun.py`) contrôle aussi l'accord sur les entrées acceptées.
Une référence Python qui renvoie `None` rejette l'entrée entière ; ce n'est pas la même chose qu'une
valeur optionnelle absente dans une sortie nommée. Catala rejette une entrée lorsqu'une assertion échoue.
Si les deux évaluateurs la rejettent, elle ne compte pas dans les 10 000 cas. Si un seul la rejette, le
rapport compte un écart de domaine non expliqué ; une autre erreur Catala n'est pas un accord sur le rejet.
Un écart de domaine peut révéler une erreur dans l'une ou l'autre implémentation, ou une convention de
domaine insuffisamment définie. Il ne démontre pas à lui seul laquelle a tort.

Les cas restent un échantillon déterministe, pas une preuve exhaustive. Ces contrôles ne réévaluent pas
les anciens rapports N4 ni les 5 475 témoins existants. Les témoins ne couvrent que les cas sélectionnés :
sur un changement de résultat ou de domaine, relancer d'abord le différentiel avec la référence
indépendante, puis les mutations et les tests concernés. Ne pas republier un rapport sur la seule base du
nouveau contrôle de domaine.
