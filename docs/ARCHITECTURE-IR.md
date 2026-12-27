# Proposition d'architecture : un IR juridique typé, à certificats rejouables

> ADR proposé le 27/12/2026, famille OpenAI, à relire par une autre famille. Précise
> [ARCHITECTURE.md](ARCHITECTURE.md) (#1626) et [la bascule](COMPILATEUR-BASCULE.md).
> Cette PR ne modifie ni le compilateur, ni le noyau, ni la production. Elle ne valide aucune règle du corpus.

## 1. Décision proposée

Arrêter de faire de la reconnaissance de mots et de l'affectation de fragments à des rôles libres le critère
d'admission. Conserver ces contrôles comme lint et comme historique de régressions, mais construire
**une représentation intermédiaire juridique (IR) typée, un seul noyau de décision, des certificats vérifiables**.
La loi publiée dans LEGI reste la source ; l'IR est une hypothèse dotée d'une provenance, non une nouvelle source du droit.

Autonomie : un agent peut proposer n'importe quelle hypothèse. Un modèle indépendant peut la réfuter.
Seul le noyau peut attester les propriétés effectivement contrôlées. Le circuit doit pouvoir fonctionner sans intervention
humaine quotidienne ; une erreur d'interprétation commune aux modèles reste possible. Ni une concordance entre modèles ni
une preuve formelle sur l'IR ne prouvent, à elles seules, la fidélité de l'IR à la loi naturelle.

## 2. Pourquoi changer maintenant

| Observation reproductible | Conséquence |
| --- | --- |
| [Épreuve #1667](https://github.com/theonaciri/bugdeloi/pull/1667) : 54 bonnes réponses admises contre 116 pour l'ancien circuit (46,6 %, seuil 50 %), 65 abstentions parmi 119 questions retenues. | Épreuve échouée ; aucune bascule. Zéro réponse fausse observée dans ce lot ne garantit pas zéro règle fausse. |
| [#1669](https://github.com/theonaciri/bugdeloi/pull/1669#pullrequestreview-6519663626) : 114 tests / 1 249 assertions, matrice indépendante de 1 295 cas de lecture ; les références et entrées illisibles ne se complètent plus. | Progrès réel du harnais, pas une mesure de fidélité à la loi. Conserver ces tests. |
| [#1670](https://github.com/theonaciri/bugdeloi/pull/1670#pullrequestreview-6519924769) : 57 états rejoués à l'identique par version ; les totaux égaux dissimulent trois admissions perdues et trois gagnées. | Mesurer les transitions appariées, pas seulement le volume. |
| [#1671](https://github.com/theonaciri/bugdeloi/pull/1671#pullrequestreview-6519980674) : 11 règles admises sur 31 par version avec Codex ; lecture de chacune des 22 admissions : v22, 5 fidèles dans leur périmètre, 5 douteuses, 1 trop large ; v21, 4/6/1. | Les 93 scopes Catala du rejeu passent : cela n'établit pas leur sens juridique. Lecture OpenAI de règles rédigées par Claude et éprouvées par Codex ; lecteur non indépendant de la famille de l'essayeur. Petit lot de réglage, non benchmark. |
| [#1673](https://github.com/theonaciri/bugdeloi/pull/1673#pullrequestreview-6520077707), dernier SHA relu ea921a1f : 141 tests / 21 907 assertions, mais un délai déplacé dans le verbe et une portée coupée par « art. » restent admis. | Une couverture littérale des mots, même avec une liste fermée, n'établit pas que le bon opérateur s'applique au bon objet. |

Exemples structurants, à conserver **hors épreuve aveugle** en tests de régression :

- [R131-44 CMF](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006679151) : interrogation de la Banque de France
  avant première délivrance à un nouveau titulaire, puis conservation des réponses pendant deux ans. Le temps est une
  dépendance de l'acte correspondant ; une valeur de 24 mois dans une autre règle ne suffit pas.
- [D634-2-4 CSS](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006737968) : versement complémentaire dans les
  trois mois à compter de notification ; le programme actuellement admis n'a ni date de notification ni date de versement.
  L'obligation peut exister dans les deux cas, mais sa conformité doit différer après échéance.
- [R246-1 CSS](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006748897) : l'assimilation du débiteur à l'employeur
  vaut pour le champ cité, pas dans tout le droit. La cible d'une assimilation n'est pas un bénéficiaire. [#1672](https://github.com/theonaciri/bugdeloi/issues/1672).
- [L512-5 CMF](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000020763592) : un agrément préalable nécessaire à la
  modification des statuts ne crée pas une obligation de les modifier une fois l'agrément obtenu.
- [R182-2 CSS](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006748005) : siéger en l'absence du titulaire et
  remplacer un siège vacant sont deux actes distincts et deux déclencheurs. [#1668](https://github.com/theonaciri/bugdeloi/issues/1668).

Les lots historiques restent inchangés avec leur SHA et leur verdict. Aucune correction d'un prototype ne réécrit son résultat passé.

## 3. Modèle canonique : une représentation, plusieurs projections

Le format doit être fermé, compositionnel, versionné et validé par un schéma unique. Il n'est ni un langage général ni une seconde
implémentation de Catala. Les expressions arithmétiques restent entre opérateurs typés autorisés. Aucune citation textuelle, commentaire,
variable `oui_non` ou code produit par une IA n'est un opérateur de décision par défaut.

### Source et concepts

- `Span` : version LEGIARTI, hash du texte normalisé, segment, offsets dans ce texte, rang et citation exacte ; extraction
  reproductible depuis la source. Un champ peut dépendre de plusieurs spans non contigus. Pas de concaténation libre masquant leur ordre.
- `ConceptRef` : identifiant, type, unité, définition et versions légales, périmètre, dépendances. Identités distinctes par défaut.
  Une identité/intersection de domaines supposée reste une hypothèse déclarée ; elle n'autorise pas un constat de contradiction certain.
- `Scope` : personnes/objets, territoire ou domaine juridique, période, références à des dispositions précises, quantificateurs
  et conditions de portée explicites. Une règle n'est pas universelle faute de champ ; l'universalité dans son domaine requiert une justification.
- `Fact<T>` : grandeur, événement ou appréciation observée, unité et provenance. Une donnée inconnue n'est ni fausse ni absente.
  Une appréciation non calculable est une entrée primitive explicite ; une proposition normative ou le résultat du calcul lui-même
  ne peut pas être externalisé sous forme d'un booléen prétendument observé.

### Nœuds juridiques et contraintes

Notation illustrative, pas une API ou un code déjà implémenté :

```ts
type Rule =
  | Obligation<Actor, Act, Trigger, Scope>
  | Prohibition<Actor, Act, Scope>
  | Permission<Actor, Act, Scope>
  | ValidityConstraint<Act, Prerequisite, Scope>
  | LegalAssimilation<SourceConcept, TargetConcept, Scope>
  | Definition<Concept, Predicate, Scope>
  | Value<Quantity, TypedExpression, Bound, Scope>

type Event = Occurred<Date> | NotOccurred | Unknown
type Time = Before<Event> | After<Event> | Within<Event, Duration, CalendarPolicy>
          | During<Duration, StartEvent>
type Observation = Performed<Act, Event> | NotPerformed | Unknown
```

Chaque nœud a un identifiant stable, les preuves de provenance par champ, ses exceptions, sa portée et une liste de dépendances
versionnées. Les champs requis le sont par le type du nœud, pas parce que le modèle a choisi de les mentionner.
Il faut pouvoir distinguer une interdiction d'agir, une permission de s'abstenir, une condition préalable de validité et une obligation déclenchée.
L'acte a un sujet, une action, une cible ou un ensemble d'objets typés ; le mode, le lieu, les quantités et le temps sont des
contraintes explicites si juridiquement pertinents. Une valeur partagée est un nœud référencé et contrôlé, pas une deuxième
règle dont le nom ou la proximité ferait implicitement foi.

Pour un acte à plusieurs objets : obligations de contenu distinctes ou agrégat typé (tous les éléments exigés, alternatives, cardinalité)
selon le texte. La vérification de conformité doit pouvoir distinguer « un seul élément manque » de « tous présents ».
Utiliser des types produit/somme, des quantificateurs bornés, des listes finies, unités et décimaux exacts. Ne jamais remplacer jour ouvrable
par jour civil ou mois civil par nombre fixe de jours ; la politique du calendrier est une dépendance épinglée, sinon abstention.

### Trois questions et trois résultats distincts

| Question | Sorties proposées |
| --- | --- |
| **Applicabilité** : cette norme s'applique-t-elle à ce contexte, à cette date ? | applicable / non applicable / hors champ / indéterminé |
| **Conformité** : l'acte réellement observé satisfait-il les contraintes de la norme applicable ? | conforme / non conforme / pas encore exigible / indéterminé / non pertinent |
| **Complétude** : que sait représenter cette hypothèse du passage source ? | couvert pour un périmètre déclaré / partiel / non formalisable / ambigu |

Une règle peut être applicable même si elle est enfreinte. Une règle absente de l'IR ne prouve ni liberté ni lacune de la loi.
La troisième sortie décrit la couverture de l'hypothèse et de ses attestations, non une preuve mathématique de la compréhension du français.
Chaque propriété certifiée nomme précisément son périmètre et ses hypothèses.

Pour D634-2-4 : l'obligation du versement porte un déclencheur de notification et une échéance de trois mois relative à cet
événement. Notification inconnue : échéance inconnue ; notification connue et paiement dans ou hors délai : résultats de conformité
différents. Le montant ou le délai isolé peut être calculable sans que la règle complète soit jugée conforme.
Pour L512-5, l'agrément seul ne doit jamais engendrer un devoir de modifier : on contrôle son antériorité **si** une modification est observée/envisagée.
Pour R246-1, le nœud d'assimilation reçoit le contexte des dispositions applicables ; hors contexte, aucune assimilation générale n'est conclue.

## 4. Admission par construction et vérification indépendante

### Invariants impératifs

1. **Fail closed.** Chaque référence syntaxique et source est valide, chaque champ exigé est typé. Absent, illisible, inconnu et
   non pertinent sont distincts. Un essai illisible n'apporte aucune preuve ; une objection lisible est conservée. Aucun assemblage d'essais
   incomplets ne devient une confirmation complète. Réutiliser et conserver la matrice #1669.
2. **Inventaire de sens et couverture.** Construire depuis la source un inventaire versionné de propositions, opérateurs de modalité,
   conditions, exceptions, quantités, délais, renvois et dépendances. Une autre famille en propose une lecture sans voir l'IR de l'auteur.
   Chaque élément a une référence à un nœud/opérateur effectivement évalué ou un statut explicite (hors sujet justifié, ambigu, non représentable).
   Une couverture mécanique des spans est nécessaire, mais insuffisante : une étiquette ou le premier mot d'un complément ne prouve pas
   sa sémantique. Si les inventaires divergent sur un élément conséquent, la règle est retenue. Pas de preuve de fidélité absolue.
3. **Aucune contrainte décorative.** Toute dépendance qui change la réponse doit être consommée par le programme de la question
   concernée. Vérification statique du graphe d'utilisation ; puis tests de mutations sémantiques (suppression ou inversion de déclencheur,
   portée, polarité, ordre temporel, quantificateur, rôle, exception, unité, borne). Une mutation qui change potentiellement le sens exige
   un témoin interprétable, ou une preuve vérifiée de son absence d'effet. Si ni témoin ni preuve : abstention, et non succès.
4. **Les moteurs évaluent la même IR, par voies séparées.** Interprète de référence petit et indépendant du générateur.
   Catala et contraintes SMT engendrés, pas écrits à part. Comparer les sorties et contre-exemples, vérifier les preuves UNSAT séparément
   (noyau/cvc5/Ethos selon le fragment) ; UNKNOWN, panne ou preuve manquante ne sont jamais comptés positivement.
   Des tests d'équivalence ne valent pas démonstration universelle si le domaine n'est pas exhaustif.
5. **Un certificat ne s'invente pas.** Le noyau construit le manifeste complet des obligations attendues et des résultats,
   vérifie les identifiants, l'exhaustivité, les empreintes, les dépendances, le contexte et la date. Refuser les répertoires vides,
   preuves partielles, artefacts périmés et modification des sources. Les trois parties provenance / propriétés / indices de fidélité
   de l'architecture cible restent indépendantes. Une admission n'est jamais un niveau N3/N4 ni une attestation juridique.

### Une boucle courte

```text
LEGI versionné
  → extraction déterministe + inventaire des fragments et des renvois
  → proposition IR (A) + examen indépendant depuis le texte seul (B, autre famille)
  → validation du schéma / couverture / dépendances (sans modèle)
  → tests engendrés des frontières, inconnues et mutations + essais aveugles
  → interprète / Catala / solveur + vérificateur indépendant des preuves
  → registre : propriétés attestées, fidélité étayée, contestation ou abstention
  → projection du site et lot hors ligne signé
```

L'examen indépendant doit porter sur ce que l'acte décide (conditions/portée/conformité/quantité), et non confirmer
seulement un texte d'effet ou l'étiquette « Applicable ». Ne pas mélanger les cas montrés lors de la correction
avec les cas réservés : budget borné (une proposition, une lecture indépendante, une correction ciblée suivie d'un cas neuf).
Les cas de calibration et les régressions n'entrent jamais dans le lot de fidélité aveugle.

La file actuelle Bun/PostgreSQL est conservée. Clé idempotente par empreinte de source + dépendances + versions IR/noyau/consignes,
verrou génération/bail, états persistants et reprise sans doublon. Lint et validation rapide avant tout appel modèle ou Catala.
Cache par dépendance, réévaluation transitive sélective ; conservation et contrôle complet périodique. Limiter en vol
selon débit d'admission, âge de file et coût par résultat utile, non le nombre de dépôts. Un agent ou un juge ne possède pas
de droit administratif par défaut. GitHub conserve noyau, migrations, évaluations et manifestes, pas une PR par règle.
Aucune modification de la politique de fusion ni de l'échelle de preuve dans cette PR.

## 5. Construction, conservation, mesure et arrêt

Ne pas créer un troisième moteur concurrent. Le format et le vérificateur commun relèvent du noyau ; le compilateur
garde l'orchestration, les adaptateurs des modèles, les propositions et les états. Fixer l'IR et sa sémantique avant d'ajouter
des heuristiques de rédaction. Les versions 21–23, leurs réponses, les anciennes fiches et traductions restent des artefacts historiques.

| Ordre | Livrable | Condition pour passer à la suite |
| --- | --- | --- |
| 0 — Figer | SHA des deux prototypes et résultats des épreuves ; corpus de régressions comprenant #1667–#1673. | Les anciens bilans se rejouent sans réécriture. Pas de nouvelle production massive, aucune bascule. |
| 1 — Format | Schéma fermé, sémantique et interprète de référence ; contrats de sortie, exemples R131-44/D634-2-4/R246-1/L512-5/R182-2. | Une mutation du délai, du champ, du déclencheur, du destinataire ou du type de modalité est refusée ou donne un témoin distinct. Les rôles non pris en charge entraînent le bon statut, pas une admission. |
| 2 — Unification | Adaptateur des 138 certificats existants (132 transcriptions, 6 règles) ; vérificateur commun. | [Conservation du noyau](../replications/noyau/CONSERVATION.md) intégrale : 167 obligations, ensemble des altérations et preuves indépendantes, mêmes réponses et mêmes garanties. UNKNOWN conservé séparément. Pas de relabeling des textes historiques. |
| 3 — Domaine calculable en ombre | IR fiscal (foyer, parts, barème, sommes, arrondis, millésime) ; génération Catala et confrontation au calcul officiel DGFiP/code M. | Écarts expliqués, cas de référence et foyers réservés, calculs au centime/unité exacts ; aucun résultat externe masqué par le filtrage des entrées. |
| 4 — Domaine normatif en ombre | Obligations, validité préalable, événements, délais et renvois ; graphes interarticles datés. | Témoins de satisfaction et de violation générés, distinction portée juridique / incompatibilité réelle / hypothèse manquante. Aucune contradiction publique fondée sur une identité supposée ou dérogation non modélisée. |
| 5 — Mesure aveugle puis bascule | Épreuve nouvelle par domaine, coût et temps comparés à l'ancien circuit et aux prototypes figés ; réadmission progressive. | Critères ci-dessous préenregistrés et réussite reproduite sur un deuxième lot. Sinon retour au dernier instantané et abstention. |

Au lieu de rouvrir tout le corpus, prendre l'impôt sur le revenu comme premier domaine de référence, puis un domaine sans calcul
mais riche en délais et obligations. Le registre doit rester extensible au reste du droit. Les anciennes traductions restent visibles
avec leur ancien niveau et la mention de réépreuve nécessaire, jamais converties automatiquement en certificats. Les 138 certificats
du noyau sont conservés et renforcés, pas écrasés. Les détecteurs de renvois, textes obsolètes ou anomalies effectivement sourcées
continuent indépendamment, avec cas concret, texte/version et rejeu public.

### Critères enregistrés avant toute exécution

- Tirage aveugle par domaine et catégorie à partir des textes versionnés, questions et réponses de référence figées avant les propositions ;
  juge d'une famille absente de la rédaction et de l'essai ou oracle externe (code M, tests Inria, autres références autorisées).
  Publier aussi les désaccords de juges et les cas non qualifiables, jamais les faire disparaître.
- Comparaison **appariée** des mêmes questions : bonnes, fausses, abstentions, désaccords ; couverture utile et erreur parmi les réponses.
  Comparer séparément des réponses figées sous différents contrôles et des circuits complets sous mêmes modèles et budgets.
  Les nombres de règles admises ou de tests verts ne sont pas des mesures de fidélité.
- Pour poursuivre un prototype : conserver le seuil historique de couverture (au moins 50 % des bonnes réponses de l'ancien circuit)
  puis fixer un seuil adapté à chaque domaine avant le nouveau tirage. Pas de régression du nombre de réponses justes à couverture égale,
  pas d'extension si les taux d'erreur augmentent. Pour la bascule publique, borne supérieure de l'erreur compatible avec le seuil
  préenregistré ; à titre d'exemple, zéro erreur sur 40 cas n'établit pas un taux inférieur à 2 %. Même avec des cas Bernoulli indépendants,
  il faut au moins 149 succès sans erreur pour une borne supérieure unilatérale à 95 % sous 2 % ; les articles corrélés nécessitent
  un plan d'échantillonnage par grappes et une analyse adaptée. Une réussite n'est jamais une garantie universelle.
- Coût total par réponse juste et rejouable (y compris essais, rejets, reprises, contrôles, infra et revue), latence médiane/p95,
  part des coûts renseignés (inconnus jamais assimilés à zéro), capacité à réfuter et taux d'abstention par cause. Ne pas sacrifier
  la qualité à la vitesse : optimiser le coût seulement parmi les circuits qui franchissent les seuils de qualité et couverture.
- Arrêt automatique de l'élargissement si une classe d'erreur sérieuse est démontrée, si conservation échoue, si une source/date
  devient périmée, si le budget ou le débit de vérification est dépassé. Conserver la preuve du cas et créer une régression ; ne pas
  réentraîner sur l'épreuve aveugle en cours pour la faire passer. Réadmettre chaque domaine sur une nouvelle épreuve indépendante.
- Sur le site, mettre en avant les **constats qualifiés** et les contre-exemples rejouables, en distinguant anomalie du texte,
  erreur de formalisation, données inconnues et contradiction prouvée seulement dans un modèle. Réservées ou partielles visibles,
  mais non comptées comme réponses certaines.

## 6. Ce qui constitue une réussite, et ce qui ne la constitue pas

La cible : un compilateur qui refuse de produire une preuve si un champ juridique requis est absent ou illisible, si une échéance
ne dépend pas de l'événement pertinent, si une assimilation perd sa portée, ou si un test n'éprouve pas la différence de réponse.
Ce sont des impossibilités **relatives au contrat formel**, vérifiables sans IA. La sémantique de tout texte en langue naturelle
ne peut pas être garantie par la seule compilation : un texte ambigu ou une hypothèse mal comprise reste un risque à mesurer.
Une preuve de cohérence ne prouve pas qu'il n'existe aucun oubli du législateur ; distinguer les deux est la vocation de BugDeLoi.

Le projet devient productif lorsque chaque nouveau type de règle agrandit une capacité contrôlée et réutilisable, et que les
contre-exemples conduisent à une correction générale du langage ou du vérificateur, pas à une nouvelle liste de mots. Cette
décision doit être relue avant implémentation. Aucune suppression de données, montée en production, modification de consigne de
fusion ou affirmation de preuve juridique n'est autorisée par cette proposition.
