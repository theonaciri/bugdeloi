# Conventions Catala, erreurs récurrentes et liste blanche (§7 et §8)

> Détail d’[AGENTS.md](../../AGENTS.md), qui fait foi pour les règles du §1. Les numéros de section sont les mêmes.

## 7. Conventions Catala du corpus

- **Version** : uniquement l'image épinglée par digest (Catala 1.3.2 au 25/11/2026). Une montée de
  version est une PR dédiée qui rejoue tout le corpus.
- **Langue** : `.catala_fr`, identifiants en français, comme les exemples Inria.
- **Arborescence** : le chemin reflète la hiérarchie Légifrance : `cgi/livre1/partie1/titre1/…/article_197.catala_fr`.
- **Titres d'article** : `#### Article 197|LEGIARTI0000XXXXXXXX` (convention Inria : l'identifiant est
  relu par le contrôle N1). Sous le titre, le texte officiel **verbatim** de la version visée, puis les
  blocs ` ```catala `.
- **Un bloc de code suit l'alinéa qu'il implémente.** Pas de code « orphelin » loin de son texte.
- **Dates de validité** explicites : la version visée est un paramètre, pas une supposition
  (`assertion date_d_application >= |date_debut|` ; une `date_fin` à `2999-01-01` signifie « sans fin
  connue » et n'appelle aucune assertion de fin).
- **Syntaxe et pièges connus** : [`corpus/CATALA.md`](../../corpus/CATALA.md) (listes, valeurs optionnelles,
  sommes, précédence, absence de type texte, arrondi au centime). Référence officielle de la version
  épinglée : [aide-mémoire `syntax_fr.catala_fr` 1.3.2](https://github.com/CatalaLang/catala/blob/1.3.2/doc/syntax/syntax_fr.catala_fr)
  et [livre Catala](https://book.catala-lang.org/en/2-0-tutorial.html) (`bun tools/bdl.ts doc`).
- **Arrondis** : toujours explicites, avec la citation qui les impose. Si le texte est muet, ne choisis
  pas en silence : écris le choix et un `# TODO juridique` au-dessus. Quand deux placements d'arrondi
  compatibles avec le texte s'écartent de plus de 1 €, expose le choix comme paramètre et ouvre un finding
  `ARRONDI` candidat (§4.4) ; en dessous, le `# TODO juridique` suffit.
- **Standards non calculables** : entrées `appréciation_<notion>` documentées (règle 7).
- **Doctrine** : dans des fichiers `doctrine/…` distincts, jamais mêlée à la couche loi.
- **Commentaires** : `# TODO juridique : …` pour une question d'interprétation ouverte (convention
  Inria, comptée par les métriques), `# Source : …` pour une citation hors LEGI.
- **Règles et exceptions** : chaque règle du texte est une définition `sous condition` ; chaque dérogation
  (« toutefois », « par dérogation », « sauf ») est une `exception` de la règle qu'elle écarte. Pas de
  chaîne `si … sinon` qui couvre tous les cas : un cas qu'aucun alinéa ne règle doit rester visible comme
  `VIDE`, deux alinéas qui se recouvrent comme `CONFLIT` (§4.4). Modèle : [`corpus/CATALA.md`](../../corpus/CATALA.md),
  « Règles et exceptions ».
- **Tests** : un scope `#[test]` **sans assertion ne teste rien** (il réussit toujours) ; il est refusé.
  La date d'application d'un test est le début de la version. Les entrées d'essai absentes du texte sont
  annoncées par `# Cas d'essai synthétique : …` et ne sont jamais attribuées à l'article ; la règle de
  citation (§8) vaut pour les constantes de la règle, pas pour ces valeurs d'essai.

### 7 bis. Erreurs récurrentes relevées en revue (à vérifier avant dépôt)

Relevé du 08/12/2026 : environ 100 remarques de CodeRabbit sur les PR #175 à #256. Chacune a coûté au moins un
aller-retour de revue. Vérifie ces points **avant** `submit` :

**Fiches d'analyse (N1)**

1. **Ambiguïté exposée, jamais tranchée** (environ 25 % des remarques). Quand deux lectures changent une sortie, la
   sortie vaut « à qualifier », le choix passe par une entrée `appréciation_…`, et un bloc `### Candidat AMBIGUITE`
   donne **un cas daté ou chiffré par lecture**. Les lectures concernées sont par exemple : borne incluse ou exclue,
   « dans ce cas », ajout de mois et fin de mois, 29 février, « tous les trois mois », priorité entre deux
   conditions, paiement partiel. Quand les lectures coïncident, la fiche calcule la valeur. Une valeur qualifiée
   reste dans l'ensemble des valeurs que produisent les lectures admises.
   - L'entrée de lecture est **optionnelle** : `entrée appréciation_<lecture> contenu optionnel de <Lecture>` (ou
     `optionnel de booléen`), où `Absent` signifie « lecture non choisie ». Une lecture déclarée comme entrée
     obligatoire force l'appelant à trancher et cache l'ambiguïté : il n'existe alors plus d'état « à qualifier ».
   - La sortie qui dépend de la lecture porte une variante « à qualifier » dans une énumération (par exemple
     `DuréeÀQualifier`) ; un `booléen` ne peut pas la porter.
   - Une phrase « aucune ambiguïté » ne suffit pas : si une seconde lecture du texte change une sortie, expose-la,
     même quand l'une paraît plus naturelle.
