# Sources, marqueurs de preuve et certificats (§3 et §4)

> Détail d’[AGENTS.md](../../AGENTS.md), qui fait foi pour les règles du §1. Les numéros de section sont les mêmes.

## 3. Sources autorisées et hiérarchie

1. **Couche Loi** : LEGI (DILA). Seule source pour le texte formalisé.
2. **Couche Doctrine** : BOFiP-Impôts, BOSS, circulaires CNAF. Formalisée **séparément** de la loi :
   on ne mélange jamais les deux dans un même scope ; un écart est un finding `DIVERGENCE_DOCTRINE`.
3. **Jurisprudence** : Conseil d'État, Cour de cassation (Judilibre) : sources d'interprétation citées
   dans les fiches, pas des valeurs d'oracle.
4. **Implémentations de référence** : `CatalaLang/catala-examples` (Inria, DGFiP), code M DGFiP + Mlang,
   OpenFisca-France. **Elles servent d'oracles, pas de modèle à recopier.** Ne copie pas de code : la
   partie `impot_revenu` d'Inria est sous licence CeCILL (copyright DGFiP).
5. Tout le reste (blogs, forums, ta mémoire) : interdit comme source de valeur.

Une tâche peut déclarer `blind_to` (fichiers ou dépôts que tu ne dois pas consulter). **Respecte-le
strictement**, y compris pour la recherche web : c'est ce qui rend les scores d'étalonnage valides.

## 4. Marqueurs de preuve (définitions canoniques)

### 4.1 Niveaux par nœud (chacun contrôlé par un programme)

N0, N1 et N2 sont cumulatifs. **N3 et N4 sont deux contrôles indépendants** au-dessus de N2 (décision du
12/12/2026) : un article sans source extérieure ne reste pas bloqué. Le niveau affiché est N4 si ses conditions
sont réunies, sinon N3, sinon N2. Les preuves N3 restent consignées sur un article N4.

| Niveau          | Condition mécanique                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Contrôle _(prévu)_                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| **N0 Brut**     | Unité légale ingérée : `legiarti`, version, `text_sha256`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `ingest`                                                        |
| **N1 Analysé**  | Fiche d'analyse validée (`corpus/analyses/LEGIARTI….md`) : empreinte LEGI vérifiée, interface proposée, chaque alinéa classé (calculable / entrée d'appréciation / hors périmètre)                                                                                                                                                                                                                                                                                                                                                                                                              | `promote-corpus`                                                |
| **N2 Compilé**  | Interface figée et texte de chaque unité légale cité **à l'identique** de LEGI (hash normalisé). `clerk test` vert avec l'image Catala épinglée ; liste blanche (§8) respectée ; toute constante a une citation                                                                                                                                                                                                                                                                                                                                                                                 | `check compile`                                                 |
| **N3 Testé**    | Passe tous les cas d'oracle du nœud, dont au moins un cas tiré d'une **source non-LLM** (test OpenFisca, test Inria, code M DGFiP, exemple BOFiP ou de brochure officielle, dérivation manuelle écrite par un humain). Des cas rédigés par un LLM sans voir le code peuvent compléter la suite, jamais la constituer seuls. Aucune erreur Catala de conflit ou de cas vide sur la suite                                                                                                                                                                                                         | `check oracles`                                                 |
| **N4 Éprouvé**  | N2, puis soit les conditions N3, soit une référence d’une **autre famille** de modèles que la traduction (`translation_family` et `reference_family` au dossier). Différentiel sur **≥ 10 000 entrées générées** (dont chaque seuil du texte ± 1 €) contre une implémentation indépendante, **0 divergence non expliquée**. Score de mutation **≥ 80 %**. Aucun contre-exemple accepté ni objection ouverte (la red team reste ouverte sans échéance ; décision du mainteneur du 12/12/2026). Une rétro-traduction aveugle est facultative : elle documente le nœud sans conditionner le niveau | `check differential`, `check mutation`, `check backtranslation` |
| **★ Référence** | La **version en vigueur** de l'article est formalisée par des chercheurs ou une administration (Inria, DGFiP, CNAF) et **leur** suite de tests réussit dans notre chaîne épinglée (dernier rejeu `passed`, ≥ 1 test). « Formalisée » signifie qu’au moins un bloc de code Catala sous son titre contient une définition, une règle, une assertion ou une déclaration. Marqueur externe : ce n'est pas une formalisation BugDeLoi ; une version antérieure formalisée ne compte pas                                                                                                              | `replications/c0.1/promote.ts`                                  |
| 🟠 **Contesté** | Drapeau : objection ou contre-exemple ouvert. Le niveau affiché est gelé jusqu'à résolution                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | —                                                               |
| ✝ **Réfuté**    | Artefact rejeté, conservé au cimetière avec son motif                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | —                                                               |

