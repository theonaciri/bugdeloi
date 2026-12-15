# Sensibilité des oracles R415-1, R415-7 et R415-11

Les exemples positifs vérifiaient la classe de contravention et, selon l'article, le nombre de points.
Ces sorties sont des constantes conditionnelles : elles peuvent être correctes même si la traduction
ne détecte jamais l'infraction. Les quatre exemples externes vérifient maintenant aussi que la
situation décrite constitue l'infraction modélisée. La traduction métier et les sanctions ne changent pas.

- R415-7 et R415-11 : le tableau « Intersections et priorité de passage » de
  [Service Public](https://www.service-public.gouv.fr/particuliers/vosdroits/F31551?lang=fr)
  identifie ces manquements et leurs sanctions.
- R415-1 : la [liste NATINF du ministère de la Justice](https://www.data.gouv.fr/datasets/liste-des-infractions-en-vigueur-de-la-nomenclature-natinf/),
  édition d'octobre 2026, nomme le manquement et sa classe à la ligne 12868, en renvoyant à R415-1.

Les miroirs négatifs vérifient le champ de chaque article. Ils restent des essais synthétiques Catala,
distincts du corpus d'oracles externes : la brochure et NATINF ne publient pas ces cas négatifs.
Cette vérification vise la sensibilité des tests, sans établir une nouvelle erreur de calcul.
