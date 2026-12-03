<script lang="ts">
import { LEVEL_INFO, type Level, levelName } from '#lib/levels.ts'
import LevelSwatch from './LevelSwatch.svelte'

let { level, flags = [] }: { level: Level; flags?: string[] } = $props()
const contested = $derived(flags.includes('contested'))
const refuted = $derived(flags.includes('refuted'))
</script>

<span class="inline-flex flex-wrap items-center gap-2">
  <span
    class="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-line bg-surface px-3 py-1 text-sm font-semibold shadow-xs"
    title={LEVEL_INFO[level].meaning}
  >
    <LevelSwatch {level} />
    {levelName(level)}
  </span>
  {#if contested}
    <span class="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-amber-line bg-amber-soft px-3 py-1 text-xs font-semibold text-amber">
      Contesté · niveau gelé
    </span>
  {/if}
  {#if refuted}
    <span class="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-coral-line bg-coral-soft px-3 py-1 text-xs font-semibold text-coral">
      Réfuté
    </span>
  {/if}
</span>
