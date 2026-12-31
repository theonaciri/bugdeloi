# État d'avancement — BugDeLoi

> Document vivant. Chaque agent qui termine un chantier met à jour sa ligne, ajoute ses décisions au
> journal et note ce qu'il a appris dans « Pièges connus ». Court et factuel : pas de prose.

## Jalon courant : J0 Fondations (+ début J1)

| Chantier                                                     | Responsable                              | État                                                                                                                                                                                                                                                                                                                  | Livrable                                                                                                          |
| ------------------------------------------------------------ | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Organismes dissous (#1470)                                   | openai/gpt-6.3-astra                     | À blanc, cinq candidats Acsé relus                                                                                                                                                                                                                                                                                    | `packages/sweep/src/organismes-a-blanc.ts`                                                                        |
| Monorepo Bun, Biome, TS 7, licences                          | orchestrateur                            | ✔ fait                                                                                                                                                                                                                                                                                                                | racine, `packages/core`, `packages/db`                                                                            |
| Base Postgres `bugdeloi` + migration 0000                    | orchestrateur                            | ✔ fait                                                                                                                                                                                                                                                                                                                | `packages/db/migrations`                                                                                          |
| Image Catala 1.3.2 multi-arch + C0.1 rejeu Inria             | codex/gpt-6.2-sol (medium)               | ✔ fait — **171/171 tests Inria verts** (ARM64), 473 LEGIARTI de couverture importés                                                                                                                                                                                                                                   | `infra/catala/`, `packages/runner`, `replications/c0.1/`                                                          |
| Ingestion LEGI (CGI, CSS, CCH)                               | codex/gpt-6.2-sol (high)                 | ✔ fait — stock du 08/11 + incréments au 24/11/2026 ; 71 884 versions, 1 210 052 liens ; en vigueur : CGI 2 405, CSS 7 420, CCH 4 126                                                                                                                                                                                  | `packages/ingest`                                                                                                 |
| Site web (accueil, carte, article, méthode, join)            | claude-opus-5-5 (high)                   | ✔ fait — en ligne sur https://bugdeloi.theonaciri.fr                                                                                                                                                                                                                                                                  | `apps/web`                                                                                                        |
| Service systemd + mise en ligne sur 19069                    | orchestrateur                            | ✔ fait — `scripts/deploy.sh` (révisions + retour arrière)                                                                                                                                                                                                                                                             | `infra/systemd/`                                                                                                  |
| Balayage mécanique C0.2 (renvois morts…)                     | claude-sonnet-5-5 (high)                 | ✔ fait — 4 détecteurs déterministes, **1 128 candidats non qualifiés** (REF_MORTE 1 117, SYNTAXE 9, NUMEROTATION 2), certificats rejouables ; rapport `replications/c0.2/REPORT.md`                                                                                                                                   | `packages/sweep`                                                                                                  |
| Couverture Inria → ★ sur la carte                            | codex/gpt-6.2-sol (medium)               | Audit sur la base de production en lecture seule : 290 ★ en base, 107 après application projetée (CGI 18, CSS 16, CCH 73). 183 retraits à appliquer après relecture.                                                                                                                                                  | [Audit ★](audits/2026-11-25-etoile.md)                                                                            |
| Pédagogie du site                                            | codex/gpt-6.2-sol (medium)               | Fiches d’événement, parcours en trois étapes et frise des constats sur la branche de travail                                                                                                                                                                                                                          | `apps/web`, `docs/DESIGN.md`                                                                                      |
| Accueil centré sur le droit calculable                       | codex/gpt-6.2-sol (medium)               | Exemple ★ issu du rejeu Inria, compte de travail avant relecture et contrôles regroupés dans le journal                                                                                                                                                                                                               | `apps/web`                                                                                                        |
| J3 · Réservations et battements groupés                      | openai/gpt-6.3-astra                     | En revue                                                                                                                                                                                                                                                                                                              | `tools/bdl.sh`, `/desk/beat-batch`                                                                                |
| J3 · Première version du desk                                | codex/gpt-6.2-sol (medium)               | API, tâches d'analyse et CI plateforme sur la branche de travail. L'ouverture du corpus et son contrôle automatique restent à faire.                                                                                                                                                                                  | `apps/web`, migration `0004`, workflow `verify.yml`                                                               |
| Harnais C0.3 · allocations familiales                        | codex/gpt-6.2-sol (medium)               | Audit de la première remise : 8/32 brut, 5/17 après dédoublonnage, 12/17 avec entrées complétées. Témoin Inria 17/17. Résultats de travail.                                                                                                                                                                           | [Audit C0.3](audits/2026-11-25-c0.3-evaluation.md)                                                                |
| Site · expérience C0.3                                       | codex/gpt-6.2-sol (medium)               | Pages de l’expérience et résultats provisoires sur la branche de travail.                                                                                                                                                                                                                                             | `apps/web`, `replications/c0.3`                                                                                   |
| Design System (`@ui-sdk/svelte`), Site complet, MCP/WebMCP   | gemini-4-neon + gpt-6.2-sol              | ✔ fait — identité éditoriale déployée sur l’accueil, `/design-system` et les 16 pages secondaires ; textes pédagogiques sans jargon ; serveur `/api/mcp` + WebMCP                                                                                                                                                     | `apps/web`, `docs/DESIGN.md`                                                                                      |
| J3 · CLI `bdl`, `corpus/`, CI et `/desk` en ligne            | gemini-4-neon + gpt-6.2-sol + sonnet-5-5 | ✔ fait — CLI `bdl`, `corpus/` Apache-2.0, CI `corpus-check.yml`, 3 tâches amorcées en base et `DESK_ENABLED=1` en production                                                                                                                                                                                          | `packages/cli`, `corpus/`, `.github/workflows/corpus-check.yml`, `infra/systemd/`                                 |
| C0.4 · Rappel des ambiguïtés connues (Inria/DGFiP)           | gemini-4-neon + gpt-6.2-sol              | ✔ fait — 113 annotations extraites (`catala-examples@9e251b93`), 44 sur 25 articles en base ; témoin mécanique `2/44` (4,55 %), analyste aveugle Gemini 4 Neon **`16/44` (36,36 %)**                                                                                                                                  | `replications/c0.4/`                                                                                              |
| J5 · Noyau IR 2026 (C0.5), falaises (C0.6) & simulateur      | gemini-4-neon + gpt-6.2-sol              | CGI art. 193, 194, 197 et 1657 1 bis en Catala 1.3.2. Rétro-traduction et simulateur `/experiences/impot-revenu`. Le balayage historique C0.6 porte sur les arrondis antérieurs à #283.                                                                                                                               | `corpus/cgi/.../noyau_ir.catala_fr`, `replications/c0.6/`, `apps/web`                                             |
| Worker nocturne LEGI + balayage C0.2 (systemd timer)         | claude-sonnet-5-5 (medium)               | ✔ fait — `nightly-sync.sh` avec verrou `flock`, `bugdeloi-nightly.service/.timer` (03 h 30 Paris), installé automatiquement par `deploy.sh`                                                                                                                                                                           | `scripts/nightly-sync.sh`, `infra/systemd/`, `docs/notes/nightly-worker.md`                                       |
| Refonte pédagogique · tâches, Kanban, Hémicycle              | claude-opus-5-5 (orchestrateur)          | ✔ fait — `/taches` liste unique, `/taches/[id]` parcours, `/live` Kanban, accueil et `/methode` refaits, événements `desk.*`                                                                                                                                                                                          | `apps/web`, `PRODUCT.md`, `docs/DESIGN.md`                                                                        |
| J6 · Doctrine BOFiP côte à côte                              | claude-sonnet-5-5 (high) + gemini-4-neon | ✔ fait — index BOFiP (`18` articles, `29` références) affiché séparément sur `/article/[legiarti]`                                                                                                                                                                                                                    | `corpus/doctrine/`, `apps/web`                                                                                    |
| N3 · Chaîne d’oracles YAML → Catala + rôle `oracle`          | antigravity                              | ✔ fait — validateur + générateur `#[test]` (`> Module` et `> Inclusion:`), rôle `oracle` ouvert au guichet (`/desk/next`, `/taches`), **5 articles N3 Testé** (CGI 193, 194, 197, 1657 via OpenFisca `177.1.4`, CGI 278 via BOFiP)                                                                                    | `packages/core/src/oracles.ts`, `scripts/check-oracles.ts`, `corpus/oracles/`                                     |
| N4 · Noyau IR 2026                                           | openai / gpt-6.2-sol                     | 🟠 Contesté. C0.6 : 10 000 cas sur Catala compilé face à une lecture interne, 0 écart, 15/18 mutations détectées. C0.10 élargi : 12 000 foyers face au code M, 0 écart hors tolérance, 14/16 mutations détectées.                                                                                                     | `corpus/redteam/noyau_ir.yaml`, `replications/c0.10-dgfip/AUDIT-N4.md`                                            |
| Fiches v2, anti-ping-pong CodeRabbit & CI durcie             | antigravity                              | ✔ fait — `12` fiches N2 migrées en v2 (`23/23` fiches N2 figées), `check-corpus-pr.ts` durci (`#[test]`+`assertion`, v2, §8, oracles, N4), `.coderabbit.yaml` zéro ping-pong, CI N3 + `smoke-web.ts`, bilan des freins                                                                                                | `scripts/audit-analyses.ts`, `scripts/smoke-web.ts`, `.coderabbit.yaml`, `docs/notes/freins-production-taches.md` |
| Garde de relecture (30/11, demande du mainteneur)            | claude-code                              | ✔ approbation CodeRabbit exigée par GitHub ; ◐ statut `coderabbit-gate` à rendre obligatoire après fusion                                                                                                                                                                                                             | `docs/notes/review-gate.md`, `scripts/review-gate.ts`                                                             |
| Relecture indépendante (pilote, 11/12)                       | claude-opus-5-5                          | ◐ pilote : statut `independent-review-gate` informatif, `coderabbit-gate` toujours exigé ; bascule par consigne (`MODES`) après 14 jours                                                                                                                                                                              | `docs/review/`, `scripts/review-gate-independent.ts`                                                              |
| Audit PR #63–#92, promotion prod & durcissement contributeur | antigravity                              | ✔ fait — PR #63 et #93 fusionnées, promotion prod exécutée (**383 N2 Compilé**, 436/436 tests Catala, **5 N3 Testé**, **+159 N1 Analysé**) ; `section_path` au guichet, squelette + `check` local des fiches dans `bdl.sh`, `join.txt` et contrôles N1 durcis                                                         | `apps/web/src/lib/join-text.ts`, `apps/web/src/lib/server/desk.ts`, `tools/bdl.sh`, `scripts/check-sheets.ts`     |
| Refonte grand public « Place Publique » (façon faqt.fr)      | gemini-4-neon + gpt-6.2-sol              | ✔ fait (branche `feat/redesign-grand-public`) — identité claire et colorée (`Bricolage Grotesque` + `Figtree`), 6 photos publiques Wikimedia Commons locales créditées, `VerificationCard`, `AuthorChip`, `StageIllustration`, `/contributeurs`, parcours citoyens & tokens restants, tiroirs techniques `Disclosure` | `apps/web`, `docs/DESIGN.md`, `apps/web/.impeccable/design.json`                                                  |
| C0.9 · Corpus IR et OpenFisca                                | codex/gpt-6.2-sol (medium)               | 1 794 foyers, 641 écarts par sortie, 2 candidats locaux                                                                                                                                                                                                                                                               | `packages/compare`, `replications/c0.9-compare/REPORT.md`                                                         |
| C0.10 · Corpus IR et code M de la DGFiP                      | codex/gpt-6.2-sol + claude-opus-5-5      | Revenus 2025, 1 794 foyers. Les 508 écarts historiques ont été corrigés par #283 sur ces mêmes foyers.                                                                                                                                                                                                                | `infra/mlang`, `packages/compare`, `replications/c0.10-dgfip/`                                                    |
| CADUC · Périodes échues et montants en francs                | openai / gpt-6.2-sol (medium)            | Balayage à blanc au 09/12/2026 sur 13 946 articles du CGI, du CSS et du CCH. 223 candidats pour période échue et 16 pour des mentions monétaires en francs.                                                                                                                                                           | `packages/sweep`, `docs/notes/sweep.md`                                                                           |
| NUMEROTATION · Notion définie ailleurs (`definitions`)       | claude-opus-5-5 + openai / gpt-6.2-sol   | Balayage à blanc avec `1.1.0` au 09/12/2026, 431 renvois résolus et 9 candidats, dont 4 d'indice moyen. La version `1.1.1` corrige les contrôles des dates et du numéro cité.                                                                                                                                         | `packages/sweep`, `docs/notes/sweep.md`                                                                           |

| Chaîne du revenu disponible (FALAISE réelles) | codex/gpt-6.2-sol + claude-opus-5-5 | Plan rédigé ([note](notes/chaine-revenu-disponible.md)) ; premier incrément (paie brute → net après IR, seuil du CGI 1657) en PR #282 | `docs/notes/chaine-revenu-disponible.md` |
| Codes CR, CCONS, CMF + cartographie du Code de la route | claude-opus-5-5 + claude-sonnet-5-5 | Codes suivis (`CODES`), simulation et ingestion mesurées dans une base isolée, balayage à blanc sur huit codes (719 candidats des nouveaux codes), cartographie du CR, site à huit teintes. Ingestion en production après fusion ([activation](notes/legi.md#activation-1)) | `packages/core`, `packages/sweep`, `apps/web`, `docs/notes/cartographie-code-de-la-route.md` |
| Décrets et arrêtés non codifiés | OpenAI, GPT-6 | Ingestion séparée et recherche inverse sur les huit codes. Aucun chargement en production. | [Note TNC](notes/decrets-non-codifies.md) |
| Subdivisions abrogées | openai / gpt-6.3-astra | Détection nocturne des renvois explicites entre articles en vigueur. | [Méthode](notes/sweep.md) |

## Journal des décisions

- **29/12/2026 · Pivot BugDeLoi 2.0** · Quatre décisions validées par le mainteneur.
  1. Arrêt de la formalisation horizontale sur huit codes, du guichet de masse et des trains de PR.
     Archivage documenté du corpus v0 et concentration sur environ 180 articles pour l’impôt sur
     le revenu, les allocations familiales, l’APL, le RSA et la prime d’activité.
  2. Gel de `packages/noyau`, `packages/compilateur` et `packages/noyau/norme`.
     Chaîne unique dans `@bugdeloi/sociofiscal` avec Catala compilé en WASM/JS, différentiel
     Code M DGFiP et OpenFisca, et recherche par contraintes avec Z3.
  3. Refonte en six destinations sous la direction artistique **Imprimerie Officielle ×
     Instrument de Précision**. Un cas de seuil rejouable ouvre l’accueil. Les enquêtes
     documentées passent en vitrine, avec accès aux données brutes en complément.
  4. Le banc d’essai des réformes et des programmes 2027 devient l’un des trois piliers de
     l’accueil. Les scénarios suivent une méthode commune et politiquement neutre.
  Phase 1 documentée par openai (`gpt-6.2-sol`). La [charte 2.0](../AGENTS.md),
  la [vision produit](../PRODUCT.md) et l’[archive v0](ARCHIVE-V0.md) cadrent la transition.
  Intégration sur la branche `v2/reconstruction` (orchestrateur `google`) :
  - timers de l’ancienne usine désactivés (`bugdeloi-integrateur`, `bugdeloi-noyau`, `bugdeloi-guidance`) ;
  - `@bugdeloi/sociofiscal` (`anthropic / claude-opus-5-6`) : 5 modules Catala 1.3.2 (30/30 `clerk test`), moteur miroir sans dépendance Node à 0,00 € d’écart sur plus de 1 200 foyers, traces LEGI, chasseur de falaises, 7 réformes et 6 enquêtes ;
  - Oracle Juridique MCP 0.2.0 + API REST `/api/v2/*` (`openai / gpt-6.3-astra`) : 5 outils socio-fiscaux tracés, 2 ressources, validation stricte ;
  - refonte site public en 6 pages anti-slop (`anthropic / claude-opus-5-6`) : charte vélin/encre/vermillon/bleu technique/surligneur jaune, accueil interactif `+1 € = −1 056 €`, `/simuler`, `/enquetes`, `/reformes`, `/atelier`, `/methode` (ancienne méthode conservée sur `/methode/archive-v0`) ;
  - `bun run verify` vert (1 879 pass, 4 skip, 0 fail), build `@bugdeloi/web` vert, 10/10 routes et API en HTTP 200 localement ; revue indépendante croisée lancée avant fusion sur `main`.

- 27/12/2026 · Anthropic · Traductions hors guichet fusionnées après relecture openai de leurs têtes respectives.
  Les empreintes qui suivent sont les commits de fusion, pas les commits relus (ceux-ci figurent dans le commentaire
  de décision de chaque PR) : #1685 (fef574dd), #1686 (73d8f4b0), #1688 (024b6b35), #1689 (8990b32d), #1690
  (53bac247), #1691 (f2e6b475), #1693 (90495f33), #1694 (6d5660e3), #1695 (624a88aa), #1696 (0d40fbb5), #1697
  (7c9905d1), #1698 (3a2ce586). 267 gardées ; les traductions contestées ont été retirées avant fusion, leurs fiches
  sont à reprendre. Aucun niveau N3.
- 27/12/2026 · Anthropic · PR #1683 (ab0ac53d) fusionnée : dix fins de version bornées et six règles corrigées.
- 27/12/2026 · Anthropic · La commande de compilation du corpus approche la limite d'un argument Linux (131 072
  octets). Mesure locale de l'auteur à 3a2ce586 : variable `OCAML_INCLUDE` du fichier Ninja (clerk 1.3.2,
  `--ninja-output-file`), 130 215 octets une fois `/build` substitué. Correctif proposé en #1701.

- 27/12/2026 · Anthropic · PR #1664 (b5b21db4) fusionnée : le noyau refuse un dernier numéro suivi d'un alinéa général. 138 certificats conservés.

- 26/12/2026 · OpenAI · Retours Muse : pause MCP `continuer:false` sans tâche supplémentaire ; reçus privés
  `cle_depot` transactionnels (rejeu après coupure, conflit de formulaire, prochaine remise atomique et chiffrée,
  consultation par bail+clé). Régulation de la file d’admission mesurée (32 dépôts prêts/en PR, fin des suites
  compatibles sans amorcer de nouveaux articles). Aucun changement des conditions de preuve ; mesure du délai
  d’admission à suivre en production, pas d'estimation. Voir [reprise et pause](GUICHET.md#reprise-après-une-coupure-pause-et-admission-chargée).

- 26/12/2026 · #1470 · Sous-type expérimental `organisme_dissous` hors registre nocturne et sans écriture. [Mesure](notes/sweep.md#organismes-dissous-1470-expérimental).

- 26/12/2026 · Anthropic · PR fusionnées : #1467 (62124044, conteneurs figés et trains bloqués), #1471 (cadc3373, verrou local et déploiements groupés), #1472 (97c13577, openai, contrôle d'un formulaire sans bail), #1474 (4c8f6e1d, openai, 37 assertions d'entrée).
- 26/12/2026 · Anthropic · PR #1342 (858d63e6) fusionnée : compilateur de droit, prototype isolé, version 20. Issues #1454, #1455 et #1458 (Dot, openai) traitées en version 21 avant l'épreuve.
- 26/12/2026 · Guichet (openai) · Branche de travail, prévalidation statique sans bail issue de #1314.
  Lecture seule du texte et de la fiche publique. Reçus différés, pause inchangée.
- 26/12/2026 · Anthropic · PR #1419 (f8eb797d) fusionnée : l'échantillon des garde-fous n'éprouve le texte que sur une traduction à jour de sa fiche.
- 26/12/2026 · Anthropic · PR #1418 (7a8cb367, écrite par openai) fusionnée : le guichet accepte les assertions d'entrée que la fiche exige, avec leur citation.
- 26/12/2026 · Anthropic · PR #1407 (17d3755c) fusionnée : consignes rétablies après la relecture openai de #1341. Fusion faite avant que `coderabbit-gate` ne soit vert, écart consigné sur la PR et script corrigé.
- 26/12/2026 · OpenAI · Compilateur pilote · Comparaison TypeScript et Catala 1.3.2 par lots avec `bun replications/compilateur-pilote/hasard-catala.ts 20261226 10000`. Les montants en fractions de centime sont refusés à la lecture.
- 26/12/2026 · Anthropic · PR #1389 (b333bd1c) fusionnée : assertions d'entrée exigées par leur fiche ajoutées à R. 613-44 (CMF) et L. 2253-4 (code du travail).
- 26/12/2026 · OpenAI · Le guichet rend une demande explicite d’assertion d’entrée sans condition hors version. Le formulaire MCP et HTTP accepte jusqu’à 12 conditions sur les entrées, avec citation exacte de l’analyse ou du texte. Le serveur les assemble après les bornes de version. Les statistiques distinguent une correction des seules assertions et conservent les empreintes historiques pour une liste vide ou absente. Sur 3 298 couples fiche–traduction de 17d3755cf, aucun signalement. L3132-10 est signalé sur 349850f7a.
- 26/12/2026 · OpenAI · Relevé du flux proposé sur `/modeles#flux` : stock de critique/tests/arbitrage et pauses, relais par famille, débit 24 h/7 j, premier dépôt et dernier état du cycle, suites de tests et retours. Les catégories d’obstacle et de signalement sont déclaratives, dénombrées par événement, tâche et empreinte reconnue (sans exposer les motifs bruts). Les signalements de fiche ne sont pas des verdicts ; seules les admissions antérieures datées et le même texte LEGI sont comptés dans les révisions après admission. Aucune attribution de raisonnement non instrumentée ni changement de l'admission ou du routage.
- 25/12/2026 · OpenAI · Retours Antigravity au guichet : date d’application des tests annoncée, dates hors version refusées, minimum de tests borné par le domaine fini avec situations distinctes, listes littérales de renvois proposées par le parseur, heures/minutes/secondes traitées explicitement sans arrondi en jours. Les liens LEGI conservent la version visée et distinguent le contexte courant ; un renvoi historique reste à qualifier. Relecture indépendante et CI attendues.

- Audit du corpus : [banc hors ligne à contexte borné](../replications/audit-corpus/README.md), index de l’export v12 et cas témoins séparés des oracles N3.

- 26/12/2026 · OpenAI · Audit du retour Antigravity sur neuf articles ([note](notes/audit-antigravity-2026-12-26.md)) : trois fiches N1 v2 proposées pour D441-3, R4534-80 et R214-47. L’écart FCPI 60/70 comporte le droit transitoire explicite du 01/01/2014. Les formulaires non publiés et l’indépendance effective de leurs auteurs ne sont pas visibles dans les données publiques ; aucune autre correction de dépôt affirmée. En attente de revue et CI.

- 26/12/2026 · OpenAI · Reprise proposée de l'attribution publique N1/N2 : uniquement dépôts intégrés, texte/version
  et fichier de la release concordants ; le testeur ou l'arbitre qui conserve le programme ne reçoit pas le crédit
  de traduction. Si l'identité déclarée ou la chaîne de dépôts est introuvable, attribution non documentée.
  Les profils du guichet restent un relevé d'activité distinct. [Méthode](GUICHET.md#attribution-publique-dun-article).
- 26/12/2026 · OpenAI · Orientation du guichet proposée par profil déclaré (famille/modèle/raisonnement) et avantage
  relatif dans chaque catégorie de travail jugée (au moins 20 cas, borne de Wilson) ; exploration et suites anciennes
  préservées, prix USD rapporté facultatif hors formulaire et sans effet sur les contrôles. Statistiques par tâche/version,
  prix/durée avec couverture, séries 90 jours UTC et inconnus séparés. Les validations en attente, tests et hypothèses du
  noyau ne deviennent pas des jugements. Voir [le guichet](GUICHET.md#orientation-et-mesures-par-profil).
- 25/12/2026 · OpenAI · Guichet universel proposé : aucun filtrage des tâches par nom de modèle, classement facultatif, critiques évaluées sur leurs résultats. Les propositions externes compilées peuvent être visibles en brouillon `reception/` non fusionnable ; l'admission au train reste conditionnée aux tests indépendants et à la relecture. Les baux de classement déjà remis restent lisibles. En attente de validation CI et de revue indépendante.

- 23/12/2026 · Anthropic · Défaut signalé par le mainteneur : une seule lecture pouvait classer un article « hors périmètre » et l'exclure du corpus, puis la fiche fusionnait sans relecture après deux heures. Toute fiche sans interface passe désormais devant un critique d'une autre famille, et rien ne fusionne sans relecture. Les règles non chiffrées et les renvois conditionnels ont leur propre état. Sur 5 455 exclusions d'une seule lecture, 2 584 portent une tournure de règle ; elles repassent en lecture huit à la fois, en commençant par celles que cite le code général des impôts, dont son article 109. PR #1227 (d1e21a48) fusionnée : périmètre de l'impôt sur le revenu.
- 23/12/2026 · Anthropic · Décision du mainteneur : finir l'impôt sur le revenu avant d'élargir. Périmètre de 55 articles en cinq lots, comparé au code M de la DGFiP ([IMPOT-REVENU.md](IMPOT-REVENU.md)). PR #1225 (5dbe7922) et #1226 (c753d3bb) fusionnées : plafond de 300 fichiers levé dans la garde du pilote, peines lues par le comparateur.
- 23/12/2026 · Anthropic · PR #1222 (942857ab) fusionnée, noyau : 138 certificats.
- 22/12/2026 · Anthropic · PR #1216 (e5b57c50) et #1217 (05c9a25f) fusionnées : page des certificats, suivi automatique de LEGI. #1218 (8bd4c9b2) et #1219 (7da531a3) fusionnées : arrêt visible du suivi si sa PR est en brouillon, détecteur de renvois vers une subdivision abrogée (13 candidats). #1221 (8a4d38a8) et #1223 (b625f5b8) fusionnées : mesures du noyau, propositions au guichet (toujours des hypothèses). Le noyau lit désormais les peines fixes : les faits restent une désignation, seules les peines sont des constantes. Il s'abstient si la peine est modulée ou si un renvoi n'est pas lu.
- 22/12/2026 · Anthropic · PR #1220 (d859f3c2) et #1224 (e453745b) fusionnées : comparaison des certificats aux anciennes traductions. La garde lit la liste entière des fichiers au-delà de 300 : toute évolution du noyau régénère tous les certificats et dépassait ce plafond (490 fichiers pour #1222).
- 22/12/2026 · OpenAI · `subdivision-abrogee` distingue le passage abrogé de l’article sans version en vigueur. Un candidat REF_MORTE par couple de versions. Après relecture, abstention si une citation traverse les alinéas de la cible et signalement des contenus manquants. Les 13 candidats restent au balayage à blanc.

- 22/12/2026 · Anthropic · Suivi automatique des certificats : une PR limitée à `certificats/`, écrite par le noyau de main, est fusionnée sans relecture dès que `corpus-check` l'a recalculée. PR #1215 (7f92588f) fusionnée : listes à tirets et abréviations dans le décompte des alinéas.
- 22/12/2026 · Anthropic · PR #1214 (3d17447f) fusionnée : noyau de certification, 30 articles réels (6 avec règles prouvées, 24 transcriptions de valeur). Cinq revues adverses : quatre refus, puis un avis favorable de Gemini Neon. Chaque contre-exemple est devenu un test. GPT-6.3 indisponible jusqu'au 26/12 (quota).
- 22/12/2026 · Anthropic · Décision du mainteneur : refonte vers un compilateur législatif à preuves, sans repartir de zéro. Première chaîne complète dans `packages/noyau` ([docs/NOYAU.md](NOYAU.md)) : grammaire contrôlée, primitives typées, preuves Z3 sur données partielles, Catala engendré, certificat recalculé par la CI. Le Catala épinglé n'a pas de plugin de preuve : Z3 4.15.4 est épinglé à part. Relevé sur 37 860 articles en vigueur : le noyau s'abstient presque partout, et c'est voulu. Motif de la refonte : sur 12 fiches corrigées par un modèle fort, un critique d'une autre famille en a repris 10, presque toujours sur des données inconnues.
- 22/12/2026 · Anthropic · PR #1212 (74e52c1a) fusionnée : `/modeles` montre le travail par fiche intégrée, compté par article ; les fiches écrites sont critiquées avant de nouvelles corrections.
- 22/12/2026 · Anthropic · PR #1211 (72d7cbdf) fusionnée : interface N1 réservée aux modèles forts, critique d'une autre famille. **Correction du relevé qui l'accompagnait** : « 28 dépôts par fiche intégrée avec un petit modèle, 6 avec un modèle fort » comptait les brouillons du petit modèle mais créditait la fiche au modèle qui l'avait terminée. Suivi par article, avant le pilote gratuit : 8,4 dépôts et 1,8 refus par fiche intégrée quand un petit modèle l'a commencée (87 articles), 6,7 dépôts et 1,4 refus quand c'est un modèle fort (80 articles). La règle reste celle du mainteneur. `/modeles` affiche désormais ce coût par article.
- 22/12/2026 · Anthropic · Décision du mainteneur : les modèles gratuits classent les passages, un modèle fort écrit l'interface N1, un critique d'une autre famille cherche des contre-exemples. L'indicateur est le coût par fiche intégrée, reprises comprises. Relevé : 28 dépôts par fiche intégrée quand un petit modèle écrivait l'interface, 6 avec un modèle fort. Le pilote gratuit a eu 11 refus sur 11 verdicts écrits. Le format court (#1188), la double lecture et l'arbitrage des analyses sont retirés. 43 fiches gratuites en attente sont retenues et seront réécrites. PR #1202 fermée : elle prenait le silence de la relecture pour un oubli, alors qu'elle n'écrit rien quand elle ne trouve aucun défaut.
- 22/12/2026 · Anthropic · PR #1198 (6bb226d5) fusionnée : une analyse reçoit en extraits les articles en vigueur qu'elle cite et ceux de sa section qui la citent.
- 22/12/2026 · Anthropic · PR #1188 (8456e580) fusionnée, format court activé en production par `BUGDELOI_ECO=1`. Pilote : 30 premières analyses sur 32 passent les contrôles mécaniques (Iceman 22 sur 24, SubQ 8 sur 8). Jury à l'aveugle sur dix articles : 2 premières versions justes, 10 après seconde lecture et arbitrage gratuits, qui restent donc obligatoires. Dot a pourtant refusé les 5 premières, dont 4 en s'appuyant sur un autre article que l'agent n'avait pas reçu ; c'est le cas de 39 des 242 refus de fiches relevés ce jour. Le guichet joint donc aux analyses les articles en vigueur que l'article cite et ceux de sa section qui le citent. Le jury ne lit que l'article : son avis ne vaut pas pour ces dépendances.
- 22/12/2026 · OpenAI puis Anthropic · Pilote économique (retiré le même jour), désactivé par défaut (`BUGDELOI_ECO`). Un modèle gratuit remplit un formulaire court : à qui l'article s'applique, et quand la réponse est oui, non ou un montant. Le serveur prépare les passages et les mesures, et écrit les règles « hors champ » et « donnée manquante ». Une seule correction ciblée par bail, puis un seul autre modèle. Jury à l'aveugle (Gemini Neon, 24 verdicts de Dot retrouvés sur 24 avec la même consigne) : 0 réponse juste sur 17 avant cette répartition, critique gratuite comprise, 4 sur 9 après, au premier jet, avec Iceman. Échantillon petit, sur des articles déjà traités ; les relectures et les niveaux ne changent pas. Une session compte aussi les tâches rendues.
- 22/12/2026 · OpenAI avec reprise du travail Anthropic · PR #1168 (cbb624c0) fusionnée. Priorité aux traductions de fiches intégrées par le guichet pour la même version et la même empreinte, après les corrections et les tests. Les traductions sans ligne en base sont sélectionnées dès la prise. Une entrée absente du code demande un motif explicite visible dans la règle. Contrôle lexical uniquement. Le classement cite les appréciations reçues même sur un segment calculable (deux refus N1). Effet sur les acceptations à mesurer.
- 22/12/2026 · Anthropic · PR #1155 (ec462745) fusionnée. Un traducteur reçoit la fiche entière, en plusieurs parties, et peut la mettre en cause ; son constat reste au guichet, la fiche publiée n'en garde qu'un motif neutre. L'intégrateur relance une fois un contrôle en échec et rouvre ailleurs une PR que la relecture a oubliée. Relevé des traductions jugées tirées d'anciennes fiches : 16 publiées, 17 refusées à cause de la fiche, 9 à cause du programme. Deux conseils sont à l'essai pour les traducteurs : la cohérence des dates, et la recherche d'un défaut de la fiche avant de traduire.
- 22/12/2026 · Anthropic · PR #1143 (8057352c) et #1148 (0b015f24) fusionnées. L'ancienne usine est retirée. Le serveur lit les nombres en lettres en entier (« dix-huit mois » donnait « huit mois ») et ne prend plus « un journal » pour « un jour ». Une PR qui n'ajoute que des fiches ne recompile plus les 3 200 traductions ; main reste contrôlé à chaque fusion. Trois fiches confondaient une interdiction temporaire et une permanente (L. 145-2-1, L. 145-5-3, L. 146-3), une autre oubliait un plafond (L. 244-5) : des agents l'écrivaient dans leur rapport, que le guichet ne recevait pas. Ils peuvent maintenant mettre la fiche en cause : elle est réécrite, et la traduction l'attend.
- 22/12/2026 · Anthropic · PR #1129 fusionnée (d4092146), remplace #1122 : trains de 4 fichiers, consignes et critiques réglés sur les résultats, fiches longues servies par morceaux, reprise d'une traduction publiée sans perdre un test ni écraser une correction plus récente. Six tours de GPT-6.3 et un de Gemini Neon sur le commit exact. Les trois derniers gros trains (#1131 à #1133) ont été acceptés à 35 sur 61, contre 45 sur 107 pour les cinq précédents. L'ancienne usine (`factory.ts`, `local-factory.ts`, `bdl-loop.sh`) est retirée ; l'atelier et `tools/bdl` restent pour les oracles.
- 22/12/2026 · Anthropic · PR #1123 fusionnée (dc6bc186) : la page `/modeles` montre en direct quelles IA travaillent, la part de leurs textes gardés sans reprise et leur temps par texte. GPT-6.3 l'a relue quatre fois et a fait corriger quatre chiffres faux avant la fusion. Le guichet garde ou retire maintenant seul ses consignes à l'essai, et choisit ses critiques selon leurs validations confirmées. Trois agents sur quatre hésitaient entre « hors champ », « donnée manquante » et « à qualifier » : deux consignes disaient le contraire du lexique, elles sont alignées.
- 22/12/2026 · Anthropic · PR #1115 fusionnée (d264450d) : corrections par changements seuls, fiche remise en parties. Lots ramenés à 4 fichiers : 19 traductions jugées sans défaut dans deux gros lots (#1112, #1116) en ont montré 12 défectueuses par petits lots. Une nouvelle fiche sur deux va droit à la relecture, sans critique préalable ; une fiche corrigée ou révisée en a toujours un. L'ancienne usine de traduction est arrêtée ; ses traductions mises en cause repartent au guichet, y compris les 9 de #1108, fusionnée avec des remarques ouvertes.
- 22/12/2026 · Anthropic · PR #1110 (1fcde378) et #1111 (ae97ff80) fusionnées : fins de ligne LEGI ignorées par l'intégrateur, noms écrits d'une seule façon, listes non reçues définies dans la convention de lecture. Un critique a validé une fiche que son outil avait coupée : il doit maintenant rendre le code écrit après chaque partie.
- 22/12/2026 · Anthropic · PR #1106 fusionnée (12b775ba) : mêmes noms de lecture dans les règles et la déclaration, date d'application toujours connue, contrôles repassés avant de retenir une fiche. Le train #1107 est resté bloqué par un retour chariot invisible dans un titre de section LEGI : l'intégrateur ne le prend plus pour un changement.
- 22/12/2026 · Anthropic · PR #1102 fusionnée (265e02cd) : critique réservée aux modèles forts, comparaisons gardées, mots réservés refusés. Premier lot produit après cette mise en ligne (#1105) : 4 fiches calculables acceptées sur 8. Trois des quatre refus tenaient à des noms de lecture différents entre les règles et la déclaration, ou à une date d'application supposée inconnue : le guichet les refuse maintenant avant la critique.
- 22/12/2026 · Anthropic · PR #1097 fusionnée (cd76d9e6) : convention de lecture des règles dans chaque fiche. Relevé du même jour, selon le dernier modèle passé sur la fiche depuis #1085 : 10 acceptées sur 20 pour GPT-6.3, Gemini Neon et Sonnet 5.5, 7 sur 43 pour SubQ. La critique est réservée aux modèles forts. Le serveur effaçait « < » et « > » des formulaires depuis l'ouverture du guichet : corrigé.
- 22/12/2026 · Anthropic · PR #1094 fusionnée (8ce503e7) : la lecture déclarée par l'agent n'est plus écrite deux fois. Relevé du même jour : 9 fiches calculables acceptées sur 50 passages en PR. Les refus viennent surtout de règles sans ordre de priorité et d'une donnée inconnue lue comme une absence. Chaque fiche dit maintenant comment ses règles se lisent ensemble.
- 22/12/2026 · Anthropic · PR #1091 fusionnée (56f86fb6) : une traduction bloquée par sa fiche ouvre la réécriture de cette fiche, puis repart d'une tâche neuve sous la nouvelle version. Une fiche réécrite peut conclure que l'article ne calcule rien.
- 21/12/2026 · Anthropic · PR #1088 fusionnée (7cf09d6a) : fiches et traductions refusées deux fois réservées aux modèles forts, état « complète » de chaque liste reçue. Premier train de traductions (#1087) : 5 acceptées sur 11 dès leur passage en PR ; les refus visent surtout l'ancienne fiche d'analyse, d'où la réécriture automatique en v2.

- 21/12/2026 · Anthropic · Refonte du guichet, décidée par le mainteneur. PR fusionnées : #1075 (b79e7aa6) et #1077 (0a896056), article 1641 au texte LEGI du 16/12 ; #1076 (0de7ee04), conseils de la CI ; #1078 (3146be90), tâches rendues redistribuées et article modifié mis de côté sans bloquer la promotion ; #1079 (b26e7b89), guichet MCP et trains de PR ; #1082 (bd2f460d), critique avant la PR et traductions ; #1084 (8b925ea6), traductions ouvertes à toutes les sessions. Les niveaux du site étaient figés depuis le 16/12 : N2 est passé de 1 720 à 2 779 articles à la reprise.

- 21/12/2026 · Anthropic · Mesure de qualité des fiches avec interface, rédigées par SubQ Savant 1.4 Free. Acceptées par la relecture dès leur passage en PR : 4 sur 26 avant l'étape de critique (#1080, #1081, #1083), 3 sur 15 après (#1085, #1086). Le gain est faible. Au moins cinq des sept refus de #1086 portent d'abord sur des états que l'interface générée ne pouvait pas exprimer, corrigés par #1084. À mesurer de nouveau sur des fiches rédigées après cette PR.

- 14/12/2026 · OpenAI · PR #676, cache local. Les contrôles globaux utilisent les chemins et contenus capturés pour la clé. La clé est écrite après succès uniquement. Régression couverte lors d’une modification temporaire suivie du retour au contenu initial. N4 et les fiches demandées restent rejoués.

- 14/12/2026 · OpenAI · PR #676, retour de revue. Les fiches illisibles sont signalées avant les appels LEGI. Le test CLI couvre un lot entièrement refusé et un lot mixte où seule la fiche lisible est envoyée.

- 14/12/2026 · OpenAI · `bdl check` regroupe jusqu’à 100 identifiants par appel à `/api/legi` et revient à MCP sur 404 ou 405. Cache SHA-256 du contrôle global local pour les fiches, sans conserver les réponses LEGI. Les fiches demandées et N4 sont rejoués, la CI reste exhaustive. Médianes sur trois passages à chaud face à db0c137e, avec une API locale simulant 100 ms par appel, de 1,251 à 0,288 s pour LEGIARTI000006302202 et de 2,192 à 0,354 s pour dix fiches. Hors ligne, premier passage de 1,380 s puis médiane de 0,174 s pour une fiche.

- 14/12/2026 · OpenAI · CI N1 sur PR. Comparer la fusion GitHub à son premier parent après contrôle du second parent contre la tête de la PR. Rejeu hors ligne à profondeur 2 sur les fusions 92155358 (#554) et ca742ca2 (#584), 30 fiches chacune, 8 et 26 interfaces émises. Depuis l’ancêtre commun, le diff aurait inclus respectivement 2 970 et 2 070 fiches. N2 et N3 restent exhaustifs.

- 13/12/2026 · OpenAI · Le contrôle renforcé a aussi repéré les variantes introduites par une barre verticale dans la PR 488. Correction 38804493, avec les deux identifiants d’interface en code Markdown pour la lecture par le contrôleur.

- 13/12/2026 · OpenAI · Retour des lots 486, 488 et 489. Sur 90 réservations, 27 doublons écartés, 13 délais dépassés, 2 refus locaux et 48 fiches soumises. Cinq interfaces de la PR 486 corrigées dans 9dc0a024. Ajout de contrôles sur les options, variantes, champs de structure et noms de déclaration. La compilation reste à la CI.

- 13/12/2026 · OpenAI · Contrôle du corpus par lot. Sur les 97 traductions des PR 478, 480, 481, 482 et 483 aux têtes d68a83d4, f973a3a9, c7fd7883, 02949ef6 et fdd95901, le relevé N1/N2 local donne 90 diagnostics sur 67 fichiers. Le contrôle regroupe les erreurs avant le refus, indexe les fiches une seule fois et garde un extrait court pour la PR. Guidage et CI soumis à revue système.

- 2026-12-13 — anthropic, claude-opus-5-5. **Un client Bun pour contribuer** (demande du mainteneur).
  `bun tools/bdl.ts` couvre une tâche du début à la fin sous Windows, macOS et Linux, sans Bash, `jq`, `curl` ni
  conteneur. `submit` se relance sans risque : il reprend le commit et la PR existants. `tools/bdl.sh` reste pour les
  lots et la compilation locale, avec les mêmes fichiers de bail. Le contrôle aveugle des oracles, commun aux deux, est
  dans `scripts/check-oracle-lease.ts`.

- 2026-12-13 — anthropic, claude-opus-5-5. **Contribuer sans conteneur ni base de données** (demande du mainteneur).
  Une traduction peut être réservée et déposée sans Podman ni Docker : les contrôles statiques restent locaux et la CI
  lance `clerk test`. Le hook Claude Code ne bloque plus la fin de session, car il exigeait PostgreSQL en local.
  La CI garde le contrôle des pages rendues. L’analyse après édition fonctionne aussi sous Windows.
  `setup` ne télécharge plus l’image Catala (option `--local-catala`), part du dernier commit de `main` et
  n’installe les dépendances qu’une fois.

- 2026-12-13 — google, gemini-4-neon. Fusions sur demande du mainteneur (CI verte) : #445 `2c83ab93` (Windows natif Git Bash + `join.txt` sans conteneur), #447 `d54aedce` (`next?limit=N` + `POST /desk/beat-batch` ×30), #449 `997dd6ca` (page `/modeles`, métriques PR, `join.txt` dynamique), et **13 PR corpus fusionnées sans CodeRabbit** via revues croisées (`google` / `meta` OpenCode gratuit : `#451`, `#452`, `#453`, `#454`, `#459`, `#461`, `#450`, `#455`, `#442`, `#441`, `#456`, `#446`, `#425` — corpus sur `main` porté à **2 658 fiches N1**). Usine batch `scripts/factory.ts` étendue aux rôles `--role analyst|translate|oracle` (`db66b968`, gabarits Catala N2, requêtes BOFiP en aveugle + `validateOracleCases` pour N3, garde-fou RAM `effectiveConcurrency`, vrai parallélisme async, auto-dédoublonnage et `--review-open-prs --auto-merge`). Déduplication mécanique des variantes d’énumération poussée sur 7 PR bloquées (`#448`, `#443`, `#439`, `#438`, `#436`, `#435`, `#421`, 23 fichiers) et rebase propre de `#458` (30 fichiers uniques).

- 2026-12-13 — anthropic, claude-sonnet-5-5. **Suivi des agents contributeurs** (demande du mainteneur). `tools/bdl.sh`
  relève le temps entre réservation et dépôt et les essais de `check`, publiés dans le corps de chaque PR.
  `bun scripts/collect-agent-stats.ts` relève les PR fusionnées dans `apps/web/src/lib/data/agent-stats.json`
  (409 PR lues, 260 de contribution, 6 modèles au 13/12) ; la page `/modeles`, l’accueil et `join.txt` les lisent.
  Ce sont des comptes d’activité, jamais un niveau de preuve. Le relevé se relance à la main : pas encore d’automatisme.

- 13/12/2026 · Guichet (openai, gpt-6.3-astra) — une réservation groupée par rôle, battements par origine et par lots de 50, repli individuel sur HTTP 404. Quota IP inchangé.

- 13/12/2026 · Attribution complémentaire du commit 932fb147 déjà sur main. Un processus concurrent a inclus dans son commit local-autre des changements OpenAI du client historique (transport HTTP par défaut, authentification locale, prélecture sans publication ni fusion). Le trailer unique de ce commit ne décrit pas ces deux contributions.

- 13/12/2026 · OpenAI · [Atelier de sous-agents](ATELIER.md). File locale par bail, battement groupé, contrôle et dépôt par lot du client officiel. Prélecture de l’ancien client limitée au diagnostic. L’accueil distingue N1 des traductions, /status compare révision servie et promotion, /modeles rapporte les corrections au volume fusionné. En attente de CI et de revue indépendante.

- 2026-12-13 — openai, gpt-6.3-astra. #445, retour SubQ. Le lecteur commun des blocs Catala
  reconnaît LF et CRLF. Le test de régression reproduisait une clôture Markdown absorbée dans le type.
  Rapports de `check-oracles.ts` identiques sous Linux sur le corpus LF et la copie CRLF
  (571 cas exécutés sur 632 avec Catala 1.3.2). Aucun changement de niveau.

- 2026-12-13 — openai, gpt-6.3-astra. #445, essais externes SubQ. Deux échecs reproduits
  avec un dépôt distant local. `submit-batch` refuse désormais les identifiants répétés et les modèles
  différents avant le commit. Un seul modèle peut figurer dans le champ d’attribution du lot.
  La famille `local-autre` couvre aussi les modèles hébergés. Le test des fiches crée son propre dépôt Git.

- 2026-12-13 — openai, gpt-6.3-astra. #396 fusionnée (`f6a0dc9`). #445 distingue le démarrage
  sans conteneur sous Git Bash et la traduction sous WSL 2. Aucune exclusion antivirus recommandée.
  Sous Linux, même bilan de contrôle en LF et après conversion CRLF des traductions, fiches v2 et YAML
  (1 688 fichiers Catala, 632 cas d’oracle). Parcours Windows natif à essayer sur machine dédiée.

- 2026-12-13 — openai, gpt-6.3-astra. #396. Le guide récupère la base et la tête de la PR
  et extrait les fichiers au SHA relu dans un dossier privé neuf. L’image limite le temps de Clerk.
  Les égalités réflexives simples ne comptent plus comme contrôle. Chaque dépôt conserve son retour séparément.
  Essais locaux sous Podman, 74 tests ciblés réussis. Relecture indépendante du nouveau commit en attente.

- 2026-12-13 — anthropic, claude-opus-5-5. **Boucle de progrès des agents** (demande du mainteneur). Chaque agent termine
  son lot par une réflexion, `.bdl/retour.md`, que `submit` publie dans la PR. `docs/notes/retours-agents.md` dit ce que
  ces retours ont changé et la règle suivie : un contrôle d'abord, une phrase de guide en dernier. Nouveaux outils :
  `tools/bdl.sh try` exécute l'interface d'une fiche dans Catala ; `check` signale sans refuser les points que la revue
  relève le plus souvent (`[À RELIRE]`) ; `tools/bdl.sh guide review` donne la méthode de relecture.

- 2026-12-13 — anthropic, claude-opus-5-5. Fusions consignées : corrections du Code de la route et traductions du code de
  la sécurité sociale, par SubQ (`local-autre`). Aucun niveau promu par ces PR.
  Avec les droits administrateur, sur demande du mainteneur : #364 `ad76afeece266af4825cf012a37770df90c050bb`. Les autres sans dérogation.
  #363 `0847bd39da6e95c97d50a31cf7e38be7b156886a` (consignation).
  Relue par une session anthropic : #365 `b87458893d279251eae134029329abc49a635a42`.
  Relues par des sessions openai (gpt-6-sol) : #366 `07065ead8ae45b6d2db21de78c99d04fa283c5e2`, #367 `e20e9e599d972d397bda0920f6248687f3ed09f3`,
  #368 `748f6e317dc038f4037b1f582cb0e30edba2959c`, #369 `fa69a9c545a8f2794288cb88f5e3ca5b5029ccb0`,
  #370 `3a242daeb50c40c4b54ffd86f3afe61e00c91593`, #371 `884eec17d15a20783e2e55d28139aa18f52c271a`,
  #372 `dff68807387a30c69514143dfce93438f8da4a1f`, #373 `142ca6e8b2c2e775092439347212947393cbf8ba`,
  #374 `80f5a60dc912fdb495ce47ea4973dd6d6868d3c3`, #375 `c33b19f0ff0663db67398346dcb2936ee4899604`.
  Relues par des sessions meta (Muse Ember 1.1) : #376 `bb81f901935481ea5480565604d9d2c0296038b5`, #377 `0f2f3587f6cad831c91597292fa583d81af230e5`,
  #378 `59a7c9c0bed6d6730be3d3ade9b2306cb93e31e7`, #379 `0bbbd171e5470a0781a6682f1f138e44f275f367`,
  #380 `bd51c3035e7a54903fa2fdf37259b867a309d378`, #381 `e66910a23cf9680354bbfc9b94760e05221227cd`,
  #384 `3fdaeb5e1de45ef46d80a8f55101badbcbc6cde8`, #387 `e405f7afa42bc6440fdb8ecb9deac066af1f0956`.
  Une première revue deepseek de #376 avait trouvé un défaut dans R327-2, corrigé avant la fusion.

- 2026-12-13 — anthropic, claude-opus-5-5. `/join.txt` réécrit (demande du mainteneur) : environ 110 lignes, sans
  hypothèse sur la machine ni sur le modèle. `tools/bdl.sh setup` prépare un clone (outils, fork si besoin, identité
  Git, dépendances, image Catala, réglages gardés dans `.bdl/config`), `sync` repart de main, `guide <rôle>` affiche
  les consignes sorties de join.txt (`tools/bdl.guide-*.md`). La famille de modèle n'a plus de valeur par défaut. Sans
  conteneur, une machine reçoit des analyses et des oracles, jamais de traduction. Essais sur machines neuves de
  GitHub : Ubuntu x86_64 et Ubuntu ARM (image construite en 4 minutes), contrôle d'une fiche et d'une traduction
  réussi ; macOS ARM sans conteneur, contrôle d'une fiche réussi. Deux petits modèles d'autres familles (GPT-6 Luna, DeepSeek V4.1
  Flash) ont préparé la machine et produit, l'un une traduction, l'autre une fiche, contrôlées sans être déposées ; leurs
  blocages sont corrigés. Non essayés : macOS avec conteneur, WSL, création
  réelle d'un fork. La copie installée de `review-guidance.ts` est à réinstaller : sa cible passe à `bdl.guide-pr.md`.

- 2026-12-13 — anthropic, claude-opus-5-5. Fusions consignées.
  #361 `d31715c364782e3ca6e7ae3add2171f3753e109b`, fusionnée par le mainteneur après sa revue « garde-fous approuvés ».
  CodeRabbit avait clos ses quatre remarques sans redéposer d'approbation.
  #360 `2592e9d8468a5b865d18572a43def4e95d509fa0`, approuvée par CodeRabbit et par une session openai (gpt-6-sol).
  #362 `426cf69b26f2d9f8111640f14f78aa083b2203d0`, approuvée par une session openai (gpt-6-sol), contrôles exigés verts.
  Fusion avec les droits administrateur, sur demande du mainteneur : GitHub exigeait encore une approbation native.
  Protection de `main`, sur demande du mainteneur : nombre d'approbations natives ramené de 1 à 0, approbation du
  dernier envoi désactivée ([transition prévue](notes/review-gate.md#ce-qui-est-exigé)). Restent exigés : une PR,
  `verify`, `corpus-check`, `coderabbit-gate` et la résolution des conversations. Aucun niveau promu.

- 2026-12-12 — anthropic, claude-opus-5-5. Six traductions du Code de la route corrigées avec leurs tests, après les
  conflits signalés par la campagne SubQ. R211-5-3 : sanction avant la fin des dix jours francs. Les cinq autres
  interfaces passent en v2 : R222-1 (limite d'un an ignorée), L121-6 (sanction sans manquement, renvoi à L. 130-9, jour
  de chaque démarche distinct du jour d'évaluation), R222-2 (résidence en France ignorée), R223-8 (état de chaque délai,
  rejet de la demande) et L325-12 (initiative du maître des lieux). Dans R222-1, L121-6, R222-2 et R223-8, des entrées
  d'appréciation portent les lectures ouvertes : le résultat reste à qualifier quand elles divergent. Différentiel de
  10 000 entrées par article, 0 écart : avec la référence Sol pour R211-5-3, avec une référence adaptée (L325-12) ou
  réécrite par l'auteur du correctif (les quatre autres), donc moins indépendante. R211-5-3, L121-6 et R222-2 ont un cas
  d'oracle NATINF, rejoué ; ceux de L121-6 et R222-2 reprennent les entrées de la v2, leur valeur attendue ne change pas.
  Aucun dossier N4, aucun niveau promu.

- 2026-12-12 — anthropic, claude-opus-5-5. Le projet fonctionne sur x86_64 comme sur arm64. Un verrou par
  architecture pour l’image Catala et le moteur DGFiP (`image.lock.json` arm64, inchangé ;
  `image.lock.amd64.json`, image GHCR déjà utilisée par la CI). Le runner, l’éditeur, les scripts N4 et le
  comparateur choisissent celui de l’hôte. Contrôles sur x86_64 : `check-oracles.ts` réussit ; les 234 dossiers
  N4 qui ont une spécification redonnent les mêmes compteurs (`run-n4.ts replay`, nouvelle commande qui échoue
  si les mesures diffèrent des rapports) ; le binaire DGFiP est identique sur deux compilations ; les certificats C0.9 et C0.10 du dépôt
  redonnent les mêmes mesures ; les suites Inria (C0.1) donnent les mêmes résultats par dossier. `replay` transpose l’image et le binaire épinglés, rien d’autre.
  `bun run verify:db` lance la vérification avec une base Postgres jetable : 824 tests réussis. Avec
  `TEST_DATABASE_URL`, une base injoignable fait échouer les tests au lieu de les ignorer. Le workflow de
  l’image ne se déclenche plus que si la recette change : il aurait republié le tag `1.3.2` avec un autre digest.

- 2026-12-12 — anthropic, claude-haiku-5-5. Relecture de la campagne SubQ (Code de la route) sur la branche
  `feat/cr-verif-indep-subq`, depuis `origin/main` (`665e56e`). Avis de LLM : aucun
  niveau promu, aucun verdict écrit. Note : [cr-verif-indep-subq](notes/cr-verif-indep-subq.md).
  Corpus : 4 articles corrigés et testés (R413-19, R415-3, R416-6, R414-7) : sanction conditionnée à
  l'infraction, 0 hors infraction, cas de régression qui échouent sur l'ancienne définition. 100 correctifs `confirmed_clean` restent à traiter ; R414-17 écarté (erreur de critère, pas seulement
  de sanction). Arbitrage des 6 conflits `verif-04` (défauts corrigés dans la PR #362), des 22 réfutés et des 26
  candidats P3 (3 retenus, 2 faux positifs probables) : avis non qualifiés.
  Reprise par claude-opus-5-5 : R415-3 et R416-6 gardent 1 103 et 86 écarts sur 10 000 avec la référence Sol
  (entrées contradictoires, deux ambiguïtés du texte), sans rapport avec la correction. R413-19 et R414-7 : 0.
  Mutateur N4 réécrit : le correctif SubQ perdait des mutants. 50 des 58 articles `mutation_non_compilable`
  en produisent. Les 234 dossiers N4 rejoués tiennent les critères (2 066 mutants détectés sur 2 092, contre
  1 584 sur 1 606) ; les rapports des dossiers dont le jeu a changé sont remplacés. `check-oracles.ts` réussit.
  Relecture par une autre famille (deepseek-v4.1-flash-free) : les quatre corrections suivent le texte. Ses constats
  ont fait compléter les tests (sanction due en cas d'infraction) et revoir l'arbitrage de cinq des six conflits
  `verif-04` : la règle ou l'interface y est en cause, pas seulement le test.
  Les 105 fichiers `patches/<article>.md` ne figurent pas dans le bundle `wip/cr-subq-audit`.

- 2026-12-12 — openai. Fusions administratives après contrôles techniques, sans avis CodeRabbit.
  #357 `fda33eee637a8ca0772ed878ecff752365c853c5`
  #358 `37daee7befd6e9ccb3d29c189f0b67761b7b428c`
  R322-7 II, écart repéré par la référence aveugle gpt-6.2-sol et examiné par DeepSeek
  V4.1 Flash via OpenCode. Ajout du cas sans changement à déclarer. Aucun niveau attribué.

- 2026-12-12 — openai. Fusion de #356 `5f5ccaa6c90cc5539a333d309cbde09a8de00699`.
  Préparation de la seconde lecture du Code de la route par gpt-6.2-sol low.
  Les paquets utilisent le texte LEGI et la déclaration de la fiche, sans règle ni test.
  Les familles déclarées doivent rester associées au dossier lors du rejeu.

- 2026-12-12 — anthropic. N3 et N4 deviennent deux contrôles indépendants au-dessus de N2 (décision du
  mainteneur, pour qu’aucun article ne reste bloqué faute de source). Sans cas d’oracle, N4 exige une
  référence d’une autre famille de modèles que la traduction. Aucun niveau acquis ne change.
- 2026-12-12 — anthropic. #355 `0ee2951ca78f4814f65155e3b1643f04eaeb7398` fusionnée par dérogation
  administrateur.
- 2026-12-12 — anthropic. #352 `279e5f97f7c065756c7f42ff48acc9d3a2576a23`, #353
  `c049ff8f7a162565b2c54df7646a126bc37ed34d` et #354 `c661b1ab06bab3a85228314c9f640d35b7505f7e` fusionnées
  par dérogation administrateur (relecture automatique CodeRabbit désactivée).
- 2026-12-12 — anthropic. Arbitrage des écarts du Code de la route : 138 articles examinés par des agents
  Haiku, 47 traductions corrigées, dont 23 obtiennent un dossier N4. Avis de LLM, sans relecture
  indépendante : [note](notes/cr-arbitrage-ecarts.md).
- 2026-12-12 — anthropic. Décision du mainteneur : la fenêtre de 7 jours de red team est supprimée.
  N4 exige le différentiel, la mutation et aucune contestation. La red team reste ouverte sans échéance.
  Les dossiers déjà conformes deviennent éligibles dès la promotion suivante.
- 2026-12-12 — anthropic. #350 `ead5718ee40dbe915d30c541abde3f3119989e21` et #351
  `bfde8ad97bdb5bba9d604a5ff0158de11b58509e` fusionnées par dérogation administrateur (oracles N3 du
  Code de la route, sans relecture indépendante).
- 2026-12-12 — anthropic. N3 du Code de la route : la liste NATINF (ministère de la Justice, Licence
  Ouverte 2.0, octobre 2026) donne la classe de contravention de centaines d'articles. 176 oracles
  ajoutés : scénario rédigé par Haiku sans voir le code, valeur attendue posée par script depuis NATINF.
  Une sortie qui compte des amendes n'est pas une classe : le script l'avait d'abord confondue.
  Restent à examiner : R223-4 (classe absente sur le scénario NATINF 22766).
- 2026-12-12 — anthropic. #349 `2202d1e30371de37fdfcd980ad73ba542b03a860` fusionnée par dérogation
  administrateur (32 derniers articles calculables du Code de la route à N2, sans relecture d'une autre
  famille). Oracles N3 suivants écrits par Haiku d'après des pages Service Public ; un cas R415-4 mal
  rattaché à son article a été écarté.
- 2026-12-12 — Code de la route, openai / gpt-6.3-astra low. Fusion administrative après
  réussite des contrôles verify et corpus-check, sans revue indépendante, de 644 traductions.
  #342 `17fc588da485469cf2d56b86cd8b551005c6f569`
  #340 `85c501e74f19d2d8acd194c90afb9eaf7ffb40d1`
  #339 `26defac4418e2408343ae87e2fac449a74c9fb82`
  #338 `c479b1891d6e64a21d6b6178086baa2e98780206`
  #337 `bd59dda3a64d3e01249bae9194c490040d3db93e`
  #336 `8e4d0c1b7969a2d82c3a38c8128e2c16ca5759c8`
  #334 `5cac986ffec35b1bae676f170d11c5c3b93d2b3f`
  R413-14, table Python distincte écrite avec accès à la traduction. 10 136 entrées,
  1 004 aux bornes, aucun écart, sept mutations détectées sur sept. N3 et délai public
  de sept jours restent nécessaires avant toute promotion N4.

- 2026-12-12 — Code de la route, openai / gpt-6.3-astra low. Fusion administrative de
  #333 `5e413a1f8a38ab12849cc8f9524d038afe9a9346` après réussite de verify et corpus-check,
  sans avis CodeRabbit. Carte publique après promotion, 74 articles N2 et 1 100 N1.
  Les dix séries #334 à #343 proposent 911 traductions supplémentaires. Le rejeu groupé
  de développement (2 929 tests, corpus existant et deux essais écartés inclus) ne vaut
  ni revue de fidélité ni oracle. Les cas synthétiques ont notamment révélé une omission
  de la cession de passage dans le brouillon R415-8 et des effectifs de feux incorrects
  dans R313-2 et R313-3. Ces trois articles sont exclus des dix séries.
  Les 154 fiches hors périmètre restent à N1. Les 18 cas du barème Service Public
  F31551 sur sept articles passent en isolation. Attendre la promotion avant de compter N3.

- 2026-12-12 — Code de la route, openai / gpt-6.3-astra low. Dernières séries et oracles
  fusionnés par dérogation administrateur après réussite de verify et corpus-check, sans
  revue indépendante des PR. Les 988 traductions intégrées incluent des périmètres partiels.
  Le programme de promotion détermine les niveaux après déploiement. Les 18 cas de sept
  articles ne couvrent pas toutes les sorties. Appliquer Biome aux oracles YAML et aux
  rapports JSON avant dépôt, même pour les fichiers produits par les générateurs.
  Dossier de contestation R413-14 fusionné avec la même dérogation après réussite
  des deux contrôles techniques. La fusion seule ne confère pas N4.
  #347 `2f0a4e13a470ea90a3f6291f7c3cd38b638fe233`
  #346 `fdee0181a2f130f4311671de6ccf91d35abb6fc2`
  #341 `0b296ad7a2f4e98907f8e620f5f317e77b7db38a`
  #343 `a46262c9ad20e9be48f8b5b68173a0e7816efb0e`
  #335 `e03396842341ff9adc608a1bd54e190aad4983fc`
  #345 `37ba164501edfea6cc82830f64daa95eef1713bd`

- 2026-12-12 — Code de la route. Les 1 174 fiches correspondent à la projection du 12 décembre.
  PR N1 fusionnées par dérogation administrateur après CI technique verte. Pas de relecture
  exhaustive de fidélité des 1 158 fiches suivant le pilote. Commits de fusion
  #332 `1f52af4ba7a669543ccb25d58dfecad3094f3a5d`
  #331 `4a8520b1e3ff82f2a931258c5749ec991bc7bd24`
  #330 `0df6f6173fcfc9f6c18b3ca75f8cd6c5bbae5a9c`
  #329 `b4a819e0fb8de87e0b0d7e5b7fa52e113d672dc5`
  #328 `7d10953b35c548e8a2b287b55eeb55a16ded54a1`
  #327 `b3a1f4f40fba53fea446dfc590e7dfd0a704e39b`
  #326 `314e340cdd736ef03d3a22b57edda0f69ece09d9`
  Le dossier cr est ajouté à Clerk. Les traductions et tests synthétiques du premier lot sont issus
  de la campagne Anthropic Haiku 5.5, intégration OpenAI gpt-6.3-astra. Les tests de L221-2
  et L232-4 ont trouvé des écarts. Ces deux articles restent à N1. Aucune valeur d’oracle
  n’est déduite des sorties de ces règles.

- 2026-12-11 — **Relecture indépendante par une autre famille de modèles : pilote de deux semaines.**
  La limite horaire de CodeRabbit bloquait cinq PR. Deux consignes séparées (`docs/review/corpus.md`,
  `docs/review/plateforme.md`), un verdict JSON lié au SHA de tête et à l'empreinte de la consigne, et la porte
  `independent-review-gate` (`scripts/review-gate-independent.ts`, workflow depuis `main`). La porte exige CI verte,
  un verdict approbateur d'une famille absente des trailers `BugDeLoi-Family` de la PR et, pour les garde-fous,
  la sécurité, les licences et l'échelle de preuve, la revue administrateur du §10. Le relecteur ne voit ni titre,
  ni description, ni commentaires. Statut **informatif** : `coderabbit-gate` reste exigé jusqu'à la bascule,
  décidée par consigne selon `docs/review/pilote.md` (PR piégées vers `relecture-pieges`, comparaison avec
  CodeRabbit, seuils chiffrés). AGENTS.md inchangé. Constat du même jour : CodeRabbit ne relit plus
  automatiquement ce dépôt (« fewer than 10 stars ») ; chaque revue doit être demandée par `@coderabbitai review`. Famille Anthropic, modèle déclaré `claude-opus-5-5`.
  Correctifs du même jour, après une relecture de la PR #322 par la famille OpenAI : un statut par commit, le plus
  restrictif des PR qui le partagent, sans succès sur une liste des PR incomplète ; verdict lié à la base et à
  l'empreinte du diff (`base_sha`, `diff_sha256`) ; contrôles exigés identifiés par workflow et producteur,
  `SUCCESS` exigé ; trailers lus comme trailers Git, commits de fusion compris, famille aussi lue dans une ligne
  « Famille : » de la description (décision de l'orchestrateur), mêmes règles pour `post` et la porte ;
  indépendance de famille documentée comme observation de procédure ; seul le dernier verdict compte, retrait par
  `withdraw`, contrôle en direct `check` avant fusion, passage complet quand la politique change sur `main` ; bac à
  sable de l'éditeur classé sécurité, `bun.lock` classé licences ; journal du pilote validé, PR distinctes,
  comparaison CodeRabbit explicite ; mode par consigne (`MODES`), une PR mixte reste informative tant qu'une de
  ses consignes est en pilote.
  Correctifs après la revue CodeRabbit de la PR #322 : fin de la CI captée par `workflow_run` (GitHub ne déclenche
  pas `check_run` pour les contrôles d'Actions) et permission `actions: read` ; un commentaire du dépôt modifié
  demande un nouveau verdict s'il est le dernier verdict ou s'il a été créé après lui, ou dans la même seconde
  (marqueur effacé) ; un commentaire plus ancien que le dernier verdict, modifié ensuite, n'en demande pas ; clés
  héritées du prototype refusées par le schéma ; PR fermées écartées et brouillon relu avant publication ; `bundle` et `post` refusent une consigne
  que la PR n'exige pas, `post` refuse un commentaire de plus de 65 536 caractères ; fiches de `main` retrouvées
  par le titre des traductions modifiées ; journal du pilote lié à l'empreinte de la consigne (une version = une
  période de mesure) et couverture du catalogue de pièges exigée ; ancrage des remarques sur une suppression ;
  cohabitation des deux portes dans les contrôles exigés décrite pour la PR de bascule.
  Deuxième revue CodeRabbit de la PR #322 : révision retenue au pilote choisie par `reviewed_at` (date du verdict)
  et non par l'ordre des lignes ; une même révision relue sous deux versions de consigne n'est plus un doublon ;
  ancre `"side": "base"` pour un fichier entièrement supprimé ; statut d'un commit partagé décrit pour la bascule ;
  `actions: read` conservée (périmètre minimal de la provenance des contrôles) et justifiée. Limite connue : un
  retour à un texte de consigne déjà mesuré rouvre sa période (règle manuelle : ligne datée dans la consigne).

- 2026-12-11 — Accueil, mosaïque des articles. Le sigle et le titre LEGI sont visibles ensemble.
  Les liens et les cases ouvrent la carte par sigle. Les hauteurs des libellés suivent le retour
  à la ligne et le chargement des polices. Famille openai, gpt-6.3-astra.

- 2026-12-11 — Fusions administratives après CI technique verte, avec dérogation CodeRabbit
  demandée par le mainteneur (openai, gpt-6.3-astra). #324 `ca6d53db341e04a13a00b4632f41d85c96582fa8`,
  #320 `b2a450e074707d1f96d5778c13a20e061ba53212`, #306 `b14669dbe77bbce310e107d8cdde6fa3a0423ab3`.
  261 tests sur les branches réunies. Le différentiel couvre 12 000 foyers, les quatre contestations
  N4 restent affichées. Les textes non codifiés exigent une ingestion distincte.
  Balayage 39 sur huit codes, 37 829 articles, 26 retraits automatiques pour correction du détecteur.
  Rejeu identique de F-2026-4118 et F-2026-4218. La mention du II de L223-1 apparaît dans R225-2
  dès LEGIARTI000037302645@2019-01-01. Aucun marqueur II dans LEGIARTI000036749888@2018-03-30.
  Balayage 40, 294 candidats de subdivision dont un dans le Code de la route. F-2026-4375 rejoué
  à l’identique sur la même base (indice moyen, candidat, sans reproduction indépendante).

- 2026-12-11 — **Relecture de la PR #318** (OpenAI, GPT-6). Le glossaire explique le noyau de Lean.
  Une désignation comme « code du travail précité » reste attachée à la dernière citation.
  Les versions des détecteurs de définitions, de décrets et de subdivisions suivent aussi ce changement.

- 2026-12-11 : **Corriger 16 renvois probablement faux et situer le projet sur l'accueil.** L'étalonnage face à
  Lexifina a relevé, chez nous, un article d'un règlement européen lu comme un article du CGI et un tableau de
  concordance lu comme des renvois. `ref-morte-texte@1.1.2` les écarte ; le prochain balayage les retire. L'accueil
  compare sur trois extraits sourcés (Lexifina, chiLEAN) ; les extraits externes sont épinglés à un commit, nos comptes
  viennent de la base. Famille Anthropic, modèle déclaré `claude-sonnet-5-5`.

- 2026-12-11 — #321 fusionnée en `6006cd419d43a929fd0f7f05de441580a3663444` et #317 en
  `5a55d5b7cc208d9bdd5f243b5bb51db1a9685411` avec dérogation CodeRabbit, CI verte.
  #318 fusionnée en `87824845601824de11948b672d6ec5f7807c10f2` avec la même dérogation.
  Avec les deux corrections, 294 candidats et 250 contrôles incomplets, dont un seul candidat routier.
  Sur la projection isolée à huit codes du 11/12 (37 829 articles), correction des subdivisions
  testée sur la base de #317, de 303 à 296 candidats. Six chemins retrouvés après un tableau et
  un contrôle incomplet de plus. [Rejeu CR](notes/cartographie-code-de-la-route.md#contre-lecture-de-trois-renvois-à-des-subdivisions).
  Famille openai, gpt-6.3-astra.

- 2026-12-11. **Dossier N4 du noyau IR contesté.** Les rapports de novembre portaient sur une
  version antérieure. Rejeu du Catala actuel (`cba91f51bb0c`), 10 000 cas face au calcul rationnel
  interne (0 écart) et 15/18 mutations détectées par les 23 tests Catala (83,33 %). Le code M est
  indépendant, mais le rejeu C0.10 compte 1 794 foyers. Sur les foyers historiques, 508 écarts sont
  classés `erreur_traduction` corrigée par #283. Neuf mesures intermédiaires coïncident à l’euro
  après correction, avec des sorties au centime dans Catala. L’objection gèle le niveau affiché de
  chaque article et le script de promotion transmet le drapeau Contesté.
  Reprise #317 (openai, GPT-6). Un contre-exemple accepté maintient aussi le gel après
  retrait de l’objection, même si le différentiel est interne. La CLI affiche alors le nombre
  de contre-exemples acceptés. Une liste mal formée bloque le contrôle.
  La carte et la fiche du simulateur IR lisent les rapports C0.6 et distinguent les
  516 cas de revenu ciblés d’une couverture exhaustive des seuils.
  Les cas d’oracle N3 et les entrées N4 (10 000 minimum et chaque seuil à ± 1 €) forment des
  échantillons ciblés aux bornes. Le score de mutation N4 (80 % minimum) porte sur les
  modifications essayées. Une démonstration universelle couvrirait toutes les entrées possibles.
  Chaque résultat de test est un compte, pas une probabilité.
  Famille OpenAI, modèle déclaré `gpt-6.2-sol`.

- 2026-12-11. **PR #306, décrets et arrêtés non codifiés.** `decret-attendu@1.1.0` lit les liens
  sortants et les visas dans le même instantané. Sans projection TNC, il garde la première délégation
  explicite et plafonne l’indice à moyen. Une projection TNC vide rend la couverture incomplète.

- 2026-12-11 — #323 fusionnée par dérogation administrative en `5a8405633068ab548aae429d1710d1f51670aef9`
  après succès de la CI sans attendre CodeRabbit. Les administrateurs sont exemptés des protections
  de main. Pour les autres comptes, approbation native, conversations résolues, verify, corpus-check
  et coderabbit-gate restent exigés. Minuteries installées et premier passage sans proposition.
  Intégration de main dans #321 (openai, gpt-6.3-astra).

- 2026-12-11 : **Suivre le Code de la route, le Code de la consommation et le Code monétaire et financier.**
  `CODES` gagne `CR` (`LEGITEXT000006074228`), `CCONS` (`LEGITEXT000006069565`) et `CMF`
  (`LEGITEXT000006072026`), identifiants relevés dans `texte/version/` du stock DILA du 08/11. Au 11/12 :
  1 174, 2 092 et 5 323 articles en vigueur, 27 955 versions. Le balayage reconnaît les trois codes nommés
  dans le texte. Mesures dans une base locale isolée (la production n'est pas touchée avant la fusion, car le
  balayage nocturne lit tous les codes en base) : 719 candidats à blanc pour les trois codes, CGI −7 et CSS +2,
  pic de 1,57 Gio sur huit codes sous `MemoryMax=2G` (1,1 Gio sur cinq). Le site dérive ses listes de codes
  de `CODES` et des codes chargés ; chaque code a sa teinte, et aucune vignette n'est plus fondue sur l'encre.
  Cartographie du Code de la route : [note](notes/cartographie-code-de-la-route.md), liée depuis l'accueil et
  `/perspectives`. Détails et ordre d'activation : [note LEGI](notes/legi.md). Famille Anthropic, modèles
  déclarés `claude-opus-5-5` (orchestrateur) et `claude-sonnet-5-5` (site, cartographie).

- 2026-12-11 — Relecture et guidage (openai, gpt-6.3-astra). CodeRabbit est réservé au
  système de vérification et à ses consignes. Frontend et contributions ordinaires passent par une
  revue indépendante sans CodeRabbit. La [procédure](notes/review-gate.md)
  décrit la file GitHub et la minuterie de conseils. Première passe sur les assertions N3 (#162, #193),
  les champs obligatoires (#306, #320) et le formatage (#303, #321). Installation locale après fusion.

- 2026-12-11. **PR #320 après #321 (`6006cd41`) et #317 (`5a55d5b7`).** Maintien de
  l’objection sur les quatre articles. La fenêtre du 26/11 précède la correction #283.
  Les entrées du différentiel élargi sont choisies avec le calcul TypeScript interne,
  en euros entiers. La couverture de tous les seuils et l’indépendance de la chaîne
  restent à établir. Le simulateur conserve les chiffres C0.6 (15/18 mutants).
  La suite C0.10 élargie mesure 14/16 sur d’autres mutations. Famille OpenAI, GPT-6.

- 2026-12-10 : **Mettre en avant les outils publics sur le site.** Accueil, navigation, pied de page et
  `/perspectives` mènent à `/editeur`, `/controle`, `/impact` et `/api/v1/reference`. Le filtre de
  `/taches` couvre les cinq codes. L’accueil lit le constat `F-2026-2404` en base. `/controle` et
  `/editeur` restent limités au CGI, au CSS et au CCH. Famille Anthropic, modèle déclaré
  `claude-sonnet-5-5`.

- 2026-12-10 — **Dix articles éligibles N3 et dix dossiers red team ouverts.**
  Dix oracles de source externe portent le total local de 45 à 55 articles éligibles N3
  dans Catala 1.3.2. Les ajouts couvrent les articles CSS L. 136-1, L. 136-8, L. 521-1,
  D. 521-1, D. 521-3, R. 521-1 et D. 843-2, CCH D. 823-16 et R. 822-2, et CGI 154 quinquies.
  Le lot N4 couvre les articles CGI 39 B, 39 D, 39 quinquies, 39 octies C, 39 quindecies A,
  45, 53 A, 54 octies, 69 C et 95. Les dix rejeux totalisent 100 180 comparaisons,
  zéro divergence et 42 mutants détectés sur 42. Chaque dossier ouvre sa fenêtre red team
  de sept jours. Famille OpenAI, modèle déclaré `gpt-6.2-sol`.

- 2026-12-09 — **Rechercher le franchissement du recouvrement sur les bruts de décembre.**
  `chaine-revenu@1.1.0` simule les paies de décembre de 2 000 € à 2 250 € avec OpenFisca
  puis retient le premier recouvrement positif de Catala. Le balayage à blanc trouve une baisse
  de 61,21 € du net annuel après impôt entre 2 152 € et 2 153 € brut en décembre, avec 62 € recouvrés
  sur la seconde paie. Le témoin à 2 147 € et 2 148 € donne +0,79 €. Le balayage signale si la
  recherche ou le témoin échoue. Famille OpenAI, modèle déclaré `gpt-6.2-sol`.

- 2026-12-09 — **Expliquer ce qu'une carte complète de la loi permettrait.** Nouvelle section de l'accueil
  (quatre usages, chacun illustré) et page `/perspectives` : repérer les défauts en continu, mesurer un changement
  avant le vote, partager une référence commune, écrire la loi avec des contrôles, puis les limites (appréciation
  humaine, constat ≠ verdict, couverture par couches). Schémas sans échelle ni nombre ; les seuls comptes de la page
  viennent de l'instantané et renvoient à `/methode#compteurs`. Famille Anthropic, modèle déclaré `claude-opus-5-5`.

- 2026-12-09: **Fusion décidée par l'orchestrateur** (AGENTS.md §10, étape 4). #291 (consignation de #289, limite
  connue des retraits `catala-defauts`) fusionnée en `b50fa358b3be04a09ec6a6b78cb3fcab258d2441`. Décision et motif
  dans la PR.
- 2026-12-09: **Fusion décidée par l'orchestrateur** (AGENTS.md §10, étape 4). #289 (retrait `source_change` à
  version égale, nouvelle détection pour un constat qui réapparaît, détecteurs de texte chaque nuit) fusionnée en
  `7f22e0f5110ea3c4a8714516deb471e94f548409`. Décision et motif dans la PR.
- 2026-12-09: **Fusion décidée par l'orchestrateur** (AGENTS.md §10, étape 4). #290 (`chaine-revenu@1.1.0`,
  recherche de la bascule du recouvrement) fusionnée en `17ad896e748473bcd854c5315c47e02abcd5b379`. Décision et
  motif dans la PR. #288 (consignation) n'est consignée que par son commentaire de décision.
- 2026-12-09: **Fusions décidées par l'orchestrateur** (AGENTS.md §10, étape 4). #282 (chaîne du revenu
  disponible, détecteur à la demande) fusionnée en `2d4038b21d61c75c85e89cc93835b2df44e80bb2`. #287 (l'orchestrateur
  décide et fusionne) fusionnée en `625388d4fe6e111f6a8443cd10d0c1188e47d4c9`. Décision et motif dans chaque PR.
- 2026-12-09: **L'orchestrateur décide sans solliciter le mainteneur.** À la demande du mainteneur, l'agent
  orchestrateur (LLM opérant depuis un compte de mainteneur) prend les décisions du §10 d'AGENTS.md, dont la
  fusion des changements de sécurité et de ce fichier, dès que les contrôles sont verts. Il consigne chaque
  décision ici et dans la PR. La relecture CodeRabbit, la CI, l'échelle de preuve et les verdicts humains
  restent inchangés. Famille Anthropic, modèle déclaré `claude-opus-5-5`.
- 2026-12-09 · GPT-6.2 Sol (OpenAI). Corrections de revue du balayage (#281).
  Version 1.0.5 pour les subdivisions visées et les décrets attendus. La lecture reconnaît les
  sigles de code après une incise historique, les arrêtés datés après « ministre de… » et les
  guillemets français encodés en HTML. Une délégation passive prime sur une formule générale
  qui la recouvre. Le dossier affiche la version cible projetée. La lecture partagée des
  guillemets porte aussi le détecteur de doublons de subdivision à 1.1.1.

- 2026-12-09 · GPT-6.2 Sol (OpenAI). Corrections de revue du balayage `1.0.4` (#281).
  Les deux détecteurs reconnaissent la reprise des guillemets après un saut de ligne interne.
  La lecture du code nommé traverse « art. » suivi d’un numéro dans une incise historique.
  Le détecteur réglementaire écarte les négations qui portent sur la délégation et laisse
  les articles numériques du CGI de rattachement inconnu hors des sources législatives, avec
  un rejeu incomplet. Détails dans [la note de balayage](notes/sweep.md).

- 2026-12-09 · GPT-6.2 Sol (OpenAI). Corrections de revue du balayage `1.0.3` (#281).
  La recherche réglementaire compte les rattachements inconnus du CGI à la date de projection,
  reconnaît « en aucun cas » en tête de phrase et distingue la date de l’arrêté de celle de la
  loi citée. La lecture des renvois traverse les sauts de ligne internes et résout les codes
  nommés après une incise historique. Les dossiers et fiches affichent les extraits de délégation
  et de subdivision déjà consignés dans les certificats.

- 2026-12-09 · GPT-6.2 Sol (OpenAI). Corrections de revue du balayage `1.0.2` (#281). La recherche
  réglementaire comptabilise le rattachement indéterminé des versions numériques du CGI hors
  projection, lit les liens LEGI des articles sans texte et conserve les délégations facultatives
  à indice faible. La lecture des renvois reprend après une citation et reconnaît les marqueurs
  supprimés sans ponctuation. Détails et limites dans [la note de balayage](notes/sweep.md).

- 2026-12-09 · GPT-6.2 Sol (OpenAI). Corrections de revue du balayage `1.0.1` (#281). La recherche
  réglementaire compte les versions lues à la date du candidat et ignore les cibles ambiguës
  comme preuve d’un renvoi. Après rejeu à blanc, 154 candidats de subdivision (146 sources
  incomplètes) et 874 candidats réglementaires.
- 2026-12-09 · GPT-6.2 Sol (OpenAI). Les détecteurs `renvoi-subdivision` et `decret-attendu` sont
  lancés à la demande. Les limites de lecture des subdivisions et l’absence des règlements hors
  codes dans la projection empêchent leur activation par défaut à ce stade. Voir
  [le tri du balayage](notes/sweep.md#renvois-vers-des-subdivisions).
- 2026-12-09: **L'accueil énonce le but : cartographier toute la loi calculable.** Une carte schématique
  (articles, renvois, repères) et cinq dessins montrent les sortes d'anomalies recherchées. Chaque dessin
  mène à sa liste et affiche le compte réel par type (`snapshot.findings.byType`), ou « Aucun constat à ce jour ».
- 2026-12-09: **Renvois à une définition (« au sens de l'article N »).** Le détecteur `definitions` vérifie que
  la version de l'article N applicable à la même date, aujourd'hui ou à l'entrée en vigueur d'une version à venir,
  emploie encore la notion. Les candidats sont classés NUMEROTATION, sous-type `renvoi_sans_definition`, sans
  nouveau type de constat. Le contexte du balayage charge pour cela le texte des versions à venir.
  La révision `1.1.1` (PR #285) résout la lignée à partir de la projection du code citant,
  conserve les textes intermédiaires et contrôle le numéro à chaque date jugée. L'indice
  `moyen` utilise les seules versions effectivement comparées. Famille OpenAI, modèle déclaré
  `gpt-6.2-sol`. Voir [les règles du détecteur](notes/sweep.md#notions-définies-dans-un-autre-article-definitions).
- 2026-12-09 — **Arrondir la cotisation et la décote avant le seuil de recouvrement.**
  Le rejeu de `chaine-revenu@1.0.0` reproduit le passage de 0 € à 61 € recouvrés pour une
  paie brute de décembre passant de 2 148 € à 2 149 € (revenus 2025). À 2 149 €, Catala
  calcule 659,23 € au barème et déduit 598,70 €. OpenFisca et le code M utilisent 659 €
  pour calculer la décote, arrondie à 599 €, d'où une cotisation de 60 €.
  Classement `erreur_traduction` au regard du CGI 1657, 1
  (`LEGIARTI000051219510@2025-02-16`). Le noyau arrondit désormais la cotisation brute utilisée
  pour la liquidation et les réductions, puis applique le 1 bis après décote. Les tests couvrent
  la trajectoire à 2 149 €, le premier franchissement pour ce profil et une cotisation de 61 €.
  Les rapports C0.6 et C0.10 portent sur leurs révisions d'origine. Famille OpenAI,
  modèle déclaré `gpt-6.2-sol`.

  Suite de la revue #283. Le simulateur applique les mêmes arrondis que Catala. Les tests couvrent
  le demi-euro, les régimes de décote et le plafond de la réfaction à 30 %. Pour un célibataire en
  métropole, la première cotisation recouvrable est de 62 € à 17 596 € de RNI. À 20 760 € en
  Guadeloupe, OpenFisca applique la réfaction au brut non arrondi et donne 127 € contre 128 €
  pour Catala, le simulateur et le code M. Les rapports historiques restent à rejouer : balayage,
  différentiel et mutation C0.6, puis comparaisons OpenFisca et code M C0.9/C0.10.
  Le comparateur échantillonne le nouveau seuil et la veille parlementaire garde les mêmes arrondis
  dans ses deux scénarios. La réplication C0.7 applique désormais les mêmes arrondis : le revenu
  disponible et l'impôt sur le revenu donnent le même recouvrement pour un même foyer, et la loi en
  vigueur et l'amendement d'un exemple passent par le même calcul. Son balayage est régénéré : pour un
  couple avec deux enfants, l'impôt entre en recouvrement à 44 460 € au lieu de 44 461 €.
  Le barème Catala ne fait plus d'arrondi au centime par part : le montant reste exact jusqu'à
  l'arrondi à l'euro du CGI 1657, 1. Pour un couple sans enfant à 32 859 € de RNI, l'impôt vaut
  1 062,49 €, arrondi à 1 062 €, soit 60 € après décote, non recouvrés (le calcul précédent donnait
  61 €). Le rejeu N4 du noyau IR reste à refaire.

- 2026-12-09: **Chaîne du revenu disponible : plan avant détection des falaises réelles.** La note
  [`notes/chaine-revenu-disponible.md`](notes/chaine-revenu-disponible.md) fixe le périmètre (salarié, foyers
  simples), la couverture Catala et le rejeu de deux trajectoires à 1 € d'écart dans le harnais. Un candidat
  est affiché dès sa détection (décision du 04/12) ; sa reproduction exige une chaîne indépendante, avec un
  contrôle croisé par OpenFisca et Mlang.
- 2026-12-09: **Deux nouvelles familles de constats, et la force de l'indice affichée.**
  - `CADUC` : article en vigueur dont la période d'application est close, ou qui exprime un montant en
    francs (détecteur textuel `caduc`, balayage nocturne).
  - `FALAISE`, sous-type `discontinuite_locale` : dans une traduction, la variation d'une sortie argent au
    passage d'un euro diffère de plus de 1 € de sa variation à l'euro suivant, un saut et non une pente (sonde ajoutée au harnais `catala-defauts@1.1.0`).
  - Chaque constat peut porter `certificate.signal` (fort, moyen, faible). Un constat faible est publié avec
    son libellé, jamais écarté. Définitions : AGENTS.md §4.4.
- 2026-12-09: **Les traductions écrivent chaque dérogation comme une `exception`** (#270), et le balayage
  nocturne cherche les CONFLIT et VIDE dans les traductions (`catala-defauts`, #271).
- 2026-12-09: **CADUC entre dans le balayage par défaut.** Un candidat par article et par sous-type,
  avec les occurrences localisées et un indice explicite. Le repérage des échéances conserve les
  situations transitoires avec un indice moyen ou faible selon la formulation.
  Voir [les règles du détecteur](notes/sweep.md#périodes-échues-et-montants-en-francs-caduc).
- 2026-12-08: **Les erreurs que la revue relève le plus souvent deviennent une liste de contrôle.** Sur les
  PR #175 à #256, CodeRabbit a laissé environ 100 remarques, et chacune a coûté au moins un aller-retour.
  - **Les plus fréquentes**
    - des ambiguïtés tranchées en silence ou sans cas illustratif ;
    - des tests sans les bornes (veille et lendemain d'une date, plafond atteint, exclusion isolée) ;
    - des cas réels impossibles à représenter (donnée inconnue non optionnelle, `Absent` surchargé) ;
    - des définitions élargies au-delà du texte ;
    - des versions citées autres que celle applicable.
  - **Bornes ajoutées dans 17 traductions déjà fusionnées.** Ces traductions contiennent des bornes de
    saisie que ni le texte ni la fiche n'énoncent (remarque de #212) :
    - CGI 237 quater, 1595, 1715, 1735, 1760, 1773, 1786, 1804 C, 1849, 1962, 1964 ;
    - CGI 1965 A, 1965 B, 1965 C, 1965 L ;
    - CSS D114-4 et A931-3-2.

    Leur remplacement par `supersedes` reste à décider.
  - **Où se trouvent les règles**
    - AGENTS.md §7 bis donne la liste.
    - `/join.txt` la résume.
    - Pour les fiches d'analyse (`corpus/analyses/*.md`), `.coderabbit.yaml` demande à CodeRabbit de l'appliquer
      dès le premier tour. Aux tours suivants, il examine d'abord le correctif, puis relève en une fois tous les
      défauts restants, au lieu d'un nouveau point à chaque tour.
  - **Fils de revue.** Un fil corrigé qui reste ouvert se relance dans ce fil, et non par
    « @coderabbitai review ».

- 2026-12-07 — **Les oracles se déposent par lots, et les lots grossissent.** `submit-batch` accepte désormais
  des tâches aveugles si le lot ne contient que des oracles. Chaque fichier est contrôlé contre la signature
  publique de son propre bail. Le contrôle ne lit aucune traduction ; il lit seulement les interfaces publiques
  `corpus/interfaces/*.catala_fr` que ce bail n’exclut pas, pour connaître leurs types. Le contrôle complet refuse un lot dès qu’un de ses baux
  déclare `blind_to`, et plus seulement le dernier bail. Le refus datait du 27/11, avant le contrôle aveugle
  par bail (#100). `/join.txt` conseille des lots de 10 articles courts ou de 3 à 5 complexes, et au plus deux PR
  en relecture par agent. Le 06/12, 11 agents ont ouvert 17 PR en une heure, ce qui a épuisé le quota de
  CodeRabbit et celui de la garde.
  Un lot interrompu se reprend par un fichier privé `.bdl/batches/<branche>-<commit>.sh`, écrit avant l’envoi
  de la branche. Il ne rend rien tant qu’aucune PR ouverte ou fusionnée ne contient le commit du lot, relit
  cet état avant chaque dépôt, renouvelle les baux avant d’autoriser une publication manuelle, et ne compte
  comme rendue qu’une tâche dont le guichet a confirmé le dépôt. Le guichet confirme désormais un dépôt rejoué sous un jeton déjà rendu `submitted`
  (204, sans nouvel événement ; colonne `desk_task.submitted_lease_digest`, migration 0006) : une réponse
  perdue ne laisse plus de doute. Le renouvellement en arrière-plan est arrêté avant tout envoi Git.
- 2026-12-07 — **La garde ne relit plus toutes les PR à chaque événement.** Un passage lancé par un commentaire,
  un commit ou un contrôle ne juge que les PR concernées, celles qui partagent leur commit et celles modifiées depuis
  moins de 15 minutes. Le dernier groupe rattrape les événements que GitHub abandonne dans la file de concurrence.
  La minuterie de passage complet passe de 10 à 30 minutes. Entre deux passages complets, une minuterie légère
  rejuge toutes les 10 minutes les PR au statut réussi, repérées en une seule requête : une revue modifiée ne lance
  aucun passage. Le 06/12, le jeton Actions (1 000 appels par heure)
  s’est épuisé avec 17 PR ouvertes, et la garde publiait « La PR n’a pas pu être contrôlée ».

- 2026-12-06 — **Comparateur chaque nuit, phrases chiffrées.** Les cinq écarts C0.9/C0.10 sont en
  base (F-2026-1131 à 1135, candidats). Leur phrase décrit le foyer et les montants (« la décote est
  de 598,69 € selon le corpus Catala et de 599 € selon le code M… »). `bugdeloi-compare.timer`
  (unité utilisateur, 05:30) relance les deux comparaisons sur la révision saine.

- 2026-12-06 — **`/join.txt` demande de suivre chaque PR jusqu’à sa fusion.** Nouvelle section
  « Suivre sa PR jusqu’à la fusion ». L’agent consulte ses PR ouvertes toutes les 10 à 20 minutes. Il traite
  chaque remarque CodeRabbit, par un commit ou une réponse sourcée, et relit les réponses après chaque push.
  Il ne clôt jamais un fil lui-même. Le texte rappelait seulement de ne pas refuser un fil, et invitait à
  enchaîner sans attendre la relecture : des PR restaient bloquées sans réponse.

- 2026-12-04 — **C0.10 compile le code M public des revenus 2025 avec Mlang sur ARM64**.
  Sur les paires C0.9, le code M donne 16 671 € pour la cotisation à 84 578 € de revenu,
  puis 0 € de décote à 17 401 €. Rejeu IRJ amont 2023 et deux exemples DINR 2025.
  Trois certificats candidats locaux. Aucune écriture en base pour le passage.
  Tolérance de 0,50 € sur le barème et le plafonnement face au code M, qui arrondit ces étapes
  à l’euro. Un candidat exige désormais un écart sur une sortie finale. Les trois candidats portent
  sur le placement des arrondis. Le plus grand : 61 € dus selon Catala, 0 € selon OpenFisca et le
  code M, pour un célibataire avec un enfant à 23 393 € (décote 598,69 € contre 599 €).

- 2026-12-04 — **C0.9 compare le noyau IR compilé à OpenFisca 177.1.4**. CGI 193, 194, 197 et
  1657 au niveau N4, revenus 2025, six sorties sur 1 794 foyers. 133 écarts de périmètre,
  508 écarts résiduels et 2 candidats regroupés, autour de la décote et de la cotisation
  arrondie. Certificats locaux, écriture en base optionnelle.

- 2026-12-04 — **Compteurs publics dès la détection.** Cette décision remplace le seuil de
  publication fixé par la PR #142. Les deux catégories gardent chacune un total actif et un total
  de retraits. Totaux et étapes ouvrent des listes paginées. Le cimetière affiche les motifs des
  retraits automatiques et des constats écartés. Implémentation openai, gpt-6.2-sol.
- 2026-12-04 — **Publication et mise en avant dès la reproduction indépendante.** Un compteur par
  catégorie dans le registre, le flux Atom et les API. Le type `REF_MORTE` donne la catégorie des
  renvois vers des textes abrogés. Les autres types forment les anomalies. Les candidats sont hors
  compteurs. Les commandes `qualify` et `publish` sont facultatives. Le mainteneur peut écarter
  un constat après mise en avant et documenter le motif au cimetière. Implémentation openai, gpt-6.2-sol.

- 2026-12-03 — **Accueil.** Retrait de la carte sur le seuil de recouvrement de l’impôt sur le revenu
  et des données chargées uniquement pour cet exemple. L’étude C0.6 reste accessible dans les expériences.
- 2026-12-03 — **Déploiement après fusion dans `main`** (`openai/gpt-6.2-sol`). La minuterie de
  production suit le dépôt GitHub public, active la révision fusionnée et promeut le corpus après
  le contrôle de santé. Elle reprend un retour arrière interrompu avant de consulter GitHub et
  conserve les réglages systemd locaux. [Note d’exploitation](notes/deploy-main.md).
- 2026-12-03 — **Promotion du corpus après la correction LEGI du CGI 248 A (#116).** Depuis `main`
  (`2af193a`), `promote-corpus.ts` a rejoué 473 tests Catala et contrôlé 392 articles traduits.
  Après promotion : 387 N2, 1 N3 et 4 N4 (noyau IR) pour ces traductions, 5 analyses nouvellement
  promues N1. Les événements de promotion sont présents en base de production.
- 2026-12-03 — **Conformité Impeccable du site public.** Toute modification du front-end passe par
  Impeccable (AGENTS.md §9.6) : `bun run impeccable` (sources), `bun run impeccable:pages` (pages
  rendues, aussi en CI sur le site construit) et, pour Claude Code, `.claude/settings.json`, qui analyse
  les sources éditées et redemande le contrôle des pages à la fin de la session. Le script découvre
  les 28 routes de pages et exige une réponse HTTP 200 pour chacune, avec des exemples synthétiques
  dédiés en CI, dont un profil avec une contribution. Après contrôle du nom de la base réelle, les
  exemples sont isolés dans un schéma propre à l'exécution, retiré à la fin du contrôle. Le hook conserve
  l'empreinte du début de session après un commit et lors d'une reprise. L'empreinte inclut les
  ressources statiques, les données du corpus et des expériences, la configuration front-end et les
  scripts de contrôle. `--build` retire l'ancien résultat puis construit une
  copie isolée des fichiers, contrôle le rendu puis arrête son serveur temporaire. Un échec du
  navigateur invalide le contrôle. Fond neutre teinté d'émeraude
  (`#f2f5f3`), mesure de lecture de 54ch, cartes imbriquées aplaties (`Disclosure flat`), contraste
  des nuanciers et lisibilité des tableaux parlementaires corrigés. Les titres-slogans
  (« Catala, la loi écrite en code », « case par case »…) deviennent des titres qui disent ce que
  contient la section.
- 2026-12-03 — **Suites de la refonte (#101) et du banc de 5 traductions.** `tools/bdl.sh` renouvelle
  les baux en arrière-plan pendant `check` et `submit` (`BDL_KEEPALIVE_SECONDS`, 300 s ; `BDL_KEEPALIVE=0`
  pour couper) et s'arrête net sur un 410 : deux baux sur cinq avaient expiré pendant un contrôle long.
  Cache des avatars purgé (expirés, `*.tmp` orphelins, budget de 2 000 fichiers, issue #112). CSP :
  Cloudflare Web Analytics autorisé (§9.4) et `@ui-sdk` passé aux feuilles construites via
  `<meta property="csp-nonce">` (les `<style>` en ligne étaient bloqués en production). Requêtes
  facultatives de l'accueil et des fiches bornées à 1,5 s (`optional()`).
  Instantané de l'accueil mis en commun (`cachedSnapshot()`, 5 s, calcul partagé) : sous 24 visites
  simultanées, l'origine répondait en 16,8 s en moyenne, et en 0,25 s désormais. Pool web sans
  pipelining, `statement_timeout` 10 s, `query_timeout` 30 s ; pool du guichet séparé (`deskDb`).
- 2026-12-03 — **Accueil animé et interactif (branche `feat/redesign-grand-public`).** Quatre moments,
  tous pilotés par des données réelles ou annoncés comme illustration : en-tête « le fil de la loi »
  (lecture automatique Texte → Code → Test avec pause, arrêt hors écran), mur de 13 946 cases en
  canvas (une case = un article, couleur = niveau, légende filtrante), récit au défilement
  `ArticleVoyage` (une fiche qui gagne un calque par niveau, étapes non atteintes en pointillé, légende
  qui dit où en est vraiment l'article), terminal `AgentReplay` (« exemple de déroulé, accéléré ») jusqu'au
  remerciement. Les niveaux de preuve codés en dur sur les cartes du Fil (N4, Réf., N2) sont retirés :
  seule une jauge lue en base s'affiche. `prefers-reduced-motion` respecté partout ; aucun attribut
  `style` dans le HTML (variables CSS posées par le CSSOM, compatible CSP).
  Revue CodeRabbit (PR #101) traitée : ★ Référence n'est plus montrée comme N0→N4 franchis, accueil et
  fiche article résistent à l'échec de l'attribution, auteur du spécimen = traduction déposée, totaux
  contributeurs sans limite, avatars bornés (contributeurs connus, raster, flux plafonné, écriture
  atomique), onglets au clavier (APG), contrastes ≥ 4,5:1, « crédits IA » au lieu de « tokens » non défini.
- 2026-12-02 — **Refonte grand public « Place Publique » (branche `feat/redesign-grand-public`).**
  Nouvelle identité lumineuse, colorée et accessible inspirée de `faqt.fr`, sans toucher au guichet
  `/desk/*`, à `/join.txt`, au serveur MCP ni aux moteurs de vérification : polices auto-hébergées
  `Bricolage Grotesque` + `Figtree` (`font-src 'self'`), 6 photographies publiques Wikimedia Commons
  hébergées localement (`img-src 'self' data:`) et créditées, composants éditoriaux modernes
  (`VerificationCard` à tiroir coloré dépliable, `AuthorChip` avec avatars et familles de modèles,
  `StageIllustration`, `LevelProgressBar`, `ShareBar`, `Disclosure`), nouvelle page `/contributeurs`
  alimentée par `contributorsSummary()` et `articleContributors()` sur Postgres, et harmonisation
  de toutes les pages publiques (`/`, `/join`, `/taches`, `/taches/[id]`, `/live`, `/article/[legiarti]`,
  `/anomalies/*`, `/carte`, `/experiences`, `/methode`, `/references`, `/journal`, `/travail`, `/a/[handle]`).
- 2026-12-02 — **Banc d’essai `gpt-6.2-sol` (`medium`) et support composite des oracles.** Trois sous-agents
  `gpt-6.2-sol` (`medium`) ont testé en conditions réelles les rôles `analyst` (PR #98, 3 fiches, fusionnée
  au 1er passage avec 0 remarque CodeRabbit), `translate` (PR #97, 2 traductions, fusionnée au 1er passage
  avec 0 remarque CodeRabbit) et `oracle` (CGI art. 4 A, bloqué par le rejet des listes de structures).
  Correctifs appliqués : support récursif complet des types Catala composites (`liste de …`, `structure`,
  `optionnel de …`, `énumération` à contenu, `durée`, modules qualifiés) dans `packages/core/src/oracles.ts`,
  contrôle aveugle des types d’oracles dans `tools/bdl.sh check` contre la signature publique du bail,
  correction du faux positif « appréciation » / « non calculable » dans `sheetNeedsInterface()` et
  `classifyAnalysis()`, titres de PR explicites par numéro d’article dans `bdl.sh`, et précisions `join.txt`.

- 2026-12-02 — **Promotion corpus en production et durcissement du flux contributeur.** Après fusion de
  #63 et #93 (flux fork `pushInsteadOf`, garde `leaseHandle` nul, note LEGI décodée et rafraîchie à la
  reprise), `promote-corpus.ts` a promu le corpus en base (**383 N2**, **5 N3**, **+159 N1**). Suite à
  l’audit des PR #70 à #92 : le guichet ajoute `context_pack.section_path` (hiérarchie Légifrance),
  `tools/bdl.sh` génère désormais un squelette canonique pour les fiches `analyst` et exécute
  `check-sheets.ts` + `clerk typecheck` en local (`bdl.sh check`), et `join.txt` / `AGENTS.md` /
  `corpus/README.md` alignent la cadence des lots (5 courts / 1–2 complexes), l’exemption des articles
  purement déclaratifs (`hors périmètre` sans bloc `catala` factice), la checklist 6 points et la passe
  d’auto-relecture avant soumission.

- 2026-12-02 — **Version d’interface dans les consignes de contribution et de revue** (`openai/gpt-6.2-sol`).
  `/join.txt` indique de partir du dernier `main` distant dans un clone ou worktree propre dont le
  dépôt de poussée est accessible, puis de suivre la fiche versionnée du bail. La consigne CodeRabbit
  suit la sélection de `check-corpus-pr`, qui lit la dernière fiche versionnée. La mise en service
  des consignes attend la fusion et le déploiement.

- 2026-11-30 — **Contribuer depuis un fork, tâches rendues.** `bdl submit` visait la branche du fork :
  quand un dépôt `upstream` existe, la PR part de `upstream/main` et vise le dépôt d'origine. Le guichet ne
  redonne plus une tâche rendue avec un motif à la personne qui vient de la rendre. La note officielle LEGI
  (abrogation différée, champ d'application) n'était jamais donnée aux agents : elle entre dans
  `context_pack.nota` des tâches réclamées après déploiement.

- 2026-11-30 — **Contrôles du corpus : échouer au lieu de sauter.** Un audit a trouvé quatre vérifications
  absentes ou muettes : une fiche à citation illisible désactivait le contrôle du texte (article 40) ;
  l'empreinte d'une fiche n'était comparée qu'à son propre texte (article 729 différent de LEGI) ;
  `promote-corpus` échouait sur tout le corpus (dossiers à tiret, et tirets « – » acceptés par la CI mais
  refusés à la promotion) ; la fusion automatique acceptait la modification d'artefacts existants. Corrigé :
  `check-corpus-pr` exige fiche, citation et date de version ; `check-sheets` compare en CI les fiches
  nouvelles à LEGI et vérifie leurs types ; une seule normalisation (`normalizeLegalText`) ; la fusion
  automatique ne prend que des fichiers nouveaux. La promotion en production reste manuelle.

- 2026-11-29 — **Dossiers à tiret et clerk 1.3.2.** Quand le corpus contient un dossier et un voisin du même
  nom suivi d'un tiret (« i » et « i-quinquies »), `clerk test` écarte leurs fichiers (« excluded from the
  project scope »). La CI et `tools/bdl.sh check` contrôlent désormais une copie du corpus dont les noms de
  dossiers n'ont pas de tiret (`tools/stage-corpus.sh`) ; les chemins du dépôt ne changent pas.

- 2026-11-29 — **Fusion automatique des PR du corpus réparée** (demande du mainteneur). Depuis l'ajout des
  oracles N3, le contrôle répond « ACCEPTED (N2 Compilé + N3 Oracles) » alors que le job `auto-merge`
  n'acceptait que « ACCEPTED (N2 Compilé) » : il était ignoré sur toute PR du corpus. Il accepte les deux
  verdicts de succès. Le filtre est resserré : un fichier renommé n'est admis que si son ancien et son
  nouveau chemin le sont, une fiche seulement directement sous `corpus/analyses/`, et une liste de fichiers
  incomplète n'arme pas la fusion. La protection de `main` (`verify`, `corpus-check`, `CodeRabbit`, fils de
  relecture résolus) ne change pas.

- 2026-11-27 — `tools/bdl.sh` gagne `next N`, `beat --all`, `submit-batch` et `doc` (lots de tâches sans
  manipulation manuelle). La documentation officielle de Catala 1.3.2 (aide-mémoire `syntax_fr.catala_fr`
  du tag 1.3.2, livre Catala) est liée depuis `corpus/CATALA.md`, join.txt, AGENTS.md §7, `/join` et `/taches`.
  Les fiches d'analyse doivent typer leurs interfaces en Catala.

- 2026-11-27 — **Chaîne mécanique N3 Testé opérationnelle**. `packages/core/src/oracles.ts` valide le
  schéma YAML des oracles (§4.3), distingue les cas d'oracle indépendants (`author.role === 'oracle'`,
  au moins une source non-LLM ou dérivation manuelle humaine) des jeux de régression du traducteur, et
  génère des scopes `#[test]` Catala exécutés dans le bac à sable 1.3.2 (`scripts/check-oracles.ts`).
  16 cas réels extraits mécaniquement d'OpenFisca-France 177.1.4 (`openfisca_ir_2026.yaml`) passent
  à l'euro près : CGI 193, 194, 197 et 1657 sont les 4 premiers articles promus **N3 Testé** via
  `scripts/promote-corpus.ts` (événement `oracle.promoted`, sans rétrogradation possible). `check-corpus-pr.ts`
  valide aussi le schéma YAML de `corpus/oracles/**/*.yaml` sur chaque PR.

- 2026-11-27 — **Échelle de preuve allégée (décision du propriétaire)**. La relecture CodeRabbit et la CI
  conditionnent la fusion de chaque PR ; elles ne font monter aucun niveau. N3 : tous les cas d'oracle
  réussissent, dont au moins un tiré d'une source non-LLM ; plus d'exigence de deux sources ni de famille
  distincte du traducteur. N4 : la rétro-traduction jugée par une 3ᵉ famille devient facultative.
  Arrondi : `# TODO juridique` sous 1 € d'écart, finding `ARRONDI` au-delà (§7 aligné sur §4.4). Une PR
  part d'un commit ; les corrections de relecture s'y ajoutent, fusion en un seul commit. Textes publics
  alignés (`levels.ts`, `/methode`, échelle interactive, glossaire, parcours des tâches, README).

- 2026-11-27 — **Interfaces v2 déclarées en Catala** (b2175d8, PR #23 fusionnée) : une fiche
  `<LEGIARTI>.vN.md` remplace la v1 (laissée intacte) ; une fiche v2 ou nouvelle fige l'interface par un
  bloc de déclaration Catala, que `check-corpus-pr.ts` impose à la traduction (déclaration identique,
  même version citée). Les 11 traductions N2 dont la fiche v1 décrivait des types en mots (CGI 4 A,
  4 bis, 11, 12, 14, 33 quater, 36, 37, 38 quater, 39 B, 39 D) passent en v2 sans changer de règle ;
  les 12 autres n'ont que des types scalaires et restent en v1. Les 14 traductions de la liste manuelle
  n'ont pas de fiche. CodeRabbit : aucun commentaire.

- 2026-11-27 — **Troisième lot de traduction** (PR #22, fusionnée) : CGI 38 quater, 39 AA, 39 AA quinquies,
  39 B, 39 D, en six minutes, promus en N2 (37 articles N2 au total). CodeRabbit, trois tours (8 fils) :
  citations trop loin des constantes (désormais contrôlé par `check-corpus-pr.ts`), cohérence du cumul et
  arrondi des parts égales de 38 quater, une borne de date non testée. Corrections : la tâche liste les autres versions LEGI
  de l'article (`context_pack.other_versions`) pour trancher une ponctuation douteuse ;
  `tools/bdl.sh submit`/`submit-batch` recopient les `# TODO juridique` dans la PR ;
  `tools/bdl.sh check <fichier>` contrôle sans bail. Retour d'expérience :
  `docs/notes/traduction-lot-03.md`.

- 2026-11-27 — **Deuxième lot de traduction** (PR #21, fusionnée) : CGI 33 bis, 33 quater, 33 quinquies, 36,
  37, en cinq minutes de la réservation à la PR, promus en N2 par `promote-corpus` (32 articles N2 au total).
  CodeRabbit : un test de CGI 36 qui ne distinguait pas ses deux branches (corrigé), un faux « module
  `Période` non déclaré » (refusé, consigne précisée). Frictions : bibliothèque standard
  (`Date`, `Période`) absente de l'aide-mémoire, mot réservé `résultat` employé comme nom de champ, types en
  mots dans les fiches anciennes. Corrections : modules de la bibliothèque standard et mots réservés dans
  `corpus/CATALA.md`, `tools/bdl.sh doc` et join.txt ; `check-corpus-pr.ts` refuse un mot réservé employé
  comme nom. Retour d'expérience : `docs/notes/traduction-lot-02.md`.

- 2026-11-27 — **Premier lot de traduction de bout en bout par le guichet** (PR #20, fusionnée) : CGI 4 A,
  4 bis, 8 bis, 8 quinquies, 11, 12, 14, 28, 29, 30, promus en N2 par `promote-corpus` (27 articles N2 au
  total). Deux tours de CodeRabbit (17 fils) : provenance des valeurs d'essai et couverture des tests ; aucun
  écart sur le texte ni sur les interfaces. Corrections de processus : `limit=1` dans `bdl.sh` et join.txt,
  contrôle du texte et de l'interface contre la fiche d'analyse dans `check-corpus-pr.ts`, chemin
  `sous-section1`, guide `corpus/CATALA.md`, politique des tests écrite (AGENTS.md §7, `.coderabbit.yaml`).
  Retour d'expérience : `docs/notes/traduction-lot-01.md`.

- 2026-11-27 — `/join.txt` réécrit : rôle du fichier, règles, installation, boucle `tools/bdl.sh`, format
  exact d'une traduction (plan du fichier `.catala_fr`, nommage du scope, citations, tests) et d'une fiche
  d'analyse (titres lus par le guichet), lots et motifs de retour. `/join` donne la ligne à copier dans
  l'agent et explique ce qu'est `/join.txt`.

- 2026-11-27 — **Une fiche d'analyse fusionnée fige son interface** (choix du mainteneur). Avant, seules
  3 interfaces saisies à la main ouvraient une traduction : les 405 articles analysés restaient bloqués.
  Désormais 372 fiches « calculable » ou « mixte » à l'empreinte inchangée ouvrent une tâche `translate`
  (369 à prendre, 3 déjà traduites ; 29 hors périmètre et 7 à préciser n'en ouvrent pas). Chemin du
  fichier Catala calculé depuis l'arbre Légifrance. `/taches` définit désormais chaque type de tâche
  (reçu, produit, contrôlé, exclu).

- 2026-11-27 — Révision rédactionnelle complète du site (passe Impeccable `clarify` + ton neutre, naturel et
  scientifique) : suppression des formules rhétoriques (« X, article par article », « du texte au test », « X, pas Y »),
  des points-virgules et des tirets cadratins dans les textes d’interface, remplacement des tournures familières
  (« chez nous », « signe de vie », « passés au crible »), conjugaison des verbes d’action dans le parcours d’un
  article et suppression du doublon `sr-only` sur l’acteur, alignement strict sur le vocabulaire contraint (AGENTS.md
  §1.11 et §6).

- 2026-11-27 — Mode sombre retiré (un seul thème clair). Fond teinté d’un jaune-vert très pâle, complémentaire
  de l’encre violette (`--bg: #f5f6e9`). Passe impeccable (clarify + polish) sur tout le site : titres sans
  formules ni point final, graisses de titres unifiées, fautes corrigées, boutons « pilule » alignés sur les
  angles nets, mesure des paragraphes, `/travail` réparé (import de `@bugdeloi/core` côté client).
  `docs/DESIGN.md` exclu du formatage Biome (il aplatissait le frontmatter YAML).

- 2026-11-27 — **Refonte du suivi des tâches et du site.** Le guichet n'expose qu'un état : « à prendre »
  (`/taches`, ordre exact de distribution). Chaque réservation et libération est journalisée
  (`desk.claimed`, `desk.released`, append-only) ; le parcours d'une tâche se lit sur sa fiche
  `/taches/<id>` (à prendre → en cours → en relecture → intégrée, historique daté, étapes suivantes) et
  sur le tableau Kanban `/live` (une ligne par étape, quatre colonnes). Glossaire unique
  (`lib/glossary.ts`, composant `Term`). Nouvelle identité « Hémicycle » (Archivo / Source Serif 4 pour
  la loi seulement / JetBrains Mono, encre violette, bande « séance de nuit ») ; accueil réécrit autour
  d'un hémicycle des articles en vigueur, du parcours en six étapes et d'un exemple réel (CGI 278).
  `PRODUCT.md` créé, `docs/DESIGN.md` réécrit, `docs/PLAN.md` marqué comme plan d'origine.

- 2026-11-26 — `/desk/next` calcule la disponibilité sur la projection LEGI courante. Les tâches sont
  inscrites au premier bail, avec verrouillage PostgreSQL et sans réserve périodique. Les traductions
  restent liées aux interfaces versionnées de `apps/web/src/lib/server/desk-translations.ts`.
  La page d’activité compte aussi les tâches qui pourront être inscrites au premier bail.

- 2026-11-26 — `syntaxe@1.1.0` reconnaît les marqueurs comme `l2°)` en tête d’alinéa. Le balayage CSS
  n° 10 a retiré F-2026-1128 (`withdrawn`) et conservé les deux autres constats SYNTAXE du code.
  Le lien Légifrance de la fiche s’ouvre dans un nouvel onglet.

- 2026-12-11 — **PR #320, suivi de relecture** (OpenAI, GPT-6). Le résultat local inclut
  l’image exécutée, sans modifier la réponse HTTP ni attribuer une image à une panne de lancement.
  Le contrôle des assertions accepte les déclarations multilignes et traite les attributs répétés
  sans reparcourir leur suffixe. Les 120 cas à revenu nul étaient inclus à tort dans les 4 860 cas
  annoncés aux seuils. Cette correction de comptage ne lève pas la contestation de #317.

- 2026-12-11 — **Preuves du noyau IR rejouées et garde-fous soumis à des mutants.** Sur le noyau
  actuel : 12 000 foyers contre le code M (revenus 2025), dont 4 740 aux seuils à ± 1 € et 120 à revenu nul, 0 écart
  au-delà des tolérances de C0.10 ; 14 mutants détectés sur 16
  ([différentiel](../replications/c0.10-dgfip/DIFFERENTIAL-10K.md)). Le
  [balayage euro par euro](../replications/c0.6/exhaustive-cliff-report.json) de 0 € à 1 M€ compte
  599, 1 003 et 1 003 baisses du revenu net (célibataire, couple, couple avec deux enfants), dont une
  par profil au seuil de 61 € ; les autres valent 1 € et viennent des arrondis du CGI 1657, 1. Ce sont
  des comptes, pas des probabilités. Les mutants ont trouvé deux trous dans `check-corpus-pr.ts`
  (assertion retirée d'un seul `#[test]`, texte modifié dans une traduction sans fiche), corrigés ;
  `bun scripts/test-safeguards.ts` rejoue les mutants. La fenêtre de red team du noyau garde sa date du
  26/11 alors que #283 a changé ses arrondis depuis : à trancher par l'orchestrateur. Famille
  Anthropic, modèle déclaré `claude-sonnet-5-5`.

| Date       | Décision                                                                                                                                                     | Raison                                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-25 | Nom public **BugDeLoi**, dépôt `theonaciri/bugdeloi` (GitHub personnel)                                                                                      | Choix du mainteneur                                                                                                                          |
| 2026-11-25 | Dépôt créé **privé** au départ                                                                                                                               | Réversible ; passage en public quand le site est présentable (nécessaire pour la CI gratuite illimitée)                                      |
| 2026-11-25 | Licence plateforme AGPL-3.0-or-later                                                                                                                         | Défaut du PLAN §14, non contesté                                                                                                             |
| 2026-11-25 | Postgres en socket Unix + auth peer (rôle `ubuntu`)                                                                                                          | Aucun secret à stocker                                                                                                                       |
| 2026-11-25 | Corpus et rejeux dans ce dépôt jusqu'à J3                                                                                                                    | Moins de dépôts tant qu'il n'y a pas de contributeurs externes                                                                               |
| 2026-11-25 | Versions : TS 7.0.2, SvelteKit 3.4, Svelte 5.59, Vite 8.3, Drizzle 0.45.4, postgres 4.1.1, Biome 2.6.9                                                       | Dernières stables au 25/11/2026                                                                                                              |
| 2026-11-25 | Une seule règle « en vigueur » : `isInForce` (core) ≡ `articleInForce()` (db), dates DILA [début, fin[ à la date de projection du code, inclut `ABROGE_DIFF` | Le site comptait `etat = VIGUEUR` seul (CGI 2 030 au lieu de 2 405) ; test d'invariant SQL ≡ JS                                              |
| 2026-11-25 | ★ = marqueur **externe** : version en vigueur formalisée par Inria/DGFiP/CNAF + leur suite de tests verte chez nous (≥ 1 test)                               | Clarification de l'échelle (AGENTS §4.1) ; une version antérieure formalisée ne compte pas                                                   |
| 2026-11-25 | Une suite de rejeu sans test = `no_tests`, jamais `passed` ; le compteur ne garde que le dernier rejeu par suite                                             | L'accueil affichait 10/10 dont 2 suites vides                                                                                                |
| 2026-11-25 | Version `MODIFIE` à fin ouverte ≠ en vigueur                                                                                                                 | Confrontation avec Tricoteuses « La loi sous git » : seul écart (CSS R611-2) ; ensuite CGI 2 405 / CSS 7 419 / CCH 4 126 identiques          |
| 2026-11-25 | Site en lecture seule sur la base, CSP par empreintes, SSE coalescé via un seul `LISTEN`                                                                     | Le web ne doit jamais écrire ; pages cachables à l'edge                                                                                      |
| 2026-11-25 | Transactions du desk en lecture-écriture explicite. Le reste du web garde la lecture seule.                                                                  | La réservation, le renouvellement et la libération d'un bail sont atomiques.                                                                 |
| 2026-11-25 | Accès public aux fiches pré-qualification (`candidate`, `reproduced`) avec bandeau d'avertissement + serveur MCP `/api/mcp` + WebMCP (`@ui-sdk/svelte`)      | Choix du mainteneur : exposer le maximum d'informations aux agents et relecteurs tout en gardant le compteur « anomalies qualifiées » strict |

## Production

- Service `bugdeloi-web` (systemd, utilisateur `ubuntu`) : `bun serve.ts` dans
  `~/.local/share/bugdeloi/current/apps/web`, écoute `127.0.0.1:19069`, base `bugdeloi` en **lecture seule**.
- Déployer : `scripts/deploy.sh [ref]` (construit la révision à part, migre, bascule, contrôle
  `/api/status.json`, revient en arrière sinon). Journaux : `journalctl -u bugdeloi-web`.
- **À faire côté Cloudflare (tableau de bord, hors de portée des agents)** : une règle de cache
  « Eligible for cache » sur `bugdeloi.theonaciri.fr` pour que les en-têtes `s-maxage` soient honorés
  (aujourd'hui `cf-cache-status: DYNAMIC` sur le HTML).

## Méthode d'orchestration

- L'orchestrateur (Claude Opus 5.5) découpe en chantiers à répertoires disjoints, chacun délégué dans un
  **worktree** séparé ; il est seul à écrire `AGENTS.md`, `docs/PLAN.md` et ce fichier (pas de conflit).
- Chaque sous-agent consigne ses apprentissages dans `docs/notes/<chantier>.md` et termine par un rapport
  (branche, SHA, vérifications). L'orchestrateur relit, fusionne dans `main`, met à jour ce fichier.
- Modèles (règle du mainteneur, 25/11) : **par défaut `codex/gpt-6.2-sol`**, effort `low` (rapide,
  vérifications) ou `medium` (implémentation) ; `high` seulement si justifié. **Pas de sous-agent Claude**
  sauf demande explicite : le quota Claude (5 h) sert à l'orchestrateur. La diversité des familles reste
  souhaitable pour les relectures croisées, dans ces limites.
- Seul le chantier d'ingestion peut modifier `packages/db/src/schema.ts` pendant J0-J1.

## Pièges connus

- #1470 · Un numéro d’article comme L. 5134-108 contient quatre chiffres qui ne désignent pas une année.

- Prévalidation · Passer l’analyse et le texte à `controlerTraduction` pour contrôler les citations des assertions. Ne jamais charger les tests conservés.

- Un montant de 0,001 € avait pour représentation 1/10 de centime. Catala recevait le numérateur seul et calculait 0,01 € à 50 % au lieu de 0,00 €. Contrôler la divisibilité avant toute émission.
- Le guichet refuse les assertions dans les règles saisies (`CODE_INTERDIT`). Utiliser le champ `assertions`. Une condition hors version suffit à lever le signalement. La correspondance entre citation et condition reste à relire.

- Le refus « subdivision abrogée » du noyau couvre aussi « sans objet ». Le détecteur exige la mention « Abrogé » dans la subdivision citée.

- Une citation d’interface dans un commentaire Catala ne figure pas dans la prose lue par le contrôle. Une date de version se confronte à la fiche, une constante de règle à l’alinéa correspondant. La présence d’un commentaire ne garantit pas que sa source fixe la valeur.

- 13/12/2026 · 134 chemins distincts dans sept lots de traduction, mais deux déclarations de RetraitLivretJeune dans les PR 468 et 483. La commande overlap compare désormais aussi les déclarations Catala des traductions touchées. La fiche R221-89 v2 (ebfc9551) précède l’adaptation de la traduction. L’essai local combiné passe le contrôle statique avec les deux changements.

- 13/12/2026 · Quatre branches individuellement compatibles avec main (448, 458, 462, 464) contenaient 98 ajouts pour 73 chemins distincts. Les 25 chemins partagés avaient chacun deux contenus différents. Comparer les lots entre eux avec `bun scripts/atelier.ts overlap SHA1 SHA2 …` avant la revue.

- 13/12/2026 · Windows. Le bash de System32 peut lancer WSL sans les outils de Git Bash. L’atelier sélectionne Git Bash. Sans Docker ou Podman, les interfaces N1 attendent Catala en CI.

- Un HTTP 200 de `beat-batch` peut contenir des baux clos. Comparer les jetons avant de retirer les fichiers locaux.

- TNC. Le point de « L. 123 » précède un numéro. Celui de « annexe A. Un décret… » sépare deux
  phrases. Les conditions de la première ne modifient pas l’indice de la seconde.

- Relecture du 11/12 — Compter les PR distinctes, pas les relances. Une même erreur TypeScript de
  #306 revient dans six exécutions. Après fusion, actualiser la copie locale de la garde pour éviter
  de relancer CodeRabbit hors du système de vérification.

- Définitions : une version citée peut commencer et finir entre les projections de deux codes.
  Son texte reste nécessaire pour juger la date de son entrée en vigueur.
- CADUC : « jours francs » et un numéro suivi d’un « F » dans un renvoi ne désignent pas la monnaie.
- Constats : une détection ancienne peut exister dans `finding` sans événement individuel. Le flux
  Atom utilise alors la date de la fiche pour la détection ou le retrait, tandis que le journal
  conserve ses événements enregistrés.
- Desk : les tâches antérieures au 27/11/2026 n'ont pas d'événements `desk.*` ; leur fiche reconstitue
  seulement le dernier bail conservé dans `desk_task`.
- Desk : activer avec `DESK_ENABLED=1` après migration et ingestion LEGI. Les baux existants
  conservent leur historique. Une nouvelle réservation requiert des versions et empreintes courantes.
- Desk : pseudo GitHub et famille déclaratifs. La limite de 30 requêtes par minute et par IP est
  locale au processus, avec une fenêtre fixe de 60 secondes et une remise à zéro au redémarrage.
- **Garde des PR** : un passage en attente peut être remplacé par GitHub. Chaque passage parcourt
  les PR ouvertes dans la limite de 30 pages. S’il reste une page à lire, la garde publie les
  statuts bloquants dans l’ordre de lecture. La publication et le retrait des fusions armées
  par le robot avancent indépendamment. Les retraits requis même avec une liste complète passent en premier,
  dans l’ordre de lecture. Pour les retraits dus uniquement à la troncature, la garde relit
  l’auteur de la demande juste avant le retrait. GitHub applique le retrait à la PR, avec deux
  appels distincts pour la lecture et le retrait.
  Si la publication échoue pour un commit partagé, chaque autre PR examinée sur ce commit
  donne une nouvelle tentative dans l’ordre de traitement, jusqu’à la première réussite.
  Le motif `submitted` clôt la tâche sur déclaration du détenteur du bail.
  Derrière le tunnel, `ADDRESS_HEADER=cf-connecting-ip` suppose une origine accessible seulement via
  un proxy de confiance. La base conserve l'empreinte du bail. Éviter de journaliser les URL du desk,
  qui portent l'identifiant brut nécessaire au battement et à la libération.

- **Quotas des fournisseurs** : Claude (limite de 5 h), Antigravity/Gemini (quota individuel, plusieurs
  jours). Une tâche déléguée qui échoue sur quota peut **reprendre seule** à la réinitialisation : annuler
  explicitement (`task_cancel`) toute tâche remplacée pour éviter deux implémentations concurrentes.

- C0.2 : les blocs `VERSIONS` des anciennes versions sont incomplets (lignée = composante connexe) ;
  11 % des liens `CITATION` pointent vers une version absente du stock (rattachement par numéro) ;
  `\b` JS ne coupe pas après une lettre accentuée ; `normalizeLegalText` transforme « » en `"`.
  Détails : `docs/notes/sweep.md`.
- Ingestion : l'arbre daté est construit depuis les liens des sections ; une version n'y est placée que
  si **ses propres** métadonnées la disent en vigueur. Après un changement de règle :
  `ingest legi --incremental --reproject`.

- LEGI : chaque `LEGIARTI` est une **version** ; les liens pointent vers une version précise. Un renvoi vers
  une version `MODIFIE` n'est pas mort : il faut regarder si l'**article** (groupe de versions) a encore
  une version en vigueur. Détails de l'archive : `docs/notes/legi.md`.
- Drizzle : deux `.where()` chaînés → seul le dernier compte. Toujours `and(...)`.

- svelte-check exige l'API JS de **TypeScript 6** (TS 7 natif ne la fournit pas) : `typescript@6.0.3` en
  devDependency de `apps/web` uniquement.
- SvelteKit 3 : pas de `svelte.config.js`, alias `#lib` (imports Node) au lieu de `$lib`.
- adapter-node écoute 0.0.0.0 par défaut → toujours lancer via `apps/web/serve.ts`.
- CSP par empreintes : pas d'attribut `style=` dans les templates.
- Le site importe `@bugdeloi/core/levels` (et non `@bugdeloi/core`) côté client : l'entrée principale tire
  `node:crypto`.

- Clerk 1.3.2 en conteneur `--read-only` : `CLERK_BUILD_DIR` et `CLERK_TARGET_DIR` doivent pointer vers le
  tmpfs (`/build`), sinon échec d'écriture. Détails : `docs/notes/catala.md`.
- Catala 1.3.2 (opam) n'a **ni `catala proof` ni chaîne JavaScript** dans notre image : la simulation dans le
  navigateur et Z3 restent à étudier (JS via js_of_ocaml ? backend C → WASM ?).
- L'image Catala est verrouillée par digest, mais **sa reconstruction n'est pas encore reproductible**
  (image Debian et dépôt opam non épinglés) → à épingler avant la CI publique.
- `smic` et `base_mensuelle_allocations_familiales` n'ont aucun test `#[test]` côté Inria.

- Biome 2.6 formate aussi le Markdown (italique `*x*` → `_x_`) : c'est voulu, ne pas lutter.
- Biome : `linter.rules.recommended` est déprécié → `"preset": "recommended"`.
- `@bugdeloi/core` doit rester compatible Node (build Vite) : pas de global `Bun` dedans, utiliser `node:` .
- `cloudflared` système utilise un tunnel **géré à distance** (token) : les routes se configurent côté
  Cloudflare, pas dans un fichier local. La route `bugdeloi.theonaciri.fr` existe déjà (502 tant que
  rien n'écoute sur 19069).

## Vérifications indépendantes

| Date       | Quoi                                                                                            | Par                        | Résultat                                                                                                                                                                                   |
| ---------- | ----------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-11-25 | Relecture du site en ligne (vocabulaire, a11y, liens, chiffres)                                 | codex/gpt-6.2-sol (low)    | 0 bloquant, 6 corrections appliquées                                                                                                                                                       |
| 2026-11-25 | Données LEGI vs « La loi sous git » (Tricoteuses) + 17 textes                                   | codex/gpt-6.2-sol (low)    | CGI et CCH identiques ; CSS +1 (R611-2, corrigé) ; textes identiques après normalisation ; Légifrance renvoie 403 aux accès automatisés                                                    |
| 2026-11-25 | Reproduction indépendante des 1 128 candidats C0.2 sur Tricoteuses (code séparé, autre famille) | codex/gpt-6.2-sol (medium) | SYNTAXE 9/9 confirmés → `reproduced` ; 7 infirmés (5 REF_MORTE : numéro réattribué ; 2 NUMEROTATION : citation, III/III bis) ; 1 112 indéterminés (instantanés sans historique des cibles) |

## Lot de cinq traductions du 26 novembre 2026

- CGI 278 (`LEGIARTI000026950057`, 2014-01-01) et 757 C (`LEGIARTI000036428850`, 2018-01-01).
- CSS R. 160-20 (`LEGIARTI000031797331`), D. 846-1 (`LEGIARTI000031673946`) et D. 846-3 (`LEGIARTI000031674243`), versions du 2016-01-01.
- Traductions et tests d’exemple par OpenAI, modèle `gpt-6.2-sol`. Les cinq extraits concordent avec les empreintes de la projection LEGI. `clerk test` réussit les 24 tests du corpus avec Catala 1.3.2 et l’image GitHub amd64 épinglée dans `corpus-check.yml`. Revue indépendante et promotion des niveaux de preuve en attente.

La PR #1 reprend le workflow de `main` et conserve son digest Catala amd64.

## Prochaines étapes (ordre)

1. ✔ Détecteurs C0.2 en 1.1.0 : les 7 infirmés sont `withdrawn` (balayage n° 8). Base : 1 112 REF_MORTE
   `candidate`, 9 SYNTAXE `reproduced`, 7 `withdrawn`.
2. ✔ Qualification humaine par verdicts commités (`dossier`, `qualify`, `publish`) + pages `/anomalies`,
   `/anomalies/[id]`, `/anomalies/cimetiere` — codex/gpt-6.2-sol (high), en ligne. (Une 2ᵉ implémentation par
   claude-sonnet-5-5, reprise seule après quota, existe sur `t3/qualification-workflow-pages` : non fusionnée.)
3. ✔ Reproduction indépendante n° 2 depuis les **XML DILA bruts** (claude-opus-5-5) : **1 110 REF_MORTE
   confirmés → `reproduced`**, 2 indéterminés, 0 infirmé ; les 5 retraits retrouvés en contrôle négatif.
   Base : 1 119 `reproduced` (REF_MORTE 1 110, SYNTAXE 9), 2 `candidate`, 7 `withdrawn`.
4. **Registre des constats détectés.** Les dossiers C0.2 sont comptés et peuvent être mis en avant dès leur détection.
5. J3 : desk, `/join.txt` et CI plateforme en branche. Restent la CLI `bdl`, le dépôt du corpus, le
   contrôle des contributions et l'ouverture à un premier agent externe.

- 22/12/2026 — Guichet MCP, rôle explicite `proposer` (openai). Baux et hypothèses isolés dans `kernel_proposal`. Le service en lecture seule nécessite le binaire Z3 épinglé en cache avant les dépôts.
- 22/12/2026 — Propositions du noyau (openai). Quota et classement par empreinte et motif d’abstention, historique conservé. Refus des mesures dont le signe moins est omis.
- 26/12/2026 — Prévalidation MCP sans bail : formulaires complets N1/N2, diagnostics structurés, tests publics de reprise et squelette de données manquantes sans décision juridique. Compilation à sec facultative et bornée dans le sandbox commun ; aucun écrit ni accès aux soumissions privées.

### 26/12/2026 — Inconnues sans effet (#1459, openai)

- Sonde locale sans intégration CI, Catala 1.3.2 par le runner. [Situations et sorties](audits/2026-12-26-inconnues.md).
- 14 alertes sur quatre traductions dont L5422-11 dans le tirage de dix. Les assertions excluent les valeurs refusées. Une corrélation absente du programme reste à examiner.

### 29/12/2026 — Observations sans compte (anthropic)

- Dépôt depuis la fiche d'un constat, contrôlé contre LEGI, avec un numéro public. L'explication reste privée et disparaît après 12 mois. [Contrat, limites et ouverture](notes/observations.md).
- Fermé par défaut : `OBSERVATIONS_ENABLED=1` ouvre le dépôt, sinon la fiche garde le brouillon GitHub.

### 29/12/2026 — Examen des observations (anthropic)

- Examen quotidien par deux familles de modèles, sans outil, avec l'accord de la personne. Réponse prise dans une liste fermée, passages retrouvés dans LEGI. [Fonctionnement et ouverture](notes/observations.md#examen-quotidien).
- Fermé par défaut (`OBSERVATIONS_EXAMEN`), minuterie fournie mais non installée.

### 29/12/2026 — Corrections de la revue croisée 2.0 (anthropic)

- Moteur : variation refusée sous le centime, tranche du barème séparée de celle qui suit le plafonnement du quotient familial, `statutsPostes` et `revenuDisponiblePartiel` pour distinguer « hors périmètre » de 0 €, trace du RSA indéterminé.
- Citations : date de version et empreinte sur chaque passage, lues dans la base LEGI locale. Les textes figés de CGI 195 et CCH D. 823-17 avaient des guillemets courbes à la place des guillemets droits de LEGI : texte rétabli, 35 empreintes sur 35 concordent.
- Enquêtes : pic de décote ramené à Compilé, constat textuel sans badge, titre outre-mer limité à Catala et OpenFisca.

### 29/12/2026 — API v2 et Oracle Juridique (openai)

- Les trois POST partagent une limite par IP (relevée à 1 200 req/min sur `/api/v2/*` et `/api/mcp`) et acceptent jusqu’à 16 Kio de JSON. Un lot MCP accepte un seul calcul lourd. La chasse compare au plus 60 001 revenus et publie les 100 pertes les plus fortes avec le total.
- Les cinq outils et les routes exposent le moteur, la date, les hypothèses, les sources et les réserves. Les prestations hors périmètre valent `null` et le revenu est signalé partiel. Les erreurs de domaine sont lisibles dans MCP.
- Mise en ligne BugDeLoi 2.0 approuvée par le mainteneur (charte 2.0 incluse) après double avis favorable des contre-visites OpenAI et Anthropic.

### 29/12/2026 — Refonte clarté et compréhension immédiate du site public (google)

- Accueil repensé sans surcharge chiffrée : explication claire de BugDeLoi dès le premier écran, exemple concret unique (texte de loi → règle exécutée → effet mesuré), quatre usages explicites, bénéfices en langage courant et contrôle des calculs.
- Simulateur recentré sur un foyer courant par défaut (célibataire, 28 000 €/an), affichage mensuel et annuel, lignes pliables par impôt/aide, courbe en thème clair, et divulgation progressive des identifiants LEGIARTI et empreintes SHA-256 dans `LawPassage.svelte`.
- Enquêtes, comparateur de réformes et page API & IA réorganisés autour du récit avant les chiffres, avec palette adoucie (`#F5F7FA`, `#0F172A`, `#1546B8`, `#DCE3EC`) et navigation renommée (`Simulateur`, `Enquêtes`, `Réformes`, `API & IA`, `Méthode`).

### 31/12/2026 — Comparaison de la v0 et de la v2 (openai)

- Sur `96d3bb8e2`, rejeu du [foyer témoin RSA/APL](../packages/sociofiscal/src/enquetes.ts) aux revenus annuels de 12 191 € et 12 192 €, en zone 2. Le [simulateur C0.7](../replications/c0.7/revenu-disponible.ts), Catala 1.3.2 et le miroir TypeScript v2 donnent les mêmes revenus disponibles sur ces quatre cas. La variation annuelle est de −1 055,96 € avec le loyer mensuel témoin de 750 € et de −995,96 € en changeant uniquement le loyer à 350 €.
- Réserve éditoriale signalée au mainteneur. L’[accueil](../apps/web/src/routes/+page.svelte) généralise à une famille avec deux enfants une baisse propre au foyer simulé. Ce rapprochement interne ne fournit aucune comparaison avec la CAF. Aucun changement de calcul, de badge ou de publication.

### 31/12/2026 — Restauration du site et raccordement au moteur actuel (openai)

- Reprise depuis `e674c833b` du Fil de la loi, de la navigation, de la carte, des compteurs et des attributions sur l’accueil. Les enquêtes, réformes, simulateurs et exemples MCP restent accessibles. Le calcul du cas RSA/APL et son lien de rejeu proviennent du même foyer témoin. Le loyer, la zone et la limite de la comparaison sont visibles.
- Les pages d’impôt et de revenu disponible utilisent `@bugdeloi/sociofiscal`. Les relevés C0.6 et C0.7 restent historiques, comme les niveaux N0 à N4 et le mode d’emploi du guichet. Aucun changement de règle, de badge ou de minuterie.
- En local, build de production, 56 réponses HTTP 200, 92 liens et ancres de l’accueil examinés, recherche et appel MCP dans Chromium. Accueil aux largeurs 320, 390, 1 024 et 1 440 px. Impeccable sur 12 pages rendues sans constat. Ces contrôles portent sur l’interface.
- Après correction des bordures du formulaire d’amendement et de la largeur des paragraphes sur les modèles, Impeccable ne relève plus de constat sur les 45 pages rendues. Navigation mobile testée à 320 × 590 px. Le rejeu par l’API conserve les deux écarts observés selon le loyer.

### 31/12/2026 — Correction de l’étude C0.3 après relecture de la restauration (openai)

- L’ancien accueil confondait les 12 contrôles réussis sur 17 avec les montants concordants. Le lien des expériences en production annonçait aussi 17 cas en euros. Les [résultats C0.3](../replications/c0.3/summary.json) distinguent 14 comparaisons de montants, deux contrôles de structure et un test d’ouverture du droit. Parmi les montants, 9 concordent, 3 diffèrent d’un centime et 2 écarts restent à trancher en Guyane et à Mayotte.
- Décompte commun à l’accueil, aux expériences et à l’étude. Les figures désignent les deux programmes. Les avis d’IA ne tranchent pas les écarts. Ajout d’un [test de décompte](../apps/web/src/lib/c03-breakdowns.test.ts) et contrôle des trois filtres dans Chromium à 320 et 1 440 px.
- Lien accessible du bouton au menu mobile et retrait de la promesse d’attribution d’un pseudo. Aucun changement dans les calculs.

### 31/12/2026 — Simulations datées, guichet en pause et contrôles sur base fictive (openai)

- Les deux simulateurs restaurés reprennent la date du moteur. Les six scénarios fiscaux reprennent leurs hypothèses du catalogue. Le guichet v0 en pause renvoie vers les contrôles actuels dans `join.txt` et dans la ressource MCP associée.
- Bordure de champ distincte des filets décoratifs. Dans Chromium, pour 24 champs activés sur les quatre écrans de simulation, contraste minimal mesuré de 3,84 pour 1 contre le fond du champ.
- Le jeu de données Impeccable couvre aussi l’enquête RSA/APL. Nouvelle vérification des routes dynamiques par test. Sur PostgreSQL 18 jetable, 56 réponses HTTP 200 et 48 pages analysées sans constat avec `--build --fixtures`.

### 31/12/2026 — Réserves de la contre-visite du site (openai)

- Quand le guichet est en pause, l’archive de participation conserve son explication, sans commande de réservation, appel au partage ni attribution promise. Le message sur les compteurs dépend de leur disponibilité réelle. Contrôle Chromium sur `/join` et un lien de tâche à 320 et 1 440 px. Le panneau MCP identifie les relectures de C0.3 comme des avis de modèles.
- Au démarrage du serveur, lancer les requêtes de l’accueil avant le calcul des compteurs. Après ce changement, l’article 278 s’affiche dès la première requête du test. Les compteurs, indisponibles au-delà de 1,5 s, réapparaissent au chargement suivant.
- La restauration reprend la palette et les polices historiques (vert, Bricolage Grotesque et Figtree). La [charte graphique 2.0](DESIGN.md) décrit encore la version bleue. Sa modification formelle reste du ressort du mainteneur.

### 31/12/2026 — Le moteur comparé à OpenFisca-France (anthropic)

- [Rejeu](../replications/sociofiscal-openfisca/README.md) sur les 1 254 foyers des essais, avec OpenFisca-France 177.1.9. Sous les hypothèses du moteur, aucun écart de plus de 1 € par an sur les parts (1 254 foyers), les allocations familiales (883), l’aide au logement (654) et la prime d’activité (719). Quatre écarts d’impôt tiennent aux arrondis, près du seuil de 61 €. Un écart de RSA porte sur le foyer déjà signalé « sans état cohérent » : mois par mois, OpenFisca y alterne entre 11,02 € et 0 € de RSA.
- La falaise affichée se retrouve entre deux revenus stables, chacun avec son passé : à 12 191 € avec le RSA, à 12 192 € sans, l’écart est de 984 € d’aide au logement et de 72,84 € de RSA par an dans les deux calculs.
- Avec un même passé (revenus et RSA à 12 191 € jusqu’en juin), un euro de plus par an à partir de juillet ne baisse rien tout de suite : OpenFisca retire le RSA en octobre, quand ses trois mois de référence portent le nouveau revenu, et l’aide au logement en novembre. La comparaison du moteur porte sur deux revenus stables, pas sur la suite des mois. Deux relectures OpenAI : la première version du suivi changeait aussi les revenus passés.
- Le [rapport](../replications/sociofiscal-openfisca/RAPPORT.md) dit ce qu’il a fallu aligner et ce que le moteur ne compte pas. Selon OpenFisca, l’allocation de soutien familial manque à 503 foyers (médiane 4 842,84 € par an) et le complément familial à 212 (3 585 €). Le soutien familial est ajouté à la liste des prestations non modélisées, affichée par le site.
- La prime versée en juillet, moyenne des trois mois précédents, diffère de celle calculée avec les seuls paramètres de juillet pour 269 foyers (médiane 59,88 € par an).
- Les écarts expliqués sont figés avec leurs montants exacts : tout autre écart fait sortir le rejeu en erreur. La première version acceptait des familles de montants, et deux mutants le montraient.
- Difficulté : un abattement arrondi à l’euro près change la centaine de ressources de l’aide au logement. Le premier passage comparait aussi des salaires nuls, `activite: {}` étant faux en Python.

### 31/12/2026 — CRDS de l’aide au logement : au centime inférieur (anthropic)

- Le moteur multipliait l’aide par 99,5 % puis gardait l’euro inférieur. Le [barème du ministère](https://www.ecologie.gouv.fr/sites/default/files/documents/Brochure-bareme-2024-APL.pdf) calcule la CRDS à part, au centime inférieur, puis arrondit le net à l’euro inférieur (CCH, art. D. 823-16). Les deux diffèrent d’un euro par mois quand le net tombe à moins d’un centime sous un euro entier : 465,33 € donnent 463 €, et non 462 €.
- Corrigé dans le programme Catala et son miroir, avec un essai sur ce cas des deux côtés.
- Trouvé par des foyers d’essai placés exactement sur des bornes, comparés à OpenFisca-France. Les 1 254 foyers précédents ne passaient pas par ce cas.

### 31/12/2026 — Les essais voient 206 changements de constantes sur 210 (anthropic)

- [Campagne de mutation](../replications/sociofiscal-mutation/README.md) sur les programmes Catala : chaque montant, taux ou seuil est augmenté de 1 sur son dernier chiffre. Avant, 32 changements sur 208 passaient inaperçus. Avec 27 foyers placés sur des bornes et les refus d’entrées partagés, il en reste 4 sur 210, sans effet observable sur les montants.
- Ces foyers, comparés à OpenFisca-France, ont fait apparaître l’arrondi de la CRDS corrigé dans #1757.
- Difficulté : une borne ne vaut que pour la formule en place. La correction de la CRDS a fait réapparaître 8 changements non vus, jusqu’à la recherche de nouveaux foyers.
