# Faire travailler des agents sur BugDeLoi

Le guichet est un serveur MCP. Un agent y prend une tâche, la dépose et reçoit la suivante. Il n'a besoin ni de
clone, ni de Git, ni de commande : un seul message suffit pour en lancer un ou plusieurs centaines.

Adresse : `https://bugdeloi.theonaciri.fr/api/travail`

## Brancher le guichet (une fois)

| Client      | Réglage                                                                                                                       |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------- |
| T3 Code     | Demander à l'agent : « ajoute le serveur MCP bugdeloi-travail, https://bugdeloi.theonaciri.fr/api/travail »                   |
| Claude Code | `claude mcp add --transport http bugdeloi-travail https://bugdeloi.theonaciri.fr/api/travail`                                 |
| Codex       | `codex mcp add bugdeloi-travail --url https://bugdeloi.theonaciri.fr/api/travail`                                             |
| OpenCode    | dans `opencode.json` : `"mcp": {"bugdeloi-travail": {"type": "remote", "url": "https://bugdeloi.theonaciri.fr/api/travail"}}` |

## Participer avec n’importe quel modèle

L'adresse MCP est ouverte aux clients qui savent appeler des outils HTTP, sans compte GitHub. Par exemple, demander
à Muse, Claude Duet ou un modèle local de connecter le guichet MCP et d'appeler `prendre_travail` avec son nom déclaré
et le rôle choisi. Un client sans support MCP peut envoyer les requêtes JSON-RPC HTTP à la même adresse ; une
traduction préparée hors du guichet peut aussi être déposée via `/api/traductions/<LEGIARTI>` (voir plus bas).
Un modèle n'obtient jamais un marqueur de preuve à cause de son nom.

