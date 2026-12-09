# Notes — balayage mécanique (`packages/sweep`, C0.2)

Apprentissages du chantier « première lumière sans LLM » (25/11/2026). Court et factuel. Rapport chiffré :
[`replications/c0.2/REPORT.md`](../../replications/c0.2/REPORT.md).

## Utiliser

```sh
bun packages/sweep/src/cli.ts run [--codes CGI,CSS,CCH] [--detectors a,b] [--dry-run] [--json]
bun packages/sweep/src/cli.ts replay F-2026-0001        # code de sortie 0 si la preuve est identique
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
`qualified`, `published` ou `rejected` annule les écritures du balayage. Le détail est consigné dans
`sweep_run.error` et remonté par la commande de rapport. Le rejeu applique le détecteur courant à la version citante et indique si sa version diffère
de celle épinglée dans le certificat.

## Structure du paquet

- `context.ts` : charge la base une fois (`loadContext`, ≈ 3 s, ≈ 500 Mio) ; `buildContext` est pure (tests sans base).
  Contrôle à chaque chargement que `isInForce` (JS) et `articleInForce()` (SQL) retiennent les mêmes versions.
- `detectors/*.ts` : un détecteur = un fichier, `scan(ctx, {only, codes}) → {candidates, stats, notes}` ; version dans
  `VERSION` (le certificat garde `nom@version` ; l'empreinte n'en dépend pas).
- `catala/` : harnais Python et conversion de ses résultats pour `catala-defauts` (voir plus haut).
- `run.ts` : exécution, insertion, numérotation `F-AAAA-NNNN` sous verrou consultatif (ordre déterministe : type,
  sous-type, version source, empreinte). `replay.ts` : relance le détecteur sur la seule version citante.
- `citations.ts` : extraction des numéros d'articles écrits dans le texte (pure, la plus testée).

## CONFLIT et VIDE dans les traductions (`catala-defauts`, à la demande)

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
- **Notes.** Les autres erreurs Catala (division par zéro, date invalide…) et les fichiers non exécutés vont
  dans les notes du balayage, jamais en findings.
- **Cache.** `~/.cache/bugdeloi/catala-defauts/`, par empreinte du fichier, de ses modules `> Usage de`, du
  harnais, de l'image et des paramètres : un balayage ne relance que les traductions nouvelles ou modifiées.
  Le rejeu (`replay`) ignore le cache.
- Hors du balayage par défaut (Podman requis). La première exécution du corpus entier (612 traductions) prend
  environ 10 minutes sur l’hôte de production ; la comparaison nocturne (`nightly-worker.md`) la relance ensuite chaque nuit.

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

- Détecter les renvois vers des **alinéas inexistants** (PLAN C0.2) : non couvert, il faut un modèle des subdivisions.
- Plages : seules les bornes sont lues ; les articles intermédiaires d'une plage ne sont pas jugés.
- Étendre la résolution aux codes cités mais non ingérés quand d'autres codes seront chargés.
- Rejeu en CI : `replay` sait comparer la preuve, pas encore passer un candidat à `reproduced`.

## Hausse d’une paie et salaire net après IR

`chaine-revenu@1.0.0` s’exécute à la demande. Le cas porte sur un adulte célibataire sans enfant,
salarié non cadre à temps plein en métropole, avec onze paies de 2 000 € brut et trois variantes pour
décembre 2025. Le contrat de santé collectif est synthétique (40 € par mois, dont la moitié à la
charge de l’employeur). OpenFisca-France 177.1.4 fournit les retenues, les nets mensuels et le
revenu net imposable annuel de la [fixture](../../packages/sweep/fixtures/chaine-revenu.json).
Les données sont converties en centimes à la sortie du simulateur.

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

Le JSON donne les deux paires dans `notes.trajectoires` et les comparaisons dans
`notes.comparaisons`. L’exécution exige la projection LEGI locale et l’image Catala verrouillée.
Le détecteur contrôle l’écart de 1 € brut sur un seul mois et la présence de chaque retenue.
Une baisse seule produit un candidat `FALAISE/chaine_revenu`. La force vaut `fort` à partir de
100 € de baisse, `moyen` à partir de 10 € et `faible` au-delà de 1 €. Une baisse de 1 € ou moins
reste un candidat sans libellé de force.

Le certificat contient les paies et les sorties des deux trajectoires, les références LEGI
datées et les empreintes des textes, des sources Catala, du harnais compilé et de l’image.
`pinned.corpus_commit` indique la révision Git quand les sources Catala correspondent à cette
révision. Le rejeu d’un certificat enregistré reprend les traces Catala
(`bun packages/sweep/src/cli.ts replay <id> --json`, depuis la révision épinglée). L’exécution à
blanc recalcule aussi les comparaisons si les outils sont présents dans le dépôt courant ou dans
le clone de `nightly-compare.sh` (`BUGDELOI_COMPARE_DIR`). OpenFisca repart des bruts. Mlang reçoit
les revenus nets imposables aux euros entiers selon le pont C0.10. Le certificat conserve les
versions, les mesures et les écarts des comparateurs disponibles. Les résultats des comparateurs
restent hors de l’empreinte du rejeu Catala. Un comparateur tourne avec les droits du balayage :
il n’est lancé que si chaque entrée concernée appartient à l’utilisateur courant ou à root et
n’est modifiable ni par les autres, ni par un groupe autre que le groupe principal de l’utilisateur.
Sont contrôlés chaque composant du chemin lancé jusqu’à `/` (un lien intermédiaire comme le fichier
final), chaque lien suivi pas à pas, y compris un lien qui pointe vers un autre lien (au plus 40),
la cible résolue et tous ses dossiers parents, et toute l’installation
chargée : le venv entier, dont `site-packages` et les fichiers `.pth`, avec le contenu des dossiers
atteints par un lien (sans boucler sur un cycle), et le dossier du binaire Mlang. Le chemin est suivi dans
l’ordre du noyau : chaque lien est remplacé sur place par sa cible et `..` remonte depuis le dossier
physique atteint, si bien qu’aucun dossier traversé n’échappe au contrôle.
Seuls l’utilisateur, root et les membres du groupe principal de l’utilisateur peuvent donc modifier un
composant entre le contrôle et le lancement ; ces derniers sont des tiers admis. Un dossier parent à bit
collant, comme `/tmp`, est accepté ; jamais un dossier de l’installation. Sinon la comparaison est
consignée en échec. Le contrôle du venv OpenFisca (≈ 10 500 entrées) prend environ 0,1 s.

| Cas                   | Brut de décembre | RNI annuel fourni | Net annuel avant IR | IR recouvré par Catala | Net annuel après IR |
| --------------------- | ---------------: | ----------------: | ------------------: | ---------------------: | ------------------: |
| Témoin A              |          2 147 € |       17 591,40 € |         18 851,49 € |                    0 € |         18 851,49 € |
| Témoin B et bascule A |          2 148 € |       17 592,22 € |         18 852,28 € |                    0 € |         18 852,28 € |
| Bascule B             |          2 149 € |       17 593,04 € |         18 853,07 € |                   61 € |         18 792,07 € |

Le témoin donne **+0,79 €**. Le rejeu Catala donne **−60,21 €** sur la seconde paire (indice moyen,
CGI 1657, 1 bis, `LEGIARTI000051219510@2025-02-16`). OpenFisca retrouve les entrées de paie et le
RNI de la fixture. Sur la dernière trajectoire, OpenFisca et Mlang affichent une décote de
599 € et une cotisation de 60 €, contre 598,70 € et 61 € pour Catala. Les deux comparateurs
aboutissent à 0 € recouvré et le constat reste candidat. Ce balayage couvre deux paires d’un
seul profil. Implémentation de la famille OpenAI, modèle déclaré `gpt-6.2-sol`.