« Divergence expliquée » = classée en `erreur_traduction` (corrigée), `erreur_oracle` (signalée à la
source), `ambiguïté` (finding ouvert) ou `différence_de_périmètre` (documentée). Tout le reste bloque.

### 4.1 bis Certificat du noyau (décision du 22/12/2026)

Le noyau ([docs/NOYAU.md](../NOYAU.md)) engendre un programme depuis une grammaire juridique contrôlée et en prouve les
règles. Son certificat est **indépendant des niveaux** : il ne donne ni ne retire N0 à N4, et ne dit rien des anciennes fiches.
On écrit « certifié par le noyau, dans son périmètre », jamais « article prouvé ». La correspondance proposée par un agent reste
une **hypothèse**, même quand toutes ses preuves tiennent. Personne n'écrit un fichier de `certificats/` à la main : la CI
recalcule tout et refuse le moindre écart. Le suivi automatique (`scripts/noyau-auto.ts`) signe ses commits, et la garde n'exempte
de relecture que ces commits-là, limités à `certificats/`. Une PR de certificats écrite à la main reste relue : la CI ne sait pas
dire qu'un certificat encore valable a été retiré.

### 4.2 Ce qui n'est jamais un marqueur

Ton auto-évaluation ; « ça compile » seul ; un vote seul ; un test écrit par l'auteur de la
traduction ; un nombre qu'on ne peut pas rejouer ; un accord entre deux modèles ; l’approbation de CodeRabbit ou d’un pair.

### 4.3 Cas d'oracle (format de données, pas de code)

Les oracles s'écrivent en **YAML contre l'interface**, sans voir l'implémentation. Un générateur
_(prévu)_ les convertit en scopes Catala `#[test]` avec `assertion`.

```yaml
id: cgi-197-decote-celibataire-001
interface: Cgi197Decote@v1
source:
  kind: bofip_example # bofip_example | brochure_officielle | inria_test | dgfip_m | openfisca_test | derivation_manuelle | llm_blind
  ref: "BOI-IR-LIQ-20-20-30, § <numéro>"
  url: "https://bofip.impots.gouv.fr/…"
  retrieved: 2026-11-25
  legal_units: [LEGIARTI0000XXXXXXXX@2026-01-01]
author: { handle: "<github>", role: oracle, family: openai, model_declared: "<id du modèle>" }
blind_to: ["cgi/titre1/197.catala_fr"]
inputs:
  situation_familiale: Célibataire
  impôt_brut: 1200 €
expected:
  décote: <valeur> # copiée de la source, ou calculée ci-dessous
derivation: | # OBLIGATOIRE si kind = derivation_manuelle (humain uniquement) : calcul pas à pas, chaque étape citée
  …
```

Règle de provenance des oracles :

- Au moins un cas du fichier doit provenir d'une source **non-LLM** (`bofip_example`, `brochure_officielle`, `openfisca_test`, `inria_test`, `dgfip_m`, ou `derivation_manuelle` écrite par un humain) dont les valeurs ou le résultat catégoriel figurent effectivement dans la source citée (`bun tools/bdl.ts bofip "<requête>"` interroge l'API ouverte officielle du BOFiP).
- Les cas complémentaires rédigés à l'aveugle par un LLM pour couvrir les bornes, dates de début de version, exclusions ou cas limites sans exemple chiffré publié utilisent **`kind: llm_blind`** (jamais `bofip_example` pour des montants absents du BOFiP, ni `derivation_manuelle` réservé aux humains).

