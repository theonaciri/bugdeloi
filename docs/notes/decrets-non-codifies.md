# Décrets et arrêtés non codifiés (LEGI TNC) et détecteur `decret-attendu@1.1.0`

Cette note documente la structure réelle des textes non codifiés (TNC) réglementaires dans les archives
LEGI DILA, le module d'ingestion ciblé (`packages/ingest/src/tnc.ts`, `scripts/ingest-tnc.ts`) et les
règles d'indice du détecteur `decret-attendu@1.1.0` (`packages/sweep/src/detectors/decret-attendu.ts`).

## 1. Structure réelle des TNC dans les archives LEGI DILA

Dans les archives `Freemium_legi_global_*.tar.gz` et les incréments `LEGI_*.tar.gz`, les textes non
codifiés en vigueur sont rangés sous :

```text
<horodatage>/legi/global/code_et_TNC_en_vigueur/TNC_en_vigueur/JORF/TEXT/<5 dossiers de 2 chiffres>/<JORFTEXT…>/
├── texte/version/LEGITEXT….xml          # métadonnées, NATURE, ETAT, DATE_DEBUT/DATE_FIN, VISAS, LIENS
├── texte/struct/LEGITEXT….xml           # structure du texte
├── section_ta/LEGI/SCTA/…/LEGISCTA….xml
└── article/LEGI/ARTI/…/LEGIARTI….xml    # articles (y compris versions historiques MODIFIE/ABROGE)
```

Points notables observés sur les XML réels :

- Un même dossier `JORFTEXT…` peut contenir plusieurs fichiers `texte/version/LEGITEXT….xml`
  (versions successives du titre ou des métadonnées) et des versions historiques d'articles (`ETAT`
  `MODIFIE`, `ABROGE`, etc.) : le filtrage par `isInForce(unit, asOf)` est donc indispensable.
- Les visas du décret ou de l'arrêté (`<VISAS><CONTENU>`) et les liens structurés de niveau texte
  (`<META_TEXTE_VERSION><LIENS>`) portent une part majeure des renvois vers les articles législatifs
  des codes (ex. « Vu le code de la sécurité sociale, notamment son article L. 242-1 ; »).
- Sur les liens vers les codes (CGI, CSS, CCH), la DILA utilise principalement `CITATION`,
  `TXT_SOURCE` et `SPEC_APPLI` (en plus d'`APPLICATION` et `VIST` sur d'autres textes).

## 2. Mesures sur l'archive globale locale (`--dry-run`)

Mesure historique du 09/12/2026 sur les trois codes CGI, CSS et CCH. Pour reproduire ce périmètre, préciser les codes.

```sh
nice bun scripts/ingest-tnc.ts \
  --archive ~/.cache/bugdeloi/dila/Freemium_legi_global_20261108-140000.tar.gz \
  --date 2026-12-09 --codes CGI,CSS,CCH --dry-run --json
```

| Indicateur                                          |                                                             Valeur mesurée |
| --------------------------------------------------- | -------------------------------------------------------------------------: |
| Archive                                             |                              `Freemium_legi_global_20261108-140000.tar.gz` |
| SHA-256                                             |         `90c9dc4a0a362943eef055881f00a727ac5d5f08fb9b4ec472e9da6da572bda2` |
| Durée totale (`--dry-run`, lecture flux + filtrage) |                                                   **163,3 s** (2 min 43 s) |
| Entrées tar parcourues                              |                                                                  5 881 106 |
| Fichiers `texte/version` sous `TNC_en_vigueur`      |                                                                    121 379 |
| Fichiers `article` sous `TNC_en_vigueur`            |                                                                    949 579 |
| Décrets et arrêtés retenus (`textsMatched`)         |                            **14 759** (`DECRET` : 8 592, `ARRETE` : 6 167) |
| Entrées visas retenues (`visasMatched`)             |                                                                 **13 992** |
| Articles réglementaires retenus (`articlesMatched`) |                                                                 **10 666** |
| Total lignes `legal_article` (articles + visas)     |                                **24 658** (≈ 2,6 % des articles TNC bruts) |
| Liens structurés retenus (`linksMatched`)           | **29 517** (`CITATION` : 27 407, `TXT_SOURCE` : 1 657, `SPEC_APPLI` : 453) |

Sur l'incrément quotidien `LEGI_20261209-215857.tar.gz` (`--dry-run`) : **0,89 s**, 12 textes retenus
(10 décrets, 2 arrêtés), 11 visas, 1 article, 16 liens `CITATION`, 47 articles et 44 textes listés en
suppression.

## 3. Filtrage et stockage sans migration de schéma

### Critères de filtrage (`packages/ingest/src/tnc.ts`)

Un document TNC est retenu si et seulement si :

1. Sa nature est réglementaire : `DECRET` ou `ARRETE` (les lois, ordonnances, avis, délibérations et
   circulaires sont écartés).
2. Il est en vigueur à la date de projection `asOf` selon `isInForce` (`@bugdeloi/core`).
3. Il contient au moins un lien structuré (`CITATION`, `APPLICATION`, `VIST`, `TXT_SOURCE` ou
   `SPEC_APPLI`) ciblant l'un des codes ingérés (`CGI`, `CSS`, `CCH`, `CT`, `CASF`, `CR`, `CCONS`, `CMF`), **ou** une mention textuelle
   explicite du nom complet d'un de ces codes dans ses visas (`<VISAS>`) ou son contenu (`<BLOC_TEXTUEL>`).

### Modèle dans Postgres (tables existantes)

Aucune migration de schéma n'est requise :

- **`legal_text`** : une ligne corpus sentinelle `id = 'TNC_REGLEMENTAIRE'` (`short_title = 'TNC'`,
  `nature = 'TNC'`), plus une ligne par décret/arrêté retenu (`id = 'JORFTEXT…'`, titre, numéro,
  nature `DECRET`/`ARRETE`, dates).
