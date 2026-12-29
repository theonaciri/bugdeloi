<script lang="ts">
import type { StatutEnquete } from '@bugdeloi/sociofiscal/enquetes'
import { CONSTAT_TEXTUEL, STATUTS } from '#lib/statuts.ts'

let { statut, lien = true }: { statut?: StatutEnquete; lien?: boolean } = $props()
const rang = $derived(STATUTS.findIndex((s) => s.id === statut) + 1)
const libelle = $derived(STATUTS[rang - 1]?.libelle ?? '')
</script>

{#snippet contenu()}
  <svg viewBox="0 0 32 10" width="32" height="10" aria-hidden="true">
    {#each STATUTS as s, i (s.id)}
      <rect x={i * 11 + 0.5} y="0.5" width="9" height="9" class:plein={i < rang} />
    {/each}
  </svg>
  {libelle}
{/snippet}

{#if !statut}
  <span class="badge">{CONSTAT_TEXTUEL}</span>
{:else if lien}
  <a href="/methode#badges" class="badge" title="Ce que signifie ce badge">{@render contenu()}</a>
{:else}
  <span class="badge">{@render contenu()}</span>
{/if}

<style>
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--fs-small);
    font-weight: 650;
    color: inherit;
    min-height: 1.5rem;
  }
  a.badge {
    text-decoration-line: underline;
    text-decoration-color: currentColor;
    text-decoration-thickness: 1px;
  }
  rect {
    fill: none;
    stroke: currentColor;
  }
  rect.plein {
    fill: currentColor;
  }
</style>
