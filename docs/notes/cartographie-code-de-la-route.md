# Cartographie du Code de la route (CR)

> Cartographie de travail, pas un avis juridique. Aucun niveau de preuve (§4.1 d'AGENTS.md) n'est atteint par ce document : il prépare des tâches `analyst`, `translate` et `oracle`. Les classements sont des propositions à relire.

## 1. Source, méthode et requêtes

- **Source** : DILA, base LEGI, Licence Ouverte 2.0. Texte `LEGITEXT000006074228` (sigle `CR`).
- **Base consultée** : `bugdeloi_codes_eval` (isolée, lecture seule). Stock LEGI du 08/11/2026 et incréments jusqu'au lot `LEGI_20261210-221953.tar.gz`. Date de projection `legi_state.as_of` = **2026-12-11**, notée `D` ci-dessous.
- **Règle « en vigueur »** (AGENTS.md §9.2 bis, équivalent SQL de `articleInForce()`). On ne filtre jamais sur `etat = 'VIGUEUR'` seul. `NEVER_IN_FORCE_ETATS` = `ANNULE`, `NON_VIGUEUR`, `MODIFIE_MORT_NE` (`packages/core/src/legi.ts`). Une version est en vigueur si :

```sql
with d as (select as_of D from legi_state where text_id = 'LEGITEXT000006074228'),
a as (
  select a.*,
    (coalesce(etat,'') not in ('ANNULE','NON_VIGUEUR','MODIFIE_MORT_NE')
     and not (coalesce(etat,'') = 'MODIFIE' and (date_fin is null or date_fin = '2999-01-01'))
     and date_debut <= (select D from d)
     and (date_fin is null or date_fin = '2999-01-01' or (select D from d) < date_fin)) as inforce,
    upper(substr(num,1,1)) as pre
  from legal_article a where text_id = 'LEGITEXT000006074228')
```

- **Définitions des comptes.** Chaque version d'un article a sa ligne et son `LEGIARTI`. « En vigueur » = ligne avec `inforce`. « Historique » = toute autre ligne (abrogée, modifiée, à venir...). Les 1 174 numéros d'articles en vigueur n'ont chacun qu'une version en vigueur.
- **Rattachement des historiques à l'arbre.** Les versions historiques n'ont pas de `section_id` (l'arbre est daté à `D`). Pour les ventiler par livre ou titre, on les rattache à la section de la version en vigueur de même `num` (méthode « par numéro »). 127 versions n'ont pas de version en vigueur de même numéro (90 numéros disparus) : elles sont comptées « hors arbre ».
- **Requêtes principales** (à préfixer par le bloc `with` ci-dessus) :

```sql
-- totaux et ventilation par état
select etat, inforce, count(*) from a group by 1,2 order by 1,2;
-- par préfixe de numéro
select pre, inforce, count(*) from a group by 1,2 order by 1,2;
-- en vigueur par section et ses descendants (livre, titre, chapitre)
select s.depth, s.title, count(a.id) filter (where a.inforce) en_vigueur
from legal_section s
join legal_section t on t.path <@ s.path and t.text_id = s.text_id
left join a on a.section_id = t.id
where s.text_id = 'LEGITEXT000006074228' and s.depth <= 4
group by s.depth, s.id, s.title, s.path order by s.path;
-- historiques rattachés par numéro
select count(*) from a join (select num, section_id sid from a where inforce) f on f.num = a.num
where not a.inforce;
```

- **Passage de lecture.** Les valeurs citées au §4 viennent de `content_text` en base (article et `LEGIARTI` donnés à chaque fois). Les chapitres marqués `relu` dans les tableaux du §3 ont eu leurs articles clés lus. Les chapitres marqués `titre` sont classés d'après leur intitulé et n'ont pas été relus.

## 2. Structure et comptes

### 2.1 Totaux

| Mesure                                           | Nombre |
| ------------------------------------------------ | -----: |
| Versions d'articles en base (toutes lignes)      |  3 155 |
| Versions en vigueur au 2026-12-11                |  1 174 |
| Versions historiques                             |  1 981 |
| En vigueur hors arbre (sans `section_id` valide) |      0 |
| Historiques sans `section_id` (toutes)           |  1 981 |
| Articles sans numéro (`num` nul)                 |      0 |

Les parties présentes sont au nombre de **trois** : « Partie législative » (articles L), « Partie réglementaire » (articles R et D) et « Partie arrêtés » (articles A). Aucun autre niveau de partie n'existe dans l'arbre LEGI.

| Partie                                               | En vigueur | Historiques rattachées |   L |   R |   D |   A |
| ---------------------------------------------------- | ---------: | ---------------------: | --: | --: | --: | --: |
| Partie législative                                   |        329 |                    588 | 329 |   0 |   0 |   0 |
| Partie réglementaire                                 |        837 |                  1 258 |   0 | 818 |  19 |   0 |
| Partie arrêtés                                       |          8 |                      8 |   0 |   0 |   0 |   8 |
| **Total**                                            |  **1 174** |              **1 854** | 329 | 818 |  19 |   8 |
| Historiques hors arbre et sans équivalent en vigueur |            |                    127 |     |     |     |     |
| **Versions historiques (total)**                     |            |              **1 981** |     |     |     |     |

Historiques par préfixe : L 609, R 1 339, D 25, A 8 (total 1 981).

### 2.2 Versions par état (`etat`)

| `etat`            |  Versions | Dont en vigueur (D) |
| ----------------- | --------: | ------------------: |
| `VIGUEUR`         |     1 141 |               1 141 |
| `ABROGE_DIFF`     |        33 |                  33 |
| `VIGUEUR_DIFF`    |        33 |                   0 |
| `MODIFIE`         |     1 818 |                   0 |
| `ABROGE`          |        93 |                   0 |
| `MODIFIE_MORT_NE` |        23 |                   0 |
| `TRANSFERE`       |         9 |                   0 |
| `PERIME`          |         5 |                   0 |
| **Total**         | **3 155** |           **1 174** |

Les 33 versions `ABROGE_DIFF` (en vigueur, abrogation programmée) ont toutes une version `VIGUEUR_DIFF` qui prend le relais : 32 articles L au 2029-01-01 et `R417-11` au 2027-01-01. Les `VIGUEUR_DIFF` ne sont pas en vigueur à `D` (début postérieur).

### 2.3 Livres et titres

Colonnes `L`, `R`, `D`, `A` : articles en vigueur par préfixe de numéro. Les articles directement rattachés à un titre (sans chapitre) sont comptés dans le titre.

| Niveau | Intitulé                                                                                                                    | En vigueur | Historiques rattachées |   L |   R |   D |   A |
| ------ | --------------------------------------------------------------------------------------------------------------------------- | ---------: | ---------------------: | --: | --: | --: | --: |
| Partie | **Partie législative**                                                                                                      |        329 |                    588 | 329 |   0 |   0 |   0 |
| Livre  | Livre 1er : Dispositions générales                                                                                          |         37 |                     82 |  37 |   0 |   0 |   0 |
| Titre  | . Titre 1er : Définitions.                                                                                                  |          3 |                      4 |   3 |   0 |   0 |   0 |
| Titre  | . Titre 2 : Responsabilité                                                                                                  |         12 |                     26 |  12 |   0 |   0 |   0 |
| Titre  | . Titre 3 : Recherche et constatation des infractions.                                                                      |         11 |                     34 |  11 |   0 |   0 |   0 |
| Titre  | . Titre 3 bis : Conseil national de la sécurité routière                                                                    |          1 |                      0 |   1 |   0 |   0 |   0 |
| Titre  | . Titre 3 ter : Signalement des contrôles routiers par les services électroniques d'aide à la conduite ou à la navigation   |          2 |                      2 |   2 |   0 |   0 |   0 |
| Titre  | . Titre 4 : Dispositions relatives à l'outre-mer                                                                            |          8 |                     16 |   8 |   0 |   0 |   0 |
| Livre  | Livre 2 : Le conducteur                                                                                                     |        126 |                    298 | 126 |   0 |   0 |   0 |
| Titre  | . Titre 1er : Enseignement de la conduite et de la sécurité routière                                                        |         24 |                     40 |  24 |   0 |   0 |   0 |
| Titre  | . Titre 2 : Permis de conduire                                                                                              |         49 |                     96 |  49 |   0 |   0 |   0 |
| Titre  | . Titre 3 : Comportement du conducteur                                                                                      |         38 |                     96 |  38 |   0 |   0 |   0 |
| Titre  | . Titre 4 : Dispositions relatives à l'outre-mer                                                                            |         15 |                     66 |  15 |   0 |   0 |   0 |
| Livre  | Livre 3 : Le véhicule                                                                                                       |        139 |                    183 | 139 |   0 |   0 |   0 |
| Titre  | . Titre 1er : Dispositions techniques                                                                                       |         25 |                     19 |  25 |   0 |   0 |   0 |
| Titre  | . Titre 2 : Dispositions administratives                                                                                    |         97 |                     99 |  97 |   0 |   0 |   0 |
| Titre  | . Titre 3 : Enregistrement et communication des informations relatives à la circulation des véhicules.                      |          9 |                     44 |   9 |   0 |   0 |   0 |
| Titre  | . Titre 4 : Dispositions relatives à l'outre-mer                                                                            |          8 |                     21 |   8 |   0 |   0 |   0 |
| Livre  | Livre 4 : L'usage des voies                                                                                                 |         27 |                     25 |  27 |   0 |   0 |   0 |
| Titre  | . Titre 1er : Dispositions générales                                                                                        |         19 |                     25 |  19 |   0 |   0 |   0 |
| Titre  | . Titre 2 : Dispositions complémentaires applicables sur certaines voies.                                                   |          0 |                      0 |   0 |   0 |   0 |   0 |
| Titre  | . Titre 3 : Dispositions complémentaires applicables à la circulation de certains véhicules                                 |          2 |                      0 |   2 |   0 |   0 |   0 |
| Titre  | . Titre 4 : Dispositions relatives à l'outre-mer                                                                            |          6 |                      0 |   6 |   0 |   0 |   0 |
| Partie | **Partie réglementaire**                                                                                                    |        837 |                   1258 |   0 | 818 |  19 |   0 |
| Livre  | Livre Ier : Dispositions générales                                                                                          |         30 |                     69 |   0 |  29 |   1 |   0 |
| Titre  | . Titre Ier : Définitions.                                                                                                  |          3 |                      7 |   0 |   3 |   0 |   0 |
| Titre  | . Titre II : Responsabilité.                                                                                                |          6 |                     13 |   0 |   6 |   0 |   0 |
| Titre  | . Titre III : Recherche et constatation des infractions.                                                                    |         14 |                     43 |   0 |  13 |   1 |   0 |
| Titre  | . Titre III bis : Conseil national de la sécurité routière                                                                  |          0 |                      0 |   0 |   0 |   0 |   0 |
| Titre  | . Titre III ter : Signalement des contrôles routiers par les services électroniques d'aide à la conduite ou à la navigation |          1 |                      2 |   0 |   1 |   0 |   0 |
| Titre  | . Titre IV : Dispositions relatives à l'outre-mer.                                                                          |          6 |                      4 |   0 |   6 |   0 |   0 |
| Livre  | Livre II : Le conducteur.                                                                                                   |        172 |                    419 |   0 | 163 |   9 |   0 |
| Titre  | . Titre Ier : Enseignement de la conduite et de la sécurité routière.                                                       |         38 |                    105 |   0 |  34 |   4 |   0 |
| Titre  | . Titre II : Permis de conduire.                                                                                            |         94 |                    194 |   0 |  89 |   5 |   0 |
| Titre  | . Titre III : Comportement du conducteur.                                                                                   |         24 |                     72 |   0 |  24 |   0 |   0 |
| Titre  | . Titre IV : Dispositions relatives à l'outre-mer.                                                                          |         16 |                     48 |   0 |  16 |   0 |   0 |
| Livre  | Livre III : Le véhicule.                                                                                                    |        357 |                    521 |   0 | 348 |   9 |   0 |
| Titre  | . Titre Ier : Dispositions techniques.                                                                                      |        140 |                    190 |   0 | 138 |   2 |   0 |
| Titre  | . Titre II : Dispositions administratives.                                                                                  |        187 |                    288 |   0 | 180 |   7 |   0 |
| Titre  | . Titre III : Enregistrement et communication des informations relatives à la circulation des véhicules.                    |         11 |                     29 |   0 |  11 |   0 |   0 |
| Titre  | . Titre IV : Dispositions relatives à l'outre-mer.                                                                          |         16 |                     14 |   0 |  16 |   0 |   0 |
| Titre  | . Titre V :  Dispositions relatives aux démarches effectuées par voie électronique                                          |          3 |                      0 |   0 |   3 |   0 |   0 |
| Livre  | Livre IV : L'usage des voies.                                                                                               |        278 |                    249 |   0 | 278 |   0 |   0 |
| Titre  | . Titre Ier : Dispositions générales.                                                                                       |        200 |                    205 |   0 | 200 |   0 |   0 |
| Titre  | . Titre II : Dispositions complémentaires applicables sur certaines voies.                                                  |         14 |                      7 |   0 |  14 |   0 |   0 |
| Titre  | . Titre III : Dispositions complémentaires applicables à la circulation de certains véhicules.                              |         52 |                     34 |   0 |  52 |   0 |   0 |
| Titre  | . Titre IV : Dispositions relatives à l'outre-mer.                                                                          |         12 |                      3 |   0 |  12 |   0 |   0 |
| Partie | **Partie arrêtés**                                                                                                          |          8 |                      8 |   0 |   0 |   0 |   8 |
| Livre  | Livre 1er : Dispositions générales                                                                                          |          5 |                      4 |   0 |   0 |   0 |   5 |
| Titre  | . Titre 1er : Définitions                                                                                                   |          0 |                      0 |   0 |   0 |   0 |   0 |
| Titre  | . Titre 2 : Responsabilité                                                                                                  |          4 |                      3 |   0 |   0 |   0 |   4 |
| Titre  | . Titre 3 : Recherche et constatation des infractions                                                                       |          0 |                      0 |   0 |   0 |   0 |   0 |
| Titre  | . Titre 4 : Dispositions relatives à l'outre-mer                                                                            |          1 |                      1 |   0 |   0 |   0 |   1 |
| Livre  | Livre 2 : Le conducteur                                                                                                     |          0 |                      0 |   0 |   0 |   0 |   0 |
| Livre  | Livre 3 : Le véhicule                                                                                                       |          3 |                      4 |   0 |   0 |   0 |   3 |
| Titre  | . Titre 1er : Dispositions techniques                                                                                       |          0 |                      0 |   0 |   0 |   0 |   0 |
| Titre  | . Titre 2 : Dispositions administratives                                                                                    |          3 |                      4 |   0 |   0 |   0 |   3 |

Contrôles : 37 + 126 + 139 + 27 = 329 (législative) ; 30 + 172 + 357 + 278 = 837 (réglementaire) ; 5 + 3 + 0 = 8 (arrêtés) ; 329 + 837 + 8 = 1 174. Les titres de chaque livre somment au total du livre. Certains titres n'ont aucun article en vigueur (L livre 4 titre 2, arrêtés livre 1er titres 1er et 3, arrêtés livre 3 titre 1er, arrêtés livre 2).

### 2.4 Articles rattachés directement à un titre (58)

Ils n'ont pas de chapitre : `L110-1` à `L110-3`, `R110-1` à `R110-3` (définitions), `L130-1` à `L130-12`, `R130-1` à `R130-12`, `D130-11-1` (recherche et constatation des infractions), `L330-1` à `L330-8`, `R330-1` à `R330-11` (enregistrement des informations sur les véhicules), `R350-1` à `R350-3` (démarches par voie électronique). Classement proposé : hors périmètre (définitions, habilitations de constatation, fichiers, démarches), sauf mention contraire au §4.

Anomalie de données : le numéro `R*221-2` (`LEGIARTI000032468245`) comporte un astérisque dans `num`. Il est compté dans le préfixe R par la requête (`upper(substr(num,1,1))`) mais échappe à un motif strict `^[LRDA]\d`.

### 2.5 Chapitres par titre, avec classement

Colonne « Classe » : voir §3. `Historiques` = rattachés par numéro. Le total des chapitres (1 116) plus les 58 articles du §2.4 donne 1 174.

#### Partie législative / Livre 1er : Dispositions générales / Titre 2 : Responsabilité

| Chapitre                                                                                                   | En vigueur | Historiques | Classe         | Lecture |
| ---------------------------------------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre 1er : Responsabilité pénale.                                                                      |          7 |          24 | mixte          | titre   |
| Chapitre 2 : Indemnisation des victimes d'accidents de la circulation.                                     |          1 |           0 | hors périmètre | titre   |
| Chapitre 3 : Responsabilité pénale applicable en cas de circulation d'un véhicule à délégation de conduite |          4 |           2 | appréciation   | titre   |

#### Partie législative / Livre 1er : Dispositions générales / Titre 4 : Dispositions relatives à l'outre-mer

| Chapitre                                                                                                              | En vigueur | Historiques | Classe         | Lecture |
| --------------------------------------------------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre 1er : Dispositions particulières à la collectivité territoriale de Saint-Pierre-et-Miquelon.                 |          2 |           3 | hors périmètre | titre   |
| Chapitre 2 : Dispositions applicables à Mayotte.                                                                      |          4 |           9 | hors périmètre | titre   |
| Chapitre 3 : Dispositions applicables en Nouvelle-Calédonie, en Polynésie française et dans les îles Wallis et Futuna |          2 |           4 | hors périmètre | titre   |

#### Partie législative / Livre 2 : Le conducteur / Titre 1er : Enseignement de la conduite et de la sécurité routière

| Chapitre                                                                                                       | En vigueur | Historiques | Classe         | Lecture |
| -------------------------------------------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre 1er : Formation à la conduite et à la sécurité routière.                                              |          8 |           6 | mixte          | relu    |
| Chapitre 2 : Enseignement à titre onéreux et animation de stages de sensibilisation à la sécurité routière     |          5 |          11 | hors périmètre | titre   |
| Chapitre 3 : Etablissements d'enseignement et d'animation de stages de sensibilisation à la sécurité routière. |         11 |          23 | hors périmètre | titre   |

#### Partie législative / Livre 2 : Le conducteur / Titre 2 : Permis de conduire

| Chapitre                                                                                                            | En vigueur | Historiques | Classe                  | Lecture |
| ------------------------------------------------------------------------------------------------------------------- | ---------: | ----------: | ----------------------- | ------- |
| Chapitre 1er : Vérification d'aptitude, délivrance et catégories.                                                   |         13 |          16 | mixte                   | relu    |
| Chapitre 2 : Reconnaissance et équivalences.                                                                        |          0 |           0 | sans article en vigueur | -       |
| Chapitre 3 : Permis à points.                                                                                       |          9 |          19 | calculable              | relu    |
| Chapitre 3 bis : Points affectés au conducteur titulaire d'un permis de conduire délivré par une autorité étrangère |          2 |           0 | calculable              | relu    |
| Chapitre  4 : Interdiction de délivrance, rétention, suspension et annulation.                                      |         16 |          40 | calculable              | relu    |
| Chapitre  5 : Enregistrement et communication des informations relatives au permis de conduire.                     |          9 |          21 | hors périmètre          | titre   |

#### Partie législative / Livre 2 : Le conducteur / Titre 3 : Comportement du conducteur

| Chapitre                                                                                                                  | En vigueur | Historiques | Classe       | Lecture |
| ------------------------------------------------------------------------------------------------------------------------- | ---------: | ----------: | ------------ | ------- |
| Chapitre 1er : Comportement en cas d'accident.                                                                            |          3 |           7 | mixte        | titre   |
| Chapitre 2 : Atteintes involontaires aux personnes.                                                                       |          4 |          15 | appréciation | titre   |
| Chapitre 3 : Comportement en cas de contrôle routier.                                                                     |          4 |          12 | mixte        | titre   |
| Chapitre 4 : Conduite sous l'influence de l'alcool.                                                                       |         15 |          34 | calculable   | relu    |
| Chapitre 5 : Conduite après usage de substances ou plantes classées comme stupéfiants                                     |          5 |          24 | mixte        | relu    |
| Chapitre 6 : Comportements compromettant délibérément la sécurité ou la tranquillité des usagers de la route              |          3 |           4 | mixte        | titre   |
| Chapitre 7 : Conduite malgré l'usage ou la consommation manifeste de substances entraînant une altération de la vigilance |          4 |           0 | appréciation | relu    |

#### Partie législative / Livre 2 : Le conducteur / Titre 4 : Dispositions relatives à l'outre-mer

| Chapitre                                                                                              | En vigueur | Historiques | Classe         | Lecture |
| ----------------------------------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre 1er : Dispositions particulières à la collectivité territoriale de Saint-Pierre-et-Miquelon. |          1 |           0 | hors périmètre | titre   |
| Chapitre 2 : Dispositions applicables à Mayotte.                                                      |          2 |           0 | hors périmètre | titre   |
| Chapitre 3 : Dispositions applicables à la Nouvelle-Calédonie.                                        |          4 |          24 | hors périmètre | titre   |
| Chapitre 4 : Dispositions applicables à la Polynésie française.                                       |          4 |          21 | hors périmètre | titre   |
| Chapitre 5 : Dispositions applicables au territoire des îles Wallis-et-Futuna.                        |          4 |          21 | hors périmètre | titre   |

#### Partie législative / Livre 3 : Le véhicule / Titre 1er : Dispositions techniques

| Chapitre                                                                   | En vigueur | Historiques | Classe                  | Lecture |
| -------------------------------------------------------------------------- | ---------: | ----------: | ----------------------- | ------- |
| Chapitre 1er : Dispositions générales et définitions.                      |          2 |           0 | hors périmètre          | titre   |
| Chapitre 2 : Poids et dimensions.                                          |          1 |           0 | calculable              | relu    |
| Chapitre 3 : Eclairage et signalisations.                                  |          1 |           0 | hors périmètre          | titre   |
| Chapitre 4 : Pneumatiques.                                                 |          1 |           0 | hors périmètre          | titre   |
| Chapitre 5 : Freinage.                                                     |          0 |           0 | sans article en vigueur | -       |
| Chapitre 6 : Organes de manoeuvre, de direction et de visibilité.          |          0 |           0 | sans article en vigueur | -       |
| Chapitre 7 : Dispositifs et aménagements particuliers.                     |         13 |          12 | mixte                   | titre   |
| Chapitre 8 : Energie, émissions polluantes et nuisances.                   |          3 |           7 | mixte                   | titre   |
| Chapitre 9 : Dispositions applicables au véhicule à délégation de conduite |          4 |           0 | hors périmètre          | titre   |

#### Partie législative / Livre 3 : Le véhicule / Titre 2 : Dispositions administratives

| Chapitre                                                           | En vigueur | Historiques | Classe         | Lecture |
| ------------------------------------------------------------------ | ---------: | ----------: | -------------- | ------- |
| Chapitre 1er : Réception et homologation.                          |          8 |           6 | hors périmètre | titre   |
| Chapitre 2 : Immatriculation.                                      |          5 |          11 | hors périmètre | titre   |
| Chapitre 3 : Contrôle technique.                                   |          1 |           4 | hors périmètre | relu    |
| Chapitre 4 : Assurance.                                            |          2 |           4 | mixte          | titre   |
| Chapitre 5 : Immobilisation et mise en fourrière.                  |         13 |          45 | mixte          | relu    |
| Chapitre 6 : Organisation de la profession d'expert en automobile. |          9 |          19 | hors périmètre | titre   |
| Chapitre 7 : Véhicules endommagés.                                 |          6 |           7 | hors périmètre | titre   |
| Chapitre 8 : Messages promotionnels                                |          2 |           0 | hors périmètre | titre   |
| Chapitre 9 : Surveillance du marché des véhicules à moteur         |         51 |           3 | hors périmètre | titre   |

#### Partie législative / Livre 3 : Le véhicule / Titre 4 : Dispositions relatives à l'outre-mer

| Chapitre                                                                                              | En vigueur | Historiques | Classe         | Lecture |
| ----------------------------------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre 1er : Dispositions particulières à la collectivité territoriale de Saint-Pierre-et-Miquelon. |          1 |           0 | hors périmètre | titre   |
| Chapitre 2 : Dispositions applicables à Mayotte.                                                      |          3 |           1 | hors périmètre | titre   |
| Chapitre 3 : Dispositions applicables à la Polynésie française.                                       |          1 |           7 | hors périmètre | titre   |
| Chapitre 4 : Dispositions applicables en Nouvelle-Calédonie.                                          |          3 |          13 | hors périmètre | titre   |

#### Partie législative / Livre 4 : L'usage des voies / Titre 1er : Dispositions générales

| Chapitre                                                            | En vigueur | Historiques | Classe                  | Lecture |
| ------------------------------------------------------------------- | ---------: | ----------: | ----------------------- | ------- |
| Chapitre 1er : Pouvoirs de police de la circulation.                |         10 |          15 | hors périmètre          | titre   |
| Chapitre 2 : Conduite des véhicules et circulation des piétons.     |          2 |           4 | mixte                   | relu    |
| Chapitre 3 : Vitesse.                                               |          5 |           5 | calculable              | relu    |
| Chapitre 4 : Croisement et dépassement.                             |          0 |           0 | sans article en vigueur | -       |
| Chapitre 5 : Intersections et priorité de passage.                  |          0 |           0 | sans article en vigueur | -       |
| Chapitre 6 : Usage des dispositifs d'éclairage et de signalisation. |          0 |           0 | sans article en vigueur | -       |
| Chapitre 7 : Arrêt et stationnement.                                |          1 |           0 | hors périmètre          | titre   |
| Chapitre 8 : Publicité et préenseignes.                             |          0 |           0 | sans article en vigueur | -       |
| Chapitre 9 : Péages                                                 |          1 |           1 | hors périmètre          | titre   |

#### Partie législative / Livre 4 : L'usage des voies / Titre 3 : Dispositions complémentaires applicables à la circulation de certains véhicules

| Chapitre                                                                                        | En vigueur | Historiques | Classe                  | Lecture |
| ----------------------------------------------------------------------------------------------- | ---------: | ----------: | ----------------------- | ------- |
| Chapitre 1er : Motocyclettes, tricycles et quadricycles à moteur, cyclomoteurs et cycles.       |          1 |           0 | hors périmètre          | titre   |
| Chapitre 2 : Véhicules d'intérêt général.                                                       |          0 |           0 | sans article en vigueur | -       |
| Chapitre 3 : Transports exceptionnels et ensembles de véhicules comportant plus d'une remorque. |          1 |           0 | hors périmètre          | titre   |
| Chapitre 4 : Convois et véhicules à traction animale.                                           |          0 |           0 | sans article en vigueur | -       |

#### Partie législative / Livre 4 : L'usage des voies / Titre 4 : Dispositions relatives à l'outre-mer

| Chapitre                                                                                              | En vigueur | Historiques | Classe         | Lecture |
| ----------------------------------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre 1er : Dispositions particulières à la collectivité territoriale de Saint-Pierre-et-Miquelon. |          2 |           0 | hors périmètre | titre   |
| Chapitre 2 : Dispositions applicables à Mayotte.                                                      |          2 |           0 | hors périmètre | titre   |
| Chapitre 3 : Dispositions applicables à la Polynésie française.                                       |          1 |           0 | hors périmètre | titre   |
| Chapitre 4 : Dispositions applicables en Nouvelle-Calédonie.                                          |          1 |           0 | hors périmètre | titre   |

#### Partie réglementaire / Livre Ier : Dispositions générales / Titre II : Responsabilité.

| Chapitre                                                               | En vigueur | Historiques | Classe                  | Lecture |
| ---------------------------------------------------------------------- | ---------: | ----------: | ----------------------- | ------- |
| Chapitre Ier : Responsabilité pénale.                                  |          6 |          13 | mixte                   | titre   |
| Chapitre 2 : Indemnisation des victimes d'accidents de la circulation. |          0 |           0 | sans article en vigueur | -       |

#### Partie réglementaire / Livre Ier : Dispositions générales / Titre IV : Dispositions relatives à l'outre-mer.

| Chapitre                                                                                                              | En vigueur | Historiques | Classe         | Lecture |
| --------------------------------------------------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre Ier : Dispositions particulières à la collectivité territoriale de Saint-Pierre-et-Miquelon.                 |          1 |           0 | hors périmètre | titre   |
| Chapitre II : Dispositions applicables à Mayotte.                                                                     |          4 |           1 | hors périmètre | titre   |
| Chapitre 3 : Dispositions applicables en Nouvelle-Calédonie, en Polynésie française et dans les îles Wallis et Futuna |          1 |           3 | hors périmètre | titre   |

#### Partie réglementaire / Livre II : Le conducteur. / Titre Ier : Enseignement de la conduite et de la sécurité routière.

| Chapitre                                                                                                          | En vigueur | Historiques | Classe         | Lecture |
| ----------------------------------------------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre Ier : Formation à la conduite et à la sécurité routière                                                  |         10 |          28 | mixte          | relu    |
| Chapitre II : Enseignement à titre onéreux et animation de stages de sensibilisation à la sécurité routière.      |         10 |          35 | hors périmètre | titre   |
| Chapitre III : Etablissements d'enseignement et d'animation des stages de sensibilisation à la sécurité routière. |         14 |          29 | hors périmètre | titre   |
| Chapitre IV  : Conseil supérieur de l'éducation routière (CSER)                                                   |          4 |          13 | hors périmètre | titre   |

#### Partie réglementaire / Livre II : Le conducteur. / Titre II : Permis de conduire.

| Chapitre                                                                                       | En vigueur | Historiques | Classe         | Lecture |
| ---------------------------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre Ier : Vérification d'aptitude, délivrance et catégories                               |         41 |          87 | calculable     | relu    |
| Chapitre II : Reconnaissance et équivalences.                                                  |          8 |          16 | mixte          | relu    |
| Chapitre III : Permis à points.                                                                |         11 |          35 | calculable     | relu    |
| Chapitre IV : Interdiction de délivrance, rétention, suspension, annulation, invalidation      |         19 |          33 | calculable     | relu    |
| Chapitre V : Enregistrement et communication des informations relatives au permis de conduire. |          9 |          20 | hors périmètre | titre   |
| Chapitre VI : Organisation du contrôle médical de l'aptitude à la conduite                     |          5 |           3 | mixte          | titre   |
| Chapitre VII : Permis de conduire international                                                |          1 |           0 | hors périmètre | titre   |

#### Partie réglementaire / Livre II : Le conducteur. / Titre III : Comportement du conducteur.

| Chapitre                                                                              | En vigueur | Historiques | Classe         | Lecture |
| ------------------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre Ier : Comportement en cas d'accident.                                        |          1 |           0 | hors périmètre | titre   |
| Chapitre III : Comportement en cas de contrôle routier.                               |          3 |          20 | mixte          | titre   |
| Chapitre IV : Conduite sous l'influence de l'alcool.                                  |          7 |          13 | calculable     | relu    |
| Chapitre V : Conduite après usage de substances ou plantes classées comme stupéfiants |         13 |          39 | mixte          | relu    |

#### Partie réglementaire / Livre II : Le conducteur. / Titre IV : Dispositions relatives à l'outre-mer.

| Chapitre                                                                                              | En vigueur | Historiques | Classe         | Lecture |
| ----------------------------------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre Ier : Dispositions particulières à la collectivité territoriale de Saint-Pierre-et-Miquelon. |          2 |           3 | hors périmètre | titre   |
| Chapitre II : Dispositions applicables à Mayotte.                                                     |          5 |           4 | hors périmètre | titre   |
| Chapitre III : Dispositions applicables à la Nouvelle-Calédonie.                                      |          3 |          13 | hors périmètre | titre   |
| Chapitre IV : Dispositions applicables à la Polynésie française.                                      |          3 |          15 | hors périmètre | titre   |
| Chapitre V : Dispositions applicables au territoire des îles Wallis-et-Futuna.                        |          3 |          13 | hors périmètre | titre   |

#### Partie réglementaire / Livre III : Le véhicule. / Titre Ier : Dispositions techniques.

| Chapitre                                                                    | En vigueur | Historiques | Classe         | Lecture |
| --------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre Ier : Dispositions générales et définitions.                       |          5 |          19 | hors périmètre | titre   |
| Chapitre II : Poids et dimensions                                           |         26 |          37 | calculable     | relu    |
| Chapitre III : Eclairage et signalisations                                  |         42 |          66 | mixte          | titre   |
| Chapitre IV : Pneumatiques.                                                 |          8 |           5 | mixte          | titre   |
| Chapitre V : Freinage.                                                      |          7 |           3 | mixte          | titre   |
| Chapitre VI : Organes de manoeuvre, de direction et de visibilité.          |         11 |          14 | mixte          | titre   |
| Chapitre VII : Dispositifs et aménagements particuliers                     |         33 |          37 | mixte          | titre   |
| Chapitre VIII : Energie, émissions polluantes et nuisances.                 |          7 |           9 | mixte          | titre   |
| Chapitre IX : Dispositions applicables au véhicule à délégation de conduite |          1 |           0 | hors périmètre | titre   |

#### Partie réglementaire / Livre III : Le véhicule. / Titre II : Dispositions administratives.

| Chapitre                                                           | En vigueur | Historiques | Classe         | Lecture |
| ------------------------------------------------------------------ | ---------: | ----------: | -------------- | ------- |
| Chapitre Ier : Réception et homologation                           |         31 |          20 | hors périmètre | titre   |
| Chapitre II : Immatriculation                                      |         16 |          59 | hors périmètre | titre   |
| Chapitre III : Contrôle technique                                  |         33 |          71 | calculable     | relu    |
| Chapitre V : Immobilisation et mise en fourrière                   |         55 |          87 | mixte          | relu    |
| Chapitre VI : Organisation de la profession d'expert en automobile |         16 |          29 | hors périmètre | titre   |
| Chapitre VII : Véhicules endommagés                                |          7 |          22 | mixte          | titre   |
| Chapitre VIII : Messages promotionnels                             |          4 |           0 | hors périmètre | titre   |
| Chapitre IX : Surveillance du marché des véhicules à moteur        |         25 |           0 | hors périmètre | titre   |

#### Partie réglementaire / Livre III : Le véhicule. / Titre IV : Dispositions relatives à l'outre-mer.

| Chapitre                                                                                              | En vigueur | Historiques | Classe         | Lecture |
| ----------------------------------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre Ier : Dispositions particulières à la collectivité territoriale de Saint-Pierre-et-Miquelon. |          1 |           1 | hors périmètre | titre   |
| Chapitre II : Dispositions applicables à Mayotte.                                                     |          5 |           6 | hors périmètre | titre   |
| Chapitre III : Dispositions applicables à la Polynésie française                                      |          5 |           6 | hors périmètre | titre   |
| Chapitre IV : Dispositions applicables à la Nouvelle-Calédonie                                        |          5 |           1 | hors périmètre | titre   |

#### Partie réglementaire / Livre IV : L'usage des voies. / Titre Ier : Dispositions générales.

| Chapitre                                                            | En vigueur | Historiques | Classe         | Lecture |
| ------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre Ier : Pouvoirs de police de la circulation                 |         35 |          43 | mixte          | titre   |
| Chapitre II : Conduite des véhicules et circulation des piétons     |         66 |          71 | mixte          | relu    |
| Chapitre III : Vitesse                                              |         21 |          27 | calculable     | relu    |
| Chapitre IV : Croisement et dépassement                             |         18 |          10 | mixte          | titre   |
| Chapitre V : Intersections et priorité de passage.                  |         15 |          21 | mixte          | titre   |
| Chapitre VI : Usage des dispositifs d'éclairage et de signalisation |         20 |           6 | mixte          | titre   |
| Chapitre VII : Arrêt et stationnement                               |         14 |          27 | mixte          | relu    |
| Chapitre VIII : Publicité, enseignes et préenseignes.               |          9 |           0 | hors périmètre | titre   |
| Chapitre IX : Péages                                                |          2 |           0 | hors périmètre | titre   |

#### Partie réglementaire / Livre IV : L'usage des voies. / Titre II : Dispositions complémentaires applicables sur certaines voies.

| Chapitre                                                         | En vigueur | Historiques | Classe | Lecture |
| ---------------------------------------------------------------- | ---------: | ----------: | ------ | ------- |
| Chapitre Ier : Autoroutes.                                       |          9 |           2 | mixte  | titre   |
| Chapitre II : Voies à circulation spécialisée et ouvrages d'art. |          5 |           5 | mixte  | titre   |

#### Partie réglementaire / Livre IV : L'usage des voies. / Titre III : Dispositions complémentaires applicables à la circulation de certains véhicules.

| Chapitre                                                                                         | En vigueur | Historiques | Classe         | Lecture |
| ------------------------------------------------------------------------------------------------ | ---------: | ----------: | -------------- | ------- |
| Chapitre Ier : Motocyclettes, tricycles et quadricycles à moteur, cyclomoteurs et cycles.        |         13 |           9 | mixte          | relu    |
| Chapitre II : Véhicules d'intérêt général                                                        |          7 |           5 | hors périmètre | titre   |
| Chapitre III : Transports exceptionnels et ensembles de véhicules comportant plus d'une remorque |         22 |          18 | mixte          | titre   |
| Chapitre IV : Convois et véhicules à traction animale.                                           |          4 |           0 | hors périmètre | titre   |
| Chapitre V : Autres véhicules                                                                    |          6 |           2 | hors périmètre | titre   |

#### Partie réglementaire / Livre IV : L'usage des voies. / Titre IV : Dispositions relatives à l'outre-mer.

| Chapitre                                                                                              | En vigueur | Historiques | Classe         | Lecture |
| ----------------------------------------------------------------------------------------------------- | ---------: | ----------: | -------------- | ------- |
| Chapitre Ier : Dispositions particulières à la collectivité territoriale de Saint-Pierre-et-Miquelon. |          5 |           0 | hors périmètre | titre   |
| Chapitre II : Dispositions applicables à Mayotte.                                                     |          7 |           3 | hors périmètre | titre   |

#### Partie arrêtés / Livre 1er : Dispositions générales / Titre 2 : Responsabilité

| Chapitre                                                               | En vigueur | Historiques | Classe                  | Lecture |
| ---------------------------------------------------------------------- | ---------: | ----------: | ----------------------- | ------- |
| Chapitre 1er : Responsabilité pénale                                   |          4 |           3 | mixte                   | relu    |
| Chapitre 2 : Indemnisation des victimes d'accidents de la circulation. |          0 |           0 | sans article en vigueur | -       |

#### Partie arrêtés / Livre 1er : Dispositions générales / Titre 4 : Dispositions relatives à l'outre-mer

| Chapitre                                                                                                              | En vigueur | Historiques | Classe                  | Lecture |
| --------------------------------------------------------------------------------------------------------------------- | ---------: | ----------: | ----------------------- | ------- |
| Chapitre 1er : Dispositions particulières à la collectivité territoriale de Saint-Pierre-et-Miquelon                  |          0 |           0 | sans article en vigueur | -       |
| Chapitre 2 : Dispositions applicables à Mayotte                                                                       |          0 |           0 | sans article en vigueur | -       |
| Chapitre 3 : Dispositions applicables en Nouvelle-Calédonie, en Polynésie française et dans les îles Wallis et Futuna |          1 |           1 | hors périmètre          | titre   |

#### Partie arrêtés / Livre 3 : Le véhicule / Titre 2 : Dispositions administratives

| Chapitre                                         | En vigueur | Historiques | Classe                  | Lecture |
| ------------------------------------------------ | ---------: | ----------: | ----------------------- | ------- |
| Chapitre 1er :  Réception et homologation        |          0 |           0 | sans article en vigueur | -       |
| Chapitre 2 : Immatriculation                     |          0 |           0 | sans article en vigueur | -       |
| Chapitre 3 : Contrôle technique                  |          0 |           0 | sans article en vigueur | -       |
| Chapitre 4 : Assurance                           |          0 |           0 | sans article en vigueur | -       |
| Chapitre 5 : Immobilisation et mise en fourrière |          3 |           4 | mixte                   | relu    |

Totaux par classe proposée (chapitres ayant au moins un article en vigueur, 1 116 articles) : calculable 206 articles (13 chapitres), mixte 515 (38), hors périmètre 383 (69), appréciation 12 (3). 17 chapitres n'ont aucun article en vigueur.

## 3. Méthode de classement

| Classe         | Critère (AGENTS.md §1.7, §7)                                                                               | Suite donnée                                 |
| -------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| calculable     | Seuil, barème, délai, date ou condition booléenne déterministe                                             | Candidat `translate`                         |
| appréciation   | Standard non calculable (« manifestement », « gêne », « faute »...)                                        | Entrée nommée `appréciation_<notion>`        |
| mixte          | Des alinéas calculables et des renvois ou standards dans le même chapitre                                  | Découpage par section ou article à l'analyse |
| hors périmètre | Procédure, organisation, agrément, habilitation ou renvoi nu à un décret ou arrêté, outre-mer, définitions | Aucune tâche de traduction                   |

Renvois hors base : le **code pénal** (classes de contraventions, peines complémentaires, confiscation) et le **code de procédure pénale** (amende forfaitaire, minorée, majorée, composition pénale) ne sont pas ingérés. Le CR ne fixe pas lui-même le montant de chaque classe : il écrit « l'amende prévue pour les contraventions de la quatrième classe » (selon la première formule rencontrée dans chaque article en vigueur : 167 articles pour la quatrième classe, 53 pour la deuxième, 53 pour la troisième, 25 pour la cinquième, 9 pour la première, plus quelques variantes « 4e classe » et « 5e classe » ; requête sur `content_text`). Seuls certains délits portent des montants d'amende forfaitaire dans le CR (§4.2).

## 4. Blocs calculables, appréciations et interfaces candidates

Toutes les valeurs ci-dessous sont recopiées de `content_text` à la date `D`. Les noms d'interface sont des propositions ; l'interface n'est figée qu'après fusion d'une fiche d'analyse (AGENTS.md §6, « Gel de l'interface »).

### 4.1 Permis à points

Articles en vigueur :

- `L223-1` (`LEGIARTI000036749888`) : le permis est affecté d'un nombre de points ; à l'obtention, la moitié du nombre maximal ; délai probatoire de trois ans ; majoration d'un sixième par année sans infraction ayant donné lieu à retrait ; réduction à deux ans et majoration d'un quart avec l'apprentissage anticipé (art. `L211-3`) ; délai réduit pour une formation complémentaire ; « Lorsque le nombre de points est nul, le permis perd sa validité ».
- `R223-1` (`LEGIARTI000037302633`) : nombre maximal de **douze** points (I) ; nombre initial de **six** points ; majoration de **deux** points par année (**trois** avec l'apprentissage anticipé) ; plafond de six points pendant le délai probatoire, augmenté des majorations (III) ; douze points à l'issue du délai sans infraction (IV) ; délai de trois ans, réduit à deux ans, prenant fin à l'obtention de la catégorie B dans le cadre de l'apprentissage anticipé (V).
- `L223-2` (`LEGIARTI000006840957`) : retrait pour un délit égal à la moitié du nombre maximal ; pour une contravention, au plus la moitié ; infractions simultanées cumulées « dans la limite des deux tiers du nombre maximal ». `R223-2` (`LEGIARTI000006841413`) : cumul « dans la limite de huit points ».
- `L223-6` (`LEGIARTI000023718484`) : récupération. Nombre maximal de points rendu si aucune nouvelle infraction avec retrait de points dans un délai de **deux ans** à compter du paiement de la dernière amende forfaitaire, de l'émission du titre exécutoire de l'amende forfaitaire majorée, de l'exécution de la composition pénale ou de la condamnation définitive ; **trois ans** si l'une des infractions est un délit ou une contravention de la quatrième ou de la cinquième classe ; un point retiré est réattribué après **six mois** ; stage de sensibilisation « dans la limite d'une fois par an » ; formation spécifique pendant le délai probatoire si le retrait est au moins égal au quart du nombre maximal ; points retirés pour contraventions des quatre premières classes réattribués après **dix ans**.
- `R223-8` (`LEGIARTI000053304270`) : le stage donne droit à la récupération de **quatre** points dans la limite du plafond ; reconstitution par le préfet dans un délai d'un mois, effective le lendemain de la dernière journée de stage ; dépôt des pièces sous quinze jours ouvrables (IV).
- `R223-4` (`LEGIARTI000031823467`) : retrait d'au moins trois points pendant le délai probatoire, formation dans un délai de **quatre mois**. `R223-5` (`LEGIARTI000025843027`) : stage de **deux jours** consécutifs.
- `L223-5` (`LEGIARTI000039099768`) : perte de tous les points ; délai de **six mois**, porté à **un an** si nouveau retrait total dans les **cinq ans** ; `R223-3` (`LEGIARTI000039344234`) : restitution du permis dans un délai de dix jours francs.
- `L223-10` (`LEGIARTI000033460330`) et `L223-11` (`LEGIARTI000033460328`) : permis délivré par une autorité étrangère ; interdiction de circuler **un an** après retrait de la totalité des points.
- `L223-8` (`LEGIARTI000006840971`) : renvoi à un décret pour le barème ; ce décret figure en partie dans les articles R du CR (voir ci-dessous).

**Barème.** Le CR dit « donne lieu de plein droit à la réduction de N points » dans les articles de contravention (68 articles en vigueur contiennent une formule « réduction de ... points », « réduction de la moitié du nombre maximal » ou équivalent). Relevé par motif (contexte à relire à l'analyse) :

| Retrait                                                    | Articles en vigueur (num)                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| les trois quarts du nombre maximal (dérogation à `L223-2`) | `L235-1` IV (stupéfiants avec alcool, soit neuf points sur douze)                                                                                                                                                                                                                     |
| la moitié du nombre maximal (délits, partie L)             | `L224-16`, `L224-17`, `L224-18`, `L231-3`, `L233-1`, `L233-1-1`, `L233-2`, `L234-1`, `L234-8`, `L235-1` IV (stupéfiants seuls), `L235-3`, `L237-1`, `L317-2`, `L317-3`, `L317-4`, `L317-4-1`, `L325-3-1`, `L412-1`, `L412-2`, `L413-1`                                                |
| six points                                                 | `R224-6`, `R234-1`, `R234-5`, `R413-15`, `R415-11`                                                                                                                                                                                                                                    |
| quatre points                                              | `R412-28`, `R412-30`, `R413-14` (40 à moins de 50 km/h), `R415-4` à `R415-10`, `R415-12`, `R416-11`, `R421-3`, `R421-6`, `R422-3`                                                                                                                                                     |
| trois points                                               | `R221-1-1`, `R316-3-1`, `R411-17`, `R411-21-1`, `R412-1`, `R412-1-1`, `R412-6-1`, `R412-6-2`, `R412-8`, `R412-9`, `R412-10`, `R412-11-3`, `R412-12`, `R412-19`, `R413-14` (30 à moins de 40 km/h), `R414-4`, `R414-6` à `R414-8`, `R414-10`, `R414-11`, `R416-12`, `R417-9`, `R431-1` |
| deux points                                                | `R412-6-4`, `R413-14` (20 à moins de 30 km/h), `R414-16`, `R421-5`                                                                                                                                                                                                                    |
| un point                                                   | `R412-19` (selon l'alinéa), `R412-22`, `R413-14` (5 à moins de 20 km/h), `R431-1-2`                                                                                                                                                                                                   |

**Interfaces candidates.**

- `PermisProbatoireCapital@v1` : entrées `date_obtention` (date), `apprentissage_anticipé` (booléen), `formation_complémentaire_suivie` (booléen, `optionnel` date de suivi), `dates_infractions_avec_retrait` (liste de dates), `date_d_application`. Sorties : `délai_probatoire_fin` (date), `points_plafond_à_date` (entier), `majorations_acquises` (entier), `points_initiaux`.
- `RetraitPointsCumul@v1` : entrées `qualification` (délit, contravention de classe 1 à 5), `retrait_prévu` (entier ou « moitié du maximum »), `retraits_simultanés` (liste), `nombre_maximal`, `solde_avant_retrait` (entier). Sorties : `retrait_effectif`, `retrait_plafonné` (plafond `L223-2` III / `R223-2`, indépendant du solde préalable), `permis_perd_validité` (déterminé à partir de `solde_avant_retrait` et `retrait_plafonné`).
- `RecuperationPoints@v1` : entrées `historique` (liste de dates de réalité de l'infraction et classes), `stage_suivi` (`optionnel`), `date_d_application`. Sorties : `date_restitution_totale` (`optionnel`), `points_rendus_à_date`.
- Seuils à tester aux bornes : veille, jour et lendemain de chaque délai (6 mois, 2 ans, 3 ans, 10 ans, 4 mois, 1 mois) ; 2 points en dessous et au plafond de 6 pendant le probatoire ; 7, 8 et 9 points cumulés (plafond de huit) ; retrait égal au quart (3 points) pendant le probatoire ; cumul égal à 6 puis à 7 points au plafond des deux tiers.
- Dépendances : `L211-3` (apprentissage anticipé), `L213-1`, `L213-7` (agréments des stages), classes de contravention (code pénal, non ingéré), procédure d'amende forfaitaire (CPP, non ingéré), `R223-1` pour le plafond de 12.
- **Ambiguïtés repérées** (lectures citées, sans trancher ; sorties « à qualifier ») :
  1. `L223-6`, délai de deux ans : « la date du paiement de la dernière amende forfaitaire, de l'émission du titre exécutoire..., de l'exécution de la dernière composition pénale ou de la dernière condamnation définitive ». Lecture A : date de la dernière infraction avec retrait, tous modes confondus. Lecture B : date du dernier événement (paiement, titre, exécution, condamnation) quel que soit l'ordre de l'infraction.
  2. `L223-6`, « si l'une des infractions ayant entraîné un retrait de points est un délit ou une contravention de la quatrième ou de la cinquième classe » : lecture A, infractions de la période courante depuis la dernière restitution ; lecture B, tout l'historique non encore restitué.
  3. `L223-1` et `R223-1`, majoration « au terme de chaque année » : lecture A, anniversaire de l'obtention ; lecture B, année calendaire. Le texte rattache l'absence d'infraction à « depuis le début de la période probatoire » : une infraction commise puis restituée compte-t-elle ? À qualifier.
  4. `R223-1` V : durée réduite à deux ans ou, « s'il n'est pas achevé alors que la durée de deux ans est dépassée, prend fin lors de l'obtention de la catégorie B » : point de départ et catégorie « quelle qu'en soit la catégorie » ; un cas daté par lecture à produire à l'analyse.
  5. `L223-2` II (« au plus égal à la moitié ») et `R223-2` (« huit points ») : le plafond de cumul vaut deux tiers de douze, soit huit, mais le texte ne dit pas ce qui prévaut si le « nombre maximal » est autre que 12.
  6. Date d'effet d'une réalité d'infraction (`L223-1` : paiement, titre exécutoire, composition, condamnation) : quatre événements possibles, dates distinctes pour une même infraction.
  7. Conflit possible entre le plafond de cumul de huit points (`L223-2` III / `R223-2`, repris dans `RetraitPointsCumul@v1`) et le retrait dérogatoire des trois quarts du nombre maximal (`L235-1` IV, soit neuf points sur douze pour stupéfiants avec alcool) en cas d'infraction simultanée : l'effet de cette dérogation à `L223-2` sur le plafond de cumul reste à déterminer, sans trancher dans l'interface candidate.

### 4.2 Contraventions, amendes forfaitaires, minorées et majorées

- Le CR **renvoie** pour les contraventions : « l'amende prévue pour les contraventions de la quatrième classe » (par ex. `R413-14` I, `LEGIARTI000048533039`, avec la nuance « troisième classe » si le dépassement est inférieur à 20 km/h et la vitesse maximale autorisée supérieure à 50 km/h). Les montants de classe relèvent du code pénal ; les montants d'amende forfaitaire des contraventions relèvent du code de procédure pénale (`L121-5`, `LEGIARTI000038312418`, renvoie aux articles 495-17 à 495-25 et 529-7 à 530-4 du CPP). Aucun montant n'est à recopier ici.
- Le CR **fixe** des montants d'amende forfaitaire, minorée et majorée pour six délits (version en vigueur à `D`) :

| Article                                            | `LEGIARTI`             | Forfaitaire |   Minorée |     Majorée | État à D      |
| -------------------------------------------------- | ---------------------- | ----------: | --------: | ----------: | ------------- |
| `L221-2` (conduite sans le permis de la catégorie) | `LEGIARTI000039099784` |       800 € |     640 € |     1 600 € | `ABROGE_DIFF` |
| `L236-1`                                           | `LEGIARTI000054724438` |       800 € |     640 € |     1 600 € | en vigueur    |
| `L318-3`                                           | `LEGIARTI000047053619` |   200 euros | 150 euros |   450 euros | `ABROGE_DIFF` |
| `L324-2`                                           | `LEGIARTI000054724558` |       500 € |     400 € |     1 000 € | `ABROGE_DIFF` |
| `L412-1`                                           | `LEGIARTI000047053592` |   800 euros | 640 euros | 1 600 euros | `ABROGE_DIFF` |
| `L413-1` (dépassement de 50 km/h ou plus)          | `LEGIARTI000051877176` |   300 euros | 250 euros |   600 euros | en vigueur    |

- Ces quatre articles `ABROGE_DIFF` ont une version postérieure à partir du 2029-01-01 : le texte de cette version n'a pas été comparé. Un nœud sur ces articles doit fixer `date_d_application` et citer la version.
- Interface candidate : `AmendeForfaitaireDelit@v1` (entrée : article du délit, date ; sortie : trois montants). Intérêt faible en soi (valeurs constantes) ; à lier à `ExcesVitesseSanction@v1`.

### 4.3 Alcoolémie

- `L234-1` (`LEGIARTI000054724895`, en vigueur depuis 2026-08-20) : délit à partir de **0,80 g/L de sang** ou **0,40 mg/L d'air expiré** ; trois ans d'emprisonnement et 9 000 euros ; réduction de la moitié du nombre maximal de points.
- `R234-1` (`LEGIARTI000038954545`) : contravention de la quatrième classe à partir de **0,20 g/L** (**0,10 mg/L**) pour les conducteurs de transport en commun, de véhicules équipés d'un éthylotest antidémarrage, titulaires d'un permis soumis au délai probatoire ou en apprentissage (`R211-3`) ; à partir de **0,50 g/L** (**0,25 mg/L**) pour les autres ; réduction de **six points** ; suspension jusqu'à trois ans (peine complémentaire).
- `L234-8` (`LEGIARTI000054724456`) : refus de vérification, trois ans et 9 000 euros.
- `L237-1` (`LEGIARTI000054724812`) : « ivresse manifeste » (standard d'appréciation : `appréciation_ivresse_manifeste`).
- Interface : `AlcoolemieQualification@v1` : entrées `taux_sang_g_l` (`optionnel`), `taux_air_mg_l` (`optionnel`), `catégorie_conducteur` (énumération : probatoire, apprentissage, transport en commun, antidémarrage, autre), `appréciation_ivresse_manifeste` (booléen). Sorties : `qualification` (aucune, contravention classe 4, délit), `retrait_points`.
- Bornes : 0,19 / 0,20 / 0,21 ; 0,49 / 0,50 / 0,51 ; 0,79 / 0,80 / 0,81 g/L ; 0,09 / 0,10 / 0,11 ; 0,24 / 0,25 / 0,26 ; 0,39 / 0,40 / 0,41 mg/L. Un cas par catégorie.
- Ambiguïtés : (1) `L234-1` « égale ou supérieure à 0,80 g/L ou ... à 0,40 mg/L » : deux mesures, une seule suffit ? Lecture A, l'une quelconque ; lecture B, la mesure effectuée par l'appareil homologué fait foi (le texte n'ordonne pas les deux). (2) `R234-1` I 1° : le cumul de catégories (probatoire et transport en commun) donne le même seuil ; sans effet. (3) Frontière du probatoire : « titulaire d'un permis ... soumis au délai probatoire » à la date des faits ; la fin du délai (`R223-1` V) est à qualifier. (4) La mention « sous l'empire d'un état alcoolique caractérisé » : le texte ne dit pas la marge technique de l'appareil (hors base, arrêté).
- Dépendances : `L234-4` (appareil homologué), `L234-17` (antidémarrage), arrêtés d'homologation (hors base).

### 4.4 Stupéfiants

- `L235-1` (`LEGIARTI000054724851`) : délit si « il résulte d'une analyse sanguine ou salivaire qu'elle a fait usage de substances ou plantes classées comme stupéfiants » ; trois ans et 9 000 euros ; cinq ans et 15 000 euros si alcool au-dessus des taux ; au IV, réduction de la **moitié** du nombre maximal de points pour les stupéfiants seuls, portée par dérogation à `L223-2` aux **trois quarts** du nombre maximal de points (soit neuf points sur douze, conformément à l'oracle de la section 5) en cas de stupéfiants avec alcool. **Aucun seuil de concentration** n'est fixé dans le CR : le critère est le résultat positif de l'analyse. Les seuils analytiques relèvent d'un arrêté (hors base). `R235-4` (`LEGIARTI000033068514`) renvoie à un arrêté pour les méthodes de dépistage.
- Classement : mixte. Entrée booléenne `analyse_positive_stupéfiants` ; pas de formule à traduire au-delà de la qualification et du retrait de points. Priorité faible pour N3 (peu de cas chiffrés).
- Ambiguïté : `L235-1` I, « si la personne se trouvait également sous l'empire d'un état alcoolique ... égale ou supérieure aux taux fixés par les dispositions législatives ou réglementaires » : lecture A, seuil du délit (`L234-1`) ; lecture B, seuil contraventionnel (`R234-1`). Le texte dit « aux taux fixés » au pluriel.
- `L237-1` (`LEGIARTI000054724812`) : conduite « manifestement » sous l'effet de substances ; entrée d'appréciation `appréciation_usage_manifeste_substances`.

### 4.5 Excès de vitesse et limitations de vitesse

- `R413-14` (`LEGIARTI000048533039`, depuis 2024-01-01) : dépassement de moins de 50 km/h : contravention de la quatrième classe ; troisième classe si dépassement inférieur à 20 km/h et vitesse maximale autorisée supérieure à 50 km/h ; peines complémentaires à partir de 30 km/h ; retrait : **quatre points** de 40 à moins de 50 km/h, **trois** de 30 à moins de 40, **deux** de 20 à moins de 30, **un** de 5 à moins de 20. Le texte ne prévoit aucun retrait sous 5 km/h.
- `L413-1` (`LEGIARTI000051877176`) : dépassement de **50 km/h ou plus** : délit, trois mois et 3 750 euros, moitié du nombre maximal de points, amende forfaitaire de 300 euros (minorée 250, majorée 600).
- `L224-1` I 5° (`LEGIARTI000054724338`, `ABROGE_DIFF`) : rétention du permis en cas de dépassement de **40 km/h ou plus** établi par appareil homologué. `L325-1-2` (`LEGIARTI000054724825`) : immobilisation et mise en fourrière au dépassement de **50 km/h ou plus**.
- Limites (articles en vigueur) :
  - `R413-2` (`LEGIARTI000042240048`) hors agglomération : **130** (autoroutes), **110** (deux chaussées séparées par terre-plein), **80** (autres routes), **90** sur les voies à deux voies ou plus par sens signalées ; pluie : **110**, **100**, **80**.
  - `R413-3` (`LEGIARTI000028436430`) agglomération **50** (relevable à **70** ; boulevard périphérique de Paris **70**). `R413-4` (`LEGIARTI000006842181`) : visibilité inférieure à 50 mètres, **50** km/h.
  - `R413-5` (`LEGIARTI000006842183`) : élève et délai probatoire : **110**, **100**, **80**. `R413-7` (`LEGIARTI000006842185`) : véhicules de 3,5 tonnes ou moins avec crampons : **90**.
  - `R413-8` (`LEGIARTI000028436426`) : plus de 3,5 tonnes : **90**, **80**, **80** (relevé à **90** jusqu'à 12 tonnes), **60** (articulés ou remorque de plus de 12 tonnes), **50** en agglomération (**70** au périphérique). `R413-9` (`LEGIARTI000033842004`) : matières dangereuses ou transports exceptionnels : **80**, **60**, **70**, **50**.
  - `R413-1` (`LEGIARTI000006842177`) : les limites plus restrictives de l'autorité de police prévalent.
- Interfaces : `ExcesVitesseSanction@v1` (entrées : vitesse retenue, vitesse maximale autorisée, `date_d_application` ; sorties : tranche, classe de contravention ou délit, retrait de points, peines complémentaires ouvertes) ; `VitesseMaximaleAutorisee@v1` (entrées : catégorie de véhicule, PTAC, type de voie, pluie, probatoire, visibilité, agglomération ; sortie : limite en km/h).
- Bornes : dépassements de 4, 5, 19, 20, 29, 30, 39, 40, 49, 50 km/h ; vitesse maximale autorisée de 50 et 51 km/h avec dépassement de 19 et 20 km/h ; limites pluie ; visibilité de 49, 50, 51 mètres ; PTAC de 3,5 tonnes, 12 tonnes.
- Ambiguïtés : (1) « dépassement de la vitesse maximale autorisée » : vitesse mesurée ou vitesse retenue après marge technique (marge dans un arrêté, hors base) ; le CR ne dit pas la marge. (2) `R413-14` I : « inférieur à 20 km/h » et « supérieure à 50 km/h » pour la 3e classe ; une limite de 50 km/h exactement relève de la 4e classe (lecture littérale). (3) `R413-8` 2° et 3° : combinaison « poids total » (PTAC) et « poids total roulant autorisé » : le texte parle de « poids total » sans dire lequel ; lecture A, PTAC ; lecture B, PTRA. (4) `R413-2` I 3° : les voies à deux voies ou plus « sections ... font l'objet d'une signalisation » : sans signalisation, la limite est-elle 80 ou 90 ? À qualifier.
- Dépendances : `R411-25` et signalisation (non relue), classes de contravention (code pénal), arrêté de marge technique.

### 4.6 Poids, dimensions, PTAC, PTRA

- `R312-4` (`LEGIARTI000043907798`) : PTAC maximal : deux essieux **19 t** ; trois essieux **26 t** ; quatre essieux ou plus **32 t** ; autobus articulé à une section **32 t**, à deux sections **38 t**, autocar articulé **28 t**. PTRA : **38 t** (au plus quatre essieux), **40 t** (plus de quatre), **42 t** et **44 t** pour le transport intermodal jusqu'à **13,72 m** (45 pieds).
- `R312-5` (`LEGIARTI000043893478`) : essieu le plus chargé **13 t** (**12 t** au-delà de 40 t) ; amende de quatrième classe par tranche de **0,3 t** de dépassement ; immobilisation si plus de **5 %**.
- `R312-6` (`LEGIARTI000043893485`) : charge de l'essieu selon la distance entre essieux (7,350 t, majoration de 0,35 t par tranche de 5 cm, 10,5 t...).
- `R312-3` (`LEGIARTI000023821543`) : remorque au plus **1,3** fois le poids réel du tracteur ; majoration au-delà de **32 t**, plafond **1,5**.
- `R312-2` (`LEGIARTI000032401231`) : poids réel et PTAC inscrit au certificat d'immatriculation ; amende par tranche pour dépassement jusqu'à 0,5 tonne (3,5 t ou moins).
- `R312-10` (`LEGIARTI000039277978`) largeur : **2,60**, **2,55**, **2,95**, **2**, **1**, **1,5**, **0,90** mètre selon la catégorie. `R312-11` (`LEGIARTI000055142017`, depuis 2026-11-26) longueur : **4**, **3**, **3,7**, **1,65**, **12**, **13,50**, **15**, **16,5**, **18,75**, **24,5** mètres...
- `L312-1` (`LEGIARTI000025558210`) : norme maximale de **44 tonnes** pour cinq essieux.
- Interface : `PoidsDimensionsVehicule@v1` (entrées : catégorie, nombre d'essieux, distances entre essieux, poids réels, dimensions ; sorties : conformité par critère, tranches de dépassement, nombre d'amendes de 4e classe).
- Bornes : chaque plafond égal, plus 1 kg ou 1 cm ; 5 % de dépassement ; 32 t pour le coefficient `R312-3` ; essieux à 0,90 m, 1,35 m, 1,80 m.
- Ambiguïtés : (1) « autant de fois qu'il y a de tranches de dépassement de 0,3 tonne » (`R312-5`), `R312-8` (une tonne), `R312-3` (0,1 du coefficient) : tranche entamée ou tranche complète. (2) « poids réel » du tracteur et du chargement. (3) `R312-6` majoration « par tranche de 5 centimètres » : tranche entière ou proportionnelle.
- Dépendances : arrêtés d'application (dérogations), `R311-1` (définitions, non relu).

### 4.7 Contrôle technique

- `R323-22` (`LEGIARTI000034075672`) véhicules légers : contrôle dans les **six mois** précédant l'expiration d'un délai de **quatre ans** à compter de la première mise en circulation ; ensuite **tous les deux ans** ; avant toute mutation au-delà de quatre ans (dispense si contrôle dans les six mois) ; collection : **cinq ans** ; N1 : contrôle complémentaire pollution dans les **deux mois** précédant **un an** après chaque contrôle.
- `R323-27` (`LEGIARTI000048245860`) deux ou trois roues et quadricycles à moteur : **cinq ans** puis **trois ans** (à compter du 1er janvier 2023).
- `R323-23` (`LEGIARTI000037676165`) transport en commun : tous les **six mois**. `R323-24` (`LEGIARTI000006841864`) moins de dix places, transport public : **un an** puis tous les ans. `R323-25` (`LEGIARTI000034075679`) plus de 3,5 t : un an puis tous les ans.
- `R323-1` (`LEGIARTI000053003281`) : amende de la quatrième classe pour circulation sans contrôle ; immobilisation possible. `R325-6` (`LEGIARTI000006841883`) : fiche de circulation provisoire valable **sept jours**.
- Interface : `ControleTechniqueEcheance@v1` (entrées : catégorie, `date_première_mise_en_circulation`, `dates_contrôles`, `mutation_prévue` (`optionnel`), collection ; sorties : prochaine fenêtre (début, fin), contrôle complémentaire).
- Bornes : veille, jour, lendemain du quatrième anniversaire moins six mois ; 29 février ; mutation avant et après quatre ans ; contrôle à moins de six mois d'une mutation.
- Ambiguïtés : (1) point de départ du « renouvelé tous les deux ans » : date du contrôle ou date limite de la fenêtre. (2) « dans les six mois précédant l'expiration d'un délai de quatre ans » : fenêtre fermée ou ouverte, bornes. (3) Ajout d'années et d'un mois à une date en fin de mois (29 février).
- Dépendances : arrêtés sur les défaillances et la contre-visite (hors base).

### 4.8 Suspension, annulation, rétention, immobilisation, délais

- `L224-2` (`LEGIARTI000054724528`, depuis 2026-08-20) : suspension administrative prononcée dans **72 heures** de la rétention (**120 heures** si vérifications d'alcool ou de stupéfiants) ; durée au plus **six mois**, portée à **un an** dans certains cas, doublée pour les professionnels du transport de personnes. Anomalie de lecture : le I commence par « I A » avec 1° à 3°, puis un « I » dont la liste reprend à « 3° », sans 1° ni 2° dans `content_text` ; la fiche d'analyse doit relire la structure source (candidat `NUMEROTATION`, à qualifier).
- `L224-7` et `L224-8` (`LEGIARTI000054724509`, `LEGIARTI000054724491`) : suspension provisoire ou avertissement ; durée au plus six mois, un an dans certains cas.
- `R224-3` (`LEGIARTI000006841447`) : permis tenu à disposition pendant **douze heures** après la rétention ; prorogation jusqu'à midi le jour suivant si la rétention expire entre **dix-huit et vingt-deux** heures.
- `R224-6` (`LEGIARTI000041910332`) : restriction aux véhicules à antidémarrage jusqu'à **un an**.
- Chapitre 5 du livre 2 (`L225-1` à `L225-9`) : fichier et communication des informations, hors périmètre.
- `L325-7` (`LEGIARTI000045072423`) : véhicule réputé abandonné après **quinze jours** de la mise en demeure ; **dix jours** pour certains véhicules ; **sept jours** pour les véhicules de l'infraction `L236-1`. `A325-14` (`LEGIARTI000045936067`) : liste des véhicules à dix jours selon genre et âge (par exemple « âgé de plus de 12 ans »).
- `L325-9` (`LEGIARTI000042035312`) : produit de la vente tenu à disposition **deux ans**.
- Interfaces : `SuspensionAdministrative@v1` (entrées : cas, date de rétention, heure, professionnel ; sorties : délai de décision, durée maximale) ; `FourriereAbandon@v1` (entrées : date de mise en demeure, genre, âge, marque ; sorties : date d'abandon).
- Ambiguïtés : calcul des heures (début : rétention ou notification) ; jours « francs » ou non ; « dans les soixante-douze heures » pendant un week-end.

### 4.9 Autres blocs calculables

- Âges et conditions de délivrance : `R221-5` (`LEGIARTI000048644681`) : **seize ans** (A1, B1), **dix-sept** (B), **dix-huit** (A2, C1, BE, C1E), **vingt et un** (C, CE, D1, D1E, tricycle de plus de 15 kW), **vingt-quatre** (D, DE). `R211-3` (`LEGIARTI000032322900`) : seize ans, **quinze** pour l'apprentissage anticipé (`L211-3`, `LEGIARTI000030984718`). `R221-20` (`LEGIARTI000032468138`) : seize ans (machines agricoles) et dix-huit ans selon la largeur de **2,50 mètres**.
- Validité : `R221-1-1` (`LEGIARTI000032289698`) : **quinze ans** (A1, A2, A, B, B1, BE), **cinq ans** (C et D). `R221-11` (`LEGIARTI000046217357`) : périodicité médicale **cinq ans**, **deux ans** dès 60 ans, **un an** dès 76 ans ; **un an** dès 60 ans pour les catégories D.
- Reconnaissance et échange : `R222-1` (`LEGIARTI000043927934`), `R222-3` (`LEGIARTI000035977232`) : reconnaissance **un an** après l'acquisition de la résidence normale. `R221-1` (`LEGIARTI000032289687`) : résidence normale **185 jours** par année civile.
- Distance de sécurité : `R412-12` (`LEGIARTI000051682619`) : au moins **deux secondes** ; **50 mètres** pour les véhicules de plus de 3,5 t ou de plus de 7 mètres hors agglomération.
- Casque : `R431-1` (`LEGIARTI000006842331`) : quatrième classe et trois points.
- Délai de désignation : `A121-1` (`LEGIARTI000044233114`) : **quarante-cinq jours** à compter de l'avis de contravention.
- Responsabilité pécuniaire, stationnement (`R417-9` à `R417-11`, avec `R417-11` à version future au 2027-01-01) : quatrième classe et points ; calculable pour qualification, sans barème de montant dans le CR.
- Interface proposée : `PermisConditionsDelivrance@v1` (âge, catégorie ; sortie : éligibilité par catégorie).

### 4.10 Entrées d'appréciation recensées

| Notion                                                                                | Où                                               | Nom proposé                                  |
| ------------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------- |
| ivresse manifeste                                                                     | `L237-1` 1° (`LEGIARTI000054724812`)             | `appréciation_ivresse_manifeste`             |
| usage ou consommation manifeste de substances                                         | `L237-1` 2° et 3°                                | `appréciation_usage_manifeste_substances`    |
| « raisons plausibles de soupçonner »                                                  | `L224-1` I 4° (`LEGIARTI000054724338`), `L235-2` | `appréciation_raisons_plausibles`            |
| « conditions optimales de circulation », « maître de sa vitesse »                     | `R413-17` (`LEGIARTI000047794480`)               | `appréciation_maîtrise_vitesse`              |
| « comportement prudent et respectueux »                                               | `R412-6` I                                       | `appréciation_comportement_prudent`          |
| stationnement « gênant », « très gênant »                                             | `R417-10`, `R417-11`                             | `appréciation_stationnement_gênant`          |
| « distance de sécurité suffisante » (en plus du plancher de deux secondes)            | `R412-12` I                                      | `appréciation_distance_suffisante`           |
| infraction « compromettant la sécurité ou le droit à réparation » (mise en fourrière) | `L325-1`                                         | `appréciation_mise_en_fourrière`             |
| « valeur marchande insuffisante »                                                     | `L325-7`                                         | `appréciation_valeur_marchande_insuffisante` |
| « affection incompatible avec la délivrance du permis »                               | `R221-14`, `R224-21`                             | `appréciation_aptitude_médicale`             |

## 5. Oracles externes

Rappel (AGENTS.md §3, §4.3) : une valeur d'oracle doit figurer effectivement dans la source citée ; l'oracle vient d'une source indépendante du traducteur ; les implémentations de référence sont des oracles, pas des modèles à recopier. Les pages ci-dessous ont été ouvertes avec l'outil de lecture web le 2026-12-11 et décrites d'après leur contenu.

| Source                                                                                     | URL ouverte                                                      | Ce qu'elle couvre                                                                                                                                                                                                                                                                                                                                                                     | Valeurs                                                            |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Service-public, « Permis de conduire : barème des points retirés par infraction » (F31551) | https://www.service-public.gouv.fr/particuliers/vosdroits/F31551 | Tableaux par infraction : classe de contravention ou délit et points retirés (alcool, stupéfiants, vitesse, ceinture, règles de circulation, équipements). Ne donne pas les amendes. Exemples relevés : alcool 0,5 à 0,8 g/L : 4e classe, 6 points ; excès de 20 à moins de 30 km/h : 2 points ; excès de 50 km/h ou plus : délit, 6 points ; stupéfiants et alcool : délit, 9 points | Chiffrées (points). Candidate `brochure_officielle` pour le barème |
| Service-public, « Récupération des points du permis de conduire » (F1685)                  | https://www.service-public.gouv.fr/particuliers/vosdroits/F1685  | Délais de récupération : 6 mois (un point), 2 ans, 3 ans, 10 ans ; stage : jusqu'à 4 points par an dans la limite de 12 ; point de départ : date de réalité de l'infraction                                                                                                                                                                                                           | Chiffrées. Candidate pour `RecuperationPoints@v1`                  |
| Service-public, « Vitesse au volant » (F19460)                                             | https://www.service-public.gouv.fr/particuliers/vosdroits/F19460 | Tableau des limites par type de route, par pluie et en probatoire ; amende et points par tranche de dépassement ; détecteur de radar                                                                                                                                                                                                                                                  | Chiffrées (km/h, euros, points)                                    |
| Service-public, « Alcool au volant » (F2881)                                               | https://www.service-public.gouv.fr/particuliers/vosdroits/F2881  | Seuils 0,2 / 0,5 / 0,8 g/L et mg/L, peines, points, durées de suspension et d'annulation. La page contient un intitulé « entre 0,5 et 0,8 » contredit par son texte (0,2 à 0,8) : coquille probable, à signaler en cas de cas d'oracle                                                                                                                                                | Chiffrées                                                          |
| Service-public, « Contrôle technique d'une voiture (catégorie M1) » (F33354)               | https://www.service-public.gouv.fr/particuliers/vosdroits/F33354 | Validité de 2 ans, premier contrôle dans les 6 mois avant le 4e anniversaire, contre-visite sous 2 mois, amende                                                                                                                                                                                                                                                                       | Chiffrées (délais). Les montants d'amende ne sont pas dans le CR   |

Sources nommées, **non ouvertes** (URL à vérifier) :

- Arrêté fixant la marge technique de mesure des cinémomètres et arrêtés d'homologation des éthylotests (Journal officiel) : valeurs de marge, hors CR. URL à vérifier.
- Arrêté fixant les seuils analytiques de dépistage des stupéfiants : seuils absents du CR. URL à vérifier.
- ANTAI, barème de points des avis de contravention (PDF cité par une recherche, non ouvert) : à ouvrir avant tout usage. URL à vérifier.
- « Mes points permis » (téléservice du ministère de l'Intérieur) : solde de points, non consultable sans compte. URL à vérifier.
- Tests ou calculateurs OpenFisca : aucun calculateur du Code de la route n'est connu ; non recherché dans le dépôt OpenFisca. À vérifier.
- Jurisprudence (Conseil d'État, Cour de cassation) : sources d'interprétation pour les appréciations, pas des valeurs d'oracle (AGENTS.md §3).

Limites des oracles : les pages de service-public indiquent des **montants d'amende** (ex. 135 euros, 68 euros) qui relèvent du CPP et du code pénal, non ingérés : elles ne servent pas d'oracle pour le CR seul, sauf mention explicite dans un cas. Les pages présentent la règle générale, pas la version à une date passée : un cas daté doit citer `retrieved` et la version du CR à la date.

## 6. Plan de formalisation Catala priorisé

Niveau visé : N1 (fiche d'analyse validée), puis N2 (compilé), puis N3 (testé avec au moins un cas non-LLM). L'interface n'est figée qu'après fusion d'une fiche d'analyse sur `main` (AGENTS.md §6) : les noms ci-dessous sont des propositions.

### 6.1 Noyau prioritaire (6 nœuds)

| #   | Nœud                           | Articles (num + `LEGIARTI`)                                            | Raison de la priorité                                                                                  | Oracle                                                                              | Niveau visé |
| --- | ------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | ----------- |
| 1   | `PermisProbatoireCapital@v1`   | `L223-1` (`LEGIARTI000036749888`), `R223-1` (`LEGIARTI000037302633`)   | Règle chiffrée (12, 6, 2 ou 3 points, 3 ou 2 ans), dates ; dépendances limitées (`L211-3`)             | Service-public F1685 (capital et probatoire à relire) ; dérivation manuelle humaine | N1 puis N3  |
| 2   | `RetraitPointsCumul@v1`        | `L223-2` (`LEGIARTI000006840957`), `R223-2` (`LEGIARTI000006841413`)   | Plafonds 2/3 et 8 ; très court, utile aux nœuds 1, 3 et 4                                              | Service-public F1685, F31551                                                        | N1 puis N3  |
| 3   | `RecuperationPoints@v1`        | `L223-6` (`LEGIARTI000023718484`), `R223-8` (`LEGIARTI000053304270`)   | Délais de 6 mois, 2, 3 et 10 ans ; ambiguïtés à exposer en `AMBIGUITE` ; forte valeur pour les usagers | Service-public F1685                                                                | N1 puis N2  |
| 4   | `ExcesVitesseSanction@v1`      | `R413-14` (`LEGIARTI000048533039`), `L413-1` (`LEGIARTI000051877176`)  | Barème par tranche, seuils à ± 1 km/h ; oracle chiffré                                                 | Service-public F19460, F31551                                                       | N1 puis N3  |
| 5   | `AlcoolemieQualification@v1`   | `L234-1` (`LEGIARTI000054724895`), `R234-1` (`LEGIARTI000038954545`)   | Seuils chiffrés et catégories de conducteur ; oracle chiffré                                           | Service-public F2881, F31551                                                        | N1 puis N3  |
| 6   | `ControleTechniqueEcheance@v1` | `R323-22` (`LEGIARTI000034075672`), `R323-27` (`LEGIARTI000048245860`) | Délais de date, mutation, collection ; calcul de dates (cas aux bornes)                                | Service-public F33354                                                               | N1 puis N3  |

Ordre de travail proposé : 2, 1, 3 (briques du permis à points), puis 4 et 5 en parallèle, puis 6.

### 6.2 Deuxième vague

| Nœud                            | Articles                                                                                      | Remarque                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `VitesseMaximaleAutorisee@v1`   | `R413-2` (`LEGIARTI000042240048`), `R413-3`, `R413-4`, `R413-5`, `R413-7`, `R413-8`, `R413-9` | Beaucoup de branches ; oracle F19460 ; dépend de la signalisation       |
| `PoidsDimensionsVehicule@v1`    | `R312-2` à `R312-6`, `R312-10`, `R312-11`, `L312-1`                                           | Barèmes chiffrés, pas d'oracle officiel ouvert ; ambiguïtés de tranches |
| `SuspensionAdministrative@v1`   | `L224-2` (`LEGIARTI000054724528`), `L224-7`, `L224-8`, `R224-3`                               | Heures ; liste « I A / I » à relire ; version future au 2029-01-01      |
| `PermisConditionsDelivrance@v1` | `R221-5` (`LEGIARTI000048644681`), `R211-3`, `R221-1-1`, `R221-11`, `R221-20`                 | Tables d'âges et de validité                                            |
| `FourriereAbandon@v1`           | `L325-7` (`LEGIARTI000045072423`), `A325-14` (`LEGIARTI000045936067`), `L325-9`               | Dépend de listes d'arrêté                                               |
| `PermisEtranger@v1`             | `L223-10`, `L223-11`, `R222-1`, `R222-3`                                                      | Dépend du noyau 1 à 3                                                   |
| `StupefiantsQualification@v1`   | `L235-1` (`LEGIARTI000054724851`), `L235-3`, `L237-1`                                         | Pas de seuil dans le CR ; entrées d'appréciation                        |
| `DistanceSecurite@v1`           | `R412-12` (`LEGIARTI000051682619`)                                                            | Petit nœud (deux secondes, 50 mètres)                                   |
| `DelaiDesignation@v1`           | `A121-1`, `A121-1-1`, `L121-6`                                                                | Délai de quarante-cinq jours ; renvois                                  |

## 7. Premiers constats mécaniques

Balayage **à blanc** (aucune écriture en base, aucun constat publié) du 11/12/2026 sur `bugdeloi_codes_eval`, avec les huit codes suivis chargés (les cinq codes de production copiés en lecture seule, plus le CR, le CCONS et le CMF ingérés depuis le stock DILA). Détecteurs de `packages/sweep` : `ref-morte-liens@1.1.0`, `ref-morte-texte@1.1.1`, `numerotation@1.1.1`, `definitions@1.1.1`, `syntaxe@1.1.0`, `caduc@1.0.0`, `renvoi-subdivision@1.0.7`, `decret-attendu@1.0.5`. Ce sont des **candidats** au sens d'AGENTS.md §4.4 : ils deviendront publics au premier balayage nocturne qui suivra l'ingestion du CR en production, avec leur certificat et leur force d'indice.

| Détecteur                     | Type, sous-type                             | Candidats CR | Indice                |
| ----------------------------- | ------------------------------------------- | -----------: | --------------------- |
| `ref-morte-liens`             | `REF_MORTE`, abrogé                         |            7 | non renseigné         |
| `ref-morte-texte`             | `REF_MORTE`, abrogé                         |           20 | non renseigné         |
| `ref-morte-texte`             | `REF_MORTE`, transféré                      |            1 | non renseigné         |
| `syntaxe`                     | `SYNTAXE`, guillemet droit non apparié      |            5 | non renseigné         |
| `caduc`                       | `CADUC`, période échue                      |            6 | faible (6)            |
| `renvoi-subdivision`          | `NUMEROTATION`, subdivision inexistante     |            3 | moyen (1), faible (2) |
| `decret-attendu`              | `DECRET_ATTENDU`, sans renvoi réglementaire |           36 | faible (36)           |
| `numerotation`, `definitions` |                                             |            0 |                       |
| **Total**                     |                                             |       **78** |                       |

**Renvois vers des articles abrogés (`REF_MORTE`, 28 candidats).** Ils se concentrent sur quelques cibles :

- `L325-6` (dernière version `LEGIARTI000006841149`, `ABROGE`, fin le 2021-04-01) est cité par `L318-4`, `L343-1`, `L344-1`, `R325-45` et `R343-4` ;
- `R325-36` (`LEGIARTI000022474772`, `ABROGE`, fin le 2021-04-01) et `R325-35` (`LEGIARTI000006841936`) sont cités par `R325-5-1`, `R325-8`, `R343-4` et `R344-4` ;
- `R326-17` (`LEGIARTI000020517875`, `ABROGE`, fin le 2011-07-01) est cité par `R327-1`, `R327-3` et `R342-5` ;
- `R321-14` et `R321-14-1` (fin le 2026-01-01) sont cités par `R318-10` et `R330-3` ;
- `R318-7`, `R318-8` et `R322-12` sont cités par `R342-2` ;
- `D328-1` cite l'article 1007 du CGI (`LEGIARTI000042910570`, `ABROGE`, fin le 2022-01-01) ;
- `D222-8` cite `R221-3`, transféré le 2013-01-19 (`LEGIARTI000006841364`, `TRANSFERE`).

Les articles des chapitres « outre-mer » (`R342-*`, `R343-*`, `R344-*`) citent des listes d'articles applicables outre-mer : un renvoi peut y viser une rédaction antérieure de façon légitime, et la qualification reste à faire (§4.4, `REF_MORTE` est un candidat).

**Périodes échues (`CADUC`, 6 candidats, indice faible).** Bornes antérieures au 11/12/2026 dans le texte en vigueur : `R221-4`, `R221-8` et `R221-9` (« avant le 19 janvier 2013 »), `R212-3` (« avant le 31 décembre 2019 »), `R311-1` (« avant le 5 juillet 1996 ») et `R312-11` (« avant le 1er novembre 2014 »). Ces dates délimitent le plus souvent des situations encore en cours (permis délivrés avant une date) : l'indice faible le signale.

**Subdivisions non retrouvées (`NUMEROTATION`, 3 candidats).** `R225-2` vise « le II de l'article L. 223-1 » (indice moyen) ; `L143-1` vise « le II du présent article » ; `R121-6` vise « le 9° du II de l'article R. 417-10 ».

**Délégations sans renvoi réglementaire retrouvé (`DECRET_ATTENDU`, 36 candidats, indice faible).** Articles législatifs qui renvoient à un décret ou à un arrêté sans article réglementaire des codes ingérés qui les cite : par exemple `L121-4`, `L130-1`, `L211-2`, `L212-5`, `L223-3`, `L223-8`, `L234-7`, `L311-1`, `L317-1`, `L325-11` et une série d'articles `L329-*`. Les arrêtés d'application du CR sont pour la plupart des textes autonomes, hors des codes ingérés : l'indice est faible pour cette raison (§4.4, définition de `DECRET_ATTENDU`).

**Guillemets droits non appariés (`SYNTAXE`, 5 candidats).** `L411-4`, `R344-1`, `R344-2`, `R343-2` et `R417-10`. Le contrôle porte sur `content_text` ; la relecture du HTML LEGI dira s'il s'agit d'une coquille du texte source ou d'un artefact de mise en forme.

Aucun candidat `numerotation` n'a été produit. La structure du I de `L224-2` (§4.8) n'est pas détectée par ce détecteur, qui ne cherche que les numéros répétés : elle reste à relire à l'analyse.

### Contre-lecture de trois renvois à des subdivisions

Sur la projection du 11/12/2026 décrite au §1, la comparaison des chemins avant et après correction
de la lecture HTML conserve un candidat du Code de la route. Le tableau du premier balayage
ci-dessus reste le relevé historique.

- **L143-1** (`LEGIARTI000051877182@2025-12-31`). Le II commence dans un paragraphe après
  un tableau. L’ancien découpage rattachait ce marqueur au texte de la dernière cellule.
- **R121-6** (`LEGIARTI000053184475@2025-12-29`) vers **R417-10**
  (`LEGIARTI000045025551@2022-01-16`). Le 9° du II apparaît dans le HTML. Un guillemet droit
  non apparié plus haut masque la fin de la liste. La seconde lecture rend le contrôle incomplet.
  Le signalement syntaxique distinct reste à examiner.
- **R225-2** (`LEGIARTI000041910370@2020-05-22`) vers **L223-1**
  (`LEGIARTI000036749888@2018-03-30`). Le renvoi au II est présent. La cible compte cinq
  paragraphes et aucune occurrence autonome du chiffre romain II. Le deuxième alinéa est une
  piste de lecture. Le programme ne peut pas décider quelle subdivision était visée.

Rejeu en lecture seule sur la projection LEGI. La ligne attendue est
`R225-2 | L223-1 | t | 5 | 0`. Zéro ligne indique que les versions ou empreintes attendues
ne sont pas disponibles. Cette requête contrôle la forme du renvoi sans trancher son interprétation.

```sql
WITH s AS (
  SELECT * FROM legal_article WHERE id = 'LEGIARTI000041910370'
    AND date_debut = DATE '2020-05-22'
    AND text_sha256 = '602e6be2d0d3f7cd6d8df9b437608fdc59d0602b729943c2fa4625233d69f5c2'
), t AS (
  SELECT * FROM legal_article WHERE id = 'LEGIARTI000036749888'
    AND date_debut = DATE '2018-03-30'
    AND text_sha256 = 'edecf17e243aeeea771638a65d5406246823fb98ea52677e7ba5a9acb6386d66'
)
SELECT s.num AS source, t.num AS cible,
       position('du II de l''article L. 223-1' IN s.content_text) > 0 AS renvoi,
       regexp_count(t.content_html, '<p[ >]') AS paragraphes,
       regexp_count(t.content_text, '\mII\M') AS marques_ii
FROM s JOIN t ON s.text_id = t.text_id
WHERE t.text_id = 'LEGITEXT000006074228';
```

## 8. Limites

- Textes **hors base** : code pénal (classes de contraventions et montants, peines complémentaires), code de procédure pénale (amende forfaitaire, minorée, majorée, composition pénale), code des transports, code de la santé publique, code de la voirie routière, arrêtés non repris dans la « Partie arrêtés » du CR (marge technique des cinémomètres, seuils de stupéfiants, homologations, arrêtés de contrôle technique).
- La « Partie arrêtés » de LEGI ne contient que 8 articles en vigueur ; les arrêtés d'application du CR sont pour la plupart des textes autonomes.
- **Historiques** : la ventilation par livre et titre suppose qu'un numéro d'article reste dans la même section ; 127 versions n'ont aucune correspondance. Les versions historiques n'ont pas de section dans l'arbre daté.
- **Classement** : seuls les chapitres marqués `relu` ont eu leurs articles clés lus ; les autres sont classés d'après le titre. Les 17 chapitres sans article en vigueur sont conservés dans l'arbre.
- **Versions à venir** : 33 articles ont une version future au 2029-01-01 (32) ou 2027-01-01 (1) ; leur texte n'a pas été comparé. Un nœud cite la version applicable à `date_d_application`.
- **Incohérences de données relevées** : (a) `R*221-2` (astérisque dans `num`) ; (b) version `LEGIARTI000006841071` de `L235-1` à l'état `MODIFIE_MORT_NE` avec une date de fin (2002-06-13) antérieure à sa date de début (2003-02-04) ; (c) structure du I de `L224-2` (§4.8) ; (d) l'intitulé de la page F2881 (§5).
- Les valeurs de ce document n'ont été relues que sur `content_text` ; elles ne remplacent ni la relecture du HTML LEGI (empreinte `text_sha256`) à l'analyse ni la lecture des renvois non ingérés.
- Aucune qualification juridique n'est faite ici : les ambiguïtés sont exposées, pas tranchées.
