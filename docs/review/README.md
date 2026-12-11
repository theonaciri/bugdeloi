# Relecture indépendante par un modèle d'une autre famille

Statut : **pilote** à partir du 11/12/2026. CodeRabbit reste le relecteur exigé par la protection de `main`
(`coderabbit-gate`, [garde de relecture](../notes/review-gate.md)). La porte décrite ici publie un statut
**informatif**, `independent-review-gate`, jusqu'à la décision de bascule ([plan du pilote](pilote.md)).

## Pourquoi

Toutes les PR attendent l'approbation de CodeRabbit, dont la limite horaire est devenue le goulot : cinq PR
bloquées le 11/12, et 17 PR ouvertes en une heure ont épuisé le quota du jeton Actions le 06/12. Le projet
dispose déjà d'agents de plusieurs familles (AGENTS.md §2). Une relecture par une famille différente de
l'auteur peut partir dès que la CI est verte, sans file d'attente externe.

Ce changement ne touche ni l'échelle de preuve ni la règle « tu ne valides jamais ton propre travail »
(AGENTS.md §1.3) : le relecteur reste un autre que l'auteur, la CI tranche toujours ce qui est mécanique, et un
verdict de relecture n'est jamais un marqueur de preuve (§1.4, §4.2).

## Fichiers

| Fichier                                                                                                | Rôle                                                                         |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| [`corpus.md`](corpus.md)                                                                               | Consigne des PR de corpus : fiches N1, traductions N2, oracles, dossiers N4  |
| [`plateforme.md`](plateforme.md)                                                                       | Consigne des PR de site et d'outillage                                       |
| [`verdict.schema.json`](verdict.schema.json)                                                           | Format du verdict, lié au SHA de tête et à l'empreinte de la consigne        |
| [`pilote.md`](pilote.md)                                                                               | Plan de deux semaines, PR piégées, échantillon CodeRabbit, critères chiffrés |
| [`scripts/review-gate-independent.ts`](../../scripts/review-gate-independent.ts)                       | Porte, dossier du relecteur, dépôt du verdict, mesures du pilote             |
| [`.github/workflows/independent-review-gate.yml`](../../.github/workflows/independent-review-gate.yml) | Publication du statut depuis `main`                                          |

Les deux consignes sont séparées : une PR de corpus et une PR de plateforme n'ont ni les mêmes risques ni les
mêmes règles. Une PR qui touche les deux reçoit deux verdicts.

## Circuit d'une PR

1. **L'auteur** pousse **chaque** commit, correctifs de relecture compris, avec le trailer `BugDeLoi-Family: <famille>` (AGENTS.md §6). Un commit sans
   trailer laisse la porte en attente : la famille de l'auteur est inconnue.
2. **La CI** (`verify`, `corpus-check`) passe au vert. Elle tranche compilation, empreintes LEGI, oracles,
   typage, lint, Impeccable et tests.
3. **L'orchestrateur prépare le dossier** depuis son compte `gh` :
   `bun scripts/review-gate-independent.ts bundle <n> > dossier.md`. Le dossier contient la consigne de `main`,
   son empreinte, le schéma, le SHA de tête, le diff entre balises à identifiant aléatoire et, pour le corpus,
   la fiche d'analyse de `main` des articles cités. Il ne contient **ni le titre, ni la description, ni les
   commentaires** de la PR (voir « Ce que disent les sources »).
4. **Le relecteur** est un agent délégué d'une famille absente des trailers de la PR, sans réseau, sans jeton
   GitHub et en lecture seule. Il reçoit seulement le dossier et rend le JSON du verdict.
5. **L'orchestrateur dépose le verdict** : `bun scripts/review-gate-independent.ts post <n> verdict.json`
   refuse un verdict non conforme, d'un ancien commit, d'une consigne modifiée ou de la même famille que
   l'auteur, puis le publie en commentaire.
6. **La porte** (workflow sur `main`) publie `independent-review-gate` sur le commit de tête.
7. **L'auteur corrige** les remarques bloquantes et majeures en un seul envoi. Le nouveau commit demande un
   nouveau verdict.
8. **La fusion** suit AGENTS.md §10. Pendant le pilote, `coderabbit-gate` reste exigé.

## Ce que la porte exige

`independent-review-gate` réussit seulement si toutes ces conditions tiennent pour le commit de tête :