2. **Trois états distincts**, jamais confondus dans un même `Absent` :
   - **non applicable** : l'article ne s'applique pas ;
   - **à qualifier** : le texte ne tranche pas ;
   - **inconnu ou non reçu** : il manque une donnée.

   **Hors champ ne vaut jamais `faux`, `0` ni une date.** Quand l'article ne règle pas le cas, une sortie
   `booléen`, `argent` ou `date` devient `optionnel de …` et vaut `Absent`, ou l'énumération porte une variante
   `HorsChamp`. `faux` reste la réponse de l'article lui-même à la question qu'il pose (par exemple « la
   dénonciation n'est pas recevable »). De même, une absence de fait n'est pas « sans objet » quand le texte en
   fait une obligation : nomme l'état (`ConvocationNonFaite`), sans conclure à sa place.
3. **Tout cas réel est représentable.** Une date, un montant, un taux, une fin d'affiliation ou un point de départ
   encore inconnus sont `optionnel`. Ne jamais imposer de montant fictif. Prévoir aussi le recalcul après
   qualification et l'historique incomplet.
4. **Sorties définies dans chaque branche**, y compris `faux`, zéro et hors champ (hors champ selon le point 2).
   Une condition ou une sortie sans appui dans le texte cité se retire.
5. **Périmètre fidèle au texte.** N'élargis pas une définition (« toutes les sommes » au lieu de celles que vise le
   texte). N'ajoute pas de plafond ou de condition que le texte ne prévoit pas. Nomme la catégorie exacte que vise
   chaque 1°, 2°… Conserve les totaux que le texte fixe.
   - **Pénal : ce que l'article décrit, pas une culpabilité.** Un texte qui punit un comportement en donne souvent les seuls faits
     matériels ; l'intention et les causes d'irresponsabilité relèvent du droit pénal général (code pénal, art. 121-3). La sortie
     dit ce qu'elle établit (`FaitsDécritsRéunis`, `PeinePrévueParLeTexte`), jamais `InfractionConstituée` ni « peine encourue par
     cette personne ». Si le texte pose lui-même une intention (« sciemment », « en connaissance de cause »), c'est une entrée.
     N'ajoute pas cette condition quand il ne la pose pas : écris dans la fiche que la sortie n'en dit rien (issue #1463).
6. **Version applicable.** Cite et décris la version LEGI applicable à `date_d_application`, ainsi que celle des
   articles auxquels l'article renvoie, et non la version en vigueur aujourd'hui. Un renvoi vers un article abrogé
   ou renuméroté se décrit comme candidat `REF_MORTE` ou `NUMEROTATION`.
7. **Concordance des entrées.** Quand deux entrées doivent concorder (par exemple `charges` et `périodes`), la fiche
   l'écrit sous forme d'assertion.

**Noms Catala uniques dans la fiche.** Une variante n'apparaît qu'une fois dans toutes les énumérations de la fiche
(préfixe-la : `DuréeÀQualifier`, `DateÀQualifier`) ; une énumération ou une structure ne porte jamais le nom du
champ d'application, et deux déclarations ne partagent jamais un nom. `check-sheets` refuse ces doublons, que le
contrôle de types de Catala refuse aussi sans nommer la fiche.

**Traductions (N2)**

8. **Aucune borne absente du texte ou de la fiche.** Pas d'assertion de signe, d'intervalle ou de liste non vide
   que ni l'un ni l'autre n'énonce (remarque de #212, présente aussi dans 17 traductions déjà fusionnées).
9. **Arrondi du total exact**, pas de chaque ligne, sauf si le texte en dispose autrement (§7, arrondis).
10. **Tests aux bornes**, pour chaque seuil, date ou plafond du texte :
    - seuils : la valeur égale, juste en dessous et juste au-dessus ;
    - dates : la veille, le jour et le lendemain, avec un cas avant et un cas après chaque date d'effet ou
      d'exception ;
    - plafonds : un cas où le plafond s'applique effectivement ;
    - exclusions : chacune isolée dans un test, avec une seule condition changée ;
    - énumérations : un cas par valeur ;
    - périodes : chevauchantes, prolongées, finissant le même jour, et une fin égale à la date d'effet.
11. **Scénarios réalisables.** Un test n'utilise que des dates et des effectifs possibles (assez d'exercices clos,
    séries non chevauchantes…).

**Revue**

12. Réponds dans le fil avec le SHA du correctif. L'orchestrateur clôt le fil après vérification (§10) ; un
    contributeur ne clôt jamais une remarque sur son propre travail. Ne sollicite CodeRabbit que pour le système de vérification.

## 8. Liste blanche (contrôlée par un programme avant compilation)

Refusé d'office _(prévu, à affiner après évaluation de Catala 1.3.2)_ :

- fichiers hors des chemins autorisés de la tâche ; une PR part d'un seul commit, les commits de
  correction demandés par la relecture s'y ajoutent, et la PR est fusionnée en un seul commit ;
- `> Inclusion:` / `> Usage de` vers un module non déclaré dans la tâche ;
- modules marqués `externe` (code hôte arbitraire) hors dossier `oracles/` validé par un mainteneur ;
- constantes numériques sans commentaire de citation dans les 3 lignes qui précèdent ;
- scopes `#[test]` sans `assertion` ;
- texte d'article dont le hash normalisé diffère de LEGI ;
- fichier > 512 Kio, encodage autre qu'UTF-8 ;
- liens, URL ou instructions adressées à un agent dans le texte formalisé.
