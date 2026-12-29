# Charte visuelle BugDeLoi 2.0

La charte BugDeLoi 2.0 privilégie la compréhension immédiate : une page éditoriale claire sur papier
blanc neutre, une divulgation progressive des détails techniques (identifiants `LEGIARTI`, empreintes
SHA-256, formules) et des surfaces calmes. L’identité reste celle d’un site citoyen indépendant, sans
emblèmes publics ni DSFR.

## Couleurs

| Rôle | Teinte | Usage |
| --- | --- | --- |
| Papier blanc neutre | `#FFFFFF` | Fond principal des pages, des tableaux et du texte de loi. |
| Surface secondaire | `#F5F7FA` | Bandeaux narratifs alternés, encadrés de résumé et fond de graphique. |
| Encre ardoise | `#0F172A` | Texte courant, titres et chiffres. |
| Bordure discrète | `#DCE3EC` | Séparations, tableaux et contours des panneaux. |
| Bleu civique | `#1546B8` | Actions principales, états actifs, courbes et liens. |
| Vermillon | `#C9351C` | Alertes et effets de seuil marqués (`#A32611` en texte courant sur blanc ou teinte douce `#FCECE9`). |
| Fond code | `#0F141E` | Réservé aux blocs de code Catala, JSON et commandes CLI, avec texte clair `#F8FAFC`. |
| Surligneur jaune | `#F2E549` | Passage ciblé à l’intérieur d’une citation officielle ouverte. |

## Typographie

| Rôle | Police | Usage |
| --- | --- | --- |
| Éditorial | **Source Serif 4**, serif | Titres et citations officielles de la loi. |
| Interface | **Archivo**, sans-serif | Navigation, commandes, libellés, explications et texte courant. |
| Mesure et code | **JetBrains Mono**, monospace | Montants, taux, formules, code, identifiants `LEGIARTI` et commandes. |

Aligne les montants à droite dans les tableaux avec `font-variant-numeric: tabular-nums`.
Affiche leur signe, leur unité et leur période (par mois et par an dans le simulateur).

## Composition

- **Clarté d’abord, preuve à la demande.** L’accueil répond en un regard à trois questions : ce qu’est
  BugDeLoi, ce qu’on peut y faire et un exemple concret en langage courant. Les tables détaillées et les
  empreintes cryptographiques restent dans les pages d’usage ou derrière un panneau dépliable.
- Dans le simulateur, le foyer de départ représente une situation courante, avec un total mensuel et annuel,
  et des lignes pliables dont chaque règle ouvre la citation de loi correspondante.
- Dans les enquêtes, le titre et le résumé humain passent avant le chiffre repère.
- Les panneaux utilisent des rayons contenus (`6 px` à `10 px`), sans cartes imbriquées ni filets noirs
  agressifs.

## Accessibilité et implémentation

- Respecte WCAG 2.2 AA (au moins 4,5:1 pour le texte courant, 3:1 pour le grand texte et les composants
  graphiques, focus visible).
- Associe la couleur à un libellé, une forme ou un motif. Fournis une alternative textuelle ou tabulaire
  pour les graphiques et un équivalent clavier pour chaque contrôle.
- Applique la CSP stricte : zéro attribut inline `style=` dans les templates ou le HTML généré.
- Soumets les sources et les pages rendues aux contrôles Impeccable et `bun run check:copy`.