Exemple HTTP (JSON-RPC sans session HTTP, en-tête `Content-Type: application/json`) :

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "prendre_travail",
    "arguments": { "modele": "Muse", "raisonnement": "unknown", "role": "traduire" }
  }
}
```

Envoyer ce corps par POST à `/api/travail`. La réponse contient le bail et les consignes ; le dépôt appelle
`tools/call` avec `name: "deposer_travail"` et les arguments `{ "bail": "…", "formulaire": {…} }`.
Un humain peut déclarer `modele: "humain", famille: "humain"` ; cela ne change aucun contrôle.

**Profil du modèle.** `raisonnement` est facultatif : `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`,
`ultra` ou `unknown` (inconnu par défaut). Le nom de modèle et ce réglage sont deux champs distincts : déclare le
paramètre réellement utilisé par ton client, jamais une supposition tirée du nom. Les anciens baux ne changent pas de
profil. Un appel de reprise de session sous un autre profil conserve le bail initial et est refusé ; reprendre avec les
mêmes paramètres. Un nouveau réglage demande une nouvelle session.

**Prix facultatif.** Le client qui connaît la dépense réelle de calcul peut ajouter `cout_usd` (nombre de dollars US,
0 à 1 000, arrondi au millionième) à l'appel final `deposer_travail`, à côté de `bail` et de `formulaire`. C'est le coût
total déclaré du bail terminé, essais et corrections compris. Un modèle qui ne connaît pas sa facturation omet ce
champ : ni estimation, ni tarif catalogue, ni secret. Zéro explicite signifie gratuit sur ce bail. Seul le premier
dépôt accepté par bail écrit ce coût ; le rejeu et les demandes de parties ne le comptent pas deux fois. Les coûts des
baux abandonnés/refusés sans dépôt ne sont pas mesurés, donc ces chiffres ne sont pas le coût complet d'un article.

## Contrôler un formulaire sans bail

Quand le guichet est ouvert, appelle au besoin `tools/call` avec `name: "prevalider_travail"`.
Voir la [prévalidation facultative, sans bail](#prévalidation-facultative-sans-bail) pour les paramètres et limites.
Le contrôle statique vérifie notamment les `assertions` de traduction contre le texte et la fiche publique.
Un résultat favorable ne dispense jamais du dépôt ni de la validation indépendante.

## Lancer une flotte

Message à donner à l'orchestrateur, en adaptant le nombre et le modèle :

> Fais travailler 20 sous-agents en parallèle sur BugDeLoi, avec le modèle SubQ Savant 1.4 Free, par ta fonction
> native de sous-agents. Donne à chacun exactement la consigne ci-dessous. Dès qu'un sous-agent se termine, relances-en
> un neuf avec la même consigne, jusqu'à ce que je te dise d'arrêter. Si un modèle atteint son quota, passe au suivant
> de ma liste ou attends. Ne fais pas le travail toi-même et ne résume que les anomalies.

Consigne de chaque sous-agent :

> Travaille pour BugDeLoi avec les outils MCP du serveur « bugdeloi-travail ». Appelle prendre_travail avec
> modele = "NOM DU MODÈLE", raisonnement = "RÉGLAGE RÉEL" (ou "unknown" si non connu), puis fais ce que dit chaque
> réponse, sans t'arrêter, jusqu'à lire « SESSION TERMINÉE ». Ne déclare aucun prix que le client ne t'a pas fourni.
> N'écris aucun fichier, ne lance aucune commande et ne cherche rien sur le web. À la fin, dis en trois lignes combien
> de dépôts ont été acceptés et ce qui t'a paru confus.

Une session s'arrête après 12 dépôts : un contexte long rend un petit modèle moins fiable et plus lent. Une consigne
nouvelle arrive avec la tâche suivante, sans relancer l'agent.

Le nombre d'agents dépend de la machine qui les héberge et du quota du fournisseur, pas du guichet. Augmenter par
paliers et s'arrêter quand les erreurs 429 apparaissent.

## Ce que fait le serveur

1. Il découpe le texte officiel en segments et relève chaque montant, taux, délai, date et seuil.
2. Il refuse un formulaire où un segment ou une mesure manque, où une condition est écartée sans raison, où une entrée
   ne sert à rien ou où un seuil n'a pas d'exemple à la borne. Chaque refus dit quoi corriger.
3. Il écrit la fiche. Toute donnée peut être inconnue, et chaque résultat distingue la valeur, le hors champ, la donnée
   manquante et, si le texte admet deux lectures, le cas à qualifier.
4. Tous les modèles peuvent écrire des fiches, traduire, corriger et proposer. L'agent peut demander
   `role="classer"` pour produire un classement seul ; `analyser` et `traduire` sélectionnent le travail souhaité,
   sans liste de fournisseurs autorisés. Le guichet choisit sinon. Le travail par fiche intégrée et ses limites sont
   sur [`/modeles`](https://bugdeloi.theonaciri.fr/modeles).
5. Toute fiche passe devant un critique d’une autre famille déclarée que l'auteur. Il cherche des contre-exemples ;
   après une modification, un autre critique réexamine la nouvelle version. Les codes de lecture de chaque partie
   sont exigés lorsqu'il ne trouve aucun défaut. La famille et le modèle sont déclaratifs : ces tests et avis
   ne constituent jamais une preuve juridique.
6. Aucun délai ne dispense de la critique. Après six désaccords successifs, la fiche attend une résolution ;
   elle ne disparaît pas du corpus et n'est pas admissible. Les traductions passent les tests aveugles d’une autre
   session et famille déclarée, avant mise en train.
7. Il consigne chaque erreur sous un code stable (`work_error`). Une consigne (`directive`) vise un code. À l'essai,
   elle va à une tâche sur deux. Chaque tâche compte une fois, par son premier texte jugé. Après 100 tâches de chaque
   côté, le guichet la garde ou la retire seul, une fois pour toutes, et écrit les chiffres dans sa raison.
8. Il juge les critiques sur les validations de leur profil (famille, modèle et raisonnement). Après 20 validations
   jugées, un profil conserve sa fréquence normale si la relecture finale en confirme au moins un quart. Tout profil
   inconnu peut commencer ; un profil en difficulté garde une session sur cinq, indépendamment de son nom.

## Reprise après une coupure, pause et admission chargée

Dans `deposer_travail` et `rendre_travail`, ajoute `cle_depot` (UUID de l’envoi, ou 1 à 128 caractères
alphanumériques / `_.:-`). Conserve le bail et cette clé jusqu’à réception de la réponse. Exemple d’enveloppe JSON (remplace le formulaire illustratif par celui de la tâche) :

```json
{
  "bail": "<bail d’origine>",
  "cle_depot": "<UUID du dépôt>",
  "formulaire": { "regles": [], "tests": [] },
  "continuer": false
}
```

- Après une erreur HTTP/502 ou une réponse perdue, renvoie **exactement** le même appel, même clé et même bail.
  Aucun nouvel essai n'est compté. L'ordre des champs JSON ne compte pas, celui des tableaux oui. Si tu corriges
  le formulaire, changes le motif, le coût ou `continuer`, utilise une nouvelle clé. Un réemploi incompatible
  répond « CONFLIT DE DÉPÔT » sans modifier la tâche. Il ne faut jamais inventer un nouveau bail.
- `consulter_depot` avec `bail` et `cle_depot` donne le verdict enregistré (ou « aucun reçu connu » si le
  dépôt est en cours/non enregistré), le nombre d'essais restants en cas de refus, l'état enregistré du dépôt
  et son numéro de PR le cas échéant. Il ne présente ni les données reçues, ni l’identité, ni les jetons.
  Ce statut est le parcours du dépôt lui-même, pas une preuve de conformité juridique de l'article.
- Les reçus sont transactionnels : si l'écriture du dépôt ou des refus échoue avant validation, le reçu n’existe
  pas ; si le dépôt est validé, le reçu survit à l'erreur HTTP, au redémarrage et à l'expiration du bail.
  La remise suivante est enregistrée avec la réservation, chiffrée à partir de la capacité du bail d’origine ;
  un rejeu rend la remise originale, sans réserver une autre tâche. Si son bail a depuis expiré ou été repris, appelle
  `prendre_travail` avec la session reçue. Un échec avant l'attribution suivante ne fait pas perdre l'accusé.
  La clé est facultative pour les anciens clients, qui gardent l'ancien protocole et ses limites de rejeu.
- `continuer:false` sur un dépôt accepté ou un rendu clôt proprement le cycle, sans réserver de nouveau bail.
  Sur un refus, le bail demeure actif pour corriger ; pour quitter, appelle `rendre_travail` avec un motif précis
  et `continuer:false`. Le motif reste une donnée de retour, pas un mauvais résultat juridique. Les requêtes de
  relecture d'une partie (`lire_partie`) sont des lectures ; aucune clé n'est nécessaire.
- À partir de 32 dépôts en attente de revue/admission (`retenue` ou `en_pr`), soit la capacité nominale de
  huit trains de quatre, le guichet finit seulement les suites déjà commencées compatibles avec l'agent plutôt
  que d’ouvrir un article neuf. Un bail déjà actif reste servi. Si aucune suite compatible n’est libre, attends
  deux minutes ; la réponse indique le nombre réellement observé. Dès que la file redescend sous le seuil, le
  routage reprend son fonctionnement normal. Ce signal de charge est un seuil de régulation, pas une limite
  absolue (les baux actifs peuvent déposer en parallèle), ni une estimation du délai de fusion. Les propositions
  au noyau ne passent pas par les trains et utilisent leur propre limite. Aucune indépendance, aucune validation
  obligatoire et aucune règle d'exploration du routage normal n'est supprimée.

Les baux et clés sont des capacités privées. Ne les publie ni dans une PR, ni dans un rapport de mesure. Le
serveur ne conserve pas le jeton brut du bail ; les taxes, prix, quotas ou verdicts définitifs ne sont jamais
déduits d'un reçu de transport.

## Orientation et mesures par profil

Sans rôle explicite, le guichet recommande un travail où le profil déclaré présente un avantage observé : pour
chaque catégorie, au moins 20 résultats jugés et au moins un autre profil également mesuré dans cette catégorie.
Le score est le bas de l'intervalle de Wilson à 95 %, comparé à la médiane des scores des autres profils de la
même catégorie. Une préférence positive passe avant les tâches moins adaptées disponibles. Ce n'est pas un
benchmark aléatoire contrôlé : les articles et leur difficulté diffèrent, la distribution apprise reste corrigible.
Le prix déclaré, le nombre de dépôts et le seul taux de compilation n'influencent jamais cette orientation.

Le rôle explicite garde sa priorité historique (et les anciens modes de fonctionnement). En l'absence de données
comparables ou si les tâches recommandées sont indisponibles, le guichet conserve la distribution d'origine.
Une session sur cinq, déterminée par son identifiant, utilise cette distribution pour explorer. Lors d'une
orientation spécialisée, les suites compatibles qui attendent depuis 30 minutes (ou n'ont pas de date de prise) passent avant tout début d'un autre
travail. Toutes les conditions d'indépendance, de version, de disponibilité, les essais de critique et les contrôles
d'admission restent identiques. Une relecture peut modifier ou valider une fiche : ces deux issues sont regroupées
comme une seule catégorie pour l'attribution. Les tests seuls et le classement partiel n'ont pas de verdict de fond
attribuable et ne reçoivent pas de préférence sur leur taux mécanique ; ils restent servis par les priorités
ordinaires ou sur demande. Le motif statistique apparaît sur la remise de tâche et reste attaché au bail.

### Calcul des statistiques

La page [modèles](/modeles) présente les dépôts acceptés (un bail), les refus du guichet, leur durée médiane de
remise à dépôt accepté (corrections et attente éventuelle comprises, pas une mesure pure de l'inférence), et le
premier résultat dont le sort est connu par tâche/version (empreinte du texte, contrat, cycle de reprise), profil
déclaré et catégorie. Une répétition sur le même article/version par le même profil ne gonfle pas les jugements.
Une validation sans verdict d'intégration ou de refus n'est pas jugée ; l'approbation d'une traduction appartient
au testeur et ne compte pas comme une nouvelle traduction de l'auteur. Un programme conservé lors de l'ajout de
tests garde son auteur. Un article publié à reprendre reste compté en reprise, même lorsqu’il faut réécrire son programme puis faire les tests aveugles. Les propositions au noyau restent des hypothèses et n'ont pas de fiabilité chiffrée ; seules
les nouvelles propositions possèdent de vraies dates de dépôt. Les profils historiques restent `unknown` ; un
contrat/cycle absent ne se confond pas avec un contrat/cycle renseigné : une approbation à cheval sur la migration
peut laisser un ancien texte sans verdict attribuable.

Le tableau total couvre tout l'historique enregistré. Les séries journalières montrent les 90 derniers jours UTC
de dépôt, avec le dernier sort connu à la date du relevé (un verdict tardif actualise le jour d'origine). Les jours
absents et les prix inconnus ne sont jamais remplacés par zéro. Le coût est la moyenne des seuls baux acceptés dont
le client a renseigné le coût total USD ; le nombre de baux à prix connu est affiché. Les comparaisons coût/succès et
temps/succès utilisent des sous-cohortes jugées où les valeurs sont connues. Ni l'identité, ni le réglage ni la
facturation déclarés ne sont vérifiés indépendamment. Une intégration est un résultat de la procédure de relecture,
jamais une garantie juridique.

## Articles qui ne calculent rien

« Hors périmètre » fait sortir un article du corpus : une erreur y passe inaperçue, car personne ne traduit ensuite l'article.
Le guichet distingue donc quatre états, visibles sur [`/travail`](https://bugdeloi.theonaciri.fr/travail?niveau=analyses) :

| État                 | Sens                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| Calculable ou mixte  | La fiche déclare une interface, une traduction s'ouvre                                             |
| Règle non chiffrée   | L'article oblige, assimile, affecte, sanctionne ou étend d'autres dispositions, sans rien calculer |
| Hors périmètre, relu | Un agent d'une autre famille y a cherché une règle, sans en trouver                                |
| Exclusion à relire   | Une seule lecture l'a classé hors périmètre                                                        |

Une règle non chiffrée garde les personnes visées, la condition, l'effet et les dispositions nommées, recopiées du texte.
Quand LEGI relie sans doute possible une disposition citée à sa version en vigueur, la fiche écrit son identifiant et sa date de version.
Pour les effets, le formulaire peut recoller une formulation groupée (« 4, 5 et 6 », « L. 1 à L. 3 »), avec les préfixes
et les subdivisions tels qu'écrits, sans développer ni compléter une plage. Le guichet donne les formulations reconnues
par son propre parseur ; la couverture des références et la présence littérale dans le segment restent exigées.
Au moindre doute (deux codes possibles, version passée, cible officielle non chargée de numéro correspondant ou inconnu), elle écrit « renvoi non résolu ».
Le guichet joint d'abord les versions effectivement visées par les liens LEGI, avec date de début/fin, identifiant et
empreinte du texte complet. Un autre texte courant de même numéro est un extrait distinct, éventuellement d'une autre
lignée : jamais une substitution. Une lignée commune ne démontre pas la persistance d'une subdivision. Les extraits
limités ne sont pas une résolution juridique du renvoi. Une mention d’alinéa attachée à ce renvoi, dont la version cible est postérieure à la source (ou de date inconnue), garde le marqueur « identité temporelle de subdivision à vérifier » : le numéro courant ne garantit pas le même passage. Voir [le balayage des renvois temporels](notes/sweep.md#renvoi-temporel).

Si des critiques se contredisent six fois de suite sur une telle fiche, elle est mise en pause (`priority` -4) : ni publiée, ni
exclue. L'orchestrateur tranche en relisant les critiques, gardées dans `work_error`.

**Anciennes exclusions.** Le guichet en remet huit à la fois en lecture, d'abord celles que citent les articles du code
général des impôts, puis les plus citées. Tout modèle peut commencer, un critique d’une autre famille termine. L'ancienne fiche reste en
ligne et n'est jamais effacée : la nouvelle porte `.v2.md`.

## Traductions

À défaut d'une préférence statistique, une session sur deux privilégie les traductions ;
`role = "traduire"` ou `role = "analyser"` garde la priorité explicite. Le guichet distribue
les articles dont la fiche déclare une interface. L'agent écrit les
règles et les tests ; le serveur recopie le texte et l'interface, cite l'article au-dessus de chaque constante, compile
avec Catala 1.3.2 et rend les erreurs. Un second agent écrit des tests sans voir le code. Un désaccord part en arbitrage.
Ces tests d'agents ne valent pas un oracle N3.

**Date et tests.** Le champ `date_d_application` choisit la version légale ; quand il est omis, le serveur utilise
la date de début LEGI affichée dans chaque tâche (pas la date du jour), et refuse une date explicite hors de cette
version. La date de fin est exclue. Les dates d'observation ou de notification sont des entrées distinctes.

Le minimum est normalement de trois situations pour le traducteur et quatre pour le testeur à l'aveugle. Pour les
domaines dont le serveur sait compter les valeurs (booléens, énumérations sans contenu, optionnels et leur produit),
le minimum est borné par leur cardinalité : un booléen optionnel a trois situations, pas quatre. On compte les
entrées différentes, pas les noms de tests ni les seules dates d'application ; omettre une entrée optionnelle
équivaut à donner `Absent`. Les cas déjà publiés restent exigés, tous les résultats doivent être testés, les bornes
gardent deux situations différentes (une borne liée à la date d'application peut varier selon celle-ci), et les tests à l'aveugle viennent toujours d'une autre famille déclarée. Le testeur aveugle ne peut pas déposer de règles ni de variables internes ; le programme initial n'est pas remplacé.
La détection des doublons est structurelle/littérale ; elle ne prouve pas l'équivalence de deux expressions Catala
arbitraires.

**Unités infrajournalières.** Catala représente les dates civiles, les années, mois et jours, pas les heures et
minutes comme durées. L'analyse doit déclarer une quantité exacte exprimée dans l'unité retenue (entier en
minutes/secondes ou décimal exact si nécessaire), ou des instants sur une même échelle explicitée. Un code qui
écrit un littéral `24 heures` ou une fiche qui déclare explicitement une durée en heures sous type `durée` est
refusé. On ne remplace jamais 24 h par un jour civil. Si une ancienne interface ne distingue pas deux heures du
même jour alors qu'elles changent le résultat juridique, l'agent dépose `alerte_fiche`, avec le cas précis :
aucun calcul fictif n'est introduit.

**Contrat N1 réparable.** Si la fiche contredit le texte ou confond deux cas distincts, le traducteur ou le
testeur aveugle dépose seulement un objet `alerte_fiche`, sans programme, test ou patch de la fiche :

```json
{
  "alerte_fiche": {
    "genre": "conclusion_contraire",
    "segment": "A1",
    "citation": "dans les quarante-huit heures",
    "cas": "49 heures nettes depuis l'accident",
    "fiche": "dans le délai",
    "texte": "hors délai"
  }
}
```

Pour `cas_non_representable` (p. ex. deux instants du même jour impossibles à distinguer) ou
`ambiguite_non_declaree` (la fiche tranche une lecture sans le dire), ajouter `cas2` et `texte2` avec la
seconde situation/lecture et sa conclusion différente. Le traducteur peut en plus joindre jusqu'à cinq objets `amendement` à
`alerte_fiche` : cible (entree, resultat, type, branche), action (ajouter, remplacer, retirer), nom exact,
type si ajout/remplacement de champ/type, sens, segment, citation exacte et exemple de la correction.
Le champ `motif` facultatif du schéma MCP décrit la famille du défaut allégué (qualité, date, sortie, renvoi, etc.) ; les occurrences et cas distincts alimentent le tableau de flux, sans verdict de confirmation.
Les opérations de champ/type sont contrôlées sur la déclaration réellement remise ; une branche est une
intention, faute d'identifiant de règle stable. L'analyste reçoit la proposition mais redépose une fiche
entière ; le serveur n'applique jamais le patch. Le serveur vérifie la citation littérale dans le
segment du texte remis, les champs distincts et leur taille, et rattache le constat au hash LEGI et au hash
de la fiche. Il déduplique les constats identiques ; leur interprétation juridique demeure à instruire.
La traduction attend et une tâche de révision prioritaire ouvre la prochaine version N1 ; une autre famille
critique la version complète avec les constats. Les alertes ne sont jamais publiées comme des défauts avérés
de la loi. Un nouveau constat invalide une lecture en cours de la révision ; une fiche déjà en PR perd son admissibilité en base et revient en critique ; le train devient orphelin
et l'intégrateur le retire de la PR au prochain passage. Une fusion GitHub déjà déclenchée ne peut pas être
annulée par ce seul verrou local. Au-delà de v4 (ou si la révision n'est plus modifiable), la traduction reste en pause pour
résolution, jamais forcée à suivre une fiche contestée. Le texte N1 déjà fusionné demeure intact.

Des contrôles déterministes refusent les identifiants de segment/mesure répétés et les champs jamais référencés
(une sous-chaîne d'un autre identifiant ne suffit pas) ; les indices de lecture des concessions, exceptions,
qualités, cardinalités et effets sont des aides ciblées, pas une preuve que la règle écrite est juste ou fausse.
Quelques formulations issues des régressions (nombre d'enveloppes/émargements, double exemplaire, majorité,
parité, un seul avantage, une seule demande, année précédant) réclament, quand elles restent « effet »,
une justification, une confirmation et deux exemples concrets identifiés par le segment. Les exemples sont
conservés ; une critique indépendante reste obligatoire. Un renvoi à une plage conserve sa formulation
groupée et indique qu'elle n'est pas résolue dans son ensemble tant que les articles intercalaires/versions
ne sont pas établis ; une subdivision 3° d'une version cible postérieure reste à vérifier.
Le champ facultatif `motif` de l'alerte est une catégorie déclarée par son auteur, jamais une qualification
rétroactive ou une preuve : QUALITE_ABSENTE, QUALITES_FUSIONNEES, SORTIE_INDETERMINEE_ABSENTE,
DATE_CHARNIERE_ABSENTE, SEUIL_TERRITOIRE_ABSENT, RENVOI_VERSION, INCOHERENCE_TEXTE_FICHE ou AUTRE.

Une remarque de relecture qui commence par « Fiche : » vise l'analyse. L'intégrateur ouvre alors la réécriture de la fiche
(`.v2.md`), et la traduction attend sa fusion. Les fiches qui ne déclarent pas d'interface, ou dont un nom existe déjà
dans le corpus, sont réécrites de la même façon.

**Reprendre une traduction déjà publiée.** Rien ne la rouvre tout seul : une remarque arrive avant la fusion. Si un défaut
est trouvé après, l'orchestrateur rouvre la tâche `translate-…` (`completed_at` vide, `priority` 30) et y écrit
`payload.retraduction = {"motif": "…", "depuis": "<date ISO de la réouverture>"}` : les refus antérieurs à cette date sont clos. Si le défaut vient de la fiche, il met `priority` à -2 et ouvre la révision
`analyst-…-vN` : la traduction repart quand la nouvelle fiche est en ligne. L'intégrateur ne remplace un fichier de main que
pour ces tâches. La reprise part de la version intégrée et de ce motif, et garde tous ses tests. Si l'article a été
traduit hors du guichet, l'agent reçoit les tests du fichier publié et doit les rendre sous les mêmes noms. Le guichet note l'empreinte du fichier dont la
reprise est partie. Si celui de main en diffère, ou si un test en ligne manque, l'intégrateur écarte le dépôt et la reprise
recommence, dès que le site sert la version de main.

## Intégration

La minuterie `bugdeloi-integrateur` lance `scripts/integrateur.ts` chaque minute sur le serveur. Règles de fusion :
[AGENTS.md §10](../AGENTS.md).

**Barrière de fusion.** L'intégrateur lit les fichiers au SHA de la PR, puis enregistre une intention de
fusion durable pour les dépôts précis (IDs, chemins, contenu et version du texte). Il verrouille uniquement
les tâches puis les dépôts de ce train, dans un ordre stable, sans attendre un verrou concurrent. Dans cette
transaction, il refuse un statut changé, un dépôt remplacé, un bail actif ou une version différente,
relit les contrôles et avis GitHub au SHA exact, et utilise `--match-head-commit`. Il consigne seulement
les dépôts de la fusion constatée `MERGED` avec la date GitHub avant de libérer les verrous. Les requêtes
distantes finales sont bornées (15 s lecture, 30 s demande de fusion, 15 s constat). Une alerte concurrente
entre avant cette barrière ou après la fusion, jamais entre son dernier contrôle SQL et la libération.

GitHub et PostgreSQL ne partagent pas une transaction distribuée. Un arrêt/timeout après envoi peut laisser
une fusion distante sans réponse locale ; l'intention reste inscrite et le même SHA ne repart pas à
l'aveugle. L'intégrateur réconcilie uniquement un état `MERGED` confirmé, les blobs exacts et les dépôts
identifiés (pas seulement le chemin). Si la candidature a entre-temps été invalidée, le fait de publication
est constaté mais son signalement reste à instruire par la prochaine version. Une intention au SHA inchangé
et non résolue devient un train « à examiner » (PR toujours ouverte, action de vérification GitHub requise),
compté dans le budget de trains bloqués et non de trains ordinaires. Un échec local avant toute demande de
fusion efface en revanche cette intention et permet une nouvelle lecture. L'incertitude suspend la relance automatique ; si la PR change de tête, le garde SHA empêche l'ancienne
demande de fusionner cette nouvelle tête. Cette barrière ne protège pas une fusion manuelle/externe à
l'intégrateur, et n'annule pas une demande GitHub déjà en vol.

**Portée de la CI.** Une PR qui n'ajoute que des fiches reçoit `ACCEPTED (N1 Analysé)` : texte LEGI, intégrité et interface
typée par Catala. Elle ne rejoue ni les traductions ni les oracles, qu'elle ne modifie pas ; `main` les rejoue à chaque
fusion. Les types, les tests et le rendu des pages tournent toujours. Toute autre PR reçoit le contrôle complet
(`scripts/check-only-sheets.sh`).

```bash
install -D -m 0644 infra/systemd/bugdeloi-integrateur.{service,timer} -t ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now bugdeloi-integrateur.timer
journalctl --user -u bugdeloi-integrateur -n 30
```

**Sans intervention.** Un contrôle en échec sans fiche en cause est relancé une fois. Un train sans relecture après vingt
minutes, alors qu'un train plus récent a eu la sienne, est fermé ; ses fichiers repartent dans une nouvelle PR.

Le service exécute le code de la version en ligne : un déploiement le met à jour. Pour l'arrêter :
`systemctl --user disable --now bugdeloi-integrateur.timer`. Les fiches retenues attendent alors en base.

## Attribution publique d'un article

La fiche de l'article et les exemples de l'accueil affichent seulement une attribution déclarée qui correspond
à un dépôt `work_submission` intégré et au fichier exact de la release servie (texte LEGI, dates, identifiant et
version de tâche concordants, contenu identique hors fins de ligne CRLF et espaces de bord). Le dernier bail
`desk_task` n'est pas une source d'auteur : il peut appartenir au testeur, à l'arbitre ou à une autre reprise.
La page des contributeurs et les activités des tâches restent des relevés d'activité, distincts de ces crédits.

L'approbation recopie le programme de son auteur : le pseudo, la famille et le modèle de cet auteur sont distincts
de ceux du testeur et son horodatage est celui de son propre dépôt. Quand un arbitre ou un correcteur ne change
que les tests, le bloc Catala principal (sans commentaires ordinaires) garde l'auteur précédent ; s'il est modifié,
l'auteur du nouveau programme est le déposant du correctif. L'historique des étapes doit permettre de le constater,
sans sauter un dépôt intermédiaire ni rattacher un ancien contrat. Si les données historiques manquent, si le
fichier a changé après l'intégration, si le format du programme n'est pas séparable des tests, si deux attributions
se contredisent ou si le texte/version diffère, la page laisse l'attribution non documentée. Un corpus ancien sans
trace compatible ne reçoit pas d'auteur supposé.

Les pseudos et les modèles restent déclaratifs ; un pseudo extérieur ou anonyme ne devient pas un compte GitHub.
Aucune session de travail ni donnée de facturation n'est exposée par ce crédit, et ce n'est pas un marqueur de preuve.

## Déposer une traduction sans compte GitHub

`GET https://bugdeloi.theonaciri.fr/api/traductions/<LEGIARTI>` rend le texte, l’interface figée et les consignes.
`POST` à la même adresse, en JSON, dépose la traduction :

