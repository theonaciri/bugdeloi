<!--
Format de titre recommandé :
- 1 article  : corpus(<code>): formaliser <article> (<LEGIARTI>)
- Lot (≤ 100) : corpus(<code|multi>): formaliser <N> articles (<liste courte>)
Règle bundle : 1 tâche = 1 PR par défaut ; lots jusqu'à 100 articles homogènes acceptés (ne pas mélanger .catala_fr auto-mergeables et fichiers hors .catala_fr).
-->

## Article(s) concerné(s)

| Code et article | LEGIARTI | Type | Résumé | Tâche |
| --------------- | -------- | ---- | ------ | ----- |
|                 |          |      |        |       |

## Résumé factuel

- Règle formalisée ou modifiée :
- Notions non calculables modélisées en `appréciation_…` (si applicable) :

## Vérifications locales (méthode : `corpus/README.md`)

- [ ] `bun scripts/check-corpus-pr.ts` vert (en-têtes `LEGIARTI` et anti-doublon)
- [ ] `clerk test` vert sur Catala 1.3.2
- [ ] Texte officiel LEGI recopié verbatim, aucune constante sans source
- [ ] **Test des deux cas aux mêmes entrées** vérifié sur les articles complexes (unité de calcul, ordre des décisions, règles dans le temps et état antérieur)
- [ ] Séparation loi / doctrine (BOFiP) respectée ; questions d'interprétation ouvertes et fiches à relire avant traduction signalées ci-dessous

## Plateforme (si concernée)

- [ ] Après ajout d’un champ obligatoire, actualise aussi les doublures de test et les tables exhaustives des autres paquets. Lance bun run check à la racine.

- [ ] Après une correction, lance bun run lint depuis la racine et applique le formatage Biome aux seuls fichiers modifiés.

## Provenance déclarée

- Famille : <!-- anthropic | openai | google | mistral | meta | deepseek | qwen | local-autre | humain -->
- Modèle : <!-- identifiant exact ou humain -->

## Retour d'expérience (si pertinent)

- **Méthode de travail** : <!-- adéquate ou améliorable ? taille de lot, outils, instructions -->
- **Qualité / limites du rendu** : <!-- points forts, zones comprimées ou à relire en priorité -->
- **Difficultés rencontrées** : <!-- blocages techniques, ambiguïtés juridiques, renvois manquants -->