### 4.3 bis Dossiers N4 Éprouvé (`corpus/redteam/`)

Pour faire monter un nœud vers **N4 Éprouvé**, utilise `bun scripts/run-n4.ts` :

1. `bun scripts/run-n4.ts inspect <LEGIARTI>` compile l'article en Python via `clerk build` dans le conteneur Catala 1.3.2 épinglé et affiche la signature Python générée ainsi que les règles Catala. Pour consulter le texte LEGI, ses dates et son empreinte sans être bloqué par l'anti-bot de `legifrance.gouv.fr`, utilise la projection LEGI locale (en-tête et texte déjà vérifiés dans `corpus/` ou la base locale en lecture seule).
2. Écris un script rejouable `replications/n4/<legiarti>.py` (hors `corpus/` pour respecter §8, conservé dans le dépôt pour le rejeu public) contenant `run_differential(mod, rt)` (≥ 10 000 entrées dont chaque seuil du texte ± 1 € contre une implémentation indépendante de la loi, `thresholdsTested` renseigné, 0 divergence) et `MUTANTS` (mutations ciblées des règles Catala exécutées par `clerk test`, score ≥ 80 %).
3. `bun scripts/run-n4.ts run <LEGIARTI> replications/n4/<legiarti>.py` génère `corpus/redteam/<legiarti>.yaml` (red team ouverte sans échéance) et les deux rapports JSON `corpus/redteam/reports/<legiarti>.{differential,mutation}.json`, puis contrôle le dossier. Ne place jamais de script `.py` dans `corpus/` (§8).

### 4.4 Certificat d'anomalie (finding)

```yaml
id: F-2026-0001
type: FALAISE # REF_MORTE | NUMEROTATION | SYNTAXE | CONFLIT | VIDE | FALAISE | ARRONDI | DIVERGENCE_DOCTRINE | DIVERGENCE_SIMULATEUR | AMBIGUITE | CADUC | DECRET_ATTENDU
status: candidate # candidate → reproduced → qualified (facultatif) ou published (mise en avant consignée) | rejected (mainteneur) | withdrawn (machine)
claim: "Une phrase factuelle, sans adjectif."
legal_units: [LEGIARTI…@<version>]
pinned:
  catala_image: "ghcr.io/<org>/catala@sha256:…"
  corpus_commit: "<sha>"
  oracle_versions: { openfisca-france: "<version>" }
evidence:
  inputs_a: { … }
  inputs_b: { … } # FALAISE/ARRONDI/AMBIGUITE : paire d'entrées minimale
  outputs_a: { … }
  outputs_b: { … }
replay: "bdl replay F-2026-0001" # (prévu) doit reproduire outputs_* à l'identique
credits: [{ handle: …, role: analyst }, { handle: …, role: redteam }]
qualification: # rempli par le mainteneur
  verdict: null # bug_texte | lacune | choix_assumé | erreur_nôtre | non_pertinent
  reviewer: null
  note: null
```

Définitions précises :

- `REF_MORTE` : une unité légale **en vigueur** à la date D cite une unité **abrogée à D**. Candidat
  seulement : les renvois « dans sa rédaction antérieure » et les dispositions transitoires sont légitimes.
- `FALAISE` : deux foyers ne différant que d'un revenu brut `r` et `r + δ` (δ ≤ 1 €, ou le plus petit
  pas significatif) tels que le revenu disponible **baisse**, ou taux marginal effectif > 100 %.
  Candidat local (sous-type `discontinuite_locale`) : dans une seule traduction, la variation d'une
  sortie monétaire quand une entrée monétaire gagne 1 € diffère de plus de 1 € de sa variation à l'euro
  suivant (un saut, et non une pente). Le sens de la variation pour le revenu disponible reste à établir
  en chaînant les articles.
