# Labellisation et mise en retrait des écarts d'arrondi sur `/anomalies`

## Objectif

Mettre en avant les anomalies structurelles du droit (`FALAISE`, `CONFLIT`, `VIDE`, `NUMEROTATION`, `CADUC`, `DECRET_ATTENDU`) sans dissimuler les écarts d'arrondi (`ARRONDI` ou `DIVERGENCE_SIMULATEUR` portant sur ≤ 1 € d'écart d'arrondi).

## Critères déterministes (`isRoundingFinding`)

Implémenté dans `apps/web/src/lib/finding-rounding.ts` :

1. `finding.type === 'ARRONDI'` ;
2. `certificate.divergence_kind === 'arrondi'` (champ structuré posé par le comparateur) ; si `divergence_kind` est renseigné avec une autre valeur, le constat n'est pas classé comme écart d'arrondi ;
3. Compatibilité avec les certificats historiques `DIVERGENCE_SIMULATEUR` sans `divergence_kind` (`F-2026-1131` à `F-2026-1135`) :
   - chaque étape source divergente (`cause` / `differences_a`) présente un écart ≤ 1 € (100 centimes) ;
   - les étapes non-monétaires (`parts`) coïncident exactement ;
   - les autres étapes intermédiaires présentent un écart ≤ 1 €, à l'exception d'une éventuelle bascule sur une étape à seuil (`recouvrement`) lorsque la `cotisation_arrondie` diffère d'au plus 1 € et que l'un des deux moteurs passe à `0`.

## Comportement de l'interface

- **Compteurs inchangés** : `publicFindingCounts()` reste la source unique des compteurs du registre et renvoie vers `/methode#compteurs`.
- **Mise en retrait par défaut sur `/anomalies`** : les écarts d'arrondi sont masqués de la liste par défaut (`arrondis` absent, sauf si `type=ARRONDI`), avec un bandeau indiquant le nombre exact de constats masqués et un lien en un clic (`?arrondis=1`) pour les afficher ou les masquer à nouveau.
- **Libellé explicite** : lorsqu'ils sont affichés sur `/anomalies` ou consultés sur `/anomalies/[id]`, ces constats portent le badge « Écart d’arrondi » (texte explicite, jamais couleur seule) ainsi qu'une note factuelle sur `/anomalies/[id]`.
