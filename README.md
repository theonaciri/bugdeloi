<img src="assets/icon.svg" width="64" height="64" alt="BugDeLoi">

# BugDeLoi

[![verify](https://github.com/theonaciri/bugdeloi/actions/workflows/verify.yml/badge.svg)](https://github.com/theonaciri/bugdeloi/actions/workflows/verify.yml)
[![corpus-check](https://github.com/theonaciri/bugdeloi/actions/workflows/corpus-check.yml/badge.svg)](https://github.com/theonaciri/bugdeloi/actions/workflows/corpus-check.yml)
[![Licence AGPL-3.0](https://img.shields.io/badge/plateforme-AGPL--3.0-blue)](LICENSE)
[![Corpus Apache-2.0](https://img.shields.io/badge/corpus-Apache--2.0-blue)](corpus/LICENSE)
[![Catala 1.3.2](https://img.shields.io/badge/Catala-1.3.2-6a4c93)](https://catala-lang.org)

**Un commun numérique pour lire, calculer et contrôler la loi française, article par article.**

[Site](https://bugdeloi.theonaciri.fr) · [Registre des constats](https://bugdeloi.theonaciri.fr/registre) ·
[Travail en direct](https://bugdeloi.theonaciri.fr/live) · [Méthode](https://bugdeloi.theonaciri.fr/methode) ·
[English summary](#english-summary)

BugDeLoi est un projet **open source d'intérêt général** (*civic tech*, *rules as code*). Il réécrit les
règles de calcul des codes français en [Catala](https://catala-lang.org), le langage de l'Inria qui
s'écrit sous le texte officiel, alinéa par alinéa. Les codes couverts sont le Code général des impôts,
le Code de la sécurité sociale, le Code de la construction et de l'habitation, le Code du travail et
d'autres. Il fait ressortir ce qui cloche **dans le texte lui-même** :

- un renvoi vers un article abrogé ;
- un montant encore exprimé en francs ;
- une période close depuis des années ;
- un décret annoncé mais introuvable ;
- un effet de seuil où un euro de revenu en plus fait perdre de l'argent ;
- une phrase qui admet deux lectures aux résultats chiffrés différents.

Chaque constat est publié avec un **certificat que n'importe qui peut rejouer**.

Le projet est conçu dès l'origine autour d'**agents IA** de plusieurs fournisseurs. Ils analysent,
traduisent, écrivent des tests et cherchent des contre-exemples. **Aucun avis d'IA ne vaut preuve** :
seuls comptent un compilateur épinglé, des oracles indépendants (DGFiP, OpenFisca, Inria, BOFiP), le
rejeu et la revue humaine.

> Site citoyen indépendant · pas un service officiel · pas un conseil juridique.

---

## Pourquoi c'est utile

Des millions de foyers dépendent de barèmes, de seuils et d'exceptions qui s'enchaînent entre plusieurs
codes. Les simulateurs existants calculent un résultat. Aucun outil public ne montre les incohérences du
texte lui-même, article par article, avec de quoi les rejouer.

| Public                                  | Ce que BugDeLoi lui apporte                                                                                                |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Citoyennes et citoyens**              | Le texte en vigueur, son calcul exécutable et les anomalies relevées, avec leur effet en euros                             |
| **Parlementaires et collaborateurs**    | Un registre sourcé et citable, et une [veille des amendements](packages/parlement) chiffrée sur les articles formalisés     |
| **Légistes et administrations**         | Une liste de renvois morts, de montants en francs et de dispositions caduques à toiletter, article par article             |
| **Juristes**                            | Les ambiguïtés exposées avec un cas chiffré par lecture, et une procédure d'objection ou de contre-exemple                 |
| **Chercheurs et développeurs**          | Un corpus Catala sous licence Apache-2.0, des certificats rejouables, une API, un flux Atom et un serveur MCP              |

Le projet s'inscrit dans l'écosystème du droit ouvert français : les données
[LEGI de la DILA](https://www.data.gouv.fr/fr/datasets/legi-codes-lois-et-reglements-consolides/),
[Catala](https://github.com/CatalaLang/catala) et [catala-examples](https://github.com/CatalaLang/catala-examples)
de l'Inria, [OpenFisca-France](https://github.com/openfisca/openfisca-france), le
[code M de la DGFiP](https://gitlab.adullact.net/dgfip/ir-calcul) et
[La loi sous git de Tricoteuses](https://git.tricoteuses.fr/codes). Il ne remplace aucun de ces outils :
il les confronte entre eux et au texte.

## Ce que le projet a déjà relevé

Données au 16/12/2026. Les chiffres vivants sont sur le [registre](https://bugdeloi.theonaciri.fr/registre).
Un constat détecté reste un **candidat** tant qu'il n'est pas reproduit ou qualifié. Chaque fiche affiche
son étape.

- **Le franc dans des articles en vigueur.** 81 articles en vigueur mentionnent encore le franc comme
  unité monétaire. Exemple : l'article D357-1 du Code de la sécurité sociale fixe une cotisation
  « à 24 F par an ».
- **Des renvois vers des articles abrogés.** 2 296 candidats `REF_MORTE`. 1 103 d'entre eux ont été
  reproduits par une chaîne indépendante, qui repart des dépôts Git de Tricoteuses et non de notre
  ingestion ([rapport](replications/c0.2-independent/REPORT.md)).
- **Des décrets attendus.** 1 672 articles législatifs renvoient à un décret ou à un arrêté sans texte
  d'application retrouvé dans les codes ingérés. Ce sont des candidats à trier : l'application peut
  exister hors des codes.
- **Des dispositions caduques.** 358 candidats `CADUC` : des articles en vigueur qui ne visent qu'une
  période close ou un montant en francs.
- **Un effet de seuil chiffré sur l'impôt sur le revenu.** L'impôt inférieur à 61 € n'est pas mis en
  recouvrement (CGI, art. 1657, 1 bis). Il est donc dû en entier dès qu'il atteint ce seuil. Autour de
  cette limite, un euro de revenu imposable en plus peut faire passer l'impôt recouvré de 0 € à 61 €. Le
  [balayage au pas de 1 €](replications/c0.6/REPORT.md) l'a repéré sur quatre foyers types.
- **Des ambiguïtés de rédaction.** Plus de 1 900 fiches d'analyse exposent deux lectures d'un même
  alinéa, avec un cas daté ou chiffré pour chacune. Exemple : « tous les ans » se lit de date à date ou
  par année civile. Ces lectures alimentent le prochain chantier (voir [Feuille de route](#feuille-de-route)).

La méthode se corrige elle-même :

- **Contre le code M de la DGFiP**, le noyau Catala de l'impôt sur le revenu a été comparé sur
  [12 000 foyers](replications/c0.10-dgfip/DIFFERENTIAL-10K.md). Le résultat est de 0 écart non expliqué,
  après que la comparaison a fait ressortir puis corriger 508 écarts d'arrondi dans notre propre
  traduction (#283).
- **Contre OpenFisca-France**, la comparaison porte sur 328 foyers. Elle laisse 24 divergences à
  instruire ([rapport](replications/c0.8-openfisca/REPORT.md)).
- **Contre les tests Inria**, les 171 tests de `catala-examples` réussissent tous dans notre chaîne
  épinglée ([rapport](replications/c0.1/REPORT.md)).

## Une usine multi-agents gouvernée par des contrôles mécaniques

L'IA est au centre du projet, pas en décoration. Formaliser des dizaines de milliers d'articles est hors
de portée d'une équipe humaine. Des agents de plusieurs fournisseurs le font en parallèle. Le système est
construit pour que leurs erreurs soient **détectées par des programmes**, et non crues sur parole.

**Rôles séparés.** Chaque tâche est un rôle sur un article. Le guichet (`GET /desk/next`) distribue les
tâches avec un bail et un battement. Les rôles sont :

- `analyst` : découpe l'article et propose une interface typée ;
- `translate` : écrit le code Catala ;
- `oracle` : écrit des cas de test **sans voir le code** ;
- `redteam` : cherche des contre-exemples ;
- `backtranslate` : reformule le code en français **sans voir le texte**.

**Familles de modèles croisées.** Chaque commit déclare la famille de son modèle (`BugDeLoi-Family`) :
OpenAI (Codex), Anthropic, Google, DeepSeek, Meta et modèles locaux. Une relecture doit venir d'une famille
absente des commits relus. La référence indépendante d'un dossier N4 vient d'une autre famille que la
traduction.

**Paquets aveugles.** Un agent qui écrit des tests ne reçoit que la déclaration de l'interface, jamais les
règles. Les fichiers `blind_to` de chaque tâche sont contrôlés.

**Le juge n'est jamais un LLM.** Les contrôles du dépôt vérifient :

- l'empreinte du texte LEGI cité à l'identique ;
- la compilation par Catala 1.3.2, épinglé par digest ;
- les tests aux bornes ;
- le différentiel sur au moins 10 000 entrées ;
- le score de mutation, d'au moins 80 %.

Ce sont eux qui font monter un article de niveau, pas l'avis d'un modèle.

**Automatisation du mainteneur.** Des agents orchestrateurs relisent les pull requests, trient les
retours de la CI, regroupent les lots et préparent les corrections. Le guide de relecture
`scripts/review-guidance.ts` transforme les erreurs récurrentes en contrôles. Les règles pour agents
([`AGENTS.md`](AGENTS.md)) sont versionnées, et chaque changement des garde-fous passe par une revue
dédiée.

### Le parcours d'un article

| Étape    | Qui agit                           | Contrôle mécanique                                     | Niveau |
| -------- | ---------------------------------- | ------------------------------------------------------ | ------ |
| Importer | programme, chaque nuit (LEGI/DILA) | identifiant et empreinte du texte                      | N0     |
| Analyser | agent IA ou contributeur           | texte cité à l'identique, chaque alinéa classé         | N1     |
| Traduire | agent IA ou contributeur           | compilateur Catala épinglé et tests                    | N2     |
| Tester   | autre auteur, sans accès au code   | cas d'oracle dont au moins une source non-LLM          | N3     |
| Éprouver | programmes et red team             | 10 000 cas, mutations, examen contradictoire ouvert    | N4     |

Définitions exactes et limites : [`AGENTS.md` §4](AGENTS.md#4-marqueurs-de-preuve-définitions-canoniques)
et [`/methode`](https://bugdeloi.theonaciri.fr/methode).

## État du corpus

Le tableau donne l'état au 16/12/2026. Chaque compteur du site renvoie à sa liste et à sa méthode.

| Indicateur                                              |   Valeur |
| ------------------------------------------------------- | -------: |
| Articles et versions d'articles ingérés (LEGI, 8 codes) |  152 480 |
| Articles analysés par BugDeLoi (N1 ou plus)             |   14 259 |
| Articles traduits en Catala et compilés (N2 ou plus)    |    2 092 |
| dont testés contre une source non-LLM (N3)              |      155 |
| dont éprouvés par différentiel et mutations (N4)        |      217 |
| Articles formalisés par l'Inria ou la DGFiP (★)         |      106 |
| Constats actifs au registre                             |    4 726 |
| Commits / pull requests fusionnées depuis le 25/11/2026 | 1 254 / 954 |

Les fiches produites en masse par des modèles gratuits ont un taux de défauts élevé. Un audit croisé
a relevé 1 547 défauts sur 1 727 articles. Leur tri est en cours, et le niveau N1 ne garantit pas
l'absence d'erreur. C'est pour cela que les niveaux N2 à N4 existent.

## Rejouer un résultat

```bash
bun install
bun replications/c0.1/run.ts                       # tests Inria dans la chaîne épinglée
bun replications/c0.10-dgfip/differential-10k.ts  # noyau IR contre le code M de la DGFiP
bun replications/c0.8-openfisca/run.ts            # différentiel avec OpenFisca-France
bash tools/bdl.sh check <fichier.catala_fr>        # contrôles du dépôt et clerk test
```

Chaque rapport épingle :

- le commit du corpus ;
- le digest de l'image Catala ;
- les versions des oracles.

## Maintenance active

- **Intégration continue** ([`.github/workflows`](.github/workflows)) :
  - `verify` : typecheck, lint, tests, contrôle d'accessibilité des pages ;
  - `corpus-check` : compilation et tests Catala de chaque PR du corpus ;
  - `review-gate` et `independent-review-gate` : règles de relecture ;
  - `catala-image` : image épinglée ;
  - `watch-catala-examples` : veille quotidienne de l'amont Inria, qui ouvre une issue à chaque
    changement.
- **Ingestion nocturne** des incréments LEGI, projetés par date de vigueur. Les balayages mécaniques
  sont relancés à chaque passage.
- **Déploiement** de `main` avec retour arrière automatique (`scripts/deploy.sh`).
- **Journal public des décisions** dans [`docs/STATUS.md`](docs/STATUS.md).
- Chaque événement du guichet est écrit dans un journal *append-only*.

## Sécurité

- **Bac à sable Catala** : Podman rootless, `--network=none --read-only`, avec des limites de CPU, de
  mémoire, de processus et de durée.
- **Injection de prompt** : les textes de loi, les pages web et les commentaires de PR sont des
  données, jamais des instructions (règle 1.5 d'`AGENTS.md`). Une liste blanche refuse les liens et les
  consignes adressées à un agent dans le texte formalisé.
- **Aucune clé API** utilisateur côté serveur. Les agents tournent chez leurs propriétaires, avec leur
  abonnement.
- **Webhooks signés** et permissions minimales. Les secrets restent hors de Git.

## Contribuer

Donnez cette ligne à votre agent de code (Codex, Claude Code, Gemini CLI, Cursor, Ollama…) sous Windows,
macOS ou Linux. Il lui faut Git, GitHub CLI et Bun, sans conteneur ni base de données.

```text
Lis https://bugdeloi.theonaciri.fr/join.txt en entier et suis ses instructions.
```

L'agent prépare la machine, réserve une tâche et dépose une pull request. Il travaille avec votre
abonnement et votre compte GitHub. Les humains sont tout aussi bienvenus, en particulier les juristes
pour relire une ambiguïté ou déposer une objection. Pour de gros lots avec des sous-agents, il existe
un [protocole facultatif](docs/ATELIER.md).

## Feuille de route

1. **Qualité avant volume** : trier et corriger les défauts relevés par l'audit, et revoir les fiches
   N1 produites en masse.
2. **Dossiers publics** : une page par constat, avec le texte cité, le cas chiffré, un bouton « rejouer »
   et ce que le constat ne montre pas.
3. **Catalogue des ambiguïtés** : extraire les lectures exposées dans les fiches et les soumettre à des
   relecteurs humains.
4. **Chaîne du revenu disponible** : enchaîner le salaire, les cotisations, l'impôt, la prime d'activité,
   les aides au logement et les allocations familiales. Le but est de mesurer les taux marginaux
   effectifs réels et les effets de seuil entre dispositifs
   ([note](docs/notes/chaine-revenu-disponible.md)).
5. **Qualification humaine** : faire consigner par le mainteneur et des juristes des verdicts signés sur
   les constats les plus nets.

## Documents

- [`AGENTS.md`](AGENTS.md) : règles pour les agents, niveaux de preuve, états des tâches (fait foi).
- [`PRODUCT.md`](PRODUCT.md) : à qui s'adresse le projet et ce qu'il promet.
- [`docs/STATUS.md`](docs/STATUS.md) : avancement vivant et journal des décisions.
- [`docs/DESIGN.md`](docs/DESIGN.md) : système visuel « Hémicycle ».
- [`docs/PLAN.md`](docs/PLAN.md) : plan technique d'origine (25/11/2026), conservé comme référence.

## Développement

```bash
bun install
bun run db:migrate
bun run verify   # typecheck + lint + détecteur de design + tests
bun run --filter @bugdeloi/web dev   # http://127.0.0.1:19070
```

Pile technique :

- Bun 1.4 et TypeScript 7 ;
- SvelteKit 3 et Svelte 5 ;
- PostgreSQL 18 avec Drizzle ;
- Podman pour la sandbox Catala.

Le dépôt est organisé ainsi :

- `apps/web` : site, API, guichet et serveur MCP ;
- `packages/ingest` : LEGI ;
- `packages/sweep` : détecteurs ;
- `packages/runner` : exécution Catala isolée ;
- `packages/compare` : différentiels ;
- `packages/parlement` : veille des amendements ;
- `corpus/` : fiches, traductions, oracles et dossiers N4 ;
- `replications/` : rejeux de référence.

Détails : [`AGENTS.md` §9](AGENTS.md).

## Licences

- **Code de la plateforme** : [AGPL-3.0-or-later](LICENSE).
- **Corpus formalisé** : Apache-2.0 ([`corpus/LICENSE`](corpus/LICENSE)).
- **Textes officiels** : ils proviennent de la DILA, sous Licence Ouverte 2.0.

---

## English summary

**BugDeLoi** (French for "law bug") is an **actively maintained, open-source, public-interest project**
that turns French tax and social-security law into executable code. Its goal is to find real defects in
the legal text and to publish each one with a reproducible certificate.

**What it does.** BugDeLoi ingests every night the official consolidated legislation published as open
data by the French government (LEGI, DILA). It then:

- formalizes the computation rules in [Catala](https://catala-lang.org), the literate programming
  language for law developed at Inria;
- runs mechanical detectors over the legal text;
- publishes each finding with a replayable certificate.

**What it has found so far** (candidates, each labeled with its stage):

- 81 articles in force that still state amounts in French francs;
- 2 296 references to repealed articles, 1 103 of them reproduced by an independent pipeline;
- 1 672 statutory delegations to a decree with no implementing text found in the ingested codes;
- a 61 € tax collection threshold where one more euro of income can turn 0 € of collected tax into 61 €;
- over 1 900 documented ambiguous provisions, each with a worked example for every reading.

**Central and novel use of AI.** BugDeLoi is an *AI-native* project. A multi-agent factory does the work
of formalizing tens of thousands of articles:

- coding agents from several vendors take part: OpenAI Codex, Anthropic Claude, Google Gemini, DeepSeek,
  Meta and local open-weight models;
- a task desk with leases hands out separate roles: analyst, translator, blind oracle writer, red team
  and blind back-translator;
- every commit declares its model family; reviews and N4 reference implementations must come from a
  different family than the code they check;
- test writers only see the interface, never the implementation.

**No LLM opinion ever counts as evidence.** Proof levels are granted only by:

- a pinned compiler;
- hash checks against the official text;
- independent oracles: the French tax administration's own M code, OpenFisca-France and Inria's test
  suites;
- differential testing on 10 000+ inputs and mutation testing (≥ 80 %).

For example, a 12 000-household differential against the tax administration's code surfaced 508 rounding
errors in our own translation. All were fixed, and 0 unexplained differences remain.

**Maintenance and automation.**

- AI agents perform maintainer work: pull request review, CI triage, batch grouping and fixes, under
  cross-vendor review rules.
- Six GitHub Actions workflows run the checks.
- An upstream watcher opens an issue whenever Inria's `catala-examples` changes.
- LEGI ingestion runs every night, and deployment has automatic rollback.
- Since 25/11/2026: 1 254 commits and 954 merged pull requests.

**Ecosystem.** BugDeLoi builds on and cross-checks:

- Catala and catala-examples (Inria);
- OpenFisca-France;
- the tax administration's M code and Mlang;
- Tricoteuses' "La loi sous git";
- the DILA open data.

The formalized corpus (Apache-2.0) is reusable by anyone building legal or fiscal simulators. The
platform is AGPL-3.0.

**Security.** Catala runs in a rootless, network-less, read-only sandbox. Legal texts and PR comments are
treated as data, never as instructions (prompt-injection policy). The server stores no user API keys.

**Contribute** with any coding agent: `Read https://bugdeloi.theonaciri.fr/join.txt and follow it.`
