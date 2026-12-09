# Textes en discussion au Parlement : sources, structure et prototype d'impact

> Statut : étude et prototype (lot 1, tâche 4). Contrôles réalisés le 9 décembre 2026 par requêtes HTTP
> en lecture seule (en-têtes, lecture de débuts de fichiers, aucun téléchargement complet). Le prototype
> est `scripts/parlement-impact.ts`, ses tests `scripts/parlement-impact.test.ts`.

## 1. Synthèse

- Quatre flux officiels couvrent les textes en discussion : **Assemblée nationale** (dossiers législatifs,
  amendements) et **Sénat** (Dosleg, Ameli, Monalisa). Les URLs et les tailles figurent au §2.
- **Aucun des flux lus ne désigne l'article codifié visé** (par exemple CGI art. 197) dans un champ
  structuré. L'extraction se fait donc dans le **texte du dispositif** (formulations du type « article 197 du
  code général des impôts »). C'est une lecture textuelle, avec les mêmes contraintes que le détecteur de
  renvois. Les formulations n'ont pas été comptées sur un corpus réel.
- Le graphe LEGI (`legal_link`, `legal_article`) donne les renvois **existants**. Le prototype répond à la
  question inverse : si une opération touche un article, quels articles **en vigueur** le citent et
  lesquels de leurs renvois casseraient.
- Le prototype ne lit **pas** l'amendement. Il reçoit la cible et l'opération en entrée. Ses sorties sont
  des candidats mécaniques.

## 2. Jeux de données

Les en-têtes HTTP donnent la taille et la date de dernière modification. Une redirection `http` vers `https`
(301) est suivie. « Observée » signifie que la date est lue dans l'en-tête, pas dans une documentation.

### Assemblée nationale (17e législature)

| Jeu                         | URL (contrôlée)                                                                                                    | Format            | Taille  | Dernière modification | Licence                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------- | ------- | --------------------- | ------------------------------ |
| Amendements (JSON)          | `https://data.assemblee-nationale.fr/static/openData/repository/17/loi/amendements_div_legis/Amendements.json.zip` | ZIP de JSON       | 384 Mo  | 09/12/2026 21:25      | Licence Ouverte / Open Licence |
| Amendements (XML)           | `…/amendements_div_legis/Amendements.xml.zip`                                                                      | ZIP de XML        | 434 Mo  | 09/12/2026 19:24      | idem                           |
| Dossiers législatifs (JSON) | `…/loi/dossiers_legislatifs/Dossiers_Legislatifs.json.zip`                                                         | ZIP de JSON       | 11,7 Mo | 09/12/2026 17:16      | idem                           |
| Dossiers législatifs (XML)  | `…/loi/dossiers_legislatifs/Dossiers_Legislatifs.xml.zip`                                                          | ZIP de XML        | 14,2 Mo | 09/12/2026 21:16      | idem                           |
| Schémas (documentation)     | `https://data.assemblee-nationale.fr/static/openData/repository/SCHEMAS/Schemas.zip`                               | ZIP (HTML Sphinx) | 1,1 Mo  | **25/11/2016**        | idem                           |

- Pages de référence : `https://data.assemblee-nationale.fr/travaux-parlementaires/amendements`,
  `…/travaux-parlementaires/dossiers-legislatifs`, `…/licence-ouverte-open-licence`.
- Les textes (projets et propositions) sont décrits dans le lot « Dossiers législatifs », avec leurs
  notices. Le lot ne contient pas de jeu « textes adoptés » distinct sur la page. Le contenu interne des
  fichiers de textes n'a pas été lu.
- **Fréquence** : non documentée sur les pages. Observée quotidienne : les quatre fichiers ont été
  régénérés le 9 décembre 2026.
- **Schémas** : la documentation date de 2016. Les champs réels ont été lus directement (§3), pas dans cette
  documentation.

### Sénat

