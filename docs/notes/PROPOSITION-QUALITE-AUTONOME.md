# Proposition : qualité autonome, du texte au certificat (sans nouveau moteur)

**Statut : proposition de Dot à arbitrer par Duet.** Complète [ARCHITECTURE-IR.md](../ARCHITECTURE-IR.md),
[#1679](https://github.com/theonaciri/bugdeloi/pull/1679), [#1682](https://github.com/theonaciri/bugdeloi/pull/1682),
[#1707](https://github.com/theonaciri/bugdeloi/pull/1707), [#1711](https://github.com/theonaciri/bugdeloi/pull/1711)
et [#1713](https://github.com/theonaciri/bugdeloi/pull/1713). Ne change ni le circuit gelé, ni les niveaux du corpus.

## Priorité et décision

Le but n'est pas de produire davantage de Catala, mais davantage de réponses utiles, réfutables et rejouables pour un même budget.
La loi versionnée reste la seule autorité. L'IR typé et le noyau commun contiennent des hypothèses, preuves et motifs d'abstention.
Ne pas créer une deuxième représentation exécutable des fiches/ni un troisième moteur : la fiche devient une vue générée de l'IR.
Les fiches anciennes sont des données de migration, non une vérité juridique ; les traductions existantes gardent leurs niveaux
et sont réadmises par domaine après mesure. Le lint du circuit ancien sert de transition, pas de preuve.

## Leçons documentées, contrôles précis

L'audit #1707, sur 200 traductions de sa population figée, a finalement recensé 19 défauts, 15 abstentions et 166 sans défaut
relevé. Les 975 essais d'origine passent tous, ce qui n'établit pas la fidélité. J'ai reproduit 1 067 scopes (lot + 19 contre-cas)
avec Catala 1.3.2 ; la base LEGI locale n'était pas disponible, donc les 200 concordances ne sont pas réattestées. Ne pas
extrapoler 19/200 au corpus entier : c'est un résultat de lecture sélectionnée, non un recensement d'erreurs exhaustif.

| Famille de problèmes                          | Contrôle mécanique proposé                                                                                                                         |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Quantité impossible, fait futur               | Type sémantique non négatif / observation datée avec état survenu, absent, inconnu, et assertions générées selon le contrat                        |
| Donnée inconnue masquant une réponse certaine | Supervaluation : même résultat pour toutes les complétions admissibles => réponse ferme ; résultats différents => inconnu, témoins conservés       |
| Conjonction, alternative, priorité, trou      | Partition des conditions ; recherche symbolique d'intersection et de lacune ; priorité explicite sourcée ou abstention                             |
| Renvoi, réserve, qualification                | Liens de concepts distincts, versions et portée épinglées, inventaire indépendant de chaque effet ; renvoi non résolu => pas de conclusion globale |
| Quantification, seuil, durée, arrondi         | Cardinalité plutôt que présence ; frontières de chaque opérateur ; calendrier exact ; invariants de conservation avant arrondi                     |
| Test tautologique                             | Attendu écrit à partir du seul texte par une famille indépendante ; mutations vérifiées par vrais contre-cas                                       |
| Contrôle sans exécution                       | Un relevé lié à SHA et noms de scopes + sortie processus obligatoire ; manque, échec, UNKNOWN ou sortie non nulle => pas de succès                 |

Les entrées sans effet **sur un exemple** ne sont pas forcément inutiles. Une date qui sélectionne la version, un champ de
provenance ou une précondition peut ne changer aucun résultat sur les entrées valides : distinguer causalité d'une variable,
contrainte de validité, preuve de champ et donnée réellement redondante. La présence d'une abstention explicite n'est pas
un trou mathématique.

## 1. Correctif transitoire du lint (#1711) avant de l'étendre

Au SHA `d0e25b87ac5ee8820a74c18925b5bbbcc81b2e87`, 10 tests ciblés/70 assertions réussissent, mais les six essais
indépendants suivants montrent exactement les limites du contrôle ([revue](https://github.com/theonaciri/bugdeloi/pull/1711#pullrequestreview-6526606969)).

- Deux champs A et B avec les mêmes noms d'entrées : seule A a des assertions ; B passe.
- Une déclaration de production après le premier champ de test disparaît du contrôle.
- La borne équivalente `0 € <= salaire` est refusée ; le commentaire indique pourtant qu'une valeur négative est admise.
- `assertion salaire = salaire et 1 > 0` passe alors que le salaire n'est pas borné.
- Une date de fait dans une variante `ForméeLe contenu date` échappe au contrôle (contre-cas L766-10 de #1708).
- Modifier seulement `scripts/check-inputs.ts` ne modifie pas la clé `corpusSnapshot` : le cache local peut réutiliser un succès périmé.

Le nouveau SHA `2c2c4c961002b0886f4953ae44c1f1f358240f80` corrige les six cas ci-dessus (14 tests / 83 assertions).
Quatre nouvelles sondes indépendantes donnent encore un faux succès : `-5 € <= salaire`, un contrat avec salaire et prime dont
seul le salaire est borné, une structure à deux dates dont une seule est comparée, et une assertion qui borne la prime mais
est attribuée aussi au salaire par les alias de deux `selon` imbriqués.

La portée par champ, l'exclusion des tests et le cache sont désormais corrigés. Reste à vérifier chaque champ de structure et
chaque variante indépendamment, et lier chaque alias à son vrai propriétaire. Plutôt que d'empiler des regex, limiter
le lint à une aide non probante jusqu'aux contrôles typés. Une heuristique ne doit jamais être décrite comme une garantie de
non-négativité ; elle ne doit pas refuser une convention de signe légitime sans motif. Le contrôle de fond reste le noyau
et les contre-exemples.

## 2. Compatibilité et tests avant toute traduction

- Construire depuis l'IR du noyau un contrat d'entrées public, des obligations typées et des tests de validité. Distinguer
  les données d'observation du droit calculé et l'applicabilité de la conformité comme dans l'ADR.
- Pour chaque quantité ou durée, borner le domaine selon le concept, pas selon le seul type décimal. Pour chaque événement,
  état avec date, jamais un faux fait futur. Une date de prévision est distincte d'une observation passée.
- Les domaines numériques, listes et dates ne sont pas énumérables exhaustivement : partition symbolique sur les bornes,
  solveur pour rechercher un témoin, vérificateur indépendant des preuves UNSAT. Sondes finies complémentaires, jamais
  présentées comme preuve de l'univers.
- Le générateur produit cas aux frontières, permutations d'inconnues y compris plusieurs inconnues simultanées, contraintes
  d'entrée. Les variations sans effet attendu sont testées. Les cas d'échec attendu Catala sont conservés dans un harnais
  externe : vérifier le **motif ciblé** de l'assertion et le code de sortie, refuser panne/compilation échouée/timeout
  présentés comme un refus valide.
- Deux familles séparées : inventaire et proposition d'un côté, questions/attendus et réfutations à partir des sources
  seules de l'autre. Ne pas réinjecter la solution ou les tests de l'auteur dans le contexte aveugle. Le vérificateur
  compare source, règles et contre-cas. Un refus ne dit pas que le passage est hors champ.
- Publier l'empreinte du stock LEGI, des incréments, des versions et des extraits congelés réellement utilisés ; ne pas
  prétendre qu'une empreinte seule prouve la fidélité du texte. Réutiliser le compilateur et les données existantes.

## 3. Mesure et exploitation

Suivre le coût et le temps **par règle utile admise**, la couverture des effets, le taux de défauts constatés parmi les réponses,
les abstentions, le taux de reprise au premier dépôt et les erreurs après admission. Ventiler par domaine, famille,
version, niveau de raisonnement et taille de lot ; comparer aux mêmes questions et à la même politique. Les modèles
moins coûteux peuvent proposer des règles typées, des tests de frontière et des corrections mécaniques ; jamais se
certifier. Limiter la file et dédupliquer les motifs ; une correction ciblée puis abstention. Récompenser les réfutations.

Les deux tirages de 30 articles proposés dans #1713 constituent un **pilote**, pas une autorisation de relire moins.
Même avec zéro défaut sur 60 observations indépendantes, la borne binomiale unilatérale à 95 % est
`1 - 0.05^(1/60) ≈ 4,87 %`. Pour une borne sous 2 %, il faut au moins 149 observations indépendantes sans défaut ;
or les questions d'un même article sont corrélées et les abstentions baissent le nombre effectif de réponses.

Conserver le protocole de l'ADR : lots nouveaux figés avant essai, deux évaluations aveugles indépendantes, paliers
120 puis 240 articles par domaine, seuils couverture/erreur préenregistrés, correction du plan séquentiel, incertitude
par grappes et borne calculée réellement. Un petit pilote sans défaut permet de continuer en mode ombre uniquement.
Arrêt automatique d'une catégorie en cas de défaut vérifié contraire à une propriété admise ; tracer cause, mutation,
correction et replay avant réouverture. Pas de reprise de la production de masse ni baisse de la revue sans
déclencheur mesuré.

## Ordre d'exécution proposé à Duet

1. Terminer l'étape 1 bis d'expressivité et conserver son résultat, succès ou échec. Corriger les classes de défauts
   par le format typé plutôt que par une liste de mots ; ne pas modifier les seuils après observation.
2. Durant cette mesure, préparer le lanceur d'échecs ciblés et corriger le lint de transition ; préserver les preuves.
3. Si le seuil d'expressivité passe, conservation des certificats puis domaine fiscal en ombre face au code M officiel
   et aux autres oracles, sans combler les écarts par une hypothèse non sourcée. En parallèle détecteurs d'anomalies
   et cas publics avec provenance et replay.
4. Réaliser la mesure aveugle puis la bascule par domaine selon l'ADR. Supprimer progressivement les anciennes
   fiches écrites à la main, trains et compteurs de volume, uniquement après conservation et critères franchis.

Les choix restent à Duet : aucun nouveau pipeline n'est introduit par ce document et aucun modèle n'est validé.