- **`legal_article`** : les articles retenus (`id = 'LEGIARTI…'`) et une entrée synthétique de visas
  par texte retenu (`id = 'JORFTEXT…:VISAS'`, `num = 'VISAS'`), rattachés à `text_id = 'TNC_REGLEMENTAIRE'`
  avec `section_id = 'JORFTEXT…'` et `article_key = 'JORFTEXT…:<num>'`.
- **`legal_link`** : les liens filtrés vers les codes ciblés, avec leur `type_lien` DILA d'origine.
- **`legi_state`** : **une seule ligne** (`text_id = 'TNC_REGLEMENTAIRE'`) épinglant le dernier lot
  DILA appliqué, son SHA-256 et la date de projection `as_of`. Ce choix évite d'ajouter 14 759 lignes
  dans `legi_state` (et donc dans `certificate.pinned.legi_state` de chaque constat) tout en garantissant
  la cohérence SQL/JS de `loadContext()` dans `packages/sweep/src/context.ts`.

### Commandes

```sh
# Mesure à blanc sur le dernier stock global en cache (aucune écriture Postgres)
nice bun scripts/ingest-tnc.ts --dry-run

# Ingestion complète des huit codes (stock global et incréments du catalogue DILA)
nice bun scripts/ingest-tnc.ts --incremental --date 2026-12-09
```

> **Exploitation.** Le déploiement et la synchronisation nocturne ne lancent aucune ingestion TNC.
> Sans ligne `TNC_REGLEMENTAIRE` dans `legi_state`, le balayage garde les critères des codes seuls.
> L’écriture TNC exige tous les codes suivis. Une sélection partielle est possible avec `--dry-run`.
> Après ingestion, limiter les sources des autres détecteurs aux codes avec
> `--codes CGI,CSS,CCH,CT,CASF,CR,CCONS,CMF`. Le détecteur `decret-attendu` exclut lui-même les TNC
> des sources législatives et les inclut dans sa recherche inverse.

## 4. Règles exactes du détecteur `decret-attendu@1.1.0`

### Recherche inverse

Pour chaque article législatif en vigueur portant une formule de délégation vers un décret ou un arrêté,
`decret-attendu@1.1.0` recherche une référence entrante en vigueur à la date de projection dans :

1. Les articles réglementaires codifiés (`R.`, `D.`, `A.` et annexes du CGI présentes) : liens
   `CITATION` (`sens = 'source'`) et citations textuelles.
2. Les articles et visas TNC (`TNC_REGLEMENTAIRE`, ou tout texte réglementaire `JORFTEXT…` / `Décret` /
   `Arrêté` chargé dans le contexte) :
   - liens `CITATION` chargés dans `ctx.citations` ;
   - liens `APPLICATION`, `VIST`, `TXT_SOURCE` et `SPEC_APPLI` chargés dans le même instantané par `loadContext` ;
   - citations textuelles classiques (« l'article L. 100-1 du code de la sécurité sociale ») ;
   - citations de visas où le nom du code précède le numéro (« Vu le code de la sécurité sociale,
     notamment son article L. 100-1 ; »).

Seuls les liens de sens `source` vont du texte réglementaire vers l’article visé. Les liens de sens
`cible` ne comptent pour aucun des cinq types.

Si au moins un renvoi réglementaire en vigueur vers la lignée de l'article législatif est trouvé, aucun
candidat n'est émis pour cette version. Le retrait des constats existants suit les règles de réconciliation du balayage.

### Force de l'indice (`certificate.signal`)

| Situation                                          | Indice              | Conditions exactes                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sans TNC ingérés**                               | `moyen` ou `faible` | Comportement historique inchangé : `moyen` si délégation explicite et couverture complète des codes ; `faible` sinon (plafonné à `moyen`).                                                                                                                                                                                                                                                          |
| **TNC ingérés · formule faible ou TNC incomplets** | `faible`            | Formule indirecte (`par décret` sans verbe de délégation), facultative (`peut` / `peuvent`), transitoire/historique, corpus TNC vide ou date de projection TNC différente de la date du code.                                                                                                                                                                                                                       |
| **TNC ingérés · habilitation impérative couverte** | `moyen`             | Délégation explicite (`ACTIVE` ou `PASSIVE`, non facultative, non transitoire), TNC couverts à la même date, mais au moins une des conditions suivantes manque : loi récente (< 3 ans), incise conditionnelle (`si nécessaire`, `s'il y a lieu`, `au besoin`, `le cas échéant`, `en tant que de besoin`), ou couverture codifiée partielle (ex. rattachement inconnu d'articles numériques du CGI). |
| **TNC ingérés · habilitation impérative ancienne** | **`fort`**          | Délégation impérative sans condition facultative (ex. « Un décret en Conseil d'État fixe… »), couverture complète des codes et des TNC à la date de projection, et version législative en vigueur depuis **au moins 3 années calendaires** (`date_debut` ≤ `as_of` − 3 ans).                                                                                                                        |

## 5. Limites connues

- Les annexes réglementaires du CGI dont le rattachement hiérarchique est inconnu dans la projection
  restent comptées comme couverture partielle du CGI (ce qui plafonne l'indice à `moyen` plutôt que
  `fort`, même avec les TNC chargés).
- Un texte d'application peut être en cours de préparation, codifié dans un autre code non encore ingéré,
  ou prendre la forme d'un renvoi vers un autre article législatif portant la même habilitation.
- Un candidat `DECRET_ATTENDU` (même d'indice `fort`) reste un constat automatique tant qu'il n'a pas
  fait l'objet d'une reproduction indépendante ou d'un verdict humain (AGENTS.md §4.4).
