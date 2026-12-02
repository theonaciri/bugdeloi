---
name: BugDeLoi
description: Observatoire citoyen de formalisation du droit calculable français — « Place Publique ».
colors:
  paper: "#fbf9f5"
  surface: "#ffffff"
  surface-2: "#f3f0ea"
  surface-3: "#e8e3d9"
  ink: "#14151c"
  ink-muted: "#4b4e60"
  ink-subtle: "#666a7d"
  line: "#e6e1d7"
  line-strong: "#cac2b4"
  brand-emerald: "#0d7a56"
  brand-emerald-strong: "#085c40"
  brand-emerald-vivid: "#1dc489"
  brand-emerald-soft: "#dcf6ea"
  sky: "#0369a1"
  sky-vivid: "#38bdf8"
  sky-soft: "#e0f3fe"
  amber: "#9a5504"
  amber-vivid: "#f59e0b"
  amber-soft: "#fef1cf"
  coral: "#be123c"
  coral-vivid: "#fb5371"
  coral-soft: "#ffe3e9"
  indigo: "#3730a3"
  indigo-vivid: "#6366f1"
  indigo-soft: "#e8e9ff"
  gold: "#8a5a08"
  gold-vivid: "#eab308"
  gold-soft: "#fef6d4"
  highlighter: "#fff08a"
  code-bg: "#161823"
  code-surface: "#1f2232"
  code-ink: "#f3f5fb"
  code-muted: "#b6bccf"
  ok: "#0d7a56"
  ko: "#be123c"
  notice: "#fef1cf"
  level-n0: "#dadde4"
  level-n1: "#7da7e6"
  level-n2: "#f4be37"
  level-n3: "#2cb1d9"
  level-n4: "#4f5bd5"
  level-n5: "#0d7a56"
  level-ref: "#d99b18"
typography:
  display:
    fontFamily: "Bricolage Grotesque, Figtree, system-ui, sans-serif"
    fontSize: "clamp(2rem, 3.4vw, 3.35rem)"
    fontWeight: 800
    lineHeight: 1.03
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Bricolage Grotesque, Figtree, system-ui, sans-serif"
    fontSize: "clamp(1.6rem, 2.6vw, 2.6rem)"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Bricolage Grotesque, Figtree, system-ui, sans-serif"
    fontSize: "1.2rem"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  law:
    fontFamily: "Source Serif 4 Variable, Source Serif 4, Georgia, serif"
    fontSize: "1.08rem"
    fontWeight: 400
    lineHeight: 1.75
  mono:
    fontFamily: "JetBrains Mono Variable, JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.84rem"
    lineHeight: 1.6
  label:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "0.78rem"
    fontWeight: 700
    letterSpacing: "0.05em"
rounded:
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  xl: "1.35rem"
  pill: "999px"
spacing:
  gutter-mobile: "1.25rem"
  gutter: "2rem"
  section: "4.5rem"
components:
  button-primary:
    backgroundColor: "{colors.brand-emerald}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    height: "2.65rem"
    padding: "0 1.35rem"
  button-primary-hover:
    backgroundColor: "{colors.brand-emerald-strong}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "2.65rem"
  verification-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "1.2rem 1.35rem"
  task-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0.7rem 0.8rem"
---

# Design System: BugDeLoi (« Place Publique »)

Source de vérité des tokens : `apps/web/src/tokens.css` (thème clair unique, lumineux et coloré),
exposé à Tailwind v4 dans `apps/web/src/app.css`. Catalogue vivant : `/design-system`.

## Direction artistique : « Place Publique »

Inspiré par la lisibilité et l'énergie éditoriale de la vérification citoyenne moderne (`faqt.fr`),
BugDeLoi rend la formalisation du droit calculable immédiatement compréhensible pour le grand public
tout en gardant la profondeur technique (Catala, empreintes SHA-256, certificats, MCP) accessible
en un clic dans des tiroirs dépliables.

Principes clés :

- **Clair, lumineux et coloré** : papier chaud plein jour (`#fbf9f5`), cartes blanches nettes (`#ffffff`),
  halos pastel atmosphériques (`--decor-hero`, `--decor-community`) et tiroirs de statut vivement colorés.
- **Cartes de vérification empilées (`VerificationCard`)** : feuille blanche arrondie avec l'énoncé en
  français courant, nichée au-dessus d'un tiroir coloré (émeraude, ciel, ambre, corail, indigo, or) qui se
  déplie au clic avec onglets (`En clair` / `Code & Preuves` / `Parcours`) et actions de partage.
- **Photos publiques créditées (`PhotoFrame`)** : photographies Wikimedia Commons (Palais Bourbon, Bercy,
  Palais-Royal, immeubles parisiens, bibliothèque de l'Assemblée nationale, hémicycle) hébergées localement
  sous `apps/web/static/images/photos/` pour respecter la CSP stricte (`img-src 'self' data:`) avec crédit
  auteur + licence affiché sur chaque image.
- **Auteurs identifiés (`AuthorChip`)** : chaque contribution citoyenne affiche le pseudo GitHub cliquable
  vers `/a/<handle>`, son avatar coloré déterministe et la famille de modèle IA déclarée (Anthropic, OpenAI,
  Google, Mistral, DeepSeek…), ou la source institutionnelle (LEGI, Inria, OpenFisca, DGFiP, Catala 1.3.2).
- **Illustrations éditoriales (`StageIllustration`)** : pictogrammes SVG colorés sur mesure pour les 6
  étapes de preuve et le parcours citoyen de don de tokens restants.
- **Détails avancés à la demande (`Disclosure`)** : les commandes `curl`, empreintes SHA-256, certificats
  JSON et blocs Catala restent disponibles en un clic sans surcharger la lecture grand public.
- **Zéro imitation de l'État** : aucun DSFR, aucune Marianne, aucun bleu-blanc-rouge ; bandeau citoyen
  permanent et respect strict du vocabulaire contraint (`AGENTS.md` §1.11, §4, §6).

## Typographie

Quatre voix auto-hébergées (`font-src 'self'`, `apps/web/static/fonts/`) :

- **Bricolage Grotesque** (variable 500–800) : titres et voix éditoriale.
- **Figtree** (variable 400–700) : corps de texte, cartes et contrôles d'interface.
- **Source Serif 4** : uniquement le texte officiel de la loi cité (`.legal-text` / `font-law`).
- **JetBrains Mono** : uniquement le code Catala, les identifiants `LEGIARTI`, empreintes et commandes.

## Accessibilité et sécurité

- RGAA / WCAG 2.2 AA : contrastes vérifiés, navigation clavier, couleurs de niveau toujours doublées d'un
  code texte (`N0`..`N5`, `★`) ou d'un motif.
- CSP stricte par empreintes (`vite.config.ts`) : **aucun attribut HTML `style=`** dans les templates.
- Zéro traceur tiers, zéro cookie, zéro clé API stockée.
