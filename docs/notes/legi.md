# Ingestion DILA LEGI

## Commandes

```sh
bun install
bun run db:migrate
nice bun packages/ingest/src/cli.ts legi --incremental
nice bun packages/ingest/src/cli.ts legi --codes CGI,CSS --date 2026-11-25 --dry-run
bun run --filter @bugdeloi/ingest ingest legi --help
```

- La date par défaut est la date UTC. `--date` projette l'arbre des codes sélectionnés à cette date.
  Les articles conservent toutes les versions reçues. Chaque code mémorise sa date de projection.
- Par défaut, la CLI propose le dernier stock. Avec `--incremental`, elle ajoute dans l'ordre les
  incréments qui suivent ce stock et reprend après le dernier lot de chaque code. Un état plus récent
  est conservé lorsqu'un stock antérieur reste au catalogue.
- `--archive` accepte un chemin local portant le nom DILA. Un stock local seul fonctionne hors
  ligne. Combiné à `--incremental`, il sert de base aux incréments du catalogue. Un incrément local
  avec `--incremental` s'applique seul. Dans ce dernier cas, l'opérateur fournit les lots successifs
  dans l'ordre.
- `--dry-run` utilise le cache et calcule en mémoire la projection d'un stock et de ses incréments.
  Pour un incrément local seul, il résume les documents et retraits du lot. La simulation ne se
  connecte pas à Postgres.
- Les téléchargements nécessitent `curl` et `flock`. Les fichiers compressés, les reprises `.part`
  et les empreintes `.sha256` se trouvent sous `~/.cache/bugdeloi/dila/`. La CLI reprend un fichier
  partiel et contrôle l'empreinte d'une archive déjà présente avant de la lire.
- Le test d'intégration `bun test` utilise `bugdeloi_test` sur le socket Unix avec le rôle `ubuntu`.
  Appliquer les migrations à cette base après avoir activé les extensions prévues pour le dépôt.

## Structure observée

