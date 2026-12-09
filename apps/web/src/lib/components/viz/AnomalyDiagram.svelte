<script lang="ts">
import type { AnomalyKind } from './GoalAtlas.svelte'

// Un dessin par sorte d'anomalie. Aucun montant ni aucune date : ce sont des schémas.
let { kind }: { kind: AnomalyKind } = $props()
</script>

<svg viewBox="0 0 200 140" class="diagram block h-auto w-full" aria-hidden="true">
  {#if kind === 'REF_MORTE'}
    <!-- Article en vigueur → article abrogé. -->
    <g class="doc">
      <rect x="14" y="26" width="62" height="84" rx="4" />
      <line x1="24" y1="44" x2="66" y2="44" />
      <line x1="24" y1="56" x2="60" y2="56" />
      <line x1="24" y1="68" x2="64" y2="68" />
      <line class="hot-line" x1="24" y1="80" x2="52" y2="80" />
    </g>
    <path class="hot-line" d="M54 80 C 90 80, 98 66, 118 66" />
    <path class="hot-fill" d="M118 60 l9 6 l-9 6 z" />
    <g class="doc ghosted">
      <rect x="128" y="26" width="62" height="84" rx="4" />
      <line x1="138" y1="44" x2="180" y2="44" />
      <line x1="138" y1="56" x2="174" y2="56" />
      <line x1="138" y1="68" x2="178" y2="68" />
    </g>
    <path class="hot-line thick" d="M140 40 l38 56 M178 40 l-38 56" />
    <text x="45" y="128" text-anchor="middle">en vigueur</text>
    <text x="159" y="128" text-anchor="middle">abrogé</text>
  {:else if kind === 'CADUC'}
    <!-- La période d'application est close, l'article reste en vigueur. -->
    <line class="axis" x1="10" y1="96" x2="192" y2="96" />
    <rect class="band" x="40" y="44" width="152" height="14" rx="3" />
    <text x="44" y="38">en vigueur</text>
    <rect class="period" x="40" y="68" width="70" height="14" rx="3" />
    <text x="44" y="116">s'applique</text>
    <line class="tick" x1="40" y1="90" x2="40" y2="102" />
    <line class="tick" x1="110" y1="90" x2="110" y2="102" />
    <line class="hot-line" x1="168" y1="28" x2="168" y2="104" />
    <circle class="hot-fill" cx="168" cy="96" r="4" />
    <text class="hot-text" x="196" y="22" text-anchor="end">aujourd'hui</text>
    <path class="hot-line dashed" d="M112 75 H164" />
  {:else if kind === 'FALAISE'}
    <!-- Revenu disponible selon le revenu : une marche descendante. -->
    <line class="axis" x1="22" y1="114" x2="192" y2="114" />
    <line class="axis" x1="22" y1="114" x2="22" y2="14" />
    <path class="curve" d="M22 104 L104 54" />
    <path class="curve" d="M106 84 L190 34" />
    <path class="hot-line thick" d="M104 54 L106 84" />
    <circle class="hot-fill" cx="104" cy="54" r="3.5" />
    <circle class="hot-fill" cx="106" cy="84" r="3.5" />
    <text class="hot-text" x="114" y="64">+ 1 €</text>
    <text x="190" y="130" text-anchor="end">entrée en euros</text>
    <text x="28" y="12">montant</text>
  {:else if kind === 'CONFLIT'}
    <!-- Deux alinéas s'appliquent au même cas et donnent deux résultats. -->
    <g class="doc">
      <rect x="10" y="14" width="56" height="34" rx="4" />
      <text x="38" y="36" text-anchor="middle">alinéa A</text>
      <rect x="10" y="92" width="56" height="34" rx="4" />
      <text x="38" y="114" text-anchor="middle">alinéa B</text>
    </g>
    <path class="link" d="M66 31 C 88 31, 88 70, 100 70" />
    <path class="link" d="M66 109 C 88 109, 88 70, 100 70" />
    <circle class="hot-fill" cx="104" cy="70" r="6" />
    <path class="link" d="M110 70 C 130 70, 132 34, 148 34" />
    <path class="link" d="M110 70 C 130 70, 132 106, 148 106" />
    <rect class="out" x="148" y="20" width="42" height="28" rx="4" />
    <text x="169" y="39" text-anchor="middle">1</text>
    <rect class="out" x="148" y="92" width="42" height="28" rx="4" />
    <text x="169" y="111" text-anchor="middle">2</text>
    <text class="hot-text big" x="169" y="77" text-anchor="middle">≠</text>
  {:else if kind === 'VIDE'}
    <!-- Arbre de décision : une branche ne mène à aucune règle. -->
    <path class="link" d="M100 22 L54 62 M100 22 L146 62 M54 62 L28 108 M54 62 L80 108 M146 62 L120 108 M146 62 L172 108" />
    <circle class="node" cx="100" cy="22" r="7" />
    <circle class="node" cx="54" cy="62" r="7" />
    <circle class="node" cx="146" cy="62" r="7" />
    <rect class="leaf" x="16" y="104" width="24" height="18" rx="3" />
    <rect class="leaf" x="68" y="104" width="24" height="18" rx="3" />
    <rect class="leaf" x="108" y="104" width="24" height="18" rx="3" />
    <rect class="gap" x="160" y="104" width="24" height="18" rx="3" />
    <text class="hot-text big" x="172" y="119" text-anchor="middle">?</text>
  {/if}
</svg>

<style>
  .diagram text {
    font-size: 13px;
    fill: var(--ink-muted);
  }
  .diagram .hot-text {
    fill: var(--coral);
    font-weight: 700;
  }
  .diagram .big {
    font-size: 20px;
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
  .ghosted rect {
    stroke: var(--line-strong);
    stroke-dasharray: 4 3;
    fill: var(--bg);
  }
  .ghosted line {
    stroke: var(--line);
  }
  .axis,
  .tick {
    stroke: var(--ink-muted);
    stroke-width: 1.2;
  }
  .curve,
  .link {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2;
    stroke-linecap: round;
  }
  .band {
    fill: var(--brand-soft);
    stroke: var(--brand);
    stroke-width: 1.2;
  }
  .period {
    fill: var(--surface-2);
    stroke: var(--ink-muted);
    stroke-width: 1.2;
  }
  .node {
    fill: var(--surface);
    stroke: var(--ink);
    stroke-width: 2;
  }
  .leaf {
    fill: var(--brand-soft);
    stroke: var(--brand);
    stroke-width: 1.5;
  }
  .gap {
    fill: var(--bg);
    stroke: var(--coral);
    stroke-width: 2;
    stroke-dasharray: 4 3;
  }
  .hot-line {
    fill: none;
    stroke: var(--coral);
    stroke-width: 2.2;
    stroke-linecap: round;
  }
  .thick {
    stroke-width: 3;
  }
  .dashed {
    stroke-dasharray: 3 4;
  }
  .hot-fill {
    fill: var(--coral);
  }
</style>
