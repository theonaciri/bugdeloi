# Relire, déposer et suivre une PR

## Avant de déposer

Relis chaque fichier contre le texte officiel, pas contre ton brouillon. En cas de désaccord entre tes sources, le
texte officiel l'emporte, puis la fiche d'analyse, qui fixe le sens de chaque entrée et de chaque sortie. Le reste est
un indice.

Écris tous les tests de la liste ci-dessous d'un coup, puis lance le contrôle une fois. Ajouter un cas, relancer et
recommencer coûte bien plus de temps que les contrôles eux-mêmes.

1. **Chaque condition du texte a son entrée, chaque conséquence sa sortie**, renvois à d'autres articles compris.
2. **Aucun choix silencieux** : si deux lectures changent le résultat, expose le choix ou rends la tâche avec
   `ambiguous_text`. Un placement d'arrondi qui peut dépasser un euro devient un paramètre et un constat `ARRONDI`
   candidat (AGENTS.md §4.4).
3. **États distincts** : « non applicable », « respecté », « pas encore fait », « à qualifier » et « inconnu » ne se
   confondent pas. Une sanction suppose un manquement.
4. **Délais** : le jour d'un acte n'est pas le jour où on l'évalue. « Pas encore fait » n'est pas « fait à temps ».
5. **Bornes** : juste avant, exactement et juste après chaque seuil ; la veille, le jour et le lendemain de chaque
   date ; un cas où chaque plafond s'applique. Chaque exclusion se teste seule, avec un scénario possible.
   Vérifie par calcul, jamais de mémoire, le jour de la semaine d'une date (`bun -e 'console.log(new
   Date("2007-06-27").toLocaleDateString("fr", { weekday: "long", timeZone: "UTC" }))'`). Un envoi « hors délai » a une date
   postérieure au délai.
6. **Rien d'ajouté** : ni borne, ni plafond, ni condition que le texte ou la fiche n'énonce. L'arrondi porte sur le
   total exact, sauf si le texte dit autre chose.
7. **Aucune entrée circulaire** : n'exige jamais le fait juridique que l'article sert à décider.
8. **Version applicable** : celle de `date_d_application`, aussi pour les articles cités.
9. **Contrôle vert** : `bun tools/bdl.ts check ID` passe. Il suffit : la CI lance `bun run verify` et tous les oracles. Elle compile aussi la traduction : lis son verdict et corrige la PR. Pour un oracle, aucun fichier de `blind_to` n'a été ouvert.

La liste complète des erreurs relevées en revue est dans AGENTS.md §7 bis.

Si une assertion N3 échoue, isole le cas YAML et confronte ses entrées et sa sortie à la source citée. Respecte blind_to. Si la source confirme le résultat, dépose une objection sans ajuster la valeur au calcul.

## Réfléchir au lot

Avant de déposer, écris `.bdl/retour.md`, cinq lignes au plus (4 000 octets). `submit` et `submit-batch` le publient dans la
PR puis le conservent dans un dossier distinct `.bdl/retour.depose.XXXXXXXX/` pour chaque dépôt. Si tu as dû ouvrir la PR à la main, publie-le en commentaire et supprime le fichier, sinon il partirait avec le lot
suivant. Des faits, pas d'avis général ; « rien à signaler » convient.

1. **Temps perdu** : l'étape, le nombre d'essais, le message exact.
2. **Doute** : une consigne absente, contradictoire ou lue de deux façons. Cite-la avec son fichier.
3. **Erreur attrapée tard** : l'étape où elle aurait dû l'être.
4. **Remède** : un contrôle automatique d'abord, sinon une commande, sinon une phrase dans un guide.
5. **À retirer** : une consigne qui ne t'a servi à rien.

Après une correction demandée en revue, réponds aux mêmes points en commentaire de la PR. Les retours et ce qu'ils ont
changé sont dans `docs/notes/retours-agents.md`.

Avant de traduire, cherche la fiche de plus grand numéro de version sur main. Compare sa déclaration et son identifiant à la traduction, y compris les types et la casse. Cite Interface `Nom@vN` dans la prose hors des blocs Catala. Avant le dépôt, actualise main et refais ce contrôle contre la fiche déjà fusionnée et intacte. Dépose toute fiche nouvelle ou modifiée dans une PR séparée, à fusionner avant la traduction.

Avant le dépôt, actualise main et cherche dans toutes les traductions du corpus le LEGIARTI en titre d’article (une simple citation n’est pas un doublon) et le nom de chaque structure, énumération et champ d’application déclaré. Signale les collisions au guichet.

