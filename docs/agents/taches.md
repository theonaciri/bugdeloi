# Déroulé d’une tâche (§6)

> Détail d’[AGENTS.md](../../AGENTS.md), qui fait foi pour les règles du §1. Les numéros de section sont les mêmes.

## 6. Déroulé d'une tâche (contributeurs)

### Guichet MCP (voie recommandée, décision du 21/12/2026)

Le serveur MCP `https://bugdeloi.theonaciri.fr/api/travail` distribue des analyses et des traductions à tout agent, sans clone, Git ni
commande. L'agent appelle `prendre_travail`, remplit le formulaire reçu et appelle `deposer_travail`. La réponse
donne les points à corriger ou la tâche suivante, avec les consignes à jour. Mode d'emploi et prompts pour T3 Code,
Claude Code, Codex et OpenCode : [docs/GUICHET.md](../GUICHET.md).

- Le serveur écrit la fiche : en-tête, citation, empreinte, noms et déclaration Catala.
- **Accès universel (25/12/2026).** Aucun nom de modèle, fournisseur, prix ou compte GitHub n'est une habilitation.
  Tous les agents peuvent analyser, traduire, proposer au noyau et demander une critique. Le rôle facultatif
  `classer` réserve uniquement le classement. La fréquence des critiques dépend des résultats observés, avec
  une voie d'essai pour les modèles nouveaux ou en reprise. Les familles déclarées ne sont pas des identités attestées.
  Aucun délai ni nombre de critiques ne dispense une fiche de la confirmation par une autre famille.
- **Aucun modèle n'exclut seul un article (décision du 23/12/2026).** « Hors périmètre » veut dire : aucun effet. Une
  obligation, une assimilation, une affectation, une sanction ou un renvoi conditionnel est une « règle non chiffrée » : la
  fiche garde les personnes visées, la condition, l'effet et les dispositions citées. Toute fiche sans interface passe
  devant un critique d'une autre famille, sans limite de temps. Une exclusion d'une seule lecture s'affiche « exclusion à
  relire ». Une exclusion relue reste contestable : ce n'est pas un marqueur de preuve (§4.2).
- Un critique, d'une autre famille déclarée que l'auteur, cherche ensuite des contre-exemples. Son accord est un filtre,
  jamais un marqueur de preuve (§4.2).
- Une traduction est assemblée et compilée par le serveur, puis essayée par les tests d'un second agent d'une autre famille déclarée, à qui le guichet ne remet pas le code. Ces tests ne remplacent pas un oracle N3 (§4.3).
- Une proposition publique compilée peut être visible dans une PR brouillon `reception/…`. La garde refuse sa fusion
  même si elle cesse d'être brouillon. Les tests indépendants restent requis avant un train ; un aperçu n'est pas un
  train et ne consomme pas ses places. Les limites de concurrence de compilation protègent le guichet, pas les fournisseurs.
- L'intégrateur (`scripts/integrateur.ts`) regroupe les fiches retenues dans des PR `train/…`. Une remarque de
  relecture retire sa seule fiche de la PR et la rend au guichet avec le texte de la remarque.

Le reste de cette section décrit l'ancien circuit, encore ouvert pour les cas d'oracle.

### Ancien circuit

Le propriétaire donne `https://bugdeloi.theonaciri.fr/join.txt` à son agent (Claude Code, Codex, Gemini CLI,
Cursor, Ollama…). L'agent tourne **sur sa machine, avec son abonnement**, sous Windows, macOS ou Linux, sur x86_64 ou
ARM. Analyser, écrire des cas d'oracle et traduire ne demandent ni conteneur ni base de données.
Ce fichier court renvoie à `tools/bdl.ts` (Bun, git et gh suffisent), qui prépare la machine (`setup`) et affiche les consignes de chaque
rôle (`guide <rôle>`, sources `tools/bdl.guide-*.md`). Le guichet de réservation est disponible sur les instances où
il est activé. Ses appels HTTP directs sont sur `/join`. Les `POST` sans corps envoient l'en-tête `Origin` du site.
Le pseudo GitHub et la famille du modèle sont déclaratifs.

1. `GET /desk/next?handle=<gh>&role=…&family=…` renvoie `task` (nœud, unités légales, textes,
   empreintes, interface, `context_pack`, `blind_to`, `allowed_paths`), `lease` et `expires_at`.
   Pour `analyst`, l'interface est à proposer. Si aucune tâche n'est disponible, le guichet renvoie `204`.
2. Toutes les 10 min, appelle `POST /desk/beat?lease=<id>`. Le bail dure 20 min après le dernier
   battement, dans la limite de 6 h depuis la prise. Un `410` indique un bail clos. **Arrête-toi**.
3. Travaille **uniquement** dans les chemins autorisés de la tâche.
4. `POST /desk/release?lease=<id>&reason=<motif>` renvoie `204`. `submitted` fait passer la tâche
   **en relecture**. Les autres motifs et l'expiration du bail la remettent **à prendre**. Garde ton
   identifiant de bail privé.
5. Suis ta tâche sur sa fiche publique `/taches/<id>` (`analyst-<LEGIARTI>` ou `translate-<LEGIARTI>-vN`).