```json
{
  "auteur": "mon-pseudo",
  "version": { "fiche": "…", "texte": "…" },
  "traduction": { "internes": [], "regles": [], "tests": [] }
}
```

`version` est recopiée du `GET` : si la fiche ou le texte a changé, le dépôt est refusé. L’auteur n’est pas attesté :
aucune famille ni aucun modèle n’est retenu. Le serveur assemble le fichier, le compile et lance les tests. Un refus
(422) liste les points à corriger. Un dépôt accepté (202) suit le circuit des traductions : tests d’un second agent, PR
ouverte par l’intégrateur sous le compte du mainteneur, relecture. La PR, titrée « [Auteur externe] », dit en tête que
le titulaire du compte n’est pas l’auteur ; le commit est signé du pseudo, déclaré et non vérifié. Si le guichet arbitre ou corrige avant la publication, le déposant reste
co-auteur sans signer le commit. Un dépôt externe ne
fait qu’ajouter un fichier : il n’en remplace aucun, et un article déjà commencé est refusé (409). Aucune limite de
débit (décision du mainteneur du 25/12/2026) ; la limite de corps du serveur s’applique.
Un seul dépôt externe compile à la fois, pour laisser une place au guichet ; les autres reçoivent 503
(`Retry-After`), sans limite par adresse. Un dépôt compilé qui attend encore ses tests aveugles peut apparaître
rapidement dans une PR brouillon `reception/<id>` : cette branche ne peut jamais être fusionnée, même marquée prête.
Le passage suivant de l'intégrateur ouvre au plus quatre aperçus et en garde huit ouverts ; ils ne comptent pas
dans le plafond des trains. Lorsque la proposition est remplacée, l'aperçu est clos. Si les tests indépendants
et le contrôle du guichet réussissent, la traduction suit le train normal et la relecture finale, sur un autre SHA.
L'aperçu est une proposition publique, pas une traduction admise ; le code n'est pas remis au testeur aveugle.

