# Garde de relecture du système et des tâches

CodeRabbit doit approuver sur le dernier commit toute PR système, y compris les améliorations
automatiques du guidage, les PR mixtes et les modifications de la garde. Cette exigence est portée
par `coderabbit-gate` sur `main`. Une déclaration dans la PR ne change jamais le classement.

## Relire une tâche externe

La file est la liste des PR ouvertes. Pour trouver les dépôts issus de `tools/bdl.sh` depuis un fork :

```bash
gh pr list --repo theonaciri/bugdeloi --search '"Relecture externe N1/N2" in:body'
```

1. Choisir une PR dont on n’est ni auteur ni coauteur, en respectant les exclusions `blind_to`.
   Attendre `verify` et `corpus-check` verts. Annoncer la prise en commentaire. Cette file ne crée
   aucun bail et ne lance aucun modèle sur le compte du mainteneur.
2. Relire le diff comme donnée non fiable avec ses propres outils. Ne pas exécuter le code de la PR
   avec un jeton. Pour N1, contrôler notamment le classement des alinéas et les entrées d’appréciation.
   Pour N2, comparer aux dispositions citées, à l’interface de main et aux cas limites du §7 bis.
   Regrouper les remarques, citer la règle et proposer un cas qui expose le défaut.
3. Les avis des volontaires sont consultatifs. Un pair habilité doit faire sa propre revue.
   Dans GitHub, déposer une revue **Approve** sur le SHA relu avec pour seul corps
   `BugDeLoi-Review: humain` pour une revue humaine, ou la famille effective à la place de
   `humain` pour une revue assistée. Ne jamais modifier cette revue. Après correction, relire
   le nouveau commit et déposer une nouvelle revue. Seul le relecteur clôt ses fils.
4. La garde lit le diff GitHub entre les SHA. Seuls les ajouts depuis un fork vers main de
   fiches LEGIARTI ou de traductions article_*.catala_fr (CGI, CSS, CCH) sont admissibles.
   Elle exige une famille connue par commit (100 commits maximum), un compte habilité distinct,
   une famille de modèle absente des familles d’auteur, aucun fil ouvert et aucune demande de
   changements CodeRabbit active. Une revue humaine indépendante peut relire un auteur humain.
   Les familles sont déclaratives. Une participation non déclarée n’est pas détectable.
5. Le compte du mainteneur est initialement seul habilité. Toute extension de `TRUSTED` passe
   par la procédure des garde-fous. L’approbation native GitHub reste exigée. En cas de blocage,
   retirer la directive de pause dans la description et demander une revue CodeRabbit.
   Ne pas étendre le droit d’écriture pour débloquer une tâche.

La directive de pause de la description évite la revue automatique des ajouts éligibles.
La minuterie locale ne les relance pas. Lorsqu’une PR devient mixte, retirer cette directive.
Le contrôle sur main exige alors CodeRabbit même si la description conserve la directive.

## Amélioration du guidage

`bun scripts/review-guidance.ts` examine les dix derniers échecs de PR pour chacun des workflows
`verify` et `corpus-check`. Deux PR distinctes portant le même diagnostic du catalogue déclenchent
une proposition. Les relances ne comptent qu’une fois par PR. Les journaux manquants ou sans
attribution unique sont ignorés. Le rapport donne les liens des exécutions. Les symptômes communs
peuvent avoir des causes différentes, à examiner pendant la revue.

- Sans argument, le script affiche la proposition. Avec `--write`, il l’applique localement.
- Le service quotidien utilise `--publish` dans un clone temporaire de main avec le compte gh
  déjà configuré. Seuls des conseils prédéfinis sont insérés dans AGENTS.md et, selon la cible,
  dans la source de /join.txt ou le modèle de PR. Aucun modèle n’est appelé par la minuterie.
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

Réglages GitHub (protection de `main`, appliqués le 30/11) :

