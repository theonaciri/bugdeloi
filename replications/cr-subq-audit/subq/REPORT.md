# Rapport SubQ — Code de la route

Campagne Sol : 1 020 articles exécutables, état initial 539 ok, 405 écarts, 76 échecs de mutation.
Arbitrage indépendant par des agents SubQ Savant 1.4 (opencode/subq-savant-1.4-free), sans modifier la
campagne Sol ni le dépôt. Aucun niveau de preuve n'est attribué ni promu : ce sont des avis de LLM,
consignés comme tels.

## Inventaire

| État Sol | Articles | Traités par SubQ |
| --- | --- | --- |
| ok | 539 | 79 ciblés par la sélection P3 |
| écart | 405 | 405 (dont 23 avis antérieurs réutilisés) |
| mutation | 76 | 76 |

Les 460 articles `ok` non ciblés sont ceux qui portaient moins de deux signaux juridiques mécaniques
(exceptions, renvois, versions, TODO) : la sélection P3 est documentée dans `preparer-legal.py`.

## Priorité 1 — écarts différentiels (405)

| Classification | Articles |
| --- | --- |
| translation_error | 222 |
| convention_difference | 86 |
| reference_error | 44 |
| legal_ambiguity | 41 |
| interface_error | 8 |
| insufficient_information | 4 |

Trois motifs reviennent le plus souvent dans les constats :

1. **Sanctions rendues inconditionnellement** : `classe_contravention`, points ou suspension
   constants alors que le texte les attache à l'infraction (ex. R413-7, R413-18, R413-19, R414-1,
   R414-3, R415-5, R415-8, R416-6, R417-4, R418-1, L412-1).
2. **Conditions omises ou ajoutées** par la traduction (ex. R222-1, R326-5, R344-1-1, L325-7,
   L329-24, R211-5-3).
3. **Erreurs de référence** : précédence `et`/`ou`, entrée d'interface ignorée, branche de texte
   manquante (ex. R317-26, R317-15, R418-2, R244-1, L243-4, R313-5).

Chaque fiche (`disagreements.jsonl`) cite l'alinéa qui tranche, un contre-exemple minimal et un
correctif proposé. Les correctifs sont des propositions dans `patches/`, jamais appliqués au dépôt.

## Priorité 2 — échecs de mutation (76)

| Classification | Articles |
| --- | --- |
| mutation_non_compilable | 58 |
| mutants_survivants | 7 |
| insufficient_information | 6 |
| mutant_equivalent | 4 |
| tests_limites_manquants | 1 |

Le harnais générique ne produit que des permutations `et ↔ ou` que Catala 1.3.2 refuse sans
parenthèses : le score est muet, pas mauvais. Les cas à score insuffisant ont été reproduits (R413-4,
L329-40, R431-5, L243-1, R413-1) ; des tests de régression concrets sont proposés pour L243-1 et
R431-5. Aucun article n'est proposé pour N4 sur cette base.

## Priorité 3 — anomalies juridiques (79 articles ciblés)

| Classification | Articles |
| --- | --- |
| aucun_candidat | 53 |
| erreur_traduction | 8 |
| cas_non_couvert | 6 |
| seuil_ambigu | 4 |
| contradiction | 3 |
| renvoi_mort | 2 |
| decret_manquant | 1 |
| exceptions_chevauchantes | 1 |
| insufficient_information | 1 |

Candidats principaux (chacun avec citation et exemple dans `legal-candidates.jsonl`) :
contradiction L235-1, L236-3, R311-1 · cas non couvert L122-1, L233-1, L324-1, L342-2, L442-1,
R433-16 · seuil ambigu R312-12, R312-17, R412-1-1, R422-1 · renvoi mort L411-4, R342-2 ·
décret attendu R312-24 · exceptions chevauchantes R412-9 · erreurs de traduction R130-4, R312-13,
R313-20, R325-17, R411-19, R412-25, R412-42, R418-3.

## Contrôle de reproductibilité des correctifs

134 correctifs `translation_error` non encore exécutés ont été rejoués par 9 agents indépendants :

| Verdict | Correctifs |
| --- | --- |
| confirmé (contre-exemple reproduit, correctif vert, tests d'origine verts) | 111 |
| réfuté (casse un test légitime ou contredit des témoins N4) | 22 |
| inexécutable (correctif en prose) | 1 |

Réfutés, à **ne pas appliquer** : R225-4, R313-19, R317-9, R411-19-1, L325-1-2, R221-1-1, R234-6,
L224-1, R323-13-2, R417-1, R433-2, R433-3, R435-6, R223-1, R312-20, R321-9, R244-3, R318-3, R325-22,
R221-14-1, R343-2, R412-7.

Ce taux (16 %) montre que `translation_error` est une proposition à confirmer : un correctif qui casse
des témoins N4 indépendants révèle souvent une ambiguïté réelle ou une erreur de la référence.

Six correctifs de `verif-04` sont « confirmés » mais cassent des tests d'auteur : R211-5-3, R222-1,
L121-6, L325-12, R222-2, R223-8. Ils sont marqués `breaks_author_tests` dans `verifications.jsonl` et
exclus de `confirmed_clean` ; ils sont à relire à part (conflit de lectures, pas correctif propre).

## Préparation de la suite (`ready-for-review.json`)

| Groupe | Contenu | Nombre |
| --- | --- | --- |
| confirmed_clean | correctifs rejoués, verts, sans casser de test d'origine | 105 |
| needs_arbitration | 22 réfutés + 6 conflits de tests + 41 ambiguïtés juridiques | 69 |
| legal_candidates | candidats P3 (hors aucun_candidat) | 26 |
| inexecutable | R411-7 (correctif en prose) | 1 |
| mutator_fix | `patches/commun-mutants.patch` | 1 |

Le patch du mutateur encadre les opérandes du connecteur `et`/`ou` muté. Essai `tmp/test-mutants.py`
sur 20 articles : 175 mutants dans les deux versions, 32 mutants aux connecteurs mélangés avant,
0 après. Rien n'est appliqué au dépôt.

## Priorité 4

Voir `improvements.md` : sanctions conditionnées, précédence de la référence, conventions
« non applicable », mutateur inopérant sur les chaînes booléennes, écarts périmés, contrôle préalable
des tests existants, quirk de nommage des modules `#[test]` de `clerk`.

## Citations entre guillemets

Mesure sur les 405 fiches d'écarts (segment normalisé présent dans le texte LEGI) : le taux de citations
verbatim va de 38 % à 100 % selon le lot, médiane 57 % ; `ecart-16` est à 49 %, pas un cas isolé. Une
réécriture limitée à `ecart-16` n'a donc pas été faite ; seuls les 4 vrais identifiants entre `«…»`
(R415-5, R415-6, R414-7, R415-9) ont été passés en apostrophes inverses.

## Limites

- Avis de LLM sans relecture humaine ; aucun statut `qualified`/`published` créé, aucun niveau promu.
- La campagne Sol et `cr-suite` n'ont été que lus (copies d'essai dans `subq/out/**/work` et `/tmp`).
- Les 460 articles `ok` faiblement signalés n'ont pas été réexaminés pour anomalies.
- Les verdicts « réfuté » signalent un conflit de tests ou de témoins, pas une décision finale.

## Fichiers

`progress.json` (manifeste 1 020 articles) · `disagreements.jsonl` (405) · `mutations.jsonl` (76) ·
`legal-candidates.jsonl` (79) · `verifications.jsonl` (134) · `patches/` (un correctif lisible par
article) · `improvements.md` · `ETAT.md` · lots et sorties brutes dans `batches/` et `out/`.
