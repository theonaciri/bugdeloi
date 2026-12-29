<script lang="ts">
import { categories, observation } from '#lib/observation.ts'

let { id, status }: { id: string; status: string } = $props()
let category = $state<string>(categories[0].title)
const draft = $derived(observation(id, status, category))
</script>

<section class="border-t border-line bg-surface" aria-labelledby="observation">
  <div class="container-wide grid items-start gap-6 py-10 sm:py-14 lg:grid-cols-2">
    <div class="max-w-[52ch] space-y-3">
      <h2 id="observation" class="scroll-mt-24 text-display text-ink">Déposer une observation</h2>
      <p>Un passage manque ou le calcul donne un autre résultat ? Préparez une discussion sur la fiche {id}.</p>
      <p class="text-small text-muted">Une observation reste une piste à examiner. Elle ne modifie ni le corpus ni le statut du constat.</p>
    </div>
    <div class="min-w-0 max-w-[54ch] space-y-4">
      <label class="block space-y-2">
        <span class="block font-semibold">Que souhaitez-vous signaler ?</span>
        <select bind:value={category} class="block w-full rounded-lg border border-line-strong bg-surface p-3 text-ink">
          {#each categories as c (c.title)}<option value={c.title}>{c.title}</option>{/each}
        </select>
      </label>
      {#if draft}
        <details class="text-small">
          <summary class="cursor-pointer font-semibold text-brand-strong">Lire le brouillon pour GitHub</summary>
          <div class="mt-3 space-y-3 wrap-anywhere">
            <strong>{draft.title}</strong>
            <p class="whitespace-pre-wrap">{draft.body}</p>
          </div>
        </details>
        <p id="envoi" class="text-small text-muted">Sur GitHub, complétez le brouillon et relisez-le avant de l’envoyer. Un compte est nécessaire. Le message sera public. N’indiquez aucune donnée personnelle.</p>
        <a class="btn btn-primary" aria-describedby="envoi" href={draft.href} rel="external noreferrer">Ouvrir le brouillon sur GitHub</a>
      {:else}
        <p role="status">Impossible de préparer une observation pour cette fiche.</p>
      {/if}
    </div>
  </div>
</section>