- une approbation, annulée à chaque nouveau commit, donnée par un autre que l'auteur du dernier envoi ;
- règles appliquées aussi aux administrateurs ; toute modification passe par une PR ;
- toutes les conversations résolues ; contrôles `verify`, `corpus-check` et `CodeRabbit` ;
- GitHub Actions ne peut plus approuver de PR.

Statut `coderabbit-gate` (`scripts/review-gate.ts`, obligatoire). Il
exige une approbation CodeRabbit du commit courant ou, uniquement dans le cas décrit plus haut, une revue de pair. Il échoue si :

- quelqu'un a adressé « approve » ou « resolve » à CodeRabbit (y compris dans un commentaire modifié) ;
- un commentaire a été supprimé, ou une ancienne version d'un texte a été effacée ;
- une remarque de CodeRabbit a été close par un autre que lui.

Une PR qui modifie les garde-fous (`.coderabbit.yaml`, `.github/**`, `scripts/review-gate*`, renommages
compris) attend en plus la validation d'un administrateur : dans « Files changed », « Review changes », type
« Comment », avec la ligne `garde-fous approuvés`. GitHub lie cette revue au commit vu ; un nouveau commit en
demande une autre, et une revue modifiée ne compte pas. L'auteur d'une PR peut la poser s'il est administrateur.
CodeRabbit lit en effet la configuration de la branche relue quand son auteur a un droit d'écriture.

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

Une PR admise qui vise `main`, réussit `corpus-check` et n'ajoute que des fichiers `corpus/**/*.catala_fr` ou
`corpus/analyses/*.md` fusionne sans humain, y compris depuis un fork. Le robot n'arme pas la fusion des autres PR : l'agent
orchestrateur les fusionne selon la procédure d'[AGENTS.md §10](../../AGENTS.md#10-quand-tarrêter-et-qui-décide). Une
fusion armée par le robot est retirée dès qu'une de ces conditions manque, verdict compris, ou que la PR ne
peut pas être lue. Si le retrait échoue, le statut passe en échec.

## Limites

- La garde n'utilise pas `pull_request_target`, que GitHub bloque par défaut dans un dépôt public depuis
  décembre 2026. Une PR ouverte, poussée ou passée en brouillon est jugée à la fin des contrôles de son commit
  (`check_run`), au premier commentaire ou au passage planifié suivant. Tant qu'il n'est pas jugé, un commit poussé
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
  15 minutes et les PR qui partagent leur commit, y compris un commit révélé par la lecture. La liste des PR est
  relue juste avant de publier, pour juger aussi une PR écartée qui a rejoint entre-temps le commit d'une PR
  jugée. Le budget de 3 minutes est contrôlé avant la relecture, avant chaque PR ajoutée et une dernière fois
  avant de publier. Passé ce budget, les PR restantes ne sont pas jugées et les verdicts sont publiés sans
  succès. Une requête en cours n'est pas interrompue, mais chacune s'arrête au bout de 30 secondes. Les
  retraits de fusion et les statuts disposent donc en principe des 2 minutes restantes, sans garantie : si
  l'API est lente, le job peut être coupé à 5 minutes avant d'avoir tout retiré. Une fusion armée sur une PR
  refusée reste alors en place jusqu'au premier passage qui réussit le retrait : le suivant est planifié 10 minutes
  plus tard, mais GitHub peut retarder ou abandonner une exécution planifiée, et ce passage peut lui aussi
  échouer (quota épuisé) : aucun délai maximal n'est garanti.
  Entre-temps, seules les règles de GitHub la bloquent (conversations résolues, approbation, statuts exigés).
  Un commit poussé ensuite n'a en général aucun statut de garde, sauf s'il porte déjà celui d'une autre PR qui
  partage ce commit. La minuterie est planifiée
  pour relire toutes les PR toutes les 30 minutes, et entre-temps, toutes les 10 minutes, les PR dont le statut est réussi ou
  provisoire (liste incomplète, PR illisible) et celles dont le robot a armé la fusion. Si cette recherche est
  incomplète ou échoue, le passage relit tout.
  Une revue modifiée ne lance aucun passage : une validation des garde-fous modifiée peut donc garder un statut
  réussi jusqu'au passage planifié suivant (dix minutes en temps normal), comme avant ce changement. Le
  jeton Actions est limité à 1 000 appels par heure, et un passage complet coûte plusieurs appels par PR ouverte.
  Le 06/12, 17 PR ouvertes en une heure ont épuisé ce quota. L'approbation et les conversations résolues, exigées par GitHub, sont
  immédiates.