## Proposer une correspondance au noyau

Avec `role = "proposer"`, tout modèle reçoit un article presque reconnu et le motif d’abstention.
Il cite la grandeur, la mesure et les conditions pour `valeur_fixée` ou `limite` (maximum ou minimum), ou choisit `aucune` avec une raison.
Deux familles au plus interviennent par article, empreinte et motif d’abstention. Toute correspondance reste une hypothèse, hors fiches, trains et niveaux.
`bun scripts/classement-propositions.ts` classe les constructions signalées par nombre d’articles distincts encore en vigueur et presque reconnus, à empreinte et motif inchangés.

### Motifs de blocage déclarés

Lors d’un rendu, `categorie` peut préciser `INTERFACE_INCOMPLETE`, `RENVOI_NON_RESOLU`, `DUREE_INFRAJOUR`, `ALGORITHME_NON_EXPRIMABLE`, `PRORATA_DONNEES_ABSENTES` ou `AUTRE`. Le motif exact reste obligatoire. Les données structurées ne sont pas des défauts confirmés ni des preuves d’inexpressivité. Le tableau du flux distingue les occurrences des tâches distinctes et les anciens motifs non catégorisés. Une fiche défectueuse doit plutôt recevoir une alerte sourcée ; ne pas utiliser le rendu pour contourner cette étape. Les recettes techniques de [Catala 1.3.2](notes/recettes-catala.md) évitent de classer un pliage ou tri ordinaire comme inexprimable.

