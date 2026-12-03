# Système de design BugDeLoi — « Le Fil de la loi »

## Direction artistique

BugDeLoi est un **fil public** dont l’objectif est d’ouvrir chaque article du droit français, de le traduire en code Catala et de le mettre à l’épreuve, avec les citoyennes et citoyens qui y contribuent identifiés à visage découvert.

Trois objets signature portent toute l’interface :

1. **La jauge à 5 crans (`ProofGauge`)** : N0 à N5 en rampe émeraude unique (la forme porte le niveau avant la couleur, accessible nativement au daltonisme), entourée d’un anneau or pour le marqueur externe ★ Référence.
2. **Le Fil (`.band-ink`)** : le seul passage sombre du site (`#111218`), en colonne unique de `46rem`, rail vertical horodaté, cartes blanches épurées (`FactCard`) à énoncé en Figtree 500, portrait perché avec pointe de bulle, un seul tag de code et bande de verdict rentrée de 12 px.
3. **Le mur des cases** : chaque article en vigueur est une case. Les cases neutres attendent un contributeur ; les cases émeraude sont engagées.

## Couleurs (chaque couleur a un seul rôle)

- **Papier** `#f2f5f3` (`--bg`, neutre teinté d’émeraude ; le crème chaud est écarté, signature d’interface générée), **surfaces secondaires** `#e5ebe7` (`--surface-2`), **encre** `#111218` (`--ink`). Le blanc `#ffffff` est réservé aux cartes du Fil et aux surfaces principales.
- **Marque citoyenne** : émeraude `#0d7a56` (`--brand`), réservé au CTA « Participer » et aux liens.
- **Rampe de preuve unique** : N0 `#dde4df`, N1 `#c3e3d2`, N2 `#86c9a8`, N3 `#3d9e76` (texte encre `#111218`), N4 `#17744f`, N5 `#0b3f2c`, anneau ★ Référence `#d99b18`.
- **Verdicts du Fil** : conforme/reproduit `#0e7f57 → #0b6b49` (texte blanc, ≥ 5:1 sur toute la largeur), candidat à qualifier `#f4b23a → #e08f12` (texte encre `#111218` pour contraste ≥ 4,5:1), écart qualifié `#d63a5e → #b3123f` (texte blanc), en cours `#0275b3 → #0369a1` (texte blanc, ≥ 5:1).
- **Identité par code** (duotone photo + tag unique) : CGI or `#e0a21a`, CSS ciel `#2b8fd6`, CCH corail `#e2566f`.
- **Sélection & surligneur** : ambre clair `#ffe7a8`.

## Typographie (rampe stricte de 6 tailles, plancher 0,8125rem)

| Rôle | Police | Taille | Graisse / interligne |
|---|---|---|---|
| `display-xl` | Bricolage Grotesque | `clamp(2.5rem, 5.6vw, 4.75rem)` | 800 / 0,98 |
| `display` | Bricolage Grotesque | `clamp(1.85rem, 3.4vw, 2.85rem)` | 750 / 1,04 |
| `title` | Bricolage Grotesque | `1.375rem` | 700 / 1,15 |
| `claim` | Figtree | `clamp(1.125rem, 1.8vw, 1.25rem)` | 500 / 1,42 |
| `body` | Figtree | `1.0625rem` | 400 / 1,6 |
| `small` | Figtree | `0.875rem` | 500 / 1,4 |

- **Source Serif 4** : uniquement le texte officiel de la loi cité.
- **JetBrains Mono** : uniquement le code Catala, les identifiants LEGIARTI et les commandes.

## Photographie et visages

- Les photographies publiques Wikimedia Commons (auto-hébergées dans `apps/web/static/images/photos/`) sont traitées en duotone dans la couleur du code (`DuotonePhoto`), avec crédit en `figcaption` sous l’image.
- Les visages des contributeurs sont servis depuis `'self'` via `/a/[handle]/avatar` (cache serveur GitHub + repli monogramme SVG déterministe).

## Règles strictes (Craft Floor & CSP)

- Zéro attribut `style="..."` inline (CSP stricte `apps/web/vite.config.ts`).
- Zéro surtitre en pilule ou en capitales (`.kicker` supprimé).
- Zéro halo pastel décoratif, zéro barre latérale colorée sur les citations, zéro grille répétitive de cartes identiques.
- Mouvement : seulement quand il explique un état ou un lien (voir ci-dessous), toujours avec une variante `prefers-reduced-motion`.

## Mouvement

Chaque animation explique quelque chose ; le contenu est visible par défaut (rendu serveur = état final).
Courbe d’arrivée `cubic-bezier(0.16, 1, 0.3, 1)`, retours d’action 150–300 ms, moments écrits 500–900 ms.

| Moment | Composant | Ce qu’il montre |
|---|---|---|
| Le fil de la loi | `HeroTriptych` | Un fil émeraude et une perle relient texte → code → test ; jauges façon « stories », pause au survol, au focus, hors écran et par bouton. |
| Le mur des cases | `LawMosaic` | Une case par article en vigueur, colorée par niveau ; vague d’allumage à l’entrée, légende qui isole un niveau. |
| Le parcours | `ArticleVoyage` | Récit au défilement (carrousel sur mobile) : une fiche gagne un calque par niveau, les calques manquants restent en pointillé. |
| Le déroulé | `AgentReplay` | Terminal rejoué une fois à l’entrée (illustration annoncée), puis bouton « Rejouer » ; la carte de remerciement s’allume à la fin. |
| Les compteurs | `countUp` (`#lib/motion.ts`) | Les nombres comptent jusqu’à leur valeur une seule fois à l’entrée dans l’écran. |

- Aucune boucle infinie hors lecture explicite ; toute lecture automatique s’arrête hors écran.
- Jamais d’attribut `style` dans le HTML (CSP) : les variables CSS passent par `element.style.setProperty`.
- `prefers-reduced-motion` : aucun déplacement ni lecture automatique ; les changements d’état (couleur, calques) restent.