| Jeu                           | URL (contrôlée)                                                                                       | Format               | Taille  | Dernière modification | Licence          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------- | ------- | --------------------- | ---------------- |
| Dosleg, base complète         | `https://data.senat.fr/data/dosleg/dosleg.zip`                                                        | ZIP (PostgreSQL 8.4) | 16,5 Mo | 09/12/2026 02:37      | licence du Sénat |
| Dosleg, dossiers législatifs  | `https://data.senat.fr/data/dosleg/dossiers-legislatifs.csv`                                          | CSV                  | 3,7 Mo  | 09/12/2026 02:39      | idem             |
| Dosleg, propositions de loi   | `https://data.senat.fr/data/dosleg/ppl.csv`                                                           | CSV                  | 3,9 Mo  | — (en-tête non lu)    | idem             |
| Ameli, base complète          | `https://data.senat.fr/data/ameli/ameli.zip`                                                          | ZIP (PostgreSQL 8.4) | 269 Mo  | 09/12/2026 03:40      | idem             |
| Ameli, amendements d'un texte | `https://www.senat.fr/amendements/commissions/2017-2018/259/jeu_complet_commission_2017-2018_259.csv` | CSV (exemple)        | 511 Ko  | exemple historique    | idem             |
| Ameli, liste de discussion    | `https://www.senat.fr/encommission/2016-2017/610/liste_discussion.json`                               | JSON (exemple)       | 10 Ko   | 03/10/2023            | idem             |
| Monalisa, textes déposés      | `https://www.senat.fr/akomantoso/depots.xml`                                                          | XML (liste de liens) | 830 Ko  | 09/12/2026 18:45      | idem             |
| Monalisa, textes adoptés      | `https://www.senat.fr/akomantoso/adoptions.xml`                                                       | XML (liste de liens) | 247 Ko  | 09/12/2026 18:45      | idem             |
| Monalisa, texte exemple       | `https://www.senat.fr/akomantoso/ppl26-092.akn.xml`                                                   | Akoma Ntoso 3.0      | 6 Ko    | (dans la liste)       | idem             |
| Monalisa, structure           | `https://data.senat.fr/wp-content/uploads/2021/03/akomantoso.pdf`                                     | PDF                  | 827 Ko  | 16/06/2026            | idem             |

- **Licence** : la page `https://data.senat.fr/licence/` indique qu'elle « reprend les termes » de la
  licence ouverte de data.gouv.fr, avec une obligation de paternité. La version exacte n'est pas
  nommée dans la page lue ; la page cite une compatibilité avec CC-BY (extrait lu partiellement). **À confirmer** dans le
  PDF de licence avant toute republication.
- **Ameli** : la page indique une mise à disposition « en temps réel » des CSV par texte, dans le
  dossier du texte. Les JSON de liste de discussion sont dérivés de la page « En séance » ou « En
  commission ».