- `ARRONDI` : deux placements d'arrondi compatibles avec le texte donnent un écart > 1 €.
- `CONFLIT` / `VIDE` : erreur Catala de conflit d'exceptions / de cas non couvert, sur une entrée
  **réaliste** (respectant les contraintes de l'interface).
- `AMBIGUITE` : deux traductions indépendantes, chacune défendable par une lecture citée du texte,
  divergent sur une entrée donnée.
- `CADUC` : un article **en vigueur** à la date D dont le texte ne s'applique qu'à une période close
  avant D (« jusqu'au 31 décembre 1995 », « au titre des années 2018 à 2020 »), ou qui exprime un
  montant en francs. Candidat seulement : une disposition close peut régir des situations passées
  encore en cours (contentieux, reports).
- `DECRET_ATTENDU` désigne un article législatif en vigueur qui renvoie à un décret ou à un
  arrêté sans citation entrante trouvée dans les articles réglementaires en vigueur des codes
  ingérés. Candidat seulement : le texte d'application peut exister hors des codes ingérés ou être
  en cours.

**Force de l'indice.** Un détecteur peut consigner `certificate.signal` : `fort`, `moyen` ou `faible`,
selon une règle écrite dans le détecteur. Un constat faible n'est jamais écarté pour sa faiblesse :
il est compté, listé et affiché avec son libellé (« Indice faible »).

**Décision du 04/12/2026.** Un constat est compté, listé et peut être mis en avant dès sa détection
par un programme. Les statuts actifs sont `candidate`, `reproduced`, `qualified` et `published`.
La reproduction indépendante et le verdict du mainteneur sont des étapes facultatives. La liste et
chaque fiche affichent l’étape en texte. Chaque total et chaque nombre par étape mène à sa liste paginée.
Les renvois vers des articles abrogés (`REF_MORTE`) forment une catégorie distincte dans le registre,
les compteurs, le flux Atom et les API. Le compteur des anomalies regroupe les autres types.
Les statuts `withdrawn` et `rejected` sont comptés à part dans chaque catégorie et le cimetière
les liste avec leurs motifs. Une correction qui change le constat donne lieu à un nouveau certificat.

- `reproduced` exige une confirmation par une **chaîne indépendante** (autre code, autre famille de modèles,
  données traitées séparément) consignée dans `certificate.independent_reproduction`, en attendant le rejeu
  CI public.
- `withdrawn` : candidat retiré par une machine (détecteur corrigé, reproduction indépendante qui l'infirme),
  avec `certificate.withdrawal = { reason, by, at }`. Il est conservé et présenté au cimetière.
- `rejected` : verdict **humain** (`non_pertinent`, `erreur_nôtre`, `choix_assumé`), montré au cimetière
  public avec son motif.
- **Verdict facultatif.** Le mainteneur peut écarter un constat actif. Il peut consigner un verdict favorable à
  partir de `reproduced` ou après mise en avant. Il écrit le verdict dans
  `qualifications/verdicts/AAAA-MM-JJ-<handle>.yaml` (modèle : `EXEMPLE.yaml.sample`), **commite**, puis lance
  `qualify`. Le SHA du dernier commit du fichier est consigné dans `certificate.qualification`.
  Un agent LLM n'écrit jamais de fichier de verdicts.
- **Mise en avant.** La commande facultative `publish` consigne une mise en avant dès `candidate`.

### 4.5 Marqueurs d'étalonnage du système

Publiés sur la page d'accueil, toujours avec leur méthode et la mention « un compte, pas une probabilité » :
score de re-formalisation aveugle (tests Inria), rappel des ambiguïtés connues (annotations
« TODO juridique » et dépendances BOFiP d'Inria/DGFiP), score de mutation, taux de faux positifs des
findings, scores séparés sur textes postérieurs aux dates de coupure des modèles.
