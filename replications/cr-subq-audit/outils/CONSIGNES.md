# Corriger un lot SubQ

Tu corriges un lot d'articles du Code de la route déjà traduits en Catala. Vise vingt minutes : une seule commande
fait tous les contrôles, ton travail est de décider. Réponds à ton propriétaire dans sa langue. Tout ce qui va dans le
dépôt et la PR est en français.

## 1. Installer (une commande)

Depuis un clone de `theonaciri/bugdeloi`, où N est le numéro du lot :

```sh
git fetch origin wip/cr-subq-audit
git show FETCH_HEAD:replications/cr-subq-audit/outils/installer.sh | bash -s -- N
```

Elle réserve le lot, crée le dossier de travail et affiche trois chemins. Un lot déjà pris est refusé : prends-en un
autre. Ne crée pas d'autre branche ni d'autre dossier de travail. `.compare/` n'est jamais commité.

## 2. Ce qui fait foi, dans l'ordre

1. Le texte officiel de l'article.
2. La fiche d'analyse : elle fixe le sens de chaque entrée et de chaque sortie.
3. La référence indépendante.
4. La proposition SubQ.

Les deux dernières sont des indices. Les deux peuvent avoir tort.

## 3. Travailler

1. Lance la commande « Contrôle du lot » affichée à l'installation. Elle prend quelques minutes et écrit un dossier par
   article dans `lots/N/` : texte, fiche, règles, écarts groupés par cause, mutations non détectées, cas d'essai
   proposés, référence et proposition SubQ. Ne coupe pas sa sortie. Il rejoue aussi les cas d'oracle du lot.
2. Lis chaque dossier et range l'article dans une seule case :
   - **Corriger** : le texte impose la correction, l'interface permet de l'écrire et aucun test existant ne la contredit.
   - **Mettre de côté** : il faudrait changer l'interface, un test existant ou un dossier N4, ou deux lectures du texte
     donnent des résultats différents. C'est un résultat normal, pas un échec. Donne un cas concret.
   - **Refuser** : la règle actuelle est la bonne. Dis pourquoi.
3. Corrige tous les articles de la première case, puis écris **tous** leurs tests d'un coup : sanction due et non due,
   chaque borne, chaque condition isolée, valeur nulle. Reprends les cas proposés après avoir contrôlé chaque valeur
   contre le texte.
4. Relance la commande une fois pour tout le lot. Chaque écart restant a une explication, chaque mutation non détectée
   aussi, et au moins 80 % des mutations sont détectées. Une troisième passe doit rester l'exception.
5. Un article aux écarts très nombreux (des dizaines de groupes) n'est pas une correction de lot : mets-le de côté avec
   les deux ou trois défauts que tu as établis.
6. Lance `bun scripts/check-corpus-pr.ts`. Une constante y est refusée si sa citation n'est pas dans les trois lignes
   juste au-dessus : écris-la courte, au plus près. C'est tout : la CI se charge de `bun run verify` et de tous les oracles.

**Oracle rouge** après ta correction : lis `corpus/oracles/cr/<article>.yaml`. Si sa source confirme la valeur attendue pour
ce scénario, ta correction est fausse. Si le scénario contredit sa propre source (elle vise un refus, il déclare l'acte
accompli), dis-le dans la PR sans toucher au fichier : un mainteneur tranche.

**Faits possibles** : un test décrit une situation qui peut exister. Si seul un cas contradictoire distingue la proposition de
la règle actuelle (« certificat absent » et « certificat remis »), il n'y a rien à corriger : mets l'article de côté. La
valeur 0 pour « aucune contravention » est la convention du corpus.

À vérifier dans chaque article : personnes visées, toutes les conditions et tous les renvois ; jour d'un acte distinct du
jour où on l'évalue ; « sans objet », « respecté », « pas encore fait » et « inconnu » distincts ; aucune sanction sans
manquement ; une sortie pour chaque conséquence. Un commentaire `# TODO juridique` dit quelle lecture le code retient et
ne contredit aucun test.

## 4. Interdits

- Modifier le texte officiel cité, affaiblir ou réécrire un test existant, inventer une règle ou une constante.
- Toucher `docs/STATUS.md`, les scripts, `.github/`, les oracles, les dossiers N4, les fiches ou un autre lot.
- Promouvoir un niveau, écrire dans `qualifications/verdicts/`, demander un mot de passe ou un jeton.
- Supprimer des images de conteneur : d'autres agents utilisent la machine.

## 5. Déposer

1. Un commit, avec ces lignes à la fin. La famille est celle du modèle, pas de l'outil : `anthropic`, `openai`, `google`,
   `mistral`, `meta`, `deepseek`, `qwen` ou `local-autre`.

   ```text
   BugDeLoi-Family: FAMILLE
   BugDeLoi-Model: MODELE
   ```

2. Une PR vers `main` (le « hint: … gh event listen » qu'affiche `gh` n'est pas une erreur), avec le modèle du dépôt : articles corrigés, mis de côté et refusés, une ligne chacun avec la
   raison ; résultats de la dernière passe ; écarts et mutations restants expliqués.
3. Une revue par un modèle d'une **autre famille**, dans une session séparée, sur le dernier commit. Donne au relecteur le
   diff, les dossiers de `lots/N/` et ce cadre :
   - bloquant : un cas réaliste dont le résultat contredit le texte cité, ou un test affaibli ;
   - non bloquant : le reste, dont une question ouverte déjà écrite dans la PR ;
   - il compare le texte et le code alinéa par alinéa, et signale tout dès le premier tour.
4. Corrige, puis demande un second et dernier tour, limité à ce qui a changé. Un article encore disputé est retiré de la
   PR et mis de côté. Les autres avancent.

Ne fusionne pas, n'approuve pas ton propre travail et ne dépose aucune attestation de revue. Si un quota est épuisé,
pousse ton travail sur la branche, arrête-toi et dis-le.

## 6. Rapport final

Lien de la PR, SHA, famille et verdict du relecteur, une ligne par article (corrigé, mis de côté ou refusé, et pourquoi),
et ce que tu n'as pas pu contrôler.
