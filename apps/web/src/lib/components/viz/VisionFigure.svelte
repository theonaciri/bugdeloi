<script lang="ts" module>
/**
 * Schémas de la page /perspectives et de la section « Ce qu'une carte complète permettrait » de
 * l'accueil. Aucun montant, aucune date, aucun compte : ce sont des dessins de principe. Les nombres
 * réels de la page viennent de l'instantané et renvoient à leur méthode.
 *
 * Les petits formats (`*-mini`, 200 × 140) suivent le trait d'`AnomalyDiagram`. Les grands formats
 * (480 de large) portent des libellés de 15 px, lisibles dès 340 px d'écran.
 */
export type VisionKind =
  | 'detect-mini'
  | 'impact-mini'
  | 'reference-mini'
  | 'redaction-mini'
  | 'carte'
  | 'boucle'
  | 'chaine'
  | 'onde'
  | 'gagnants'
  | 'reference'
  | 'redaction'
  | 'appreciation'
  | 'couches'
</script>

<script lang="ts">
const VIEWBOX: Record<VisionKind, string> = {
  'detect-mini': '0 0 200 140',
  'impact-mini': '0 0 200 140',
  'reference-mini': '0 0 200 140',
  'redaction-mini': '0 0 200 140',
  carte: '0 0 480 250',
  boucle: '0 0 480 210',
  chaine: '0 0 480 250',
  onde: '0 0 480 250',
  gagnants: '0 0 480 240',
  reference: '0 0 520 220',
  redaction: '0 0 500 230',
  appreciation: '0 0 480 200',
  couches: '0 0 480 220',
}

/** `labelledby` : identifiant de la légende ; requis pour les grands formats, qui défilent sur petit écran. */
let { kind, labelledby }: { kind: VisionKind; labelledby?: string } = $props()

const mini = $derived(kind.endsWith('-mini'))
// Plancher typographique de 0,8125rem (docs/DESIGN.md) : un libellé de 15 unités ne doit pas
// descendre sous 13 px. En dessous de cette largeur, le schéma défile au lieu de rétrécir.
const minWidth = $derived(`${((Number(VIEWBOX[kind].split(' ')[2]) * 13) / 15 / 16).toFixed(2)}rem`)

// Positions des six articles de la carte (coin haut gauche d'une page de 34 × 44).
const SCATTERED = [
  [24, 52],
  [128, 40],
  [70, 120],
  [168, 112],
  [30, 186],
  [132, 182],
] as const
const MAPPED = [
  [272, 52],
  [384, 40],
  [312, 120],
  [418, 112],
  [278, 186],
  [392, 182],
] as const
const center = (i: number) => {
  const [x, y] = MAPPED[i] ?? [0, 0]
  return [x + 17, y + 22] as const
}
const MAP_LINKS = [
  [0, 1],
  [0, 2],
  [2, 3],
  [2, 4],
  [3, 5],
  [4, 5],
] as const
</script>

