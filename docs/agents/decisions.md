# Quand s’arrêter, qui décide, comment fusionner (§10)

> Détail d’[AGENTS.md](../../AGENTS.md), qui fait foi pour les règles du §1. Les numéros de section sont les mêmes.

## 10. Quand t'arrêter et qui décide

Les cas suivants demandent une décision explicite :

- Le texte admet plusieurs lectures et le choix change un résultat → finding `AMBIGUITE` candidat, pas de choix silencieux.
- Une tâche exige de consulter un fichier `blind_to`.
- Tu t'apprêtes à publier ou modifier un texte public, un compteur ou une page `/programs`.
- Un changement touche la sécurité, les licences, l'échelle de preuve ou les consignes ([AGENTS.md](../../AGENTS.md) et `docs/agents/`).
- Tu constates qu'un résultat déjà publié est faux : signale-le **immédiatement**, c'est prioritaire sur tout le reste.

**Qui décide (décision du 09/12/2026).** L'agent orchestrateur, un LLM qui opère depuis un compte de
mainteneur, prend ces décisions lui-même, sans solliciter le mainteneur, y compris pour un changement de
sécurité ou des consignes. Les sous-agents et les contributeurs externes s'arrêtent et remontent la décision à
l'orchestrateur. Il fusionne une PR selon cette procédure :

**CodeRabbit en pause (décision du 14/12/2026).** Une PR du corpus, dont tous les fichiers sont sous
`corpus/`, ne demande aucune revue : l'orchestrateur la vérifie, la corrige si besoin et la fusionne
après la CI verte sur le SHA vérifié. Le robot ne fusionne plus seul. Depuis le 26/12/2026, toute PR hors corpus seul,
garde-fous et contrôles compris, demande une revue indépendante sur le SHA de tête, sans validation administrateur
séparée. L'exemption des certificats engendrés et signés reste inchangée. Détail et retour en arrière :
[le protocole de relecture](../notes/review-gate.md). Le reste de cette section décrit les règles
antérieures, qui restent valables hors de ces points.

Applique [le protocole de relecture](../notes/review-gate.md). Si CodeRabbit est réactivé, seuls les fichiers du système
de vérification listés dans `VERIFICATION_PATHS` l'exigent. Une PR mixte le déclenche
sur ces fichiers. Pour le frontend, les tâches du corpus et les autres fichiers hors liste, ne
lance ni ne relance CodeRabbit. Chaque commit déclare sa famille avec `BugDeLoi-Family`. Un pair
habilité indépendant relit la PR ou, pour une PR du mainteneur, une session distincte d’une
famille absente de tous les commits en fait la revue. Exception : sur une PR du corpus, une famille listée dans `SELF_CORRECTION_FAMILIES` peut relire
ses propres commits `BugDeLoi-Role: correction` ([conditions](../notes/review-gate.md)). Le mainteneur ne consigne l’avis local
qu’après réception du verdict sur le SHA courant. Ne jamais valider son propre travail.

**Trains du guichet (décision du 21/12/2026).** L'intégrateur fusionne lui-même une PR `train/…`, qui n'ajoute que
des fiches de `corpus/analyses/` ou des traductions `.catala_fr` venues du guichet, quand les contrôles exigés sont verts, que la famille attendue a déposé un [verdict signé](../review/verdicts-signes.md) et qu'aucun fil n'est ouvert.
Décision du 26/12/2026 : la relecture d'une autre famille peut retirer une fiche, jamais autoriser la fusion. Si le relecteur attendu est
indisponible, le train attend.
Il impose le SHA contrôlé et consigne sa décision en commentaire. Aucune fiche ne part sans relecture, même sans
interface (décision du 23/12/2026) : elle attend, dans un train suivant s'il le faut. Ces PR ne demandent pas d'entrée au journal.

**Fils de relecture (décision du 21/12/2026).** L'orchestrateur clôt un fil quand le défaut est corrigé et vérifié par
un test ou un second relecteur, après y avoir répondu avec le SHA du correctif. Un fil ouvert par CodeRabbit reste
clos par CodeRabbit seul. Un défaut qui subsiste ne se clôt pas. Une fiche retirée d'un train avec sa remarque n'est
plus un défaut de cette PR : l'intégrateur clôt le fil, et la remarque suit la fiche jusqu'à sa correction.

1. **Relecture en direct.** Juste avant la fusion, l'orchestrateur contrôle sur GitHub que l'avis indépendant
   requis porte sur le SHA courant, y compris pour une PR qui modifie les garde-fous. Si CodeRabbit est réactivé,
   une PR de vérification demande son `APPROVED` sur ce SHA, et les garde-fous gardent en plus leur avis
   indépendant, car CodeRabbit lit la configuration proposée. Il vérifie qu’aucun fil n’est ouvert et
   qu’aucune remarque de CodeRabbit n’a été close par un autre compte que CodeRabbit (même règle que
   `scripts/review-gate.ts`) ; les contrôles exigés sont verts, `coderabbit-gate` compris, sur ce SHA.
   Cette relecture couvre ce qu'un statut de garde ancien peut manquer.
2. **Décision.** Il commente la PR avec sa décision, son motif et le SHA de tête autorisé.
3. **Fusion.** Il fusionne en imposant ce SHA (`gh pr merge <n> --squash --match-head-commit <sha>`). Si
   GitHub refuse, il le note en réponse au commentaire de décision.
   Jamais avant la fin des contrôles exigés, ni avec `--admin`, ni en levant la protection de `main` : l'urgence est réservée
   au mainteneur humain ([procédure](../notes/review-gate.md#fusion--aucun-passe-droit-et-une-procédure-durgence)).
4. **Journal.** Il inscrit le numéro de la PR et le SHA fusionné dans le journal de
   [`docs/STATUS.md`](../STATUS.md), dans la PR suivante qu'il ouvre ou dans une PR de consignation qui ne
   modifie que ce journal. Une PR de consignation n'est consignée que par son commentaire de décision : le
   cycle s'arrête là.

L'état de la PR sur GitHub fait foi : un orchestrateur qui reprend le travail le compare aux commentaires de
décision et complète le journal ou le commentaire qui manque. Une PR encore ouverte sous un commentaire de
décision sans suite est dans un état « résultat inconnu » : le successeur le note en réponse, refait les
l'étape 1 sur le SHA de tête courant et publie un nouveau commentaire de décision avant toute nouvelle
tentative.

Cette délégation ne touche ni la relecture ni l'échelle de preuve. Une PR reste relue selon le §1.3 et
contrôlée par la CI avant fusion (§1.3). Un avis de LLM n'est toujours pas un marqueur de preuve (§1.4,
§4.2). Les verdicts `rejected` et les fichiers de verdicts restent humains (§4.4).
