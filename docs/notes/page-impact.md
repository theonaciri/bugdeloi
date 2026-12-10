# Page publique `/impact` — Simulation d’impact d’un amendement (Lot 2.8)

Date : 2026-12-09 · Famille : `google` · Modèle : `gemini-4-neon`

## Objectif

Permettre à tout citoyen, juriste ou parlementaire de simuler l’impact structurel d’un amendement qui **abroge**, **supprime une subdivision** (`I`, `5`, `2°`, `a`, `alinéa 1`…) ou **modifie** un article codifié, en recensant immédiatement les articles en vigueur qui le citent et les renvois susceptibles de casser.

L’URL est entièrement partageable et cachable en `GET` (`Cache-Control: public, max-age=60, s-maxage=300, stale-while-revalidate=3600`) :

```text
/impact?code=CGI&article=197&action=supprimer-subdivision&subdivision=I
/impact?code=CGI&article=197&action=abroger&depth=2
```

## Architecture et choix techniques

- **Moteur lecture seule** : `apps/web/src/lib/server/impact.ts` (tests unitaires dans `apps/web/src/lib/server/impact.test.ts`).
- **Route SSR** : `apps/web/src/routes/impact/+page.server.ts` et `apps/web/src/routes/impact/+page.svelte`.
- **Aucun code en dur** : la liste des codes disponibles (`legal_text` + `legi_state.as_of`) est lue dynamiquement en base (cache mémoire de 60 s) et les exemples en un clic sont filtrés selon les codes effectivement ingérés.
- **Prédicat d’entrée en vigueur** : toutes les requêtes SQL Drizzle filtrent avec `articleInForce()` (`@bugdeloi/db/predicates`), jamais sur `etat = 'VIGUEUR'` seul.
- **Normalisation des numéros** : `normalizeArticleNum` unifie `1er` → `1`, `4 B` → `4 b`, `L. 521-1` / `L521-1` → `l521-1`, `R* 111-9` → `r111-9`, et retire un éventuel préfixe « article » / « art. ».
- **Double source au saut 1 (en parallèle)** :
  1. Liens LEGI `CITATION` (`sens = 'source'` sur `target_id ∈ version_ids` et `sens = 'cible'` sur `article_id ∈ version_ids`), bornés à `500` candidats.
  2. Complément plein texte borné (`legal_article.search @@ plainto_tsquery('french', ...)`), borné à `400` candidats et protégé par `optional(..., 2500 ms)`. Pour les numéros à préfixe lettre (`L. 521-1`), le préfixe `L` (stopword français) est adapté pour correspondre à la tokenisation Postgres (`'articl' & '521' & '-1'`).
- **Exclusion des faux positifs** : l’extracteur de citations tokenise le numéro complet (adverbes multiplicatifs `bis`…`quadragies`, suffixes lettres `A`, `VU`…) avant comparaison exacte (`197` ≠ `197 bis`, `197 A` ; `150` ≠ `150-0 A`), et écarte les renvois visant une autre norme (décret, loi, code non suivi).
- **Classement mécanique (5 catégories)** :
  - `casse` — **Renvoi cassé (candidat)** : renvoi actif à l’article (abrogation) ou à la subdivision supprimée / l’une de ses sous-divisions.
  - `a_relire` — **À relire** : renvoi actif lors d’une modification, ou renvoi à l’article entier (sans subdivision précisée) lors de la suppression d’une subdivision.
  - `historique` — **Renvoi historique** : citation en rédaction antérieure, version en vigueur avant une date ou disposition transitoire (sans jamais confondre avec « dans sa version en vigueur » ou « dans sa rédaction en vigueur »).
  - `non_touche` — **Non touché** : citation visant explicitement une autre subdivision que celle supprimée.
  - `lien_sans_renvoi` — **Lien sans renvoi reconnu** : lien LEGI présent sans mention textuelle reconnue de l’article cible.
- **Profondeur 2 sauts** : suit uniquement les liens LEGI `CITATION` depuis les articles directement touchés (`casse` ou `a_relire`), borné à `40` articles intermédiaires et `200` citants indirects, protégé par `optional(..., 2500 ms)`.
- **Sécurité & Front-end** : extraits structurés `{ before, match, after }` rendus avec `<mark>` sans `{@html}` ; zéro `style=` en ligne (CSP stricte) ; WCAG 2.2 AA (couleurs toujours doublées d’un libellé textuel) ; Svelte 5 runes (`$state`, `$derived`, `$effect`, `$props`).

## Mesures de latence (base locale `bugdeloi`, projection 2026-12-09)

Mesures sur 3 exécutions consécutives (1re à froid, 2e et 3e à chaud) via `simulateAmendmentImpact` :

| Scénario                       | Opération               | Profondeur | Temps (ms)      | Directs | Détail                                           | Indirects (2 sauts) |
| ------------------------------ | ----------------------- | :--------: | --------------- | ------: | ------------------------------------------------ | ------------------: |
| CGI art. 197 — subdivision `I` | `supprimer-subdivision` |     1      | 92 / 34 / 32    |      24 | 16 cassés, 8 à relire (CGI 23, CSS 1)            |                   — |
| CGI art. 197                   | `abroger`               |     2      | 174 / 133 / 181 |      24 | 24 cassés (CGI 23, CSS 1)                        |                  71 |
| CSS art. L. 521-1              | `abroger`               |     1      | 72 / 50 / 19    |       7 | 7 cassés (CSS 7)                                 |                   — |
| CGI art. 4 B                   | `modifier`              |     1      | 194 / 140 / 130 |      58 | 56 à relire, 2 liens sans renvoi (CGI 53, CSS 5) |                   — |
| CCH art. L. 302-5              | `abroger`               |     1      | 36 / 26 / 44    |      45 | 43 cassés, 2 liens sans renvoi (CCH 38, CGI 7)   |                   — |

## Contrôles exécutés

- `nice bun run verify` : vert (`check` / `svelte-check --fail-on-warnings`, `biome check .`, `impeccable`, `bun test` — dont 23 tests dans `impact.test.ts`).
- `bunx impeccable detect --json` sur les fichiers de `/impact` : `[]` (0 constat).
- `TMPDIR=~/impeccable-tmp nice bun run impeccable:pages --build` : 33 pages analysées, **0 constat à corriger, 0 consultatif**, 19/19 routes publiques en HTTP 200.

## Limites connues

- Les classements sont des **candidats mécaniques** et ne constituent pas une qualification juridique.
- Seuls les codes présents dans la base publique sont explorés.
- Les renvois implicites sans numéro (« au présent chapitre », « à l’article précédent ») et les effets indirects de calcul ne sont pas couverts par le graphe de citations ; le second saut repose sur les seuls liens LEGI.