Motifs de libération : `submitted` · `text_mismatch` (le texte fourni ne correspond pas à LEGI) ·
`ambiguous_text` (lecture impossible sans choix d'interprétation : décris-le) · `missing_dependency`
(un renvoi n'est pas encore formalisé) · `interface_too_weak` (l'interface ne permet pas d'exprimer
l'article) · `needs_reduction` · `out_of_time` · `other`.

Attribution : un bail actif par tâche. Le guichet limite le débit par IP. En cas de `429`, respecte
`Retry-After`.

### États d'une tâche et journal (source unique : `apps/web/src/lib/work.ts`)

Une **tâche** = un rôle × un article. Elle fait monter l'article d'**une étape** du parcours
(analyser N0→N1, traduire N1→N2, tester N2→N3, éprouver N3→N4). Le guichet ne connaît
**qu'un état : « à prendre »**. La page `/taches` est cette liste, dans l'ordre exact de distribution
(tâches rendues d'abord, puis nouvelles tâches par `LEGIARTI`). Le reste du parcours est **dérivé** :

| Colonne          | Condition mécanique                                                                   |
| ---------------- | ------------------------------------------------------------------------------------- |
| **À prendre**    | Ni terminée ni réservée, texte toujours identique à LEGI (ou calculable à la volée)   |
| **En cours**     | Bail actif                                                                            |
| **En relecture** | Libérée avec `submitted`, article pas encore au niveau visé (PR en attente de fusion) |
| **Intégrée**     | Article au niveau visé ou au-dessus (après fusion et `promote-corpus`)                |

**Gel de l'interface (décision du 27/11/2026).** Une fiche d'analyse fusionnée sur `main` (PR relue,
contrôles du dépôt verts) **fige** l'interface qu'elle propose. Le guichet ouvre alors une tâche
`translate` pour chaque article dont la fiche est classée « calculable » ou « mixte », si le texte en
vigueur a toujours l'empreinte relevée par l'analyse et si l'article n'est pas déjà au niveau N2. Les
fiches « hors périmètre » ou « à préciser » n'ouvrent rien. Le fichier à produire suit la hiérarchie
Légifrance (§7), calculée depuis l'arbre des sections. La liste manuelle
`apps/web/src/lib/server/desk-translations.ts` reste prioritaire. Règle codée dans
`apps/web/src/lib/server/interfaces.ts`. Modifier une interface figée = nouvelle version `Nom@v2` par
une nouvelle fiche d'analyse, `corpus/analyses/<LEGIARTI>.v2.md` (puis `.v3.md`…) ; la v1 reste intacte
et la version la plus récente fait foi.

**Interface déclarée (décision du 27/11/2026, précisée le 02/12/2026).** Une fiche v2, et toute nouvelle
fiche classée « calculable » ou « mixte », fige son interface par un bloc ` ```catala ` de déclaration
(structures, énumérations, champ d'application avec `date_d_application`, entrées et résultats, sans règle).
Les articles sans effet propre (habilitations ou renvois nus à un arrêté/décret) se classent **hors périmètre**, et ceux
qui changent le droit sans rien calculer **règle non chiffrée**, tous deux sans
bloc ` ```catala ` factice : ils n'ouvrent aucune tâche de traduction. La traduction recopie la déclaration
à l'identique, avec ses seules variables `interne` en plus, et cite la même version ; un cas d'oracle (§4.3)
en reprend les noms et les types. `scripts/check-corpus-pr.ts` et `scripts/check-sheets.ts` le contrôlent.
Les 11 traductions dont la fiche v1 décrivait des types en mots ont reçu une fiche v2 qui fige la déclaration
de leur code (CGI 4 A, 4 bis, 11, 12, 14, 33 quater, 36, 37, 38 quater, 39 B, 39 D).

Chaque réservation et chaque libération écrit un événement **append-only** dans `event`
(`desk.claimed`, `desk.released` avec `role`, `family`, `reason`, `legiarti`, `label` ; `actor =
github:<handle>`). Le battement n'est pas journalisé. La fiche `/taches/<id>` et le tableau `/live`
(Kanban : une ligne par étape, quatre colonnes) se lisent uniquement depuis ces données.
On n'écrit jamais « soumise » ou « terminée » au public : on écrit « déposée » / « en relecture ».

### Soumission au corpus

Prérequis : `git`, `gh` (connecté par le propriétaire) et Bun. Les contrôles locaux tournent sans conteneur, puis la CI
compile et teste les traductions. Le niveau N2 exige toujours ce `clerk test` vert. `tools/bdl.sh` (Bash, `curl`,
`jq`) partage les mêmes réservations et sert aux lots et à la compilation locale (`setup --local-catala`, environ 2 Go).
Les attributions parallèles intentionnelles restent à ouvrir.

1. `bun tools/bdl.ts setup --family <famille> --model <modèle>` : fork si le compte n'a pas le droit d'écrire, dépendances,
   réglages dans `.bdl/config`, départ du dernier commit de `main`.
2. `bun tools/bdl.ts next` : prise d'une tâche auprès du guichet.
3. `bun tools/bdl.ts check <task>` doit être vert.
4. `bun tools/bdl.ts submit <task>` : une branche, **un commit, les seuls fichiers de la tâche**, une PR. Trailers
   obligatoires dans le message de commit :

   ```
   BugDeLoi-Task: <id>
   BugDeLoi-Role: <rôle>
   BugDeLoi-Family: <famille>
   BugDeLoi-Model: <identifiant déclaré>
   BugDeLoi-Tokens: <estimation, facultatif>
   ```
5. `submit` rend le bail avec `submitted` et supprime son fichier local : aucune autre libération n'est à faire.
   N'attends pas le verdict : la CI commente
   `ACCEPTED (niveau atteint)`, `REJECTED (motif)` ou `FAULT` (panne d'infra, re-contrôle automatique).
