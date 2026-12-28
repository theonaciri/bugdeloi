# Garde de relecture

## Règles en vigueur depuis les décisions des 14, 26 et 28/12/2026

Décision du mainteneur : CodeRabbit est en pause. Sa configuration reste dans le dépôt pour le
réactiver plus tard. Les règles actives sont la constante `POLICY` de [la garde](../../scripts/review-gate.ts).

- Une PR du corpus, dont tous les fichiers sont sous `corpus/` et aucun dans `VERIFICATION_PATHS`,
  réussit `coderabbit-gate` sans revue. Sans revue consignée, l'agent orchestrateur la vérifie, la corrige si besoin,
  puis la fusionne lui-même après la CI verte, en imposant le SHA vérifié (`--match-head-commit`).
- La CI fusionne seule quand toutes les conditions sont réunies (voir « Fusion automatique »).
- Toute autre PR exige la relecture indépendante décrite plus bas, y compris les garde-fous et
  les contrôles (décision du 26/12/2026). Aucune revue administrateur séparée n'est exigée ; la phrase
  « garde-fous approuvés » ne vaut pas avis indépendant. L'exemption des certificats engendrés et signés reste inchangée.
- Une PR qui ne modifie que des notes de travail nommées une à une (`SANS_RISQUE` dans la garde) n'attend aucune revue
  (décision du 26/12/2026) : seule la CI est exigée. Rien ne les lit : ni le site, ni un contrôle, ni une preuve, ni les consignes.
  Un ajout, un renommage, un lien symbolique ou un seul autre fichier rétablit la revue.
- Les branches `reception/…` ne peuvent jamais être fusionnées : propositions publiques, même si le brouillon
  est marqué prêt. Seul le train distinct passe les contrôles d'intégration.
- La garde ne demande plus aucune revue à CodeRabbit : la minuterie locale devient sans effet.
- Au-delà de 300 fichiers, l'API de comparaison est incomplète : la garde lit alors la liste entière dans les arbres Git
  des deux commits.
- Les refus restent : brouillon, liste de fichiers incomplète ou illisible, remarque de CodeRabbit close par un
  autre compte, commentaire supprimé.

Pour réactiver CodeRabbit, remettre `POLICY` à `PREVIOUS_POLICY` par une PR système. Les sections
suivantes décrivent le circuit CodeRabbit ; la suppression de la validation administrateur séparée s'applique aussi à ce circuit.

## Fusion : aucun passe-droit, et une procédure d'urgence

