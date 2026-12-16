<script lang="ts">
type Case = {
  id: string
  label: string
  description: string
  inputs: Record<string, unknown>
  reference: number
  proposal: number
  difference: number
}

let {
  cases,
  unitLabel,
  referenceLabel,
  proposalLabel,
}: {
  cases: Case[]
  unitLabel: string
  referenceLabel: string
  proposalLabel: string
} = $props()

let active = $state('')
let metric = $state<'comparaison' | 'ecart'>('comparaison')
const format = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
let selected = $derived(cases.find((item) => item.id === active) ?? cases[0])
let bound = $derived(
  Math.max(
    1,
    ...cases.map((item) =>
      metric === 'comparaison' ? Math.max(item.reference, item.proposal) : Math.abs(item.difference),
    ),
  ),
)
</script>

<fieldset class="min-w-0">
  <legend class="mb-2 font-semibold text-ink">Que comparer ?</legend>
  <div class="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink">
    <label class="inline-flex items-center gap-2"><input type="radio" name="métrique-lisnard" bind:group={metric} value="comparaison" /> Prélèvements avant / après</label>
    <label class="inline-flex items-center gap-2"><input type="radio" name="métrique-lisnard" bind:group={metric} value="ecart" /> Écart isolé</label>
  </div>
</fieldset>

<p class="mb-3 mt-6 text-sm text-muted">{unitLabel} · Échelle commune : 0 à {format.format(bound)} (valeur absolue)</p>
{#if metric === 'comparaison'}
  <p class="mb-3 flex flex-wrap gap-4 text-xs text-muted">
    <span class="inline-flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-brand-strong" aria-hidden="true"></span>{referenceLabel}</span>
    <span class="inline-flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-sky" aria-hidden="true"></span>{proposalLabel}</span>
  </p>
{/if}
<ul class="grid gap-2">
  {#each cases as item (item.id)}
    <li>
      <button
        type="button"
        onclick={() => { active = item.id }}
        aria-pressed={item.id === selected?.id}
        class="grid min-h-12 w-full grid-cols-1 items-center gap-2 rounded-lg border border-line px-3 py-3 text-left text-sm hover:bg-brand-soft aria-pressed:border-brand-strong aria-pressed:bg-brand-soft sm:grid-cols-[minmax(8rem,1fr)_minmax(9rem,2fr)_minmax(6rem,1fr)]"
      >
        <span class="font-semibold text-ink">{item.label}</span>
        <svg width="100%" height="18" viewBox="0 0 100 18" preserveAspectRatio="none" aria-hidden="true">
          <rect width="100" height="18" rx="2" fill="var(--color-line)" />
          {#if metric === 'comparaison'}
            <rect width={Math.max(0, item.reference / bound * 100)} height="6" y="2" rx="1" fill="var(--color-brand-strong)" />
            <rect width={Math.max(0, item.proposal / bound * 100)} height="6" y="10" rx="1" fill="var(--color-sky)" />
          {:else}
            <rect width={Math.abs(item.difference) / bound * 100} height="12" y="3" rx="1" fill={item.difference < 0 ? 'var(--color-notice-ink)' : 'var(--color-brand-strong)'} />
          {/if}
        </svg>
        <span class="tabular-nums text-ink sm:text-right">
          {#if metric === 'comparaison'}
            <span class="sr-only">{referenceLabel} : </span>{format.format(item.reference)}
            <span aria-hidden="true"> → </span>
            <span class="sr-only">, {proposalLabel} : </span>{format.format(item.proposal)}
          {:else}
            {item.difference > 0 ? '+' : ''}{format.format(item.difference)}
          {/if}
        </span>
      </button>
    </li>
  {/each}
</ul>

{#if selected}
  <div class="mt-4 rounded-lg border border-line bg-surface p-4" aria-live="polite">
    <p class="font-semibold text-ink">{selected.label}</p>
    <p class="mt-1 text-sm text-muted">{selected.description}</p>
    <p class="mt-2 text-sm text-ink">Écart isolé : <strong>{selected.difference > 0 ? '+' : ''}{format.format(selected.difference)}</strong></p>
    <details class="mt-3">
      <summary class="cursor-pointer text-sm text-brand-strong">Données d’entrée du calcul</summary>
      <pre class="mt-2 overflow-x-auto rounded border border-line p-2 text-xs text-ink">{JSON.stringify(selected.inputs, null, 2)}</pre>
    </details>
  </div>
{/if}
