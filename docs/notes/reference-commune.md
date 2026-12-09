# Référence commune — API publique versionnée (`/api/v1/reference`)

L’API en lecture seule `/api/v1/reference` expose en JSON les **constantes, seuils, taux, dates et durées** extraits directement du code Catala des articles formalisés aux niveaux **N2, N3 et N4**.

## Endpoints

- `GET /api/v1/reference` — liste paginée des articles N2–N4.
  - Paramètres optionnels :
    - `legiarti` : filtre sur un identifiant `LEGIARTI\d{12}` ;
    - `code` : filtre par code (`CGI`, `CSS`, `CCH`) ;
    - `level` : filtre par niveau (`N2`, `N3`, `N4`) ;
    - `limit` : nombre maximal d’articles retournés (défaut `50`, max `200`) ;
    - `offset` : décalage de pagination (défaut `0`).
- `GET /api/v1/reference/[legiarti]` — fiche détaillée d’un article N2–N4 (`400` si format invalide, `404` si absent ou hors N2–N4).

## Format d’un article

Chaque entrée contient :

- `legiarti`, `code`, `num`, `level` (`N2` | `N3` | `N4`), `file`, `article_url` (`/article/<LEGIARTI>`) ;
- `version` : `{ date_debut, date_fin }` issue de LEGI ;
- `text_sha256` : empreinte du texte normalisé ;
- `constants` : liste des constantes extraites hors blocs `#[test]` :
  - `kind` : `montant` | `taux` | `date` | `duree` | `seuil` | `constante` ;
  - `value`, `unit`, `raw`, `line` ;
  - `citation` : commentaire source situé dans les 3 lignes qui précèdent (ou sur la ligne), conformément à `AGENTS.md` §1.2 et §8.

## Cache et performance

- Les réponses valides portent `Cache-Control: public, max-age=60, s-maxage=300, stale-while-revalidate=3600` et `Access-Control-Allow-Origin: *`.
- L’index est construit en mémoire avec un TTL de 5 minutes (`apps/web/src/lib/server/reference-api.ts`) afin qu’aucune requête HTTP ne lance de tâche lourde.
