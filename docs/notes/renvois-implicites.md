# Résolution des renvois structurels implicites (`packages/sweep`)

Mesure à blanc réalisée le **09/12/2026** sur la projection active de Postgres (`CCH`, `CGI`, `CSS` au `2026-12-09`, **13 946 articles en vigueur**, dont 13 914 rattachés à `legal_section` parmi 5 050 sections).

## Principe

1. **Index des sections (`packages/sweep/src/context.ts`)** :
   - `loadContext(db)` charge `legal_section` et les colonnes `section_id`, `position` de `legal_article` (projets en vigueur selon `isInForce` / `articleInForce()`).
   - `buildContext` construit un `SectionIndex` (`sectionIndexOf(ctx)`), trie les articles en vigueur de chaque section par `position` croissante, détecte d'éventuelles positions dupliquées (`ambiguousOrder`) et expose `articlesInSubtree(sectionId)`.

2. **Extraction et résolution (`packages/sweep/src/implicit-refs.ts`)** :
   - **Renvois relatifs** (`extractRelativeArticleRefs`, `resolveRelativeArticle`) : « l'article précédent », « l'article suivant », « les deux articles précédents » (et autres numéraux / pluriels). Les introductions de citation (`l'article suivant : « … »`), les citations entre guillemets et les renvois à une autre norme sont écartés. En cas d'ordre ambigu, d'absence de section ou de dépassement de borne (article de tête citant « l'article précédent », dernier article citant « l'article suivant »), le renvoi est marqué `non_resolu` avec son motif exact (`premier_article_section`, `dernier_article_section`, `ordre_ambigu`, `hors_section`, etc.).
   - **Renvois au contenant** (`extractSectionScopeRefs`, `resolveSectionScope`) : « la présente section », « la présente sous-section », « le présent chapitre », « le présent titre », « le présent livre », « le présent paragraphe », « le présent sous-paragraphe », « la présente partie ». Résolus vers le nœud ancêtre correspondant de `legal_section` et sa liste d'articles en vigueur (`articlesInSubtree`).

3. **Raccordement aux détecteurs** :
   - `renvoi-subdivision@1.0.7` (`packages/sweep/src/detectors/renvoi-subdivision.ts`) : résout les renvois du type « au 3° de l'article précédent » ou « au premier alinéa de l'article précédent » vers l'article voisin et vérifie l'existence de la subdivision visée.
   - `ref-morte-texte@1.1.1` (`packages/sweep/src/detectors/ref-morte-texte.ts`) : consigne les compteurs `renvois_implicites_extraits`, `renvois_implicites_resolus`, `renvois_implicites_non_resolus`, et remonte dans `notes.renvois_implicites_non_resolus` les renvois impossibles aux bornes de section.

## Mesures à blanc (avant / après)

Commande exécutée sans écriture en base :

```sh
nice bun packages/sweep/src/cli.ts run --detectors ref-morte-texte,renvoi-subdivision --dry-run --json
```

| Détecteur            | Avant (`1.1.0` / `1.0.6`) | Après (`1.1.1` / `1.0.7`) | Évolution                                                        |
| -------------------- | ------------------------: | ------------------------: | ---------------------------------------------------------------- |
| `ref-morte-texte`    |             670 candidats |             670 candidats | 0 faux positif ajouté ; 66/67 renvois relatifs résolus, 1 note   |
| `renvoi-subdivision` |  155 candidats (144 inc.) |  155 candidats (144 inc.) | Subdivisions implicites vérifiées sans nouveau candidat aberrant |

Détail des renvois implicites sur les 13 946 articles en vigueur :

- **Renvois relatifs (`relative_article`)** : **67** extraits (hors guillemets et hors introductions de citation), **66** résolus (98,5 %), **1** `non_resolu` (`premier_article_section`).
- **Renvois au contenant (`section_scope`)** : **1 413** extraits, **1 390** résolus (98,4 %), **23** `non_resolu` (`ancetre_introuvable`) :
  - `chapitre` : 440 résolus / 1 non résolu
  - `section` : 343 résolus / 3 non résolus
  - `livre` : 281 résolus / 0 non résolu
  - `sous-section` : 161 résolus / 11 non résolus
  - `titre` : 139 résolus / 0 non résolu
  - `paragraphe` : 24 résolus / 8 non résolus
  - `partie` : 1 résolu / 0 non résolu
  - `sous-paragraphe` : 1 résolu / 0 non résolu

## Exemples vérifiés

- **CSS `R434-30` (`LEGIARTI000043128341`)** — « au 3° de l'article précédent » → résolu vers `R434-29` (`LEGIARTI000032363903`), où le `3°` existe bien.
- **CCH `R315-35` (`LEGIARTI000039042281`)** — « au premier alinéa de l'article précédent » → résolu vers `R315-34` (`LEGIARTI000039042285`).
- **CCH `R212-16` (`LEGIARTI000039041962`)** — « par les articles précédents du présent chapitre » → `articles précédents` résolu vers `R212-12` (`LEGIARTI000039041979`), `R212-13` (`LEGIARTI000039041974`), `R212-14` (`LEGIARTI000039041968`), `R212-15` (`LEGIARTI000039041965`), et `présent chapitre` résolu vers `LEGISCTA000006160512` (_Chapitre II : Sociétés constituées en vue de l'attribution d'immeubles aux associés par fractions divises_, 18 articles en vigueur).
- **CSS `D553-1` (`LEGIARTI000044809195`, cas `non_resolu`)** — premier article (`position = 1`) de `LEGISCTA000006155880` (_Chapitre 3 : Dispositions diverses_), cite « mentionné à l'article précédent » : signalé en `notes.renvois_implicites_non_resolus` avec le motif `premier_article_section`.

## Limites connues

- Les titres de sections du CGI utilisent parfois des intitulés numérotés ou romains (`I : …`, `1° : …`) sans le mot « sous-section » ou « paragraphe », ce qui explique la majorité des 23 cas `ancetre_introuvable`.
- Les 32 articles en vigueur sans `section_id` dans la projection (`hors_section`) ne permettent pas de résolution relative.
