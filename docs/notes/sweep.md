# Notes — balayage mécanique (`packages/sweep`, C0.2)

Apprentissages du chantier « première lumière sans LLM » (25/11/2026). Court et factuel. Rapport chiffré :
[`replications/c0.2/REPORT.md`](../../replications/c0.2/REPORT.md).

## Utiliser

```sh
bun packages/sweep/src/cli.ts run [--codes CGI,CSS,CCH] [--detectors a,b] [--dry-run] [--json]
bun packages/sweep/src/cli.ts replay F-2026-0001        # code 0 si identique, date_avancee ou version_detecteur_evoluee
bun packages/sweep/src/cli.ts list --type REF_MORTE --subtype abrogé --limit 20
bun replications/c0.2/run.ts [--report-only]            # balayage + candidates.json + results.json + REPORT.md
bun replications/c0.2/triage-input.ts out.json          # retire l'échantillon de triage (graine 20261125)
```

Un lancement écrit : une ligne `sweep_run`, des `finding` au statut `candidate` (dédoublonnés par
`finding_fingerprint`), un événement `sweep.finished`. **Aucun** événement `finding.*`, et la charge utile de
`sweep.finished` ne contient aucun nombre de candidats (le journal public l'affiche tel quel). Un second lancement
sur la même base et avec les mêmes versions ne crée aucun finding et ajoute un `sweep_run` et un événement.

Lors d'une montée de version, un finding encore produit conserve son identifiant, son empreinte et son
certificat d'origine. Pour les statuts `candidate` et `reproduced`, seule la version dans la colonne `detector`
est actualisée. Si son empreinte disparaît du nouveau balayage, il passe à `withdrawn` avec
`certificate.withdrawal = { reason: 'detector_fix', by, at, note }`. L'ancien certificat et l'empreinte restent
en base. La réconciliation couvre les sources identifiées dans les codes balayés. La disparition d'un finding
`qualified` ou `published` annule les écritures du balayage ; celle d’un finding `rejected` ne change rien. Le détail est consigné dans
`sweep_run.error` et remonté par la commande de rapport. Le rejeu applique le détecteur courant à la version citante et indique si sa version diffère
de celle épinglée dans le certificat.

À version égale, seul le texte projeté a pu changer (mise à jour LEGI). Un finding `candidate` ou
`reproduced` que le balayage ne produit plus sur une source couverte passe à `withdrawn` avec
`certificate.withdrawal = { reason: 'source_change', by, at, note }` ; la note date la projection. Un finding
`qualified` ou `published` reste tel quel et ne bloque pas le balayage : aucune correction du détecteur n'est
en cause. La synchronisation nocturne relance ainsi chaque nuit les détecteurs de texte
([nightly-worker.md](nightly-worker.md)).

Un finding retiré par une machine (`source_change` ou `detector_fix`) que le balayage produit de nouveau
est une nouvelle détection. Elle reçoit un nouvel identifiant et un certificat du balayage courant, et
l'empreinte, unique, lui passe. L'ancien finding reste `withdrawn` avec son certificat, son retrait et une
éventuelle reproduction indépendante. Les deux sont reliés par `supersedes` (nouveau) et `superseded_by`
(ancien). Un verdict ou une reproduction préparés pour l'ancien identifiant ne visent donc jamais la nouvelle
preuve. Un retrait dû à la reproduction indépendante, ou écrit par une version plus récente du détecteur,
n'ouvre pas de nouvelle détection.

Les retraits et nouvelles détections reposent sur la projection lue au chargement du contexte. Dans sa transaction, le
balayage verrouille en partage les lignes `legi_state` des codes chargés et échoue si une ingestion les a
réécrites entre-temps (« Projection LEGI modifiée pendant le balayage ») : rien n'est écrit, et il suffit de
le relancer. La comparaison porte sur la version de ligne (`xmin`), car une reprojection peut changer le
classement en annexe sans changer la date ni le lot.

**Limite connue (09/12/2026).** Le contrôle de projection couvre le texte LEGI, pas le corpus Catala.
Le comparateur nocturne lance `catala-defauts` sur la révision saine après avoir libéré le verrou de
déploiement. Si une promotion change cette révision pendant son passage, la réconciliation peut retirer des
constats d'après des traductions qui ne sont plus celles de la révision courante. Un passage ultérieur réussi qui produit de nouveau leur empreinte les recrée comme nouvelles détections. Lier les retraits de `catala-defauts` à la révision balayée reste à faire.

**Retour arrière d'un détecteur.** La réconciliation ne retire que les findings écrits par une version
antérieure ou égale du détecteur. Revenir à l'ancien code ne retire donc rien : les findings écrits par la version
fautive restent actifs. On ne revient jamais en arrière. On publie une version corrigée de numéro supérieur
(au moins un correctif `x.y.z+1`), puis on relance `run` sur les codes concernés. Les empreintes absentes du
nouveau balayage passent à `withdrawn` avec le motif `detector_fix`. Cette procédure revient à la personne
qui a déployé le détecteur. Le retour arrière n'est terminé qu'après les deux contrôles suivants.

1. **Articles laissés de côté.** Un article listé dans `incomplete` n'est pas réconcilié : ses findings
   restent actifs. Pour `catala-defauts`, une falaise non rattachée (définitions homonymes) produit ce cas.
   On la repère dans la sortie `run --json` (ou dans `sweep_run.stats.detectors`), sous
   `notes.erreurs_sans_article`, avec `kind: 'falaise'` et le fichier. Ces notes servent d'indice : chaque
   liste est tronquée à 200 éléments, toutes sortes confondues (`total` donne le nombre réel). Le contrôle final ci-dessous, lui, est
   exhaustif. Après avoir levé l'homonymie dans la
   traduction, on relance `run --codes <code> --detectors catala-defauts` : à version égale, les findings
   `candidate` et `reproduced` qui ne sont plus produits sur une source couverte passent à `withdrawn`
   (`source_change`). Pour finir, on contrôle tous les findings actifs du
   détecteur. Il faut les quatre statuts actifs (`candidate`, `reproduced`, `qualified`, `published`), aucun
   filtre de type (l'exclusion d'un article touche aussi ses `CONFLIT` et `VIDE`) et aucune limite de
   50 lignes : `list --status <statut> --limit 100000 --json`, en ne gardant que les lignes dont
   `detector` commence par `catala-defauts@`.
   Le numéro dans `detector` ne suffit pas : un finding écrit par la nouvelle version peut ne plus être
   reproduit après un changement de la source. On rejoue donc chaque finding actif (`replay <id>`) :
   - `identique` (code de sortie 0) : le finding est reproduit ;
   - `date_avancee` (code de sortie 0, libellé « même constat, date de projection avancée ») : même détecteur,
     même signal, empreinte stockée cohérente, seule `projection_date` avance (et `expired_days` / `broken_days`
     cohérents avec une borne déjà atteinte à la projection stockée : `<` pour `expired_since`, `<=` pour `broken_since`) ;
   - `version_detecteur_evoluee` (code de sortie 0, libellé « même constat, version du détecteur évoluée ») :
     migration de version explicitement déclarée (`caduc@1.0.0 → 1.1.0` avec ajout exclusif de `expired_since`/`expired_days`
     vérifiés et borne strictement antérieure à la projection stockée, `renvoi-subdivision@1.0.6/1.0.7 → 1.0.9`),
     mêmes cible, texte, signal et conclusion ;
   - `certificat_incoherent` (code de sortie 1) : l'empreinte stockée ne correspond pas au contenu enregistré ;
   - `différente` (code de sortie 1) : l'empreinte est toujours produite, seule la preuve a changé (champ `differences`). Le
     balayage conserve ce finding et ne réécrit pas un certificat connu : la preuve et le signal restent ceux
     du premier constat (pour une falaise, l'empreinte ne contient ni le saut ni le signal). Le rejeu affiche,
     pour chaque chemin modifié, la valeur stockée et la valeur recalculée (`changes`), ainsi que l'indice
     recalculé (`recomputedSignal`) et, avec `--json`, la preuve recalculée complète (`recomputedProof`, sans
     limite de chemins) ; on les consigne dans le compte rendu du retour arrière. Une preuve différente ne
     justifie ni retrait ni rejet ;
   - `introuvable` : l'empreinte n'est plus produite par une exécution qui a couvert la source.
     `catala-defauts` déclare les sources exécutées en entier et chacun de leurs champs exécutés (`covered`,
     `LEGIARTI#champ`). Le champ consigné dans le certificat doit y figurer. Une source qu'aucune traduction
     n'exécute plus (traduction supprimée, en-tête illisible), un champ qui ne s'exécute plus alors qu'un autre
     champ de l'article tourne (devenu `#[test]`, renommé), un champ dont aucun calcul n'a abouti (toutes les
     entrées écartées par la garde ou en erreur), un échec, un échec inattendu de la sonde de
     falaise (`sonde_echecs`), ou une traduction sans champ hors `#[test]` ne sont donc jamais réconciliés :
     leurs findings restent actifs et le rejeu est `non_concluant`.
     Pour `candidate` et `reproduced`, on publie une nouvelle version supérieure et on relance `run`, qui
     retire le finding ; pour `qualified` et `published`, on passe à l'étape 2 ;
   - `non_concluant` : le rejeu n'a pas pu conclure (source incomplète, outil absent). Ce n'est pas la preuve
     d'une erreur. On corrige d'abord la cause, puis on rejoue ; aucun verdict n'est rendu avant un rejeu
     concluant.

   Tant qu'un finding reste `introuvable` ou `non_concluant`, le retour arrière n'est pas terminé.
2. **Findings protégés.** Un finding `qualified` ou `published` que la version corrigée ne reproduit plus
   bloque le balayage. L'erreur `Balayage bloqué` en donne la liste dans `sweep_run.error`, et rien n'est
   écrit. Le mainteneur le rejette par un verdict (`erreur_nôtre`, voir §4.4 d'AGENTS.md), puis relance le
   balayage. Un finding `rejected` est déjà au cimetière : sa disparition ne bloque rien et il reste tel
   quel.

## Structure du paquet

- `context.ts` : charge la base une fois (`loadContext`, ≈ 3 s, ≈ 500 Mio) ; `buildContext` est pure (tests sans base).
  Contrôle à chaque chargement que `isInForce` (JS) et `articleInForce()` (SQL) retiennent les mêmes versions.
- `detectors/*.ts` : un détecteur = un fichier, `scan(ctx, {only, codes}) → {candidates, stats, notes}` ; version dans
  `VERSION` (le certificat garde `nom@version` ; l'empreinte n'en dépend pas).
- `catala/` : harnais Python et conversion de ses résultats pour `catala-defauts` (voir plus haut).
- `run.ts` : exécution, insertion, numérotation `F-AAAA-NNNN` sous verrou consultatif (ordre déterministe : type,
  sous-type, version source, empreinte). `replay.ts` : relance le détecteur sur la seule version citante.
- `citations.ts` : extraction des numéros d'articles écrits dans le texte (pure, la plus testée).
- La lecture des citations distingue les guillemets français littéraux et encodés en HTML de
  la ponctuation du texte qui les entoure. Elle sert aussi à `numerotation@1.1.1` pour exclure
  les subdivisions citées. La normalisation canonique des empreintes LEGI reste identique.

## Périodes échues et montants en francs (`caduc`)

```sh
bun packages/sweep/src/cli.ts run --detectors caduc --dry-run --json
```

Le balayage par défaut compare les bornes écrites dans les articles en vigueur à la date de
projection de leur code. Pour une année sans jour ni mois, la borne est le 31 décembre. Un
candidat `periode_echue` regroupe toutes les bornes échues et cite la plus récente. Le certificat
indique l’alinéa et l’extrait de chaque occurrence.

- **Indice fort** si le texte ne présente ni année au moins égale à l’année de projection, ni
  formulation de début au moins aussi récente que la dernière borne hors « avant le ».
- **Indice moyen** si l’un de ces indices de continuité apparaît ou si les bornes hors « avant le »
  datent uniquement une rédaction ou des situations transitoires reconnues, par exemple un emprunt.
- **Indice faible** si toutes les bornes relevées sont introduites par « avant le ».
- **Montants en francs.** Un candidat `montant_en_francs` regroupe les mentions monétaires. L’indice
  est moyen, ou faible si le texte mentionne aussi des euros. Les emplois adjectivaux reconnus et
  les renvois comme « article 223 F » sont exclus.

Une borne échue peut encore régir des situations en cours, notamment des droits ouverts ou des
contentieux. Les statistiques distinguent les articles par sous-type et par indice. Un article
porteur des deux sous-types peut être compté sous deux indices.

<a name="renvoi-temporel"></a>

## Renvois ordinaux déplacés entre versions (`renvoi-temporel@1.0.0`)

```sh
bun packages/sweep/src/cli.ts run --detectors renvoi-temporel --dry-run --json
bun test packages/sweep/src/detectors/renvoi-temporel.test.ts
```

Un rang n'est pas un identifiant de passage. Le détecteur à la demande `renvoi-temporel`
(séparé de `renvoi-subdivision`, exécuté aussi au balayage nocturne) cherche des alinéas absolus :
préfixes « au septième alinéa de l'article … », listes « aux 2e et 7e alinéas … » et
incises postfixées « articles R. … (2e, 7e alinéa), R. … (1er alinéa) ». Pour chaque cible :

1. Résolution en code et numéro uniques, à la date de début de la version **citante**, puis à
   la date de projection du code. Les versions de la lignée cible doivent rester contiguës et
   porter le même numéro ; le texte source ne doit pas avoir été remanié.
2. Le passage situé au rang cité à la première date est identifié par ses mots exacts
   (normalisation LEGI, empreinte SHA-256), **pas** par son numéro ni une similarité LLM.
   Ce contenu doit exister une fois et une seule dans chacune des versions intermédiaires.
3. À la projection, le même passage unique doit se retrouver à un **autre rang**, et le rang
   littéral doit encore exister mais porter un autre texte. Le candidat
   `NUMEROTATION/subdivision_deplacee` conserve le texte et le rang de ces deux passages,
   les identifiants, dates, empreintes du texte et du HTML de toute la chaîne, les liens
   de provenance LEGI disponibles et la référence historique de la source. Le certificat
   suit le protocole de rejeu standard du sweep.

Le constat est un indice moyen de possible renvoi devenu inadéquat, **pas une correction
juridique** : un renvoi peut volontairement être dynamique ; la date LEGI n'est pas une
preuve autonome de l'intention de l'auteur, et les actes modificatifs et règles transitoires
externes restent à examiner. Aucun article ou chemin n'est réécrit. Le système s'abstient
(incomplet, pas une absence d'anomalie) si une version intermédiaire/empreinte manque, si
un niveau est ambigu, si la source a changé, si les textes datés se chevauchent ou laissent
un trou, si un ancien paragraphe disparaît ou se répète, si un numéro est réutilisé dans
une autre lignée ou si un indice historique/transitoire est rencontré. Les tableaux, listes,
coupures incertaines, plages, alinéas relatifs et sous-portées ne sont pas résolus par ce
premier détecteur. Une modification au même rang sans correspondance unique n'est pas
qualifiée de déplacement. Seuls les segments `p` ou les anciens doubles sauts LEGI `br`
dont la lecture est non ambiguë sont retenus ; ce n'est pas une grammaire complète du droit.

**Coût et fraîcheur.** Un premier passage ne lit que les textes citants en vigueur et les
métadonnées de versions déjà dans le contexte. Les seules anciennes versions à charger
sont celles des lignées qui intéressent ces renvois (une déduplication globale par
LEGIARTI, lots de 400). Elles sont lues dans une transaction REPEATABLE READ, après vérification
de tous les états `legi_state` (y compris `xmin`) et des métadonnées de chaque version lue par
rapport à l'instantané de départ ; une ingestion concurrente fait échouer le détecteur plutôt
que de mélanger deux lots. La segmentation est mémorisée par version pendant le scan.
Aucun appel LLM, aucun accès aux anciennes versions étrangères aux références analysées.
Le temps du balayage historique sur toute la base de production reste à mesurer.

**Cas réel reproductible.** CSS R742-21-4 ([version LEGI du 01/07/1988](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006752540))
cite les 2e, 3e, 4e, 5e et 7e alinéas de R742-6. Dans la lignée de ce dernier (1985,
2011, 2017 puis 2019), le passage au rang 7 relatif au paiement préalable des cotisations
reste textuellement identique et devient le rang 8, lorsque le décret n°2018-1255,
[article 1, 16°](https://www.legifrance.gouv.fr/eli/decret/2018/12/27/2018-1255/jo/article_1),
insère après le sixième alinéa un passage relatif aux apprentis en mobilité dans l'UE
(entrée en vigueur 01/01/2019). Le test épingle les quatre versions LEGI réelles et le
texte citant ; les autres articles cités ne sont pas inclus dans ce contexte de test.
Le guichet ne déclare plus résolue une mention d'alinéa dont la cible n'a pas de date
de version ou a une date postérieure à la rédaction source : il affiche
« renvoi non résolu (identité temporelle de subdivision à vérifier) » sans présumer le
résultat de ce balayage. La preuve juridique de la portée de ces passages reste distincte.

<a name="renvois-vers-des-subdivisions"></a>

## Renvois vers des subdivisions (`renvoi-subdivision@1.0.9`)

```sh
bun packages/sweep/src/cli.ts run --detectors renvoi-subdivision --dry-run --json
```

Le détecteur part des renvois explicites à un article unique et des renvois internes. Il lit aussi
les chaînes internes implicites comme « au b du 1 du I » dans un alinéa sans autre article cité.
Chaque cible est résolue par code et numéro dans une version unique en vigueur à la date du balayage.
Les renvois à une autre norme identifiée et les citations enchâssées sont hors périmètre. La
lecture reprend après la fermeture d’une citation, même ouverte dans un alinéa précédent. Une
désignation de norme se transmet depuis la citation immédiatement coordonnée si celle-ci la porte.
Le détecteur lit aussi le code nommé après une incise de rédaction antérieure, y compris si
l’incise contient « art. » suivi d’un numéro ou se termine directement avant un sigle de code. Un
chiffre romain (« du II de la loi ») n’est pas pris pour un sigle : la lecture de l’incise continue.
Le point des autres abréviations peut encore interrompre cette lecture et laisser le détecteur
chercher la cible dans le code source. Il traite un saut `br` interne à un `p` comme une espace pour repérer les renvois et reconnaît
qu’un guillemet ouvrant en tête de segment peut reprendre la citation en cours. Une cible
absente ou ambiguë, une version sans texte ou une date de projection différente rend la source
incomplète pour le rejeu.

Une deuxième lecture distingue un paragraphe après un tableau sans déplacer les alinéas
ordinaux de la lecture initiale. Lorsqu’un guillemet droit non apparié masque une subdivision,
la lecture alternative sans ce guillemet sert uniquement à déclarer la source incomplète.
La version LEGI, son empreinte et les autres détecteurs restent inchangés. Voir le
[rejeu des trois cas du Code de la route](cartographie-code-de-la-route.md#contre-lecture-de-trois-renvois-à-des-subdivisions).

Le détecteur construit les chemins des marqueurs romains, des nombres et des lettres en tête des
segments HTML `p` ou `br`, avec leurs parents. Il lit aussi les marqueurs composés et les subdivisions
dont le marqueur figure encore devant « (Abrogé) », « (Supprimé) » ou « (Sans objet) », y compris
sans ponctuation après un chiffre ou une lettre, comme dans « 1 (Abrogé) ». Le certificat conserve ce relevé,
l’extrait citant et l’identifiant, les dates et l’empreinte de la version cible. Un candidat
`NUMEROTATION/subdivision_inexistante` regroupe les renvois de la même version source vers le même
chemin dans la même version cible. L’occurrence de plus fort indice illustre le certificat.
Le dossier affiche l’identifiant, l’état et les dates de cette version cible projetée.

- **Fort** si au moins deux autres subdivisions distinctes de même niveau sont lues dans la portée
  attendue et si la lecture ne présente pas d’incertitude reconnue.
- **Moyen** si le détecteur ne trouve pas assez de subdivisions de même niveau dans la portée.
- **Faible** pour un décompte d’alinéas, un rattachement interne implicite, une rédaction antérieure
  ou une disposition transitoire reconnue, une subdivision lue sous un autre parent ou un texte
  difficile à découper.

Une liste peut être mêlée au corps du texte, utiliser des marqueurs atypiques ou reprendre une
numérotation à l’intérieur d’une autre. Le nombre de segments HTML peut différer du nombre d’alinéas
juridiques. Les références coordonnées et les plages ne sont pas interprétées dans leur ensemble.
Le tri initial a conduit à lire les sauts de ligne avec attributs, des marqueurs accolés comme
`II.-1)` et des lettres sans ponctuation comme dans l’article 80 ter du CGI. Un premier alinéa
non numéroté suivi d’un `II` peut tenir lieu de `I` et donne un indice faible.

## Décrets et arrêtés attendus (`decret-attendu@1.1.0`)

```sh
bun packages/sweep/src/cli.ts run --detectors decret-attendu --dry-run --json
```

Le détecteur relève les formules actives et passives qui confient une mesure à un décret ou à un
arrêté dans les articles `L.` et les articles législatifs du CGI. Il conserve les articles qui
contiennent seulement une habilitation. Avant de produire un candidat, il recherche une citation
entrante dans les articles en vigueur `R.`, `D.`, `A.` et les annexes du CGI présentes, pour tous
les codes chargés, par lien `CITATION` de sens `source` ou par numéro si une seule lignée
correspond à la date du candidat. Le candidat `DECRET_ATTENDU/sans_renvoi_reglementaire` regroupe
les formules relevées dans une version source. Le certificat donne les dates de projection par
code, le nombre de versions réglementaires lues à la date du candidat et le nombre de versions
connues qui étaient nécessaires mais indisponibles pour la lecture. Ce dernier nombre inclut les
versions numériques du CGI applicables à la date examinée dont le rattachement à une annexe est
indéterminé, y compris à leur date de projection. Ces versions restent hors de la recherche
des citations réglementaires et des sources législatives. Leur rejeu est incomplet. Les liens
CITATION des versions reconnues comme réglementaires sont lus même si leur texte manque.

Les [décrets et arrêtés non codifiés](decrets-non-codifies.md) complètent la recherche inverse
lorsqu’ils sont ingérés séparément. Sans eux, les règles d’indice ci-dessous restent applicables.

La projection du 09/12/2026 contient le CCH, le CGI et le CSS. Elle ne contient ni textes autonomes
ni annexes du CGI. Une délégation explicite donne au plus un indice **moyen**. Une formulation
indirecte, facultative ou transitoire reconnue, ou une couverture réglementaire partielle, donne
un indice **faible**. Une couverture partielle dans les codes chargés rend aussi le rejeu de la
source incomplet. Le candidat regroupé prend l’indice de sa formule la plus forte : si la source contient
une délégation explicite et une formulation indirecte, l’explicite prime, et le candidat reçoit
l’indice **moyen** quand la couverture n’est pas partielle.

Les sauts `br` au sein d’un `p` valent une espace pour la lecture des délégations. Les sauts
avec attributs séparent aussi les mots lors de la recherche des citations réglementaires.
La détection reprend après la fermeture d’une citation, y compris après une reprise de guillemets
en tête de segment. Elle écarte les négations reconnues qui portent sur le verbe de délégation,
dont « en aucun cas » avant ou après « ne », ainsi que les actes identifiés, y compris par une
date qui suit la qualification du ministre, comme « ministre de l’intérieur ». La date d’une loi
citée dans le complément « en application de la loi » ne date pas l’arrêté. Quand une formule
passive est incluse dans une formule générale, seul l’extrait passif est consigné. Les
décrets-lois et les simples notifications reconnues sont également écartés. Des formules visant
des décisions individuelles peuvent encore ressortir, par exemple pour une nomination. Un texte d’application peut exister hors des codes ingérés, être en
cours ou renvoyer à une autre disposition qui porte la même délégation. Un lien LEGI hérité peut
également masquer un candidat, même en l’absence d’une citation écrite dans la version projetée.

### Premier balayage à blanc du 09/12/2026

| Détecteur            | Fort | Moyen | Faible | Total |
| -------------------- | ---: | ----: | -----: | ----: |
| `renvoi-subdivision` |    7 |    55 |     92 |   154 |
| `decret-attendu`     |    0 |   761 |    114 |   875 |

Les deux détecteurs restent hors du passage par défaut ; depuis le 09/12/2026, la synchronisation nocturne
les lance juste après lui ([nightly-worker.md](nightly-worker.md)). Le tri par ordre d’empreinte porte sur les sept renvois
forts disponibles et dix faibles, ainsi que quinze délégations moyennes et dix faibles. La lecture
par l’agent d’implémentation sert à repérer les erreurs du détecteur. Les candidats réglementaires
restent limités à l’absence de citation dans la projection.

Après les corrections de revue (`1.0.1`), le balayage sur la même projection compte toujours
7 renvois forts, 55 moyens et 92 faibles. Il marque 146 sources comme incomplètes, dont les
renvois dont le numéro n’a plus de version projetée. Le détecteur réglementaire compte 761
candidats moyens et 113 faibles, soit 874 candidats.

Le balayage à blanc avec `1.0.2`, sur les trois codes projetés au 09/12/2026, produit 157
candidats de subdivision (7 forts, 55 moyens et 95 faibles, avec 144 sources incomplètes) et 873
candidats réglementaires (756 moyens et 117 faibles).

Le balayage à blanc avec `1.0.3` sur la même projection produit 156 candidats de subdivision
(8 forts, 55 moyens et 93 faibles, avec 144 sources incomplètes) et 873 candidats réglementaires.
Ces 873 candidats ont un indice faible, car la couverture tient désormais compte des versions
numériques du CGI dont le rattachement est inconnu à la date de projection.

Le balayage à blanc avec `1.0.4` sur la même projection produit 155 candidats de subdivision
(7 forts, 55 moyens et 93 faibles, avec 144 sources incomplètes) et 865 candidats réglementaires
d’indice faible, avec 897 sources incomplètes.

Le balayage à blanc avec `1.0.5` sur la même projection donne les mêmes totaux pour ces deux
détecteurs. `numerotation@1.1.1` ne produit aucun candidat sur cette projection. `renvoi-subdivision@1.0.6`
ne prend plus un chiffre romain pour un sigle de code après une incise historique.

## CONFLIT, VIDE et falaises locales dans les traductions (`catala-defauts`, à la demande)

```sh
bun packages/sweep/src/cli.ts run --detectors catala-defauts [--dry-run] [--json]
```

Le détecteur exécute les traductions du corpus, pas le texte LEGI. `catala/harness.py` tourne dans la sandbox
de `@bugdeloi/runner` (image épinglée, réseau coupé, lecture seule). Pour chaque champ d'application hors
`#[test]`, il génère 1 000 entrées depuis les types de l'interface et les constantes du code (seuils ± 1,
dates ± 1 jour, durées en mois ou en années comme le veut `corpus/CATALA.md`), avec une graine fixe.

- **Entrées réalistes.** Le code Python généré vérifie les assertions après le calcul. Une erreur peut donc
  apparaître sur une entrée que l'assertion aurait refusée. Le harnais recopie les assertions qui ne lisent
  que des entrées et les évalue avant l'appel ; l'entrée qui en viole une est écartée. Les assertions sur des
  variables calculées restent vérifiées après coup (`assertions_sur_calculs` dans les statistiques).
- **Findings.** `Conflict` donne un `CONFLIT`, `NoValue` un `VIDE`, rattachés à l'article dont le titre
  `|LEGIARTI…` précède la ligne fautive. L'empreinte retient l'article, le champ, l'erreur et les lignes de code
  en cause, pas leurs numéros : un décalage du fichier ne crée pas de nouveau finding.
- **Falaises locales (1.1.0).** Après chaque appel réussi, une entrée argent (au premier niveau de
  l'interface, y compris une entrée `optionnel de argent` présente) tirée au sort est augmentée de 1 €, puis de 2 €, et le champ est recalculé. Quand la variation
  d'une sortie argent au premier euro diffère de plus de 1 € de sa variation au second, c'est un saut : un
  `FALAISE` de sous-type `discontinuite_locale`, un par couple entrée × sortie, avec l'exemple du plus grand
  saut. Une pente forte (montant multiplié par un taux ou un prorata) donne deux variations égales et n'est
  pas relevée : une première version qui relevait toute variation de plus de 1 € en faisait des faux positifs. Force de l'indice : fort à partir de 100 €, moyen à partir de 10 €, faible
  au-delà de 1 €. Les entrées imbriquées dans une structure ne sont pas encore sondées. La falaise est
  rattachée à l'article sous lequel la sortie est définie. Si plusieurs articles définissent une sortie du
  même nom, elle reste non rattachée (notes), et les articles du fichier sont exclus de la réconciliation :
  une falaise non rattachée n'est pas une falaise disparue.
- **Notes.** Les autres erreurs Catala (division par zéro, date invalide…) et les fichiers non exécutés vont
  dans les notes du balayage, jamais en findings.
- **Cache.** `~/.cache/bugdeloi/catala-defauts/`, par empreinte du fichier, de ses modules `> Usage de`, du
  harnais, de l'image et des paramètres : un balayage ne relance que les traductions nouvelles ou modifiées.
  Le rejeu (`replay`) ignore le cache.
- Hors du balayage par défaut (Podman requis). La première exécution du corpus entier (612 traductions) prend
  environ 10 minutes sur l’hôte de production ; la comparaison nocturne (`nightly-worker.md`) la relance ensuite chaque nuit.

## Notions définies dans un autre article (`definitions`)

Un article en vigueur qui emploie une notion « au sens de l'article N » renvoie à la définition que
donne l'article N. Le détecteur `definitions@1.1.2` cherche la notion dans la version de N applicable à
la même date. Si elle est absente, il produit un candidat NUMEROTATION de sous-type `renvoi_sans_definition`.

- Seule une citation isolée est jugée, avec la résolution de `ref-morte-texte` (même code, « du présent
  code » ou l'un des trois codes nommés). Les listes et les plages sont ignorées.
- La notion est le groupe de mots (au plus 7) avant « au sens de l'article ». On garde les mots d'au moins
  5 lettres hors liste d'arrêt. Elle est présente si le texte cité contient le préfixe de 6 lettres, sans
  accents, d'un de ces mots. Une forme voisine suffit (« domiciliés » / « domicile ») ; une famille de mots
  différente (« reçus » / « réception ») donne un faux positif, publié avec l'indice que donnent les
  autres versions comparées : `moyen` si l'une d'elles contient la notion, `faible` sinon.
- Le détecteur cherche une lignée qui porte le numéro à la projection du code citant, puis, à défaut,
  une lignée qui pourra le porter plus tard. Il juge la version applicable à cette projection et les
  versions suivantes de cette lignée à leur date de début, tant que la version citante s'applique.
  Chaque version jugée doit porter le numéro cité. Le contexte charge aussi le texte des versions
  intermédiaires dont l'intervalle ne recouvre aucune projection. Côté cité comme côté citant, une
  version à venir doit satisfaire `isInForce` à sa date de début.
- L'empreinte désigne l'article citant, la version citée et la notion, sans la date de projection : une
  nouvelle projection ne recrée pas le même constat.
- L'indice est `moyen` si une autre version effectivement comparée contient la notion, indépendamment
  de l'ordre des versions. Il est `faible` dans les autres cas.

Le premier passage avec `definitions@1.1.0`, à la projection du 09/12/2026, a résolu 431 renvois et
produit 9 candidats. Quatre renvois à l'« impayé » de l'article R. 824-1 du CCH (R843-6 et trois
annexes de conventions types) visent une version qui ne contient aucun des préfixes cherchés à
compter du 01/01/2027. Deux renvois du CSS (L133-5-6, L311-3) à la « rémunération au sens de
l'article L. 242-1 » visent une version qui emploie « revenus d'activité ».

## Pièges LEGI rencontrés

- **Sens des liens** : pour `CITATION`, `sens = 'source'` = « CET article cite la cible » ; `cible` = « la cible cite
  cet article ». Contrôlé sur CSS L521-1 (cite L512-3 et L521-3 : liens `source` ; D521-1 le cite : lien `cible`).
  Les liens `cible` ne sont jamais lus (ce sont les citations entrantes).
- **Blocs `VERSIONS` incomplets** : la liste d'une ancienne version n'inclut pas les versions plus récentes (287
  numéros d'article ont plusieurs listes différentes). Un « article » est donc la **composante connexe** de tous les
  blocs (union-find, plus petit LEGIARTI comme identifiant). 278 versions listées ne sont pas en base.
- **Liens vers des versions absentes du stock** : 3 160 liens (11 %) pointent vers un LEGIARTI inconnu de la base alors que
  l'article existe sous un autre LEGIARTI. Rattachement par `(target_cid, target_num)` ; un numéro porté par plusieurs
  lignées n'est « mort » que si toutes le sont.
- **Numéro réattribué** : un lien vers une lignée historique terminée peut porter le même numéro qu'une
  autre lignée en vigueur dans le même code (CCH `R111-2`, CSS `D136-1`). Le lien conserve sa cible
  historique et entre dans la classe `numero_reattribue`, exclue des candidats. La version en vigueur doit
  porter ce numéro elle-même. Un ancien numéro d'une lignée en vigueur sous un autre numéro ne suffit pas.
  La citation textuelle donne la priorité à la version qui porte le numéro cité en vigueur.
- **Liens parasites** : certains liens vers un article mort ne correspondent à aucune citation du texte actuel (héritage
  d'une rédaction antérieure). Ils ne sont pas des candidats (voir `ecarts-lien-texte.json`).
- **Une version `MODIFIE_MORT_NE`** (fin avant début) ne dit rien de la fin de vie de l'article : exclue du choix de la
  « dernière version » qui donne le sous-type (`abrogé`, `transféré`, `périmé`, `disjoint`, `annulé`, `autre:<état>`).
- **Deux versions d'un même article en vigueur** (CSS R611-2, voir `legi.md`) : comptées, jamais candidates.
- **Numéros** : `R*111-9` (astérisque) s'écrit « R. 111-9 » dans le texte ; un « İ » (I point suscrit) se glisse dans
  certains numéros ; les annexes ont des numéros du type « Annexe I à l'article D353-59 ».
- **Le HTML mélange `<p>` et `<br/>`** : les alinéas sont obtenus en coupant sur `</p>` et `<br>`. Le premier alinéa
  d'un article n'a souvent pas de `<p>` ouvrant.
- **`normalizeLegalText` remplace « et » par `"`** : pour contrôler les guillemets français, `text.ts` protège « » le
  temps de la normalisation (`normalizeKeepingGuillemets`) ; le texte normalisé canonique, lui, reste celui du hachage N1.

## Pièges JavaScript

- `\b` ne reconnaît que l'ASCII : `traité\b` ne coupe pas après « é ». Utiliser `(?![\p{L}])`.
- Une alternance de suffixes (`quater|quatervicies`) doit être triée par longueur décroissante, avec un `(?![\p{L}\d])`
  derrière, sinon « quatervicies » est lu « quater » (bug trouvé par le triage).
- Le biome `useMathMinMax` propose `Math.min` pour des chaînes : faux, à réécrire autrement.

## Choix de précision (détecteur textuel)

- Un numéro n'est jugé que si la norme visée est certaine : « du présent code », un des trois codes nommés, ou rien.
  Écartés : loi, décret, annexe, sigle, « du même code », « précité », désignation donnée plus loin dans la proposition.
- CSS/CCH : numéro sans préfixe L/R/D jamais cherché ; CGI : préfixe sans désignation jamais cherché ; « article 1er »
  sans désignation écarté (presque toujours l'article 1er d'une loi).
- Un numéro absent de la base n'est jamais jugé ; la part des occurrences jugées est publiée dans le rapport (couverture).
- Les indices (`hints`) ne filtrent rien : ils signalent « dans sa rédaction… », « en vigueur avant le… », etc.

## Désignations coordonnées et tableaux de concordance (`ref-morte-texte@1.1.2`)

- « du 3 de l'article 77 ou des 3 et 4 de l'article 79 du règlement (UE) … » : la désignation de la seconde
  citation vaut pour la première quand la seconde vise une subdivision. Sans subdivision (« à l'article X et à
  l'article Y du code civil »), rien n'est propagé. « précité », « du même code » et les autres renvois à une
  désignation antérieure ne sont jamais propagés, même après un code reconnu. Cette règle de résolution
  concerne aussi `ref-morte-liens@1.2.1`, `definitions@1.1.2`, `decret-attendu@1.0.6` et `renvoi-subdivision@1.0.8`.
- Un article qui met en regard deux colonnes « Numérotation modifiée » et « Nouvelle numérotation » (ou
  « Ancienne numérotation », « Anciennes références ») n'est pas jugé. Il est compté dans
  `articles_concordance_ecartes`.
- Balayage à blanc sur la projection du 10/12/2026 : 1 312 candidats en `1.1.1`, 1 287 en `1.1.2`. 26
  empreintes disparaissent (les 15 renvois du tableau de concordance du code du travail, le renvoi au
  règlement européen du CGI 293 A et 10 renvois vers un code non suivi ou mal attribué) et 1 apparaît (le
  même renvoi du CSS R. 412-5-1, rattaché au code du travail qu'il désigne).

## Portée des subdivisions

- Les marqueurs à l'intérieur d'une citation entre guillemets français ou droits sont écartés.
  Une citation peut couvrir plusieurs alinéas, avec reprise du guillemet ouvrant en tête d'alinéa.
  La liste englobante reprend à la fermeture de la citation. Un guillemet laissé ouvert jusqu'à la
  fin de l'article peut donc masquer des marqueurs.
- Chaque marqueur de niveau supérieur réinitialise les suites de ses descendants. Les titres
  romains suffixés, dont `III bis.-1.`, `III. bis.-1.` et `III. – bis`, ouvrent leur propre subdivision.
  Le suffixe ouvre une nouvelle portée sans fournir de rang numérique pour la détection de doublons.

## Triage de l'échantillon

30 candidats tirés par graine fixée (`replications/c0.2/sample.ts`, mulberry32, strates triées par empreinte) et classés par
un LLM sans accès à Légifrance. C'est non probant (AGENTS.md §4.2) : il a servi à trouver et corriger des détecteurs
(adverbes, « article 1er de la même loi », guillemets sur plusieurs alinéas, marqueurs composés « B. 1° »), pas à qualifier.
Le tirage change si le jeu de candidats change : figer les détecteurs avant de trier.

## Reste à faire

- Rafraîchir le certificat d'un finding dont l'empreinte est toujours produite mais dont la preuve a changé
  (saut d'une falaise, signal) : le balayage garde aujourd'hui la preuve du premier constat.
- Plages : seules les bornes sont lues ; les articles intermédiaires d'une plage ne sont pas jugés.
- Étendre la résolution aux codes cités mais non ingérés quand d'autres codes seront chargés.
- Rejeu en CI : `replay` sait comparer la preuve, pas encore passer un candidat à `reproduced`.

## Hausse d’une paie et salaire net après IR

`chaine-revenu@1.1.0` s’exécute à la demande. Le cas porte sur un adulte célibataire sans enfant,
salarié non cadre à temps plein en métropole, avec onze paies de 2 000 € brut en 2025. Le contrat de
santé collectif est synthétique (40 € par mois, dont la moitié à la charge de l’employeur).
L’adaptateur OpenFisca-France 177.1.4 produit les retenues, les nets mensuels et le revenu net
imposable annuel à partir des bruts. Il convertit ses résultats en centimes.

Le balayage teste tous les bruts de décembre de 2 000 € à 2 250 € inclus, par pas de 1 €. La borne
basse prolonge le salaire des onze premiers mois et la borne haute élargit la recherche autour de
l’ancienne paire calibrée à 2 148 € et 2 149 €. Ces bornes définissent le scénario de test.
OpenFisca simule les 251 trajectoires en un lancement et Catala les évalue en une seule compilation.
Parcourir chaque euro permet de retenir le premier recouvrement positif même si la suite des résultats
n’est pas monotone. La paire de bascule combine ce brut et celui de l’euro précédent. Le témoin
conserve les paies de décembre à 2 147 € et 2 148 €. Si le premier résultat positif est absent ou
à la borne basse, si son prédécesseur ne vaut pas zéro, ou si un témoin ne vaut pas zéro, le
balayage signale une couverture incomplète et ne produit aucun candidat pour ce profil.

Le harnais compile le CGI 12 (`LEGIARTI000006302214@1979-07-01`) et le noyau IR dans la même
sandbox Catala 1.3.2, en lecture seule et sans réseau. Il rattache les salaires fiscaux et le
revenu net imposable annuel à 2025. Celui-ci est fourni après frais professionnels. Le noyau IR
calcule les parts, le barème, le plafonnement, la réfaction, la décote, la cotisation arrondie et
l’impôt mis en recouvrement (CGI 193, 194, 197 et 1657). Le harnais retranche ce dernier du cumul
des salaires nets avant IR. Le contrôle porte sur l’impôt 2026 sur les revenus 2025. Il couvre un
sous-total annuel sans prestations, autres revenus, réductions ou crédits d’impôt, ni calendrier
des paiements. La construction de la paie et la déduction des frais professionnels restent des
entrées produites par OpenFisca.

```sh
bun packages/sweep/src/cli.ts run --codes CGI --detectors chaine-revenu --dry-run --json
```

Le JSON donne la plage et le résultat de la recherche dans `outcomes[0].notes.recherche.items`,
les paires dans `outcomes[0].notes.trajectoires.items` et les comparaisons dans
`outcomes[0].notes.comparaisons.items`. Une recherche incomplète ajoute ses motifs à
`outcomes[0].notes.echecs.items` et leur nombre à `outcomes[0].stats.echecs`.
L’exécution exige la projection LEGI locale, l’image Catala verrouillée et le venv OpenFisca C0.9.
Le détecteur contrôle l’écart de 1 € brut sur un seul mois et la présence de chaque retenue.
Une baisse seule produit un candidat `FALAISE/chaine_revenu`. La force vaut `fort` à partir de
100 € de baisse, `moyen` à partir de 10 € et `faible` au-delà de 1 €. Une baisse de 1 € ou moins
reste un candidat sans libellé de force.

Le certificat contient les paies et les sorties des deux trajectoires, les références LEGI
datées et les empreintes des textes, des sources Catala, du harnais compilé, de l’image et de
l’adaptateur OpenFisca. Il consigne les versions d’OpenFisca-France, OpenFisca-Core et NumPy
utilisées pour la paie. `pinned.corpus_commit` indique la révision Git quand les sources Catala
correspondent à cette révision. Le rejeu d’un certificat enregistré répète le balayage avec le venv
épinglé (`bun packages/sweep/src/cli.ts replay <id> --json`, depuis la révision épinglée). Les
certificats de la version 1.0.0 se rejouent avec leur révision et sa fixture.

Les comparaisons portent sur les trajectoires retenues. OpenFisca réutilise les sorties IR des
simulations de paie. Mlang reçoit les revenus nets imposables aux euros entiers selon le pont
C0.10, si le binaire est présent. Les résultats des comparateurs restent hors de l’empreinte du
rejeu Catala. Les installations sont recherchées dans le dépôt courant puis dans le clone de
`nightly-compare.sh` (`BUGDELOI_COMPARE_DIR`). Ces moteurs tournent avec les droits du balayage.
Seules les installations dont chaque entrée appartient à l’utilisateur courant ou à root et
n’est modifiable ni par les autres, ni par un groupe autre que le groupe principal de l’utilisateur
sont lancées. Sont contrôlés chaque composant du chemin lancé jusqu’à `/` (un lien intermédiaire comme le fichier
final), chaque lien suivi pas à pas, y compris un lien qui pointe vers un autre lien (au plus 40),
la cible résolue et tous ses dossiers parents, et toute l’installation
chargée : le venv entier, dont `site-packages` et les fichiers `.pth`, avec le contenu des dossiers
atteints par un lien (sans boucler sur un cycle), chaque chemin qu’un fichier `.pth` ajoute au
`sys.path` avec son contenu (Python les lit même avec `-I` ; un chemin absent est refusé, car un tiers
pourrait le créer après le contrôle ; un `.pth` symbolique aussi, car Python résout ses chemins depuis
le dossier du lien ; un `.pth` qui contient une ligne `import`, que Python exécute au démarrage, ou un
composant `..`, que Python normalise depuis le chemin lexical de `site-packages` ; les lignes sont
découpées comme `str.splitlines()` de CPython 3.13, marque UTF-8 initiale retirée ; un venv dont
`pyvenv.cfg` active `include-system-site-packages` est refusé), et le dossier du binaire Mlang. Le chemin est suivi dans
l’ordre du noyau : chaque lien est remplacé sur place par sa cible et `..` remonte depuis le dossier
physique atteint, si bien qu’aucun dossier traversé n’échappe au contrôle.
Seuls l’utilisateur, root et les membres du groupe principal de l’utilisateur peuvent donc modifier un
composant entre le contrôle et le lancement ; ces derniers sont des tiers admis. Un dossier parent à bit
collant, comme `/tmp`, est accepté ; jamais un dossier de l’installation. Si le contrôle échoue, le balayage s’interrompt pour OpenFisca et consigne un échec de comparaison pour Mlang. Le contrôle du venv OpenFisca (≈ 10 500 entrées) prend environ 0,1 s.

Un venv créé par `python3 -m venv` avec pip installe le `distutils-precedence.pth` de setuptools, qui
contient une ligne `import` : il est refusé. Un venv doit aussi déclarer
`include-system-site-packages = false` dans le `pyvenv.cfg` que lit Python (`bin/pyvenv.cfg` s'il existe) ;
sans cette clé, Python charge les paquets système. Recréer le venv local sans pip, avec le verrou C0.9,
comme le fait la comparaison nocturne. Le nouveau venv est construit à côté et ne remplace l'ancien
qu'une fois l'installation réussie :

```sh
python3 -m pip --version
rm -rf replications/c0.8-openfisca/.venv.new
python3 -m venv --without-pip replications/c0.8-openfisca/.venv.new
python3 -m pip --python replications/c0.8-openfisca/.venv.new/bin/python install -r replications/c0.9-compare/requirements.lock.txt
rm -rf replications/c0.8-openfisca/.venv
mv replications/c0.8-openfisca/.venv.new replications/c0.8-openfisca/.venv
```

Le dossier est déplacé après l'installation ; le comparateur lance `.venv/bin/python`, dont le lien vers
l'interpréteur système et le `pyvenv.cfg` ne dépendent pas du nom du dossier.

| Cas       | Brut de décembre | RNI annuel fourni | Net annuel avant IR | IR recouvré par Catala | Net annuel après IR |
| --------- | ---------------: | ----------------: | ------------------: | ---------------------: | ------------------: |
| Témoin A  |          2 147 € |       17 591,40 € |         18 851,49 € |                    0 € |         18 851,49 € |
| Témoin B  |          2 148 € |       17 592,22 € |         18 852,28 € |                    0 € |         18 852,28 € |
| Bascule A |          2 152 € |       17 595,49 € |         18 855,43 € |                    0 € |         18 855,43 € |
| Bascule B |          2 153 € |       17 596,31 € |         18 856,22 € |                   62 € |         18 794,22 € |

Le témoin donne **+0,79 €**. Le balayage à blanc donne **−61,21 €** sur la paire de bascule (indice
moyen, CGI 1657, 1 bis, `LEGIARTI000051219510@2025-02-16`). Mlang donne aussi 0 € puis 62 €
recouvrés pour les deux trajectoires de bascule. OpenFisca donne 62 € sur chacune et un net qui
augmente de 0,79 €. Le constat reste candidat. Ce balayage couvre un seul profil.
Implémentation de la famille OpenAI, modèle déclaré `gpt-6.2-sol`.

## Subdivisions abrogées (`subdivision-abrogee`)

Le balayage par défaut cherche les renvois à un article dont une seule version porte le numéro cité
à la date du balayage. Les deux articles doivent être en vigueur. Le noyau lit le chemin entier,
par exemple « au 2° du I ». Le passage doit tenir sur une ligne portant le titre et la mention
« (Abrogé) ». Le détecteur écarte les chemins incertains, les citations entre guillemets et les
sources où il repère une rédaction antérieure ou une transition. Cette précaution peut écarter
un renvoi sans rapport avec la période mentionnée ailleurs dans le même article.

Un seul candidat `REF_MORTE` de sous-type `subdivision_abrogee` est retenu par couple de versions.
Le certificat conserve le premier renvoi retenu, le passage, les dates et les empreintes des deux textes.

## Organismes dissous (#1470, expérimental)

`bun packages/sweep/src/organismes-a-blanc.ts` lit la base locale `bugdeloi` par
`psql` en transaction READ ONLY. La sortie standard contient un objet JSON par couple
version d’article et organisme, la sortie d’erreur les effectifs. Aucun enregistrement,
aucune inscription dans DETECTORS. Le sous-type proposé `organisme_dissous` désigne
une attribution explicite à un organisme nommé en toutes lettres, dans une version
en vigueur à une date de projection égale ou postérieure à sa dissolution documentée.
Aucun type public ne couvre actuellement ce cas. Le transfert ne permet pas à lui seul
de conclure qui exerce chaque mission.

Le registre 1.0.0 reprend les noms des textes de dissolution, sans alias ni sigles.
La recherche tolère casse, espaces et apostrophes typographiques. Elle exige une
tournure d’attribution reconnue et écarte les mentions historiques et de transfert
par indices dans la même phrase. Elle peut manquer une formulation ou un nom
accentué différemment, ou ignorer une restriction portée par une autre phrase.

Projection du 26/12/2026, lecture manuelle de tous les candidats Acsé
([loi, art. 14 I](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000030024249/2015-01-01)) :

- LEGIARTI000006904945, D. 121-27, délivrance de l’agrément.
- LEGIARTI000006904948, D. 121-30, contrôle de la formation.
- LEGIARTI000006904950, D. 121-32, tenue du registre.
- LEGIARTI000006904952, D. 121-33, financement.
- LEGIARTI000021431100, D. 5134-157, versement de l’aide.

Aucune fausse alerte observée sur ces cinq désignations. Aucun candidat pour
[Plaine de France](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000033724174),
[les deux établissements de La Défense](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000034567572)
ou [le palais de justice de Paris](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000037879371).

## Renvois hors corpus (`ref-morte-hors-corpus@1.1.0`)

Le signal faible `REF_MORTE` exige une citation explicite du numéro et du code dans le texte
et un lien LEGI vers un code non chargé dont l’étiquette finit par `(Ab)` ou `(AbD)`.
Même sans lien, une empreinte incorrecte ou des alinéas incompatibles avec le texte rendent la couverture incomplète. Les liens distincts visant le même code et numéro sont réunis dans une preuve, par identifiant cible croissant. Le détecteur écarte les états
contradictoires, les plages, les citations rapportées, les tables de concordance, les mentions
historiques ou transitoires et les désignations assorties d’une application territoriale, y compris dans une relative ou une coordination.

En masquant les cibles des codes chargés, les 28 cibles retenues sur 28 n’avaient plus de version
en vigueur au même numéro. Ce petit échantillon ne mesure pas la précision hors corpus.
Le balayage à blanc du 26 décembre 2026 donne 25 candidats dans 20 articles. L’étiquette seule
ne permet pas d’exclure une réattribution du numéro.

<a name="numero-reutilise"></a>

## Numéros réutilisés (`numero-reutilise@1.1.2`, #1603)

Un article en vigueur cite un numéro abrogé, transféré ou périmé, puis repris après une interruption par un autre texte. Le renvoi paraît
vivant. Type `REF_MORTE`, sous-type `numero_reutilise` : l'unité visée à l'entrée en vigueur du texte citant est abrogée.

Le détecteur compare les mots de cinq lettres ou plus des deux textes. À 40 % de mots communs ou plus, il suppose une reprise et s'abstient.
Il s'abstient aussi pour une rédaction datée, un renvoi écrit après l'interruption, une seconde interruption ou une abrogation après le réemploi.
Une histoire incomplète ou incohérente (version liée non chargée ou d'un autre code, date ou état inconnu, chevauchement) ou un texte dont
l'empreinte ne correspond pas laisse la source **non couverte** : aucun constat antérieur n'est alors retiré. Une version future déjà annoncée est admise.

Balayage à blanc du 26/12/2026 : 37 826 articles, 27 numéros réemployés, 5 reprises écartées, **22 candidats, tous relus, aucune fausse
alerte de fait**. Exemple : R1238-6 du code du travail punit d'une amende la méconnaissance de R1233-15, abrogé en 2013, dont le numéro porte
depuis 2015 une définition. Les liens CITATION de LEGI
sont montrés dans la preuve : 16 mènent à l'ancien article, 6 ne sont pas résolus, aucun ne mène au nouveau. Un lien vers le nouveau
abaisserait le signal à « faible ». Limite : une disposition de coordination, dans un texte non ingéré, peut dire à quel article le renvoi correspond.
