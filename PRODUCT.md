# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Les foyers explorent le calcul de leur impôt, de leurs aides et de leur revenu disponible.
- Les journalistes, juristes et chercheurs rejouent un écart et remontent à l’alinéa source.
- Les élus et leurs collaborateurs comparent les effets chiffrés d’amendements et de propositions.
- Les développeurs et les utilisateurs d’assistants IA accèdent aux mêmes calculs via l’Oracle Juridique MCP.

## Product Purpose

**BugDeLoi 2.0 · La Loi Exécutable — Boîte de Verre**

Un foyer saisit une situation, voit le calcul et peut remonter de chaque montant affiché à la règle
formalisée en Catala, puis au texte LEGI versionné. La cible couvre environ 180 articles pour l’impôt sur
le revenu, les allocations familiales, l’APL, le RSA et la prime d’activité.

## Positioning

BugDeLoi est un projet citoyen, open source et indépendant. Trois usages structurent le produit.

1. **Falaises inter-codes.** Rejouer un cas où une variation de revenu fait franchir un seuil.
   Décomposer la variation du revenu disponible en impôt et en aides.
2. **Audit DGFiP et OpenFisca.** Comparer les résultats de Catala, du code M de la DGFiP et
   d’OpenFisca sur des foyers et des périodes comparables. Instruire les écarts avec les textes
   et les traces d’exécution.
3. **Banc d’essai 2027.** Appliquer une modification de règle et comparer les effets en euros
   par situation. Les amendements et programmes suivent la même méthode et les mêmes critères de publication.

L’**Oracle Juridique MCP** donne accès aux calculs, comparaisons et explications de la même chaîne.
Une réponse expose les entrées, la date d’application, le résultat, les sources et les limites du calcul.

## Operating Context

Les six destinations cibles de la refonte sont les suivantes.

| Route       | Destination                 | Usage                                                                                                                |
| ----------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `/`         | La Loi Exécutable           | Manipuler un cas de seuil rejouable dès le premier écran et explorer les trois usages.                               |
| `/simuler`  | Simulateur Boîte de Verre   | Saisir un foyer, détailler chaque montant et ouvrir sa trace ou une comparaison externe.                             |
| `/enquetes` | Failles et enquêtes         | Lire un cas chiffré, inspecter les alinéas et rejouer le dossier. Les données brutes sont accessibles en complément. |
| `/reformes` | Banc d’essai 2027           | Comparer le droit applicable et un scénario de réforme, avec leurs hypothèses et leurs effets en euros.              |
| `/atelier`  | Atelier et Oracle Juridique | Modifier un scénario Catala, observer le calcul et consulter la documentation MCP.                                   |
| `/methode`  | Méthode et transparence     | Lire les critères des badges, les protocoles, les versions, les limites et l’archive v0.                             |

## Capabilities and Constraints

- Les modules de `@bugdeloi/sociofiscal` formalisent les règles en Catala 1.3.2. Le simulateur et
  l’Oracle exécutent le miroir TypeScript déterministe du paquet, comparé à Catala à 0,00 € d’écart
  sur plus de 1 200 foyers. Chaque règle renvoie au `LEGIARTI`, à sa version et à l’alinéa appliqué.
- La recherche de falaises balaie la plage de revenus de façon déterministe. Les comparaisons
  gardent leurs entrées, leurs référentiels et leurs écarts.
- Les prochaines étapes sont la compilation directe de Catala en WASM ou JS, le contrôle
  systématique de parité en CI et la recherche par contraintes avec Z3 dans un domaine explicite.
- L’échelle publique comporte trois badges cumulatifs, **Compilé · Confronté · Éprouvé**.
  Le [critère de chaque badge](AGENTS.md#4-trois-badges-publics) s’applique au périmètre publié.

## Brand Commitments

- Direction artistique **Imprimerie Officielle × Instrument de Précision**. [Charte visuelle](docs/DESIGN.md)
- Site citoyen indépendant · pas un service officiel · pas un conseil juridique.
- Français clair, neutralité politique, résultats chiffrés avec leurs unités et leurs sources.

## Evidence on Hand

Les rejeux v0 servent de points de départ. Le périmètre du différentiel historique de l’IR est
documenté dans [C0.10](replications/c0.10-dgfip/DIFFERENTIAL-10K.md), et l’inventaire et les audits
du [corpus v0](docs/ARCHIVE-V0.md) sont datés.

## Product Principles

- Chaque montant doit pouvoir être suivi jusqu’à sa règle et à sa source.
- Chaque enquête présente un cas concret rejouable et indique les limites du constat.
- Les hypothèses, périodes et écarts ouverts sont visibles dans les comparaisons.

## Accessibility & Inclusion

WCAG 2.2 AA. Les graphiques ont une alternative textuelle ou tabulaire, les contrôles sont
accessibles au clavier et les états sont identifiables au-delà de leur couleur.
