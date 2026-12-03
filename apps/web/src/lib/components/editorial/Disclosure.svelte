<script lang="ts">
import { ChevronDown } from '@lucide/svelte'
import type { Snippet } from 'svelte'
import { cn } from '#lib/utils/cn.ts'

/**
 * Tiroir dépliable élégant pour les utilisateurs avancés : garde les pages simples et claires
 * en surface, tout en offrant code Catala, empreintes SHA-256, commandes CLI ou certificats en 1 clic.
 */
let {
  title,
  badge = null,
  open = $bindable(false),
  flat = false,
  class: className = '',
  children,
}: {
  title: string
  badge?: string | null
  open?: boolean
  /** Sans cadre, pour un tiroir posé dans une carte (évite la carte dans la carte). */
  flat?: boolean
  class?: string
  children: Snippet
} = $props()
</script>

<details
  bind:open
  class={cn(flat ? 'disclosure border-t border-line' : 'disclosure rounded-[var(--radius-lg)] border border-line bg-surface', className)}
>
  <summary
    class={cn(
      'disclosure-summary flex cursor-pointer items-center justify-between gap-3 py-3.5 text-sm font-semibold text-ink select-none',
      flat ? 'px-0' : 'px-4',
    )}
  >
    <span class="flex min-w-0 items-center gap-2.5">
      <span class="truncate">{title}</span>
      {#if badge}
        <span class="pill pill-neutral text-[0.72rem]">{badge}</span>
      {/if}
    </span>
    <ChevronDown class="disclosure-chevron size-4 shrink-0 text-muted transition-transform duration-200" aria-hidden="true" />
  </summary>
  <div class={cn('border-t border-line py-4', flat ? 'px-0' : 'px-4')}>
    {@render children()}
  </div>
</details>

<style>
  .disclosure-summary {
    list-style: none;
  }
  .disclosure-summary::-webkit-details-marker {
    display: none;
  }
  .disclosure[open] :global(.disclosure-chevron) {
    transform: rotate(180deg);
  }
</style>