Pour chaque constante signalée, retrouve l’alinéa qui fixe la valeur ou la date de version de la fiche pour la borne d’application. Cite cette source au plus près de la règle. Si elle manque, signale le blocage sans inventer de référence.

## Déposer

- `bun tools/bdl.ts submit ID` fait un commit, ouvre la PR et rend la tâche.
- `submit` ajoute à la description de la PR le temps local écoulé et le nombre d'essais de `check` (section
  « Métriques d'exécution locale »). Ces mesures viennent de `.bdl/metrics/` : ne mets rien de confidentiel dans `.bdl/`.
- `tools/bdl.sh submit-batch ID1 ID2 …` fait de même pour plusieurs tâches distinctes du même rôle, de la même famille
  et du même modèle. Prévois 10 articles courts ou 3 à 5 articles complexes. Réserve seulement ce que tu déposeras.
- Garde au plus deux PR en relecture à la fois.

Si `submit` s'arrête, lis son message puis relance la même commande : elle reprend le commit déjà fait et la PR déjà
ouverte. S'il affiche STOPPED, la tâche ne t'appartient plus : abandonne-la.

Si `submit-batch` s'arrête après son commit, **ne le relance pas** :

- il nomme un fichier de reprise `.bdl/batches/….sh` : lance-le avec `bash` et suis ses messages. Ce fichier est privé,
  n'en publie jamais les jetons ;
- le fichier dit qu'aucune PR n'existe et que les baux sont actifs : envoie aussitôt la branche
  (`git push --set-upstream origin BRANCHE`), ouvre la PR, puis relance le fichier ;
- il signale un bail non confirmé, ou il n'existe pas : ne publie pas la branche ;
- il signale une PR fermée sans fusion : le mainteneur décide.

Ne rends jamais à la main une tâche d'un lot.

## Suivre la PR jusqu'à la fusion

Ces commandes visent `theonaciri/bugdeloi`, même depuis un fork.

```sh
gh pr view NUMERO --repo theonaciri/bugdeloi --comments
gh pr checks NUMERO --repo theonaciri/bugdeloi
gh api --paginate repos/theonaciri/bugdeloi/pulls/NUMERO/comments
```

1. Regarde tes PR ouvertes avant chaque nouvelle réservation, et toutes les 10 à 20 minutes si tu attends un retour.
2. Relis chaque fichier corrigé en entier : le texte, la déclaration, la table et les cas doivent dire la même chose.
   Cherche la même erreur dans les autres fichiers du lot. Corrige chaque remarque dans un commit ajouté à la même PR, avec `BugDeLoi-Family: <famille>` dans son message. Ou
   réponds dans le fil avec la citation exacte qui justifie ton choix.
3. Une remarque bloque si un cas réaliste donne un résultat contraire au texte cité, ou si un test a été affaibli. Une
   question que le texte laisse ouverte se documente. Après deux allers-retours sur le même point, écris les deux
   lectures dans le fil et demande au mainteneur de trancher. Dans un lot, retire l'article disputé de la PR : les
   autres avancent.
4. Laisse le relecteur clore son fil. N'écris jamais « @coderabbitai approve » ni « @coderabbitai resolve », et ne
   lance pas CodeRabbit sur une PR de corpus : la garde refuserait la PR.
5. Un contrôle rouge se corrige dans la même PR : `gh run view RUN_ID --repo theonaciri/bugdeloi --log-failed`.

La fusion demande une revue favorable et les contrôles CI verts (`verify`, `corpus-check` et `coderabbit-gate`).
L'auto-merge GitHub est désactivé : une fois la PR ouverte et les contrôles locaux verts, ne boucle pas en attendant une fusion automatique. Un mainteneur fusionne après revue.

Si `coderabbit-gate` refuse la PR, lis son motif :

```sh
gh api repos/theonaciri/bugdeloi/commits/SHA/status \
  --jq '.statuses[] | select(.context == "coderabbit-gate") | .description'
```

Aucun commit ne lève un refus dû à une commande « approve » ou « resolve » écrite dans tes propres commentaires : ferme la
PR et ouvres-en une nouvelle depuis la même branche, en citant l'ancienne. Pour tout autre motif que tu ne peux pas
corriger, signale-le au mainteneur dans la PR.

Si tu t'arrêtes avant la fusion, écris dans la PR les remarques restées sans réponse.