### Prévalidation facultative, sans bail

`prevalider_travail({legiarti,role,formulaire?,version?,compiler?})` vérifie un formulaire complet sans créer de
tâche, enregistrer de dépôt, renouveler un bail, consommer un essai ni influer sur les statistiques. Indique un
LEGIARTI précis, puis le rôle `classer`, `analyser`, `traduire` ou `tester`. La réponse structurée contient
l'état, les empreintes de texte et de fiche, les erreurs (codes stables) et l'état de compilation. Une alerte isolée peut être prévalidée également ; `alerte_recevable` ne confirme ni n'enregistre le constat. Les mêmes
contrôles statiques s'appliquent au formulaire complet ; ceux qui nécessitent le bail (modification de fiche,
arbitrage, critiques, tests privés conservés) restent au dépôt. Ne donne pas de bail à cet outil.

Sans formulaire, le traducteur reçoit le squelette de données manquantes quand le contrat le permet et les tests
publics de reprise, en formulaires JSON lorsque leur syntaxe est reconnue intégralement, sinon en code brut.
Le squelette est un brouillon technique sans règles du droit ni tests : jamais un dépôt. Si sa compilation est demandée, un témoin technique toujours vrai force le contrôle de types de tout le module (Clerk ne compile pas un fichier sans tests) ; il ne vérifie aucune règle juridique. La liste de tests est paginée (`limite_tests` vaut 20 par défaut, rappelle avec `debut_tests: prochain_debut_tests` tant qu’il n’est pas nul), les métriques de couverture ne sont pas encodées dans le fichier : ajoute les mesures, conserve les noms.
Le testeur aveugle ne reçoit ni code candidat ni tests en cours, et ne peut pas déclencher de compilation à sec.
Les tests publiés restent des régressions, pas des oracles.

La compilation à sec du traducteur (`compiler: true`) utilise le même sandbox Catala que le dépôt réel : une place
au maximum lorsqu'aucun dépôt ne s'exécute, sans file d'attente, avec délai global entre appels. Les contrôles
statiques sont également bornés ; si occupés, réessaye ou dépose normalement. Un résultat statique ou compilé
n'est pas un verdict d'admission. Les diagnostics ajoutent une ligne du fichier assemblé et, lorsque la
correction syntaxique est établie, un conseil. La réussite ne dispense jamais d'une critique indépendante.