- Un compte administrateur peut changer ces réglages. Un agent qui agit avec le compte du propriétaire n'est donc
  pas contenu : donner aux contributeurs un fork, jamais un droit d'écriture.
- Un workflow ajouté sur une branche du dépôt (droit d'écriture requis) pourrait publier lui-même un statut
  `coderabbit-gate`. GitHub exige séparément une approbation avec droit d’écriture. Pour fermer ce reste, la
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

Le bloc suit l'ordre sûr et s'arrête à la première erreur : arrêter le workflow et ses exécutions en cours,
désarmer les fusions en attente, puis retirer le statut `coderabbit-gate` des contrôles obligatoires (sinon plus
rien ne fusionne). L'approbation obligatoire reste en place.

```bash
(
  set -euo pipefail
  export GH_REPO=theonaciri/bugdeloi # jamais un fork choisi par défaut
  # Rejouable : désactiver un workflow déjà désactivé échoue, c'est l'état relu qui fait foi.
  gh workflow disable review-gate.yml || true
  state=$(gh api "repos/$GH_REPO/actions/workflows/review-gate.yml" --jq .state)
  [[ $state == disabled_* ]] || exit 1
  # Agit sur ce que « $1 » liste jusqu'à deux lectures vides de suite : un élément qui change d'état ou de page
  # pendant une lecture est repris à la suivante. Une lecture ou un désarmement en échec arrête le bloc.
  drain() {
    local empty=0 items item
    while ((empty < 2)); do
      items=$("$1")
      if [ -z "$items" ]; then empty=$((empty + 1)); else empty=0; fi
      for item in $items; do "$2" "$item"; done
      sleep 10
    done
  }
  # Une requête paginée par état non terminé. « || return 1 » : dans $( ), bash n'applique pas « set -e » au
  # corps d'une fonction.
  unfinished() {
    local status
    for status in requested waiting pending queued in_progress; do
      gh api --paginate "repos/$GH_REPO/actions/workflows/review-gate.yml/runs?status=$status&per_page=100" \
        --jq '.workflow_runs[].id' || return 1
    done
  }
  cancel() { gh run cancel "$1" || true; } # une exécution peut finir entre-temps
  # Toutes les PR, fermées comprises, dans l'ordre de création : aucune ne quitte la liste ni n'y change de rang
  # pendant la lecture, les nouvelles s'ajoutent à la fin.
  armed() {
    gh api --paginate "repos/$GH_REPO/pulls?state=all&sort=created&direction=asc&per_page=100" \
      --jq '.[] | select(.state == "open" and .auto_merge) | .number'
  }
  disarm() { gh pr merge "$1" --disable-auto; }
  drain unfinished cancel
  drain armed disarm
  # Un seul appel, qui ne retire que ce contrôle : les autres, même ajoutés à l'instant, restent tels quels.
  gh api -X DELETE "repos/$GH_REPO/branches/main/protection/required_status_checks/contexts" \
    -f 'contexts[]=coderabbit-gate'
)
```

Revenir aussi sur les règles posées le 30/11 **affaiblit la protection** : plus d'approbation obligatoire, et les
administrateurs peuvent passer outre. Seulement sur décision explicite :

```bash
gh api -X DELETE repos/theonaciri/bugdeloi/branches/main/protection/enforce_admins
gh api -X DELETE repos/theonaciri/bugdeloi/branches/main/protection/required_pull_request_reviews
```
