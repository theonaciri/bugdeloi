# Imprimerie Officielle × Instrument de Précision

La charte BugDeLoi 2.0 associe une page d’édition sur papier blanc neutre à un instrument de calcul.
La source, la règle exécutée et le résultat se lisent côte à côte. L’identité reste
celle d’un site citoyen indépendant. Les emblèmes publics et le DSFR sont exclus.

## Couleurs

| Rôle | Teinte | Usage |
| --- | --- | --- |
| Papier blanc neutre | `#FFFFFF` | Fond des pages, des tableaux et du texte de loi (le beige/crème chaud est écarté). |
| Surface secondaire | `#F3F4F6` | Bandeaux et zones de contraste doux. |
| Encre noire | `#0C0D10` | Texte courant, chiffres et filets. |
| Fond Atelier | `#0B0D11` | Panneaux de courbes et de code en mode sombre, avec texte clair `#F8F9FB`. |
| Vermillon | `#D9381E` | Failles, falaises et ruptures dans les courbes ou les résultats (`#A32611` en petit texte sur blanc). |
| Bleu technique | `#1046C4` | Calculs exécutables, traces et repères liés à l’exécution. |
| Surligneur jaune acide | `#F2E549` | Fond de l’alinéa actif, sous le texte en encre noire. |

Les trois accents ont un rôle sémantique strict. Le vermillon sur vélin et le bleu
sur fond Atelier sont réservés aux éléments graphiques compatibles avec le seuil
de contraste applicable. Les valeurs et légendes gardent l’encre ou le vélin comme
couleur de texte. Sur fond sombre, identifie les traces au moyen d’un trait clair
et d’un libellé. Contrôle les contrastes sur les fonds réellement rendus.

## Typographie

| Rôle | Police | Usage |
| --- | --- | --- |
| Éditorial | **Source Serif 4**, serif | Titres et texte de loi cité. |
| Interface | **Archivo**, sans-serif | Navigation, commandes, libellés, légendes et texte courant. |
| Mesure et code | **JetBrains Mono**, monospace | Chiffres tabulaires, euros, formules, code, traces et identifiants `LEGIARTI`. |

Aligne les montants à droite dans les tableaux avec `font-variant-numeric: tabular-nums`.
Affiche leur signe, leur unité et leur période. Garde les citations dans une colonne
de lecture et laisse les identifiants et les formules se replier sur petit écran.

## Composition

- Structure la page par des colonnes et des filets stricts de 1 px, avec des marges
  régulières et des panneaux à angles droits. Zéro carte molle `rounded-2xl` et zéro halo pastel.
- Dès le premier écran de l’accueil, une commande de revenu déclenche un cas de seuil
  rejouable. La variation de la courbe, les postes du calcul et l’alinéa actif se répondent.
- Dans le simulateur, une ligne de résultat ouvre sa trace et son alinéa. Sur mobile,
  présente la commande, le résultat et sa source dans cet ordre.
- Une enquête part d’un chiffre et d’une situation, montre les textes concernés,
  puis donne accès au rejeu et aux limites. Une réforme aligne les valeurs du droit
  applicable et du scénario sur la même échelle.
- Affiche les badges **Compilé · Confronté · Éprouvé** avec leur libellé et un accès
  à leur définition. Donne aussi un libellé aux états des graphiques et des contrôles.

## Accessibilité et implémentation

- Respecte WCAG 2.2 AA dans les deux modes. Vise au moins 4,5:1 pour le texte courant, 3:1
  pour le grand texte et les composants graphiques concernés. Garde un focus visible.
- Associe la couleur à un libellé, une forme ou un motif. Fournis une alternative
  textuelle ou tabulaire pour les graphiques et un équivalent clavier pour les gestes.
- Anime uniquement les changements d’état utiles à la lecture. Respecte
  `prefers-reduced-motion` et rends le résultat accessible dès son calcul.
- Applique la CSP stricte. Zéro attribut inline `style=` dans les templates ou le
  HTML généré. Utilise des classes CSS, des attributs de données ou les attributs
  géométriques propres aux graphiques.
- Soumets les sources et les pages rendues aux contrôles Impeccable du dépôt.