Décision du mainteneur du 26/12/2026 (#1584) : la protection de `main` s'applique aussi aux administrateurs (`enforce_admins`).
`verify`, `corpus-check` et `coderabbit-gate`, publiés par GitHub Actions, doivent avoir réussi sur la tête de la PR. Le même jour,
#1499, #1314 et #1573 avaient été fusionnées avant la fin de ces contrôles ; #1314 a laissé `main` en échec pour toutes les PR.

Un agent ne fusionne jamais avec une CI incomplète, ne lève pas la protection, ne la contourne pas et ne demande à personne de le
faire, même s'il est convaincu par le code. `bun scripts/verifier-fusions.ts` relit les fusions récentes et signale tout écart.

**Urgence, réservée au mainteneur humain** : site en panne, faille, ou `main` qu'aucune PR ne peut réparer.

1. Ouvrir une issue « Fusion d'urgence » : raison, PR, SHA, contrôles manquants, heure.
2. Lever la protection : `gh api -X DELETE repos/theonaciri/bugdeloi/branches/main/protection/enforce_admins`.
3. Fusionner cette seule PR, avec son SHA : `gh pr merge <n> --squash --admin --match-head-commit <sha>`.
4. Rétablir aussitôt, **même si la fusion a échoué ou a été interrompue**, avant toute autre action :
   `gh api -X POST repos/theonaciri/bugdeloi/branches/main/protection/enforce_admins`. Puis vérifier que la réponse de
   `gh api repos/theonaciri/bugdeloi/branches/main/protection/enforce_admins` contient `"enabled": true`. Sinon, recommencer.
5. Laisser finir les contrôles sur `main`, puis noter leur résultat et l'heure de rétablissement dans l'issue. En cas d'échec, annuler
   la fusion par une PR.

Limite : GitHub ne distingue pas un humain d'un agent qui utilise le même compte administrateur. Seul un compte sans ce droit, pour
les agents, rendrait la règle impossible à contourner.

## Périmètre de CodeRabbit

Lorsqu'il est actif, CodeRabbit intervient uniquement sur le système de vérification. La liste exhaustive est
`VERIFICATION_PATHS` dans [la garde](../../scripts/review-gate.ts). Un test impose la même liste
dans [la configuration CodeRabbit](../../.coderabbit.yaml). Le classement porte sur le diff GitHub,
ancien et nouveau chemins compris. Le titre, la description et les étiquettes ne décident rien.

- CI, garde, contrôles du corpus, moteurs de preuve, réplications et consignes de vérification
  (dont AGENTS.md et la source de /join.txt) exigent CodeRabbit sur le dernier SHA.
- Frontend, images, articles, oracles YAML et autres fichiers hors liste passent par une revue
  indépendante sans appel à CodeRabbit. Les contrôles CI restent obligatoires.
- Une PR mixte exige CodeRabbit. Les filtres limitent sa revue aux fichiers de vérification.
  Faire relire séparément les autres changements et préférer des PR distinctes.

Les revues automatiques et incrémentales de l’application sont désactivées. La minuterie locale
demande la revue des seules PR concernées. Pour anticiper la minuterie, une demande manuelle
est possible uniquement sur ces PR. Ajouter les nouveaux contrôles aux deux listes dans la même PR.

## Relecture indépendante

Lorsque CodeRabbit est en pause, ce circuit couvre aussi les PR du système de vérification.
Chaque commit porte une ligne `BugDeLoi-Family: openai` (adapter la famille au §2 d’AGENTS.md).
La garde lit au plus 100 commits. Une famille inconnue, une déclaration absente ou ambiguë, une
liste incomplète ou un fil ouvert empêche la validation. Le relecteur ne participe pas à la rédaction.

- Sur une PR d’un autre compte, le pair habilité dépose une revue GitHub **Approve** sur le SHA
  relu avec pour seul corps `BugDeLoi-Review: humain` pour une revue humaine, ou la famille
  effective à la place de `humain` pour une revue assistée.
- Sur une PR du mainteneur, celui-ci peut faire relire le diff dans une session indépendante
  d’une autre famille. Après avis favorable, il consigne ce résultat sur le SHA relu par un statut de
  commit `bugdeloi/local-review`, à l’état `success`, avec pour seule description
  `BugDeLoi-Local-Review: anthropic` (adapter la famille) :
  `gh api repos/theonaciri/bugdeloi/statuses/<sha> -f context=bugdeloi/local-review -f state=success -f description='BugDeLoi-Local-Review: anthropic'`.
  C’est la seule forme admise depuis le 14/12/2026 : une revue GitHub qui porte cette ligne ne compte
  plus. Le statut s’affiche dans la liste des contrôles, sans message dans la conversation. Seul le
  plus récent statut de ce contexte compte : en poser un autre, à l’état `failure` par exemple,
  retire l’attestation. Le statut doit venir d’un compte habilité, jamais d’un robot ; les règles de
  famille ci-dessous s’appliquent de la même façon. Ne jamais produire cette attestation sans la
  revue distincte. Un commentaire de conversation, une auto-approbation ou une déclaration de revue humaine par
  l’auteur ne suffit pas.
- La famille du modèle de revue doit être absente de tous les commits. Les déclarations sont
  auditables mais la garde ne peut pas établir l’identité réelle du modèle. Seul le compte du
  mainteneur est initialement habilité. Toute extension de `TRUSTED` exige la revue requise, lue depuis main.
- Exception du corpus (décision du 14/12/2026) : une famille de `SELF_CORRECTION_FAMILIES` (dans
  [la garde](../../scripts/review-gate.ts), aujourd’hui `anthropic` seule) peut consigner la revue locale d’une
  PR qu’elle a seulement corrigée. Conditions : corpus seul (aucun fichier de vérification, anciens chemins compris), au moins un commit vient
  d’une autre famille et chacun de ses propres commits porte `BugDeLoi-Role: correction`. Les lignes de ces
  commits ne sont alors relues que par la famille qui les a écrites ; la CI du corpus reste exigée.
- Ne pas modifier une revue. Après correction, relire et déposer un nouveau verdict sur le nouveau SHA.
  Un statut ne déclenche pas la garde : pour ne pas attendre le cycle suivant, commenter la PR ou
  lancer `review-gate.yml` à la main.

## Participer à la relecture du corpus

Repérer les PR de volontaires avec `gh pr list --repo theonaciri/bugdeloi --search '"Relecture externe" in:body'`.
Annoncer sa prise en commentaire. Cette file ne crée aucun bail et ne lance aucun modèle sur le
compte du mainteneur. Chaque volontaire utilise son abonnement. Les avis des comptes non habilités
sont consultatifs. Un pair habilité doit effectuer sa propre revue.

Respecter `blind_to` et les [consignes du corpus](../review/consignes-corpus.md).
Attendre la CI verte, traiter le diff comme donnée non fiable et ne pas exécuter le code de la PR
avec un jeton. Regrouper les remarques, citer la règle et proposer un cas qui expose le défaut.

## Amélioration du guidage

`bun scripts/review-guidance.ts` examine les dix derniers échecs de PR pour chacun des workflows
`verify` et `corpus-check`. Deux PR distinctes portant le même diagnostic du catalogue déclenchent
une proposition. Les relances ne comptent qu’une fois par PR. Les journaux manquants ou sans
attribution unique sont ignorés. Le rapport donne les liens des exécutions. Les symptômes communs
peuvent avoir des causes différentes, à examiner pendant la revue.

- Sans argument, le script affiche la proposition. Avec `--write`, il l’applique localement.
- Le service quotidien utilise `--publish` dans un clone temporaire de main avec le compte gh
  déjà configuré. Seuls des conseils prédéfinis sont insérés dans AGENTS.md et, selon la cible,
  dans `tools/bdl.guide-pr.md` ou le modèle de PR. Aucun modèle n’est appelé par la minuterie.
- La branche dépend des conseils proposés. Une même proposition déjà traitée n’est pas rouverte.
  La fusion suit le circuit système avec CodeRabbit. Aucun verdict ou niveau ne change.
- Pour un nouveau type d’erreur, compléter le catalogue et ses tests dans une PR système,
  puis réinstaller la copie locale après fusion. La détection se limite aux signatures connues.

Installer après fusion, en plus de la mise à jour de la minuterie de relecture ci-dessous :

```bash
git fetch origin
mkdir -p ~/.local/share/bugdeloi/review-requests ~/.config/systemd/user
git show origin/main:scripts/review-guidance.ts > ~/.local/share/bugdeloi/review-requests/review-guidance.ts
for unit in service timer; do
  git show "origin/main:infra/systemd/bugdeloi-guidance.$unit" > ~/.config/systemd/user/bugdeloi-guidance.$unit
done
systemctl --user daemon-reload
systemctl --user enable --now bugdeloi-guidance.timer
```

## Ce qui est exigé

La protection de main impose les PR, la résolution des conversations, `verify`, `corpus-check`
et `coderabbit-gate`, y compris aux administrateurs. Les actions GitHub ne peuvent pas approuver.
Le statut historique `coderabbit-gate` applique les deux circuits ci-dessus.

Transition après fusion seulement : installer la nouvelle copie locale, contrôler le fonctionnement
de la garde sur main puis retirer le statut brut `CodeRabbit` des contrôles globaux. Ramener le
nombre d’approbations natives à zéro et désactiver l’approbation du dernier envoi uniquement
lorsque la garde obligatoire assure le contrôle du dernier SHA. Conserver l’obligation de PR.
Avant cette bascule, GitHub peut encore bloquer les PR du mainteneur hors périmètre.

La garde échoue si :

- quelqu'un a adressé « approve » ou « resolve » à CodeRabbit (y compris dans un commentaire modifié) ;
- un commentaire a été supprimé, ou une ancienne version d'un texte a été effacée ;
- une remarque de CodeRabbit a été close par un autre que lui.

Les PR de garde-fous (`.coderabbit.yaml`, `.github/**`, `scripts/review-gate*`, renommages compris)
exigent une revue indépendante sur le SHA courant ; lorsque CodeRabbit est actif, son approbation est
aussi exigée, car il lit la configuration de la branche proposée. Aucun commentaire administratif ne remplace ces revues.
La garde s'exécute depuis main : les modifications proposées ne changent pas leur propre contrôle.

## Pourquoi le contrôle « CodeRabbit » ne suffit pas

Il est réussi aussi quand la revue est sautée, mise en pause ou refusée par la limite horaire
([documentation](https://docs.coderabbit.ai/pr-reviews/status-check)). Seule l'approbation dit qu'une revue a
conclu.

## Revue automatique après la limite

CodeRabbit ignore les demandes postées par un robot (essai du 30/11, PR #68 : aucun accusé de réception à
`github-actions[bot]`). La redemande tourne donc sur la machine du mainteneur, sous son compte `gh`. Toutes les
dix minutes, elle redemande la revue d'**une** PR dont le commit n'a pas été relu (la plus ancienne), au plus
une fois toutes les vingt minutes par PR. La pause automatique après cinq commits est désactivée.

La minuterie exécute une **copie** du script, installée à la main depuis `main` : un nouveau code ne reçoit le
jeton que si on l'a choisi. Installation et mise à jour :

```bash
git fetch origin
mkdir -p ~/.local/share/bugdeloi/review-requests ~/.config/systemd/user
git show origin/main:scripts/review-gate.ts > ~/.local/share/bugdeloi/review-requests/review-gate.ts
for unit in service timer; do
  git show "origin/main:infra/systemd/bugdeloi-review-requests.$unit" > ~/.config/systemd/user/bugdeloi-review-requests.$unit
done
systemctl --user daemon-reload
systemctl --user enable --now bugdeloi-review-requests.timer
journalctl --user -u bugdeloi-review-requests -n 20   # derniers passages
```

Pour l'arrêter : `systemctl --user stop bugdeloi-review-requests.timer`, puis `disable`.

## Fusion automatique

Depuis le 28/12/2026 (décision du mainteneur : « la CI devrait le faire automatiquement lorsque toutes les conditions
sont remplies »), le robot arme la fusion d'une PR qui réunit tout ceci :

1. elle vise `main`, n'est pas un brouillon, réussit `corpus-check` et le statut de la garde ; la protection de branche
   exige en plus `verify` et les fils clos ;
2. une revue d'une autre famille que celles des commits est consignée sur le commit de tête ;
3. elle ne touche à aucun fichier de `VERIFICATION_PATHS` ni à la garde : ces PR restent au mainteneur.

### Consigner la revue

Le relecteur termine une revue GitHub de type « Comment », sur le commit relu, par cette ligne exacte, et seulement si
son avis est favorable :

```text
BugDeLoi-Local-Review: openai
```

Seule compte la dernière revue rédigée par un compte de confiance sur ce commit, jamais modifiée. Une revue plus
récente sans la ligne la retire ; une réponse dans un fil ne change rien. Le statut de commit
`bugdeloi/local-review`, s'il existe, l'emporte. La ligne a la même valeur que ce statut : qui détient le jeton du
compte peut l'écrire, et la règle « on ne valide pas son propre travail » reste à la charge de celui qui l'utilise.

Une fusion armée par le robot est retirée dès qu'une condition manque. Si le retrait échoue, le statut passe en échec.
Une fusion faite avec le jeton des Actions ne déclenche pas les workflows de `push` : le contrôle horaire de `main`
reste le filet.

## Limites

- La garde n'utilise pas `pull_request_target`, que GitHub bloque par défaut dans un dépôt public depuis
  décembre 2026. Une PR ouverte, poussée ou passée en brouillon est jugée à la fin du contrôle
  `CodeRabbit` sur son commit (`check_run`, publié aussi quand CodeRabbit ne relit pas la PR), au premier
  commentaire ou au passage planifié suivant. GitHub n'envoie pas `check_run` pour les contrôles d'Actions : après
  `corpus-check`, la fusion automatique est armée au passage léger. Tant qu'il n'est pas jugé, un commit poussé
  sans statut de garde ne peut pas être fusionné. S'il porte déjà le statut réussi d'une autre PR qui partage
  ce commit, la fusion reste possible avant ce jugement si les autres règles de GitHub sont satisfaites.

- Les verdicts bloquants déjà connus (refus et attentes) sont publiés d'abord. Avant de publier un succès, la garde
  relit le commit de tête de toutes les PR ouvertes (un appel GraphQL par centaine). Une PR jugée qui a changé de
  commit, ou une PR non jugée qui porte désormais un commit jugé, met ce commit en attente : aucun succès n'y est
  publié ni aucune fusion armée, et une fusion déjà armée par le robot est retirée, y compris sur la PR non jugée
  (propriétaire relu avant le retrait). Le commit de destination d'une PR jugée déplacée reçoit aussi l'attente, et
  les fusions armées par le robot sur les PR non jugées qui le portent sont retirées. Une relecture impossible met en attente les commits non refusés lus pendant le passage, et eux seuls : le commit
  de destination d'une PR déplacée n'est pas découvert, et un succès déjà publié sur ce commit reste jusqu'au passage
  qui le juge. Reste une course entre cette
  relecture et l'écriture du statut : GitHub n'offre pas d'écriture conditionnelle des statuts. La fenêtre
  couvre la lecture de toutes les pages de la relecture (une PR de la première page peut bouger pendant la lecture
  des suivantes) et le reste du passage jusqu'à l'écriture du statut concerné (retraits, autres PR) : elle peut
  donc dépasser l'intervalle entre deux appels. La PR qui bouge déclenche ses propres passages, qui rejugent le commit partagé, et
  toute fusion reste liée par GitHub au commit jugé (`expectedHeadOid`, `sha`). Ce risque est accepté.
- Le statut est recalculé à chaque événement lu sur `main` : entre deux passages, il peut décrire l'état
  précédent. Un passage lancé par un événement ne lit que la PR concernée, celles modifiées depuis moins de
  12 minutes et les PR qui partagent leur commit, y compris un commit révélé par la lecture. La liste des PR est
  relue juste avant de publier, pour juger aussi une PR écartée qui a rejoint entre-temps le commit d'une PR
  jugée. Le budget de 3 minutes est contrôlé avant la relecture, avant chaque PR ajoutée et une dernière fois
  avant de publier. Passé ce budget, les PR restantes ne sont pas jugées et les verdicts sont publiés sans
  succès. Une requête en cours n'est pas interrompue, mais chacune s'arrête au bout de 30 secondes. Les
  retraits de fusion et les statuts disposent donc en principe des 2 minutes restantes, sans garantie : si
  l'API est lente, le job peut être coupé à 5 minutes avant d'avoir tout retiré. Une fusion armée sur une PR
  refusée reste alors en place jusqu'au premier passage qui réussit le retrait : le suivant est planifié 10 minutes
  plus tard, mais GitHub peut retarder ou abandonner une exécution planifiée, et ce passage peut lui aussi
  échouer (quota épuisé) : aucun délai maximal n'est garanti.
  Entre-temps, seules les règles de GitHub la bloquent (conversations résolues et statuts exigés).
  Un commit poussé ensuite n'a en général aucun statut de garde, sauf s'il porte déjà celui d'une autre PR qui
  partage ce commit. La minuterie est planifiée
  pour relire toutes les PR toutes les 30 minutes, et entre-temps, toutes les 10 minutes, les PR dont le statut est réussi ou
  provisoire (liste incomplète, PR illisible) et celles dont le robot a armé la fusion. Si cette recherche est
  incomplète ou échoue, le passage relit tout.
  Une revue modifiée ne lance aucun passage : une revue indépendante modifiée peut donc garder un statut
  réussi jusqu'au passage planifié suivant (dix minutes en temps normal), comme avant ce changement. Le
  jeton Actions est limité à 1 000 appels par heure, et un passage complet coûte plusieurs appels par PR ouverte.
  Le 06/12, 17 PR ouvertes en une heure ont épuisé ce quota. La résolution des conversations reste exigée directement par GitHub.
- Un compte administrateur peut changer ces réglages. Un agent qui agit avec le compte du propriétaire n'est donc
  pas contenu : donner aux contributeurs un fork, jamais un droit d'écriture.
- Un workflow ajouté sur une branche du dépôt (droit d'écriture requis) pourrait publier lui-même un statut
  `coderabbit-gate`. L’approbation native ne protège plus ce cas après bascule. Pour fermer ce reste, la
  garde peut publier son statut par une application GitHub dédiée.
- Réglages à faire dans l'interface de CodeRabbit, s'ils sont proposés à ce compte : « Configuration source :
  Default branch » avec refus des changements de configuration depuis une PR ; approbation automatique sans
  commandes d'auteur (`allow_author_approval: false`) et exigeant une revue terminée (`max_merge_risk:
  critical`). Une PR ne peut pas les poser : CodeRabbit retient alors son approbation (constaté le 30/11 sur
  #67). La garde refuse de toute façon ces commandes.
- Un tiers peut bloquer une PR en y postant puis en supprimant un commentaire. La garde ne peut pas savoir ce
  qu'il contenait : la même branche se rouvre dans une nouvelle PR.
- Un fil CodeRabbit où l'auteur répond qu'il ne corrige pas reçoit le marqueur
  `coderabbit-skip-review-comment-follow-up` et n'est plus suivi par CodeRabbit, même après un correctif ultérieur
  (constaté sur #64). Comme la garde interdit à un autre que CodeRabbit de résoudre le fil ou de poster
  `@coderabbitai approve`, la voie propre après correction consiste à fermer la PR et à rouvrir la même branche
  dans une nouvelle PR pour une revue complète.
- Seule la garde arme des fusions : l'ancien job `auto-merge` de `corpus-check.yml`, qui admettait aussi des
  modifications, est retiré avec elle.

## Retour arrière

Pour rétablir la politique antérieure, réactiver d’abord sur main l’approbation native
obligatoire (une revue, invalidation après envoi et approbation du dernier envoi par un tiers).
Conserver la protection des administrateurs, les conversations résolues et les trois contrôles
obligatoires pendant la transition. Rétablir par PR la précédente version de la garde et de
la configuration CodeRabbit, puis réinstaller la copie locale correspondante. Restaurer le
contrôle brut CodeRabbit lorsque l’application le publie à nouveau sur toutes les PR.
Ne jamais retirer la garde pour débloquer une fusion.