Données de la DILA, base LEGI, Licence Ouverte 2.0. Stock
[Freemium_legi_global_20261108-140000.tar.gz du 8 novembre 2026](https://echanges.dila.gouv.fr/OPENDATA/LEGI/Freemium_legi_global_20261108-140000.tar.gz).
Incréments jusqu'au
[LEGI_20261124-221545.tar.gz du 24 novembre 2026](https://echanges.dila.gouv.fr/OPENDATA/LEGI/LEGI_20261124-221545.tar.gz).
[Fiche DILA](https://echanges.dila.gouv.fr/OPENDATA/LEGI/DILA_LEGI_Presentation_20170824.pdf) et
[DTD Légifrance](https://echanges.dila.gouv.fr/OPENDATA/DTD_LEGIFRANCE/).

Sous `<horodatage>/legi/global/code_et_TNC_en_vigueur/code_en_vigueur/LEGI/TEXT/`, le chemin
comporte cinq répertoires de deux chiffres puis le CID du code. Les titres dans
`texte/version/<LEGITEXT>.xml` confirment les identifiants de `CODES`. Relevé du 09/12/2026 sur le
stock du 08/11 pour le CT et le CASF, et du 11/12/2026 pour le CR, le CCONS et le CMF.

| Code  | LEGITEXT               | Titre DILA                                 |
| ----- | ---------------------- | ------------------------------------------ |
| CGI   | `LEGITEXT000006069577` | Code général des impôts                    |
| CSS   | `LEGITEXT000006073189` | Code de la sécurité sociale                |
| CCH   | `LEGITEXT000006074096` | Code de la construction et de l'habitation |
| CT    | `LEGITEXT000006072050` | Code du travail                            |
| CASF  | `LEGITEXT000006074069` | Code de l'action sociale et des familles   |
| CR    | `LEGITEXT000006074228` | Code de la route                           |
| CCONS | `LEGITEXT000006069565` | Code de la consommation                    |
| CMF   | `LEGITEXT000006072026` | Code monétaire et financier                |

Le sigle `CT` suit l'usage français (« art. L. 1221-1 CT ») et reste court comme les autres sigles.
Le « Code du travail maritime » (`LEGITEXT000006072051`) est un autre texte, non suivi.

- La racine est `texte/struct/<LEGITEXT>.xml` (`TEXTELR/STRUCT`). Une section se trouve sous
  `section_ta/LEGI/SCTA/…` (`SECTION_TA/STRUCTURE_TA`) et un article sous `article/LEGI/ARTI/…`.
  La racine et les sections référencent les enfants dans leur ordre de lecture. Les sections vides
  et les éventuels articles directement à la racine sont pris en compte.
- Les positions commencent à 1. La position 0 marque un article sans placement à la date demandée.
  Les dates d'un lien sont évaluées sur l'intervalle `[début, fin[`, avec `2999-01-01` comme fin
  ouverte. Les états `ANNULE`, `NON_VIGUEUR` et `MODIFIE_MORT_NE` sont écartés de la projection.
  Un enfant ne peut apparaître que si ses liens ancêtres figurent également dans l'arbre daté.
- `BLOC_TEXTUEL/CONTENU` et `NOTA/CONTENU` gardent le HTML source. La normalisation et
  l'empreinte utilisent `@bugdeloi/core`. Un article sans numéro a une clé `article_key` nulle.
  Chaque entrée du bloc `LIENS` est conservée, avec sa direction et l'attribut `nortexte`.
- `liste_suppression_legi.dat` donne les chemins des documents, généralement sans `.xml`.
  `liste_suppression_legi_dossier.dat` marque les dossiers par un suffixe ` D`. Un XML fourni
  dans le même lot remplace son ancienne version. Un retrait sans remplacement qui effacerait
  un niveau supérieur à N0, un drapeau ou des éléments de preuve fait échouer la transaction
  du code et reste visible dans le journal d'ingestion.
- Le stock peut être relu en flux avec `node:zlib` et [tar-stream](https://github.com/mafintosh/tar-stream)
  (MIT, prise en charge des en-têtes tar étendus). [Saxes](https://github.com/lddubeau/saxes)
  (ISC, dernière version majeure 6, dépôt amont archivé) contrôle la syntaxe XML et fournit les
  positions nécessaires pour conserver le HTML sans le resérialiser. Les versions sont épinglées.
  La CLI écrit seulement les articles ciblés dans des fichiers temporaires et les charge par lots.
  Les autres entrées sont consommées en flux puis écartées.

## Ajout du Code du travail et du CASF

Mesures du 09/12/2026, ARM64 4 cœurs, `nice`, machine partagée et chargée (charge entre 3 et 10). Les
durées en dépendent. Commande :

```sh
nice bun packages/ingest/src/cli.ts legi --codes CT,CASF \
  --archive ~/.cache/bugdeloi/dila/Freemium_legi_global_20261108-140000.tar.gz --incremental --dry-run
```

Stock du 08/11 et incréments jusqu'au 08/12. La simulation garde tout en mémoire : son pic dépasse
celui d'une ingestion en écriture, qui passe par des fichiers intermédiaires.

| Simulation      | En vigueur au 09/12 | Versions | Sections | Profondeur |     Liens |      Durée |  Pic RSS |
| --------------- | ------------------: | -------: | -------: | ---------: | --------: | ---------: | -------: |
| CT              |              11 602 |   42 327 |    5 245 |          9 |   432 983 | 2 min 18 s | 1,20 Gio |
| CASF            |               3 692 |   10 298 |    1 191 |          9 |   153 868 | 2 min 55 s | 0,66 Gio |
| CT et CASF      |              15 294 |   52 625 |    6 436 |          9 |   586 851 | 3 min 29 s | 1,34 Gio |
| CGI, CSS et CCH |              13 946 |   71 894 |    5 050 |         10 | 1 225 382 | 4 min 07 s | 2,36 Gio |

Un article en vigueur du CT est hors arbre. Aucun code n'a de référence active sans XML.

**Écriture (estimation, non mesurée).** L'ingestion des trois premiers codes (71 884 versions,
1,21 million de liens) a pris 7 min 09 s. Pour le CT et le CASF, compter 5 à 10 minutes, environ
300 Mio de fichiers intermédiaires dans `/tmp` et quelques centaines de Mio de plus en base
(911 Mio le 09/12).

**Carte.** `/carte` ne lit qu'un code à la fois. La page du CSS (7 419 articles) répondait en 0,16 s
le 09/12.

### Balayage sur cinq codes

Reconstitution en mémoire du CT et du CASF à partir des archives, ajoutée aux trois codes lus en
base sans écriture. Les nombres sont donc des ordres de grandeur. Détecteurs du passage nocturne,
sous un cgroup `MemoryMax=2G` comme le service : 10 s et 751 Mio de pic avec trois codes, 16 s et
1,1 Gio avec cinq.

| Détecteur            | Trois codes | Cinq codes | dont CT et CASF |
| -------------------- | ----------: | ---------: | --------------: |
| `ref-morte-liens`    |         441 |        761 |             312 |
| `ref-morte-texte`    |         670 |      1 159 |             489 |
| `numerotation`       |           0 |          5 |               5 |
| `definitions`        |           9 |         12 |               3 |
| `syntaxe`            |           8 |         14 |               6 |
| `caduc`              |         239 |        258 |              19 |
| `renvoi-subdivision` |         155 |        202 |              47 |
| `decret-attendu`     |         865 |      1 340 |             488 |

Environ 1 370 candidats du CT et du CASF deviendront publics au premier balayage. Les codes déjà
suivis changent aussi : 8 renvois de plus dans le CSS (`ref-morte-liens`), et 13 candidats
`decret-attendu` de moins (CGI 7, CSS 5, CCH 1), qui seront retirés avec le motif `source_change`.
`packages/sweep/src/citations.ts` ne reconnaît pas encore « code du travail » ni « code de l'action
sociale et des familles » comme codes suivis : les renvois ainsi désignés sont ignorés.

### Activation

Ajouter un code à `CODES` suffit à l'activer : la synchronisation nocturne ingère tous les codes.
Ordre recommandé après la fusion :

1. Corriger les textes du site qui annoncent encore trois codes (accueil, pied de page, filtre des
   tâches).
2. Ingérer à la main depuis la révision déployée, avant le passage de 03 h 30, hors de la limite
   mémoire du service :

   ```sh
   cd ~/.local/share/bugdeloi/current
   flock ~/.local/share/bugdeloi/deploy.lock \
     nice bun packages/ingest/src/cli.ts legi --codes CT,CASF --incremental
   ```

3. Laisser le balayage nocturne produire les candidats, puis contrôler
   `journalctl -u bugdeloi-nightly` (échec et pic mémoire).

### CGCT et CRPM : évaluation, non activés

Même simulation, sur le stock du 08/11 et les incréments jusqu'au 09/12.

| Code | LEGITEXT               | En vigueur | Versions | Sections |   Liens |
| ---- | ---------------------- | ---------: | -------: | -------: | ------: |
| CGCT | `LEGITEXT000006070633` |      6 610 |   18 670 |    2 954 | 166 432 |
| CRPM | `LEGITEXT000006071367` |      9 826 |   33 733 |    3 045 | 242 556 |

Les deux ensemble : 3 min 05 s et 1,24 Gio de pic. Les ajouter porterait la base à environ
177 000 versions, soit un balayage de l'ordre de 1,5 Gio (extrapolation) sous la limite de 2 Go :
à remesurer après le CT et le CASF.

Le CRPM ne s'ingère pas en l'état. Son dossier contient aussi l'ancien « Code rural (nouveau) »
(`LEGITEXT000022197698`), et la lecture s'arrête sur « Identifiant du document texte inattendu ».
La mesure ci-dessus ignore ce document par une retouche locale non conservée.

## Ajout du Code de la route, du Code de la consommation et du CMF

Relevé et mesures du 11/12/2026, ARM64 4 cœurs, `nice -n 19`, machine partagée (charge entre 0,7 et 3,4).
Les trois titres viennent de `texte/version/<LEGITEXT>.xml` du stock du 08/11 : le dossier de chaque code
ne contient qu'un document texte (pas de second LEGITEXT comme pour le CRPM). Le « Code des instruments
monétaires et des médailles » (`LEGITEXT000006070666`) est un autre texte, non suivi.

```sh
nice -n 19 bun packages/ingest/src/cli.ts legi --codes CR,CCONS,CMF \
  --archive ~/.cache/bugdeloi/dila/Freemium_legi_global_20261108-140000.tar.gz --incremental --dry-run --date 2026-12-11
```

Stock du 08/11 et incréments jusqu'au `LEGI_20261210-221953.tar.gz`, projection au 11/12/2026.

| Code  | En vigueur au 11/12 | Hors arbre | Versions | Sections | Profondeur |   Liens |
| ----- | ------------------: | ---------: | -------: | -------: | ---------: | ------: |
| CR    |               1 174 |          0 |    3 155 |      315 |          6 |  51 830 |
| CCONS |               2 092 |          9 |    6 371 |      865 |          8 |  54 322 |
| CMF   |               5 323 |          0 |   18 429 |    2 582 |          8 | 261 457 |

Aucune référence active sans XML ni placement répété. Les trois codes ensemble : simulation en 2 min 09 s
avec un pic RSS de 0,93 Gio ; ingestion en écriture dans une base locale isolée en 3 min 56 s avec un pic
RSS de 428 Mio. Ensemble, les trois codes ajoutent 27 955 versions et 367 609 liens, soit moins que
le seul Code du travail.

**Pourquoi ces trois codes.** Chacun contient des règles chiffrées et datées directement calculables :
permis à points, seuils d'alcoolémie et de vitesse, poids et dimensions, périodicité du contrôle technique
(CR, voir [la cartographie du Code de la route](cartographie-code-de-la-route.md)) ; crédit à la
consommation et surendettement (CCONS) ; épargne réglementée et moyens de paiement (CMF).

### Balayage sur huit codes

Base locale isolée `bugdeloi_codes_eval` : les trois codes ingérés depuis le stock, plus les cinq codes de
production copiés en lecture seule. Balayage à blanc, branche de ce changement (citations des trois codes
reconnues), sous un cgroup `MemoryMax=2G` comme le service nocturne :

| Passage nocturne                 | Durée |  Pic RSS |
| -------------------------------- | ----: | -------: |
| détecteurs par défaut            |  13 s | 1,57 Gio |
| `--detectors renvoi-subdivision` |  10 s | 1,27 Gio |
| `--detectors decret-attendu`     |   9 s | 1,18 Gio |

Avec cinq codes, le passage par défaut culminait à 1,1 Gio : la marge sous la limite de 2 Go tombe à
environ 440 Mio. Un neuvième code de la taille du CMF demandera de remesurer, voire de relever la limite.

| Détecteur            |  CR | CCONS | CMF | Total |
| -------------------- | --: | ----: | --: | ----: |
| `ref-morte-liens`    |   7 |     6 |  40 |    53 |
| `ref-morte-texte`    |  21 |     9 |  68 |    98 |
| `numerotation`       |   0 |     1 |   0 |     1 |
| `definitions`        |   0 |     1 |   2 |     3 |
| `syntaxe`            |   5 |     0 |  21 |    26 |
| `caduc`              |   6 |    11 |  83 |   100 |
| `renvoi-subdivision` |   3 |    11 |  81 |    95 |
| `decret-attendu`     |  36 |    72 | 235 |   343 |
| **Total**            |  78 |   111 | 530 |   719 |

Environ 720 candidats des trois codes deviendront publics au premier balayage après l'ingestion. Les codes
déjà suivis changent peu, du fait des renvois désormais résolus vers les trois codes : CGI −7 (9 candidats
`decret-attendu` de moins, qui seront retirés avec le motif `source_change`, et 2 candidats `REF_MORTE` de
plus : l'article 244 bis A cite l'article L. 214-82 du CMF, abrogé le 14/03/2025) ; CSS +2 (`renvoi-subdivision`
+3 sur des renvois vers le CMF et le CCONS, `decret-attendu` −1). CCH, CT et CASF sont inchangés.
`packages/sweep/src/citations.ts` et `implicit-refs.ts` reconnaissent désormais « code de la route »,
« code de la consommation » et « code monétaire et financier ».

### Activation

Même ordre que pour le CT et le CASF. Ne pas ingérer en production avant la fusion : le balayage nocturne lit
tous les codes présents en base, et la révision en ligne ne connaît pas encore les sigles des trois codes (ses
constats les désigneraient par leur LEGITEXT).

1. Après la fusion et le déploiement, ingérer à la main depuis la révision déployée, avant le passage de
   la nuit, hors de la limite mémoire du service :

   ```sh
   cd ~/.local/share/bugdeloi/current
   flock ~/.local/share/bugdeloi/deploy.lock \
     nice bun packages/ingest/src/cli.ts legi --codes CR,CCONS,CMF --incremental
   ```

2. Laisser le balayage nocturne produire les candidats, puis contrôler `journalctl -u bugdeloi-nightly`
   (échec et pic mémoire).

## État chargé dans Postgres

Stock initial et 19 incréments appliqués dans `bugdeloi`. Empreinte du stock
`90c9dc4a0a362943eef055881f00a727ac5d5f08fb9b4ec472e9da6da572bda2`. La commande complète
avec `nice` a duré 7 min 09 s sur ARM64, avec un pic RSS de 723 Mio et des incréments en partie
déjà en cache. La reprise au même lot et à la même date a duré 1,20 s.

| Code | En vigueur au 25/11/2026 | Hors arbre | Versions | Sections | Profondeur |   Liens |
| ---- | -----------------------: | ---------: | -------: | -------: | ---------: | ------: |
| CGI  |                    2 405 |         32 |   23 355 |    1 213 |         10 | 449 916 |
| CSS  |                    7 420 |          0 |   34 201 |    2 584 |          8 | 602 913 |
| CCH  |                    4 126 |          0 |   14 328 |    1 253 |          7 | 157 223 |

Les compteurs « en vigueur » suivent les dates et états DILA au niveau article. Dans le CGI,
30 versions `ABROGE_DIFF` et 2 `VIGUEUR` restent hors de l'arbre daté. Les parents immédiats
des articles CGI 302 B (`LEGIARTI000041535200@2026-01-01`) et 591
(`LEGIARTI000048391647@1950-04-30`) portent des liens expirés dans leur hiérarchie. Deux dates
atypiques restent telles que livrées. Le CGI 302 J (`LEGIARTI000021664265@2010-04-01`) est
`ABROGE` avec une fin portée à `2222-02-22`. Le CSS R611-2 (`LEGIARTI000036704272@2018-01-01`)
est `MODIFIE` avec une fin ouverte alors qu'une version ultérieure figure dans le même groupe.
Leur intervalle source contient la date de projection.

Les fenêtres **[début, fin[**, le HTML, le texte normalisé et l'empreinte en base concordent
avec les XML extraits directement des lots ci-dessous. Les deux blocs textuels ont aussi été
relus sur leurs extraits de début et de fin.

| Article    | Version LEGI           | Période DILA             | Lot du XML                                    | SHA-256 du texte normalisé                                         |
| ---------- | ---------------------- | ------------------------ | --------------------------------------------- | ------------------------------------------------------------------ |
| CGI 197    | `LEGIARTI000053542636` | 2026-02-21 à fin ouverte | `LEGI_20261117-212708.tar.gz`                 | `ce26346a219e9c3c9a4628236dcf3e1f6dba2a9699443769b22f37e191eecbfa` |
| CSS L521-1 | `LEGIARTI000029963006` | 2015-07-01 à fin ouverte | `Freemium_legi_global_20261108-140000.tar.gz` | `dba7791b101b866ba384539583d0af97f9feb65f34ee5b6b876ff7782f8e3b59` |