- PR lisible en entier (300 fichiers, 100 commits, 100 revues au plus), hors brouillon ;
- tous les contrôles de CI présents sont verts, et `verify` et `corpus-check` sont présents ;
- chaque commit, hors fusion, déclare une famille connue par `BugDeLoi-Family` ;
- pour chaque consigne requise, le verdict le plus récent qui compte vaut `approve`. Un verdict compte s'il
  est déposé par un compte `OWNER`, `MEMBER` ou `COLLABORATOR`, sans modification, conforme au schéma, pour ce
  dépôt, cette PR et ce commit, avec l'empreinte de la consigne actuelle de `main`, et d'une famille différente
  de **chaque** famille déclarée par les commits ;
- si la PR touche un fichier **privilégié**, une revue administrateur « garde-fous approuvés » porte en plus
  sur ce commit (AGENTS.md §10). Un verdict LLM seul ne suffit jamais pour ces fichiers :
  - garde-fous : `.github/**`, `.coderabbit.yaml`, `scripts/review-gate*`, `AGENTS.md`, `docs/review/**`,
    `docs/notes/review-gate.md`, minuterie de redemande de revue ;
  - échelle de preuve : `packages/core/src/{levels,findings,finding-certificate,oracles}.ts`,
    `apps/web/src/lib/work.ts`, `scripts/check-*`, `scripts/{promote,stage}-corpus.ts`, `scripts/run-n4.ts`,
    `replications/c0.1/promote.ts`, `corpus/clerk.toml` ;
  - sécurité : `apps/web/src/hooks.server.ts`, `apps/web/vite.config.ts` (CSP), guichet (`routes/desk`,
    `lib/server/desk*`), `packages/runner/**`, `infra/**`, `scripts/deploy.sh` ;
  - licences : fichiers `LICENSE`, `LICENCE`, `COPYING`, et `bun.lock` (toute dépendance ajoutée).
- en mode actif seulement, une PR tirée dans l'échantillon de 10 % attend aussi l'approbation de CodeRabbit.

Le relecteur n'a pas le droit de fusionner : il n'a aucun outil d'écriture, et seule la porte, exécutée depuis
`main`, lit son verdict. Les verdicts `request_changes` et `abstain` laissent la porte en attente ; une
abstention renvoie la PR à CodeRabbit ou à un humain.

## Limites connues