- **Encodage** : le CSV Ameli contrôlé est en ISO-8859-1 (échec en UTF-8 à l'octet 16), avec une ligne
  `sep=` en tête. Le lire comme UTF-8 corrompt les accents.
- **Monalisa** : les dispositifs sont publiés depuis le 1er décembre 2019 (page du Sénat).

### Données non étudiées

- L'API de recherche de data.gouv.fr n'a renvoyé aucun jeu exploitable pendant le contrôle : les licences et
  fréquences de ses fiches ne sont pas consignées ici.
- Tricoteuses (`https://www.tricoteuses.fr/`) réutilise ces données sous une forme convertie. Il n'est pas
  une source de référence : le paquet `packages/parlement` s'appuie sur un format « à plat » qui n'est pas
  celui des flux officiels (ses fixtures sont fictives, comme indiqué dans son README).

## 3. Champs réels (lecture directe)

### Amendement AN (XML)

Lecture des premiers kilo-octets d'une entrée de `Amendements.xml.zip`, en décompression partielle. Les champs
suivants sont constatés :

- `uid`, `legislature`, `identification/numeroLong` (ex. « AS2 »), `identification/numeroRect` ;
- `texteLegislatifRef` (identifiant du texte amendé) et `examenRef` ;
- `pointeurFragmentTexte/division` : `articleDesignation` (ex. « ARTICLE UNIQUE »), `type`,
  `urlDivisionTexteVise` (ex. `/17/textes/2851.asp#D_Article_unique`) ;
- `pointeurFragmentTexte/amendementStandard/alinea` : position d'insertion ;
- `corps/contenuAuteur/dispositif` : HTML, **encodé deux fois** (`&amp;#x2013;` dans le XML). Il faut décoder
  deux fois avant d'analyser le texte ;
- `signataires/auteur/acteurRef` et `groupePolitiqueRef`.

L'article visé dans `division` désigne une division **du texte amendé**, pas un article du code. Le lien au
code (« l'article 197 du code général des impôts ») figure dans le dispositif.

### Dossier législatif AN (XML)

`uid`, `legislature`, `titreDossier/titre`, `titreDossier/senatChemin` (lien vers la fiche Sénat),
`procedureParlementaire`, `actesLegislatifs` avec `texteAssocie` (uid du texte) et `dateActe`.

### Amendement Sénat (CSV Ameli)

Colonnes : `Nature`, `Numéro`, `Subdivision`, `Alinéa`, `Auteur`, `Au nom de`, `Date de dépôt`,
`Dispositif`, `Objet`, `Sort`, `Date de saisie du sort`, `Url amendement`, `Fiche Sénateur`. Exemple de
`Subdivision` : « Article 2 bis(nouveau) » (article du texte). `Dispositif` est du HTML.

### Texte Sénat (Akoma Ntoso)

`<bill>`, `<article eId=…>`, `<references source="#senat">`. Dans l'exemple lu (`ppl26-092`), l'article
unique est du texte libre : « À l'article 1er de l'ordonnance n° 2019-724 … ». Les références ne sont pas
balisées (`<references>` vide).

**Conclusion sur les champs** : dans les échantillons lus, aucun flux ne porte un article codifié
(CGI, CSS, CCH) dans un champ. L'extraction se fait dans le texte du dispositif ou du texte.

## 4. Conséquences pour BugDeLoi

- **Un adaptateur par flux**, avec validation par schéma avant toute écriture (AGENTS.md §9.3). Les champs
  du §3 sont la base du schéma.
- **Extraction de la cible** : même logique que `renvoisVers` (prototype), appliquée au dispositif (AN),
  au CSV (Sénat) ou au texte Akoma Ntoso. Les formulations ambiguës sont des candidats `AMBIGUITE`, pas des
  choix silencieux (AGENTS.md §10).
- **Volumes** : les amendements AN pèsent 0,8 Go zippés (JSON et XML cumulés). Une ingestion complète
  est lourde ; un lot incrémental par `uid` n'a pas été conçu ni testé.
- **Licences** : réutilisation libre avec mention de la source. La compatibilité avec l'AGPL de la plateforme
  et la version exacte de la licence du Sénat restent à confirmer par le mainteneur.

## 5. Prototype d'impact

`scripts/parlement-impact.ts` lit le graphe en lecture seule (transaction `READ ONLY`).

```bash
bun scripts/parlement-impact.ts --code CGI --article 197 --action abroger
bun scripts/parlement-impact.ts --code CGI --article 197 --supprimer-subdivision "I" --json
bun scripts/parlement-impact.ts --legiarti LEGIARTI000053542636 --action modifier --profondeur 2
```

### Règles

- **Citants** : liens `CITATION` de sens `source` (l'article du lien cite la cible), émis par un article
  **en vigueur** selon `articleInForce()`. La cible est reconnue par `article_key` ; un lien vers une version
  absente du stock est rattaché par code et numéro (`target_cid`, `target_num`), comme dans `ref-morte-liens`.
- **Profondeur 2** : citants des citants directs, liens seuls, sans lecture de texte.
- **Renvois** : « article N » et « art. N », avec une chaîne de subdivisions optionnelle (« le 4 du I de
  l'article N », « au premier alinéa de l'article N »). Écartés : « N bis », « N A », « N-0 A » (autre
  article), les autres normes (« du code de la sécurité sociale », « de la loi »). Seuls les codes CGI,
  CSS et CCH sont reconnus pour une désignation explicite de code : pour une cible hors de ces trois codes,
  un renvoi nommant explicitement le code cible n'est pas reconnu et peut produire `lien_sans_renvoi_lisible`.
  Un renvoi accompagné d'un marqueur temporel (« rédaction antérieure/précédente/initiale », « dans sa version
  antérieure/précédente/initiale/applicable avant/en vigueur avant », « en vigueur avant », « dispositions
  transitoires ») est marqué historique.
- **Verdicts** :
  - `casse` (abrogation) : renvoi vivant à l'article ;
  - `casse` (suppression de subdivision) : renvoi vivant dont la chaîne contient la subdivision ;
  - `historique` : tous les renvois reconnus portent un marqueur temporel ; cela inclut des mentions génériques
    comme « L'article 197 s'applique aux dispositions transitoires » même sans rédaction antérieure explicite
    (non comptés comme cassés en cas d'abrogation) ;
  - `lien_sans_renvoi_lisible` : aucun renvoi vers la cible n'a été reconnu dans le texte (non compté,
    comme dans `ref-morte-liens`) ; cela inclut les cibles figurant dans une liste (« articles 196 et 197 »),
    dont seul le premier numéro est lu, et les codes non reconnus ;
  - `non_touche` : renvoi vivant, subdivision différente ;
  - `a_relire` : modification, rien n'est calculé.

### Résultat constaté : CGI art. 197

Cible `LEGIARTI000053542636`, date de projection 9 décembre 2026.

| Opération            | Citants directs | Décompte                                                                                                        |
| -------------------- | --------------- | --------------------------------------------------------------------------------------------------------------- |
| Abrogation           | 18              | 17 renvois candidats cassés ; 1 lien sans renvoi lisible (CGI 200-0 A)                                          |
| Suppression de « I » | 18              | 13 candidats cassés ; 4 renvois non touchés ; 1 lien sans renvoi lisible                                        |
| Suppression de « 5 » | 18              | 4 candidats cassés, tous sous « I » puis « 5 » (CGI 199 terdecies-0 B, 199 septies, 199 decies E, 199 decies I) |

À deux sauts : 47 citants supplémentaires (liens seuls).

**Recoupement.** Une requête SQL indépendante, sans la règle `articleInForce()`, donne 17 citants. Le 18e
est CGI 1740 B (`LEGIARTI000044873333`), en état `ABROGE_DIFF` avec une date de fin au 1er janvier 2027 : il
est **encore en vigueur** à la date de projection. Une règle `etat = 'VIGUEUR'` seule le manquerait. C'est
la raison de la règle `articleInForce()` (AGENTS.md §9.2 bis).

### Tests

`bun test scripts/parlement-impact.test.ts` : 22 tests.

- Fonctions pures : lecture des chaînes de subdivisions, alinéas ordinaux, exclusion de `197 bis` et `197 A`,
  autres normes, rédaction antérieure, verdicts par opération, arguments incohérents.
- Intégration sur la base locale (`bugdeloi`) en lecture seule : cohérence des décomptes, chaque « casse »
  a un renvoi vivant, chaque citant direct est en vigueur. Ces tests sont **sautés** si la base est
  injoignable ou vide.

## 6. Limites

- **Lien au graphe** : seuls les liens `source` sont lus. Une citation absente des liens LEGI n'apparaît pas.
- **Listes** : dans « articles N et M », seul le numéro qui suit « article » est lu.
- **Numéros réattribués** : toutes les versions d'un même `article_key` valent pour un seul article.
- **Subdivision** : son existence dans la version en vigueur n'est pas contrôlée.
- **Amendement** : le texte de l'amendement n'est pas lu. Rien ne dit s'il abroge, réécrit ou complète.
  Les verdicts sont des **candidats mécaniques**, pas des qualifications.
- **Deux sauts** : seuls les liens sont suivis ; aucun renvoi n'est lu dans les citants indirects.
- **Données** : une seule projection, celle de la base locale du 9 décembre 2026.

## 7. Suites possibles

1. Adaptateur AN (amendements et dossiers) et Sénat (CSV Ameli, Akoma Ntoso), avec validation de schéma.
2. Extraction de la cible depuis le dispositif, avec les formulations reconnues du paquet `packages/parlement`.
3. Jointure entre le prototype (renvois) et `packages/parlement` (montants), après décision du mainteneur.
4. Contrôle des licences (§2) avant toute republication des données parlementaires.