{#snippet page(x: number, y: number, w: number, h: number, cls = '')}
  <g class="doc {cls}">
    <rect x={x} y={y} width={w} height={h} rx="3" />
    {#each [0.25, 0.45, 0.65] as f (f)}
      <line x1={x + w * 0.2} y1={y + h * f} x2={x + w * (f === 0.65 ? 0.6 : 0.8)} y2={y + h * f} />
    {/each}
  </g>
{/snippet}

{#snippet flag(x: number, y: number)}
  <line class="pole" x1={x} y1={y} x2={x} y2={y + 22} />
  <path class="hot-fill" d="M{x} {y} L{x + 14} {y + 5} L{x} {y + 10} Z" />
{/snippet}

{#snippet arrow(x1: number, y1: number, x2: number, y2: number, cls = 'link')}
  {@const a = Math.atan2(y2 - y1, x2 - x1)}
  <line class={cls} x1={x1} y1={y1} x2={x2} y2={y2} />
  <path
    class="{cls} head"
    d="M{x2 - 8 * Math.cos(a - 0.45)} {y2 - 8 * Math.sin(a - 0.45)} L{x2} {y2} L{x2 - 8 * Math.cos(a + 0.45)} {y2 - 8 * Math.sin(a + 0.45)}"
  />
{/snippet}

{#snippet drawing()}
<svg viewBox={VIEWBOX[kind]} class="vision block h-auto w-full" style:min-width={mini ? null : minWidth} aria-hidden="true">
  {#if kind === 'detect-mini'}
    <!-- Trois articles reliés ; un renvoi casse, un drapeau le signale. -->
    <line class="link" x1="44" y1="44" x2="100" y2="80" />
    <line class="link" x1="100" y1="80" x2="44" y2="112" />
    <line class="hot-line dashed" x1="100" y1="80" x2="158" y2="44" />
    {@render page(24, 22, 40, 48)}
    {@render page(80, 62, 40, 48, 'level')}
    {@render page(24, 96, 34, 40)}
    {@render page(140, 22, 40, 48, 'ghosted')}
    {@render flag(170, 78)}
  {:else if kind === 'impact-mini'}
    <!-- Un article modifié ; l'onde atteint ses voisins ; l'un d'eux casse. -->
    <circle class="ripple" cx="100" cy="70" r="42" />
    <circle class="ripple" cx="100" cy="70" r="64" />
    {@render page(82, 48, 36, 44, 'amended')}
    {@render page(16, 14, 26, 32)}
    {@render page(158, 14, 26, 32)}
    {@render page(16, 98, 26, 32)}
    {@render page(158, 98, 26, 32, 'hot')}
  {:else if kind === 'reference-mini'}
    <!-- Une formalisation, trois mises en œuvre ; l'une s'écarte. -->
    {@render page(14, 40, 46, 60, 'level')}
    {@render arrow(64, 70, 116, 26)}
    {@render arrow(64, 70, 116, 70)}
    {@render arrow(64, 70, 116, 114, 'hot-line')}
    <rect class="out" x="122" y="12" width="64" height="28" rx="4" />
    <rect class="out" x="122" y="56" width="64" height="28" rx="4" />
    <rect class="out hot" x="122" y="100" width="64" height="28" rx="4" />
    <text x="154" y="31" text-anchor="middle">=</text>
    <text x="154" y="75" text-anchor="middle">=</text>
    <text class="hot-text" x="154" y="119" text-anchor="middle">≠</text>
  {:else if kind === 'redaction-mini'}
    <!-- Un projet de texte ; les contrôles marquent une ligne dans la marge. -->
    <g class="doc">
      <rect x="30" y="12" width="96" height="116" rx="4" />
      {#each [32, 50, 68, 86, 104] as y (y)}
        <line x1="44" y1={y} x2={y === 68 ? 96 : 112} y2={y} />
      {/each}
    </g>
    <line class="hot-line" x1="44" y1="72" x2="96" y2="72" />
    {#each [32, 50, 86, 104] as y (y)}
      <path class="check" d="M142 {y} l5 5 l9 -10" />
    {/each}
    <circle class="hot-fill" cx="150" cy="68" r="9" />
    <text class="on-hot" x="150" y="73" text-anchor="middle">!</text>
  {:else if kind === 'carte'}
    <text class="label" x="24" y="24">Aujourd’hui</text>
    {#each SCATTERED as [x, y], i (i)}
      {@render page(x, y, 34, 44, 'ghosted')}
    {/each}
    <line class="divider" x1="240" y1="14" x2="240" y2="240" />
    <text class="label" x="264" y="24">Avec la carte</text>
    {#each MAP_LINKS as [a, b] (`${a}-${b}`)}
      {@const [x1, y1] = center(a)}
      {@const [x2, y2] = center(b)}
      <line class={a === 0 && b === 1 ? 'hot-line dashed' : 'link'} x1={x1} y1={y1} x2={x2} y2={y2} />
    {/each}
    {#each MAPPED as [x, y], i (i)}
      {@render page(x, y, 34, 44, i === 2 || i === 3 ? 'level' : '')}
    {/each}
    {@render flag(345, 30)}
    {@render flag(460, 150)}
  {:else if kind === 'boucle'}
    <!-- Texte officiel → détecteurs → registre → certificat, puis retour chaque nuit. -->
    {@render page(46, 40, 44, 56, 'back')}
    {@render page(38, 48, 44, 56)}
    <circle class="node" cx="178" cy="72" r="20" />
    <line class="link thick" x1="192" y1="86" x2="206" y2="100" />
    <g class="doc">
      <rect x="272" y="44" width="64" height="60" rx="4" />
      <line x1="284" y1="60" x2="324" y2="60" />
      <line x1="284" y1="88" x2="324" y2="88" />
    </g>
    <line class="hot-line thick" x1="284" y1="74" x2="324" y2="74" />
    {@render page(396, 44, 46, 60, 'level')}
    <circle class="seal" cx="434" cy="96" r="11" />
    <path class="check on-brand" d="M428 96 l4 4 l7 -8" />
    {@render arrow(96, 74, 148, 74)}
    {@render arrow(218, 74, 264, 74)}
    {@render arrow(344, 74, 388, 74)}
    <text class="label" x="64" y="132" text-anchor="middle">Texte officiel</text>
    <text class="label" x="182" y="132" text-anchor="middle">Détecteurs</text>
    <text class="label" x="304" y="132" text-anchor="middle">Registre public</text>
    <text class="label" x="420" y="132" text-anchor="middle">Certificat</text>
    <path class="link dashed" d="M420 146 C420 196, 64 196, 64 152" />
    <path class="link" d="M57 160 L64 150 L71 160" />
    <text class="label muted" x="242" y="204" text-anchor="middle">puis de nouveau, chaque nuit</text>
  {:else if kind === 'chaine'}
    <!-- Trois règles continues ; leur somme baisse sur une plage de revenu. -->
    {#each [
      { x: 12, title: 'Impôt', d: 'M22 86 L60 86 C90 86, 110 50, 142 38' },
      { x: 170, title: 'Prestation', d: 'M180 40 L214 40 C240 40, 262 86, 290 86 L300 86' },
      { x: 328, title: 'Aide au logement', d: 'M338 46 C380 50, 410 74, 458 84' },
    ] as p (p.title)}
      <rect class="panel" x={p.x} y="8" width="140" height="88" rx="4" />
      <text class="label" x={p.x + 10} y="28">{p.title}</text>
      <path class="curve" d={p.d} />
    {/each}
    {@render arrow(82, 100, 196, 140)}
    {@render arrow(240, 100, 240, 140)}
    {@render arrow(398, 100, 284, 140)}
    <rect class="panel" x="90" y="146" width="300" height="98" rx="4" />
    <text class="label" x="102" y="166">Revenu disponible</text>
    <path class="curve thick" d="M104 232 C150 214, 190 196, 226 186" />
    <path class="hot-line thick" d="M226 186 C246 190, 262 204, 280 210" />
    <path class="curve thick" d="M280 210 C310 200, 344 184, 380 170" />
    <text class="hot-text" x="282" y="236" text-anchor="middle">baisse</text>
  {:else if kind === 'onde'}
    <!-- Un article modifié ; l'onde touche les textes qui le citent. -->
    <circle class="ripple" cx="240" cy="122" r="62" />
    <circle class="ripple" cx="240" cy="122" r="100" />
    <line class="link" x1="240" y1="122" x2="80" y2="54" />
    <line class="link" x1="240" y1="122" x2="80" y2="194" />
    <line class="hot-line dashed" x1="240" y1="122" x2="400" y2="54" />
    <line class="hot-line" x1="240" y1="122" x2="400" y2="194" />
    {@render page(218, 94, 44, 56, 'amended')}
    {@render page(62, 30, 36, 46)}
    {@render page(62, 170, 36, 46)}
    {@render page(382, 30, 36, 46, 'hot')}
    {@render page(382, 170, 36, 46, 'hot')}
    <text class="label" x="240" y="172" text-anchor="middle">modifié</text>
    <text class="label" x="80" y="20" text-anchor="middle">renvoi intact</text>
    <text class="label" x="80" y="234" text-anchor="middle">définition reprise</text>
    <text class="hot-text" x="400" y="20" text-anchor="middle">renvoi cassé</text>
    <text class="hot-text" x="400" y="234" text-anchor="middle">seuil déplacé</text>
  {:else if kind === 'gagnants'}
    <!-- Avant / après sur une plage de revenus : qui gagne, qui perd. Pas d'échelle. -->
    <polygon class="gain" points="50,180 180,100 250,105 180,124 50,180" />
    <polygon class="loss" points="250,105 320,90 460,66 460,92 320,112 250,105" />
    <line class="axis" x1="50" y1="200" x2="462" y2="200" />
    <line class="axis" x1="50" y1="200" x2="50" y2="30" />
    <polyline class="curve" points="50,180 180,124 320,90 460,66" />
    <polyline class="curve proposed" points="50,180 180,100 320,112 460,92" />
    <text class="label" x="60" y="40">montant perçu</text>
    <text class="label" x="460" y="192" text-anchor="end">revenu</text>
    <text class="brand-text" x="150" y="86" text-anchor="middle">gagnent</text>
    <text class="hot-text" x="380" y="136" text-anchor="middle">perdent</text>
    <line class="curve" x1="290" y1="226" x2="316" y2="226" />
    <text class="label" x="322" y="231">règle actuelle</text>
    <line class="curve proposed" x1="60" y1="226" x2="86" y2="226" />
    <text class="label" x="92" y="231">règle proposée</text>
  {:else if kind === 'reference'}
    {@render page(14, 84, 44, 56)}
    <text class="label" x="36" y="162" text-anchor="middle">Texte</text>
    {@render arrow(64, 112, 118, 112)}
    {@render page(126, 70, 70, 84, 'level')}
    <text class="label" x="161" y="176" text-anchor="middle">Lecture écrite</text>
    <text class="label" x="161" y="194" text-anchor="middle">et rejouable</text>
    {@render arrow(204, 112, 296, 40)}
    {@render arrow(204, 112, 296, 112)}
    {@render arrow(204, 112, 296, 184, 'hot-line')}
    <rect class="out" x="304" y="18" width="204" height="44" rx="4" />
    <rect class="out" x="304" y="90" width="204" height="44" rx="4" />
    <rect class="out hot" x="304" y="162" width="204" height="44" rx="4" />
    <text class="label ink" x="316" y="45">Simulateur public</text>
    <text class="label ink" x="316" y="117">Outil d’un organisme</text>
    <text class="label ink" x="316" y="189">Barème publié</text>
    <text class="big" x="490" y="47" text-anchor="middle">=</text>
    <text class="big" x="490" y="119" text-anchor="middle">=</text>
    <text class="hot-text big" x="490" y="191" text-anchor="middle">≠</text>
  {:else if kind === 'redaction'}
    <g class="doc">
      <rect x="16" y="12" width="210" height="206" rx="4" />
      {#each [40, 66, 92, 118, 144, 170, 196] as y (y)}
        <line x1="36" y1={y} x2={y === 92 || y === 196 ? 160 : 206} y2={y} />
      {/each}
    </g>
    {#each [
      { y: 66, text: 'Renvoi vers un article abrogé' },
      { y: 118, text: 'Arrondi du seuil non précisé' },
      { y: 170, text: 'Cas qu’aucun alinéa ne règle' },
    ] as n (n.y)}
      <line class="hot-line thick" x1="36" y1={n.y} x2="206" y2={n.y} />
      <line class="hot-line" x1="214" y1={n.y} x2="250" y2={n.y} />
      <circle class="hot-fill" cx="256" cy={n.y} r="5" />
      <text class="hot-text" x="268" y={n.y + 5}>{n.text}</text>
    {/each}
  {:else if kind === 'appreciation'}
    <!-- Le calcul reçoit des données et une appréciation humaine ; il ne la fabrique pas. -->
    <rect class="panel strong" x="196" y="64" width="120" height="72" rx="6" />
    <text class="label ink" x="256" y="105" text-anchor="middle">Calcul</text>
    <text class="label" x="20" y="52">revenu</text>
    {@render arrow(20, 62, 188, 82)}
    <text class="label" x="20" y="96">nombre d’enfants</text>
    {@render arrow(20, 106, 188, 106)}
    <circle class="person" cx="40" cy="160" r="9" />
    <path class="person" d="M26 190 C26 176, 54 176, 54 190" />
    <text class="brand-text" x="66" y="176">appréciation</text>
    <text class="brand-text" x="66" y="194">humaine</text>
    {@render arrow(150, 170, 192, 126, 'brand-line')}
    {@render arrow(320, 100, 400, 100)}
    <text class="label ink" x="410" y="105">résultat</text>
  {:else if kind === 'couches'}
    <!-- Couverture en couches : plus le contrôle est exigeant, plus la bande est étroite. Largeurs de principe. -->
    {#each [
      { y: 14, w: 440, cls: 'layer-1', text: 'Textes reliés par leurs renvois' },
      { y: 66, w: 300, cls: 'layer-2', text: 'Articles analysés' },
      { y: 118, w: 190, cls: 'layer-3', text: 'Calcul formalisé' },
      { y: 170, w: 110, cls: 'layer-4', text: 'Éprouvé' },
    ] as l (l.y)}
      <rect class={l.cls} x="20" y={l.y} width={l.w} height="38" rx="4" />
      <text class="label ink" x="32" y={l.y + 24}>{l.text}</text>
    {/each}
  {/if}
</svg>
{/snippet}

{#if mini}
  {@render drawing()}
{:else}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (Défilement horizontal du schéma au clavier sur petit écran.) -->
  <div class="vision-scroll" role="region" aria-labelledby={labelledby} tabindex="0">
    {@render drawing()}
  </div>
{/if}

<style>
  .vision-scroll {
    overflow-x: auto;
  }
  .vision-scroll:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }
  .vision text {
    font-size: 15px;
    fill: var(--ink-muted);
  }
  .vision .label.ink {
    fill: var(--ink);
  }
  .vision .label.muted {
    font-style: italic;
  }
  .vision .hot-text {
    fill: var(--coral);
    font-weight: 700;
  }
  .vision .brand-text {
    fill: var(--brand);
    font-weight: 700;
  }
  .vision .big {
    font-size: 22px;
    fill: var(--ink);
  }
  .vision .hot-text.big {
    fill: var(--coral);
  }
  .vision .on-hot {
    fill: var(--surface);
    font-weight: 700;
  }
  /* Les petits formats (200 de large) gardent la taille d'AnomalyDiagram. */
  /* Petits formats : 9,5rem de large ; 18 unités ≈ 13,7 px, au-dessus du plancher. */
  .vision[viewBox='0 0 200 140'] text {
    font-size: 18px;
  }
  .doc rect,
  .out {
    fill: var(--surface);
    stroke: var(--ink);
    stroke-width: 1.5;
  }
  .doc line {
    stroke: var(--line-strong);
    stroke-width: 3;
    stroke-linecap: round;
  }
  .doc.back rect {
    fill: var(--surface-2);
  }
  .doc.level rect {
    fill: var(--brand-soft);
    stroke: var(--brand);
  }
  .doc.amended rect {
    fill: var(--surface);
    stroke: var(--brand);
    stroke-width: 3;
  }
  .doc.hot rect,
  .out.hot {
    stroke: var(--coral);
    stroke-width: 2;
  }
  .ghosted rect {
    stroke: var(--line-strong);
    stroke-dasharray: 4 3;
    fill: var(--bg);
  }
  .ghosted line {
    stroke: var(--line);
  }
  .axis {
    stroke: var(--ink-muted);
    stroke-width: 1.2;
  }
  .divider {
    stroke: var(--line-strong);
    stroke-width: 1.2;
    stroke-dasharray: 4 4;
  }
  .curve,
  .link {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .proposed {
    stroke: var(--brand);
    stroke-width: 2.5;
    stroke-dasharray: 7 4;
  }
  .brand-line {
    fill: none;
    stroke: var(--brand);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-dasharray: 5 4;
  }
  .head {
    stroke-dasharray: none;
  }
  .hot-line {
    fill: none;
    stroke: var(--coral);
    stroke-width: 2.2;
    stroke-linecap: round;
  }
  .thick {
    stroke-width: 3.5;
  }
  .dashed {
    stroke-dasharray: 4 4;
  }
  .hot-fill {
    fill: var(--coral);
  }
  .pole {
    stroke: var(--ink);
    stroke-width: 1.5;
  }
  .ripple {
    fill: none;
    stroke: var(--brand-line);
    stroke-width: 1.5;
    stroke-dasharray: 3 5;
  }
  .node {
    fill: var(--surface);
    stroke: var(--ink);
    stroke-width: 2.5;
  }
  .seal {
    fill: var(--brand);
  }
  .check {
    fill: none;
    stroke: var(--brand);
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .check.on-brand {
    stroke: var(--surface);
  }
  .panel {
    fill: var(--surface);
    stroke: var(--line-strong);
    stroke-width: 1.2;
  }
  .panel.strong {
    stroke: var(--ink);
    stroke-width: 2;
  }
  .gain {
    fill: var(--brand-soft);
  }
  .loss {
    fill: color-mix(in oklab, var(--coral) 18%, transparent);
  }
  .person {
    fill: none;
    stroke: var(--brand);
    stroke-width: 2;
  }
  .layer-1 {
    fill: var(--surface-2);
    stroke: var(--line-strong);
  }
  .layer-2 {
    fill: var(--surface);
    stroke: var(--ink-muted);
  }
  .layer-3 {
    fill: var(--brand-soft);
    stroke: var(--brand);
  }
  .layer-4 {
    fill: color-mix(in oklab, var(--brand) 28%, var(--surface));
    stroke: var(--brand);
    stroke-width: 1.5;
  }
</style>