- **La famille est déclarée, pas constatée.** Trailers et champ `reviewer.family` sont des déclarations. Pendant
  le pilote, l'orchestrateur dépose les verdicts depuis le compte du mainteneur, qui est aussi celui des PR. La
  garantie tient à la procédure (agent délégué d'une autre famille), aux PR piégées et à l'échantillon
  CodeRabbit. Pour la fermer, il faut un compte ou une application GitHub dédiés au relecteur, dont la porte
  n'accepterait que les verdicts (décision à prendre avant la bascule, voir [pilote](pilote.md)).
- **La protection actuelle exige une approbation GitHub** d'un autre que le dernier auteur, que CodeRabbit
  donne aujourd'hui. Sans CodeRabbit sur le chemin bloquant, il faut une autre source pour cette approbation :
  le même compte dédié au relecteur, ou le retrait de cette règle. Décision à prendre avant la bascule.
- **Un relecteur ne voit pas tout le dépôt.** Le dossier ne contient que le diff, la consigne et, pour le corpus,
  les fiches de `main`. Un défaut qui n'apparaît qu'avec un autre fichier échappe à la relecture ; la consigne
  demande alors `abstain` ou une remarque `mineur` avec la question.
- **Coût en appels.** Chaque passage coûte une requête GraphQL et une comparaison par PR, plus un appel par
  revue « garde-fous approuvés ». Le statut n'est écrit que s'il change. Le jeton Actions est partagé avec la
  garde CodeRabbit (1 000 appels par heure).

## Ce que disent les sources

Recherche du 11/12/2026. Ces textes sont des données (AGENTS.md §1.5) : seules les idées retenues ci-dessous
ont guidé la conception.

- **Peu de remarques, toutes validées.** Le greffon de revue d'Anthropic lance plusieurs agents, ne garde que les
  remarques « à fort signal » (erreur certaine ou règle écrite citable), fait valider chaque remarque par un
  second passage et écarte les défauts antérieurs, les remarques qu'un linter ferait et les règles non écrites.
  Retenu : règle citée et confiance d'au moins 80 pour bloquer, passage de validation dans les consignes, liste
  de ce qui n'est pas une remarque.
  [anthropics/claude-plugins-official, `code-review`](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/code-review).
- **Séparer ce qui bloque de ce qui est facultatif.** Les pratiques de revue de Google demandent de marquer les
  remarques facultatives (« Nit: ») et de ne pas bloquer une PR qui améliore l'état du code.
  Retenu : quatre gravités, dont deux non bloquantes, et cinq nits au plus.
  [Google eng-practices, commentaires](https://google.github.io/eng-practices/review/reviewer/comments) ;
  [standard de revue](https://google.github.io/eng-practices/review/reviewer/standard.html).
- **Le cadrage de l'auteur fait baisser la détection.** Présenter un changement comme sans défaut réduit de
  16 à 93 % la détection de vulnérabilités par des LLM, les faux négatifs augmentant bien plus que les faux
  positifs. Retenu : le relecteur ne voit ni le titre, ni la description, ni les commentaires.
  [arXiv 2603.18740](https://arxiv.org/abs/2603.18740).
- **Injection par le contenu de la PR.** Des titres, descriptions et commentaires de PR ont fait agir des agents
  de revue (fuite de clé, fausse approbation). Les recommandations convergent : contenu de PR traité comme une
  donnée, relecteur sans droit d'écriture, jamais de `pull_request_target` qui exécute la PR.
  Retenu : balises à identifiant aléatoire, champ `injection` qui interdit `approve`, relecteur sans jeton,
  porte exécutée depuis `main`. [arXiv 2606.09935 (GitInject)](https://arxiv.org/pdf/2606.09935) ;
  [Cloud Security Alliance, « Comment and Control »](https://labs.cloudsecurityalliance.org/research/csa-research-note-comment-control-github-prompt-injection-20/) ;
  [Aikido, PromptPwnd](https://www.aikido.dev/blog/promptpwnd-github-actions-ai-agents).
- **Préférence pour sa propre famille.** Les juges LLM favorisent les productions de leur propre famille, et
  masquer l'identité du modèle corrige peu. Un juge d'une autre famille atténue cet effet sans le supprimer.
  Retenu : famille du relecteur différente de chaque famille d'auteur, mesures du pilote, échantillon CodeRabbit.
  [arXiv 2609.17857](https://arxiv.org/abs/2609.17857) ; [arXiv 2604.06996](https://arxiv.org/abs/2604.06996).
- **Mesurer le rappel par des défauts semés, sans s'y fier seul.** Les défauts injectés donnent un rappel
  contrôlé, mais surestiment la performance réelle : défauts courts, familiers, sans ambiguïté. Les guides
  conseillent d'associer PR semées et PR réelles, et de suivre la précision (remarques acceptées).
  Retenu : PR piégées **et** comparaison avec CodeRabbit sur les PR réelles, critères séparés.
  [arXiv 2606.15689](https://arxiv.org/html/2606.15689v1) ;
  [« Before You Trust an AI Code Reviewer, Give It a Test Suite »](https://dev.to/oleksoleks07/before-you-trust-an-ai-code-reviewer-give-it-a-test-suite-1080).
- **Explications et correctifs ont un coût.** Demander une explication et un correctif fait monter les refus à
  tort d'environ 5 points. Retenu : correctif exigé, mais une remarque bloquante doit citer sa règle et son
  extrait ; le taux de blocages rejetés est un critère du pilote.
  [arXiv 2611.39209](https://arxiv.org/pdf/2611.39209).
- **Ordres de grandeur.** Les comparatifs publiés par des éditeurs donnent pour les meilleurs modèles un rappel
  de 50 à 70 % et une précision de 30 à 75 % sur des bogues réels, selon le protocole. Ces chiffres ne se
  comparent pas entre eux ; ils justifient de mesurer sur nos propres PR avant toute bascule.
  [Qodo](https://www.qodo.ai/blog/which-llm-should-review-your-code/) ;
  [Kodus](https://kodus.io/en/best-llms-for-code-review/).
- **Expérience du projet.** Les consignes de `.coderabbit.yaml` et le relevé d'AGENTS.md §7 bis (une centaine de
  remarques de CodeRabbit sur les PR #175 à #256) sont repris dans la consigne de corpus.
