<script lang="ts">
import { LEVEL_INFO, type Level, levelName } from '#lib/levels.ts'

/**
 * Glyphe signature BugDeLoi : jauge à 5 crans (N0 → N5) dans une rampe émeraude unique
 * (la forme seule porte le niveau, accessible nativement au daltonisme), entourée d'un anneau
 * or pour le marqueur externe ★ Référence (Inria / administration).
 */
let {
  level,
  isRef = false,
  size = 'md',
  showText = true,
  inverted = false,
}: {
  level: Level
  isRef?: boolean
  size?: 'sm' | 'md' | 'lg'
  showText?: boolean
  inverted?: boolean
} = $props()

const STEP_INDEX: Record<Level, number> = {
  N0: 0,
  N1: 1,
  N2: 2,
  N3: 3,
  N4: 4,
  N5: 5,
  REF: 5,
}

const filled = $derived(STEP_INDEX[level] ?? 0)
const refRing = $derived(isRef || level === 'REF')
const fillClass = $derived(
  level === 'N1'
    ? 'gauge-n1'
    : level === 'N2'
      ? 'gauge-n2'
      : level === 'N3'
        ? 'gauge-n3'
        : level === 'N4'
          ? 'gauge-n4'
          : level === 'N5'
            ? 'gauge-n5'
            : level === 'REF'
              ? 'gauge-ref'
              : 'gauge-n0',
)
const shortText = $derived(level === 'REF' ? 'Réf.' : level)
const ariaLabel = $derived(
  level === 'REF'
    ? 'Programme de référence (Inria ou administration), tests réussis'
    : `${levelName(level)}, ${filled} étape${filled > 1 ? 's' : ''} sur 5`,
)
</script>

<span
  class="proof-gauge"
  data-size={size}
  data-inverted={inverted ? 'true' : undefined}
  data-ref={refRing ? 'true' : undefined}
  role="img"
  aria-label={ariaLabel}
  title={`${levelName(level)} — ${LEVEL_INFO[level].meaning}`}
>
  <svg viewBox="0 0 68 20" class="gauge-svg" aria-hidden="true">
    {#each [0, 1, 2, 3, 4] as idx (idx)}
      <rect
        x={idx * 14 + 1}
        y="2"
        width="10"
        height="16"
        rx="3"
        class={idx < filled ? fillClass : 'gauge-empty'}
      />
    {/each}
  </svg>
  {#if showText}
    <span class="gauge-label tabular">{shortText}</span>
  {/if}
</span>

<style>
  .proof-gauge {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.2rem 0.48rem;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    border: 1.5px solid transparent;
    color: var(--ink);
    flex-shrink: 0;
  }
  .proof-gauge[data-ref='true'] {
    border-color: var(--level-ref);
    background: var(--gold-soft);
  }
  .proof-gauge[data-inverted='true'] {
    background: rgb(255 255 255 / 0.16);
    color: #ffffff;
  }
  .proof-gauge[data-inverted='true'][data-ref='true'] {
    border-color: var(--level-ref);
    background: rgb(217 155 24 / 0.24);
  }

  .gauge-svg {
    width: 3.1rem;
    height: 0.92rem;
    display: block;
    flex-shrink: 0;
  }
  .proof-gauge[data-size='sm'] {
    padding: 0.16rem 0.42rem;
    gap: 0.35rem;
  }
  .proof-gauge[data-size='sm'] .gauge-svg {
    width: 2.55rem;
    height: 0.78rem;
  }
  .proof-gauge[data-size='lg'] {
    padding: 0.28rem 0.65rem;
    gap: 0.55rem;
  }
  .proof-gauge[data-size='lg'] .gauge-svg {
    width: 3.7rem;
    height: 1.08rem;
  }

  .gauge-empty {
    fill: var(--line);
  }
  .proof-gauge[data-inverted='true'] .gauge-empty {
    fill: rgb(255 255 255 / 0.28);
  }
  .gauge-n0 {
    fill: var(--level-n0);
  }
  .gauge-n1 {
    fill: var(--level-n1);
  }
  .gauge-n2 {
    fill: var(--level-n2);
  }
  .gauge-n3 {
    fill: var(--level-n3);
  }
  .gauge-n4 {
    fill: var(--level-n4);
  }
  .gauge-n5 {
    fill: var(--level-n5);
  }
  .gauge-ref {
    fill: var(--level-ref);
  }
  .proof-gauge[data-inverted='true'] .gauge-n1,
  .proof-gauge[data-inverted='true'] .gauge-n2,
  .proof-gauge[data-inverted='true'] .gauge-n3,
  .proof-gauge[data-inverted='true'] .gauge-n4,
  .proof-gauge[data-inverted='true'] .gauge-n5 {
    fill: #ffffff;
  }

  .gauge-label {
    font-family: var(--font-display);
    font-size: 0.8125rem;
    font-weight: 800;
    line-height: 1;
    letter-spacing: -0.02em;
  }
</style>
