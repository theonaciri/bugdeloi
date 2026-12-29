<script lang="ts">
import { formatLegiDate, formatParisDay, plural } from '#lib/format.ts'
import { categories, observation } from '#lib/observation.ts'
import { observationKind, observationState } from '#lib/observation-contract.ts'
import type { PublicObservation } from '#lib/server/observations.ts'
import ObservationForm, { type CitedArticle } from './ObservationForm.svelte'

let {
  id,
  status,
  claim,
  open,
  articles,
  observations,
  total,
  queue,
  reviews,
}: {
  id: string
  status: string
  claim: string
  open: boolean
  articles: CitedArticle[]
  observations: PublicObservation[]
  total: number
  queue: number
  reviews: boolean
} = $props()
let category = $state<string>(categories[0].title)
const draft = $derived(observation(id, status, category))
</script>

<section class="border-t border-line bg-surface" aria-labelledby="observation">
  <div class="container-wide grid items-start gap-6 py-10 sm:py-14 lg:grid-cols-2">
    <div class="max-w-[52ch] space-y-3">
      <h2 id="observation" class="scroll-mt-24 text-display text-ink">Déposer une observation</h2>
      {#if open}
        <p>Un passage manque ou le calcul donne un autre résultat ? Écrivez-le ici, sans compte. Un programme cherche aussitôt votre passage dans le texte officiel.</p>
        <p class="text-small text-muted">Passage retrouvé ne veut pas dire observation juste. Votre envoi ne modifie ni le statut du constat ni les compteurs.</p>
        <h3 class="pt-3 font-semibold">Ce qui devient public</h3>
        <p class="text-small">Le type, l’article, sa version, le passage recopié depuis LEGI, la date et l’état. Si vous demandez un examen, sa réponse aussi.</p>
        <h3 class="pt-1 font-semibold">Ce qui reste privé</h3>
        <p class="text-small">Votre explication n’est pas publiée. Elle est effacée de notre base après 12 mois. N’y mettez aucune donnée personnelle. Votre adresse IP limite les envois en mémoire, sans être enregistrée.</p>
      {:else}
        <p>Un passage manque ou le calcul donne un autre résultat ? Préparez une discussion sur la fiche {id}.</p>
        <p class="text-small text-muted">Une observation reste une piste à examiner. Elle ne modifie ni le corpus ni le statut du constat.</p>
      {/if}
      {#if total > 0}
        <div class="space-y-3 pt-4">
          <h3 class="text-title">{plural(total, 'observation reçue', 'observations reçues')}</h3>
          <ul class="divide-y divide-line border-y border-line">
            {#each observations as o (o.id)}
              <li class="space-y-1 py-3 text-small">
                <a class="font-semibold" href="/observations/{o.id}">Observation n° {o.id} · {observationKind(o.kind)}</a>
                <p class="text-muted">
                  {#if o.articleId}{[o.code, o.num ? `article ${o.num}` : o.articleId].filter(Boolean).join(' · ')}, le{:else}Le{/if} {formatLegiDate(formatParisDay(o.date))}.
                  {observationState(o)}.{#if o.outcome === 'element_nouveau'}{' '}<strong class="text-ink">À réexaminer.</strong>{/if} Explication non publiée.
                </p>
              </li>
            {/each}
          </ul>
          {#if total > observations.length}<p class="text-small text-muted">Les {observations.length} plus récentes sont affichées.</p>{/if}
        </div>
      {/if}
    </div>
    <div class="min-w-0 max-w-[54ch] space-y-4">
      {#if open}
        <ObservationForm {id} {claim} {articles} {queue} {reviews} />
        {#if draft}
          <noscript>
            <p class="text-small">Le formulaire demande JavaScript. <a href={draft.href} rel="external noreferrer">Ouvrir un brouillon sur GitHub</a> (avec un compte).</p>
          </noscript>
        {/if}
      {:else}
        <label class="block space-y-2">
          <span class="block font-semibold">Que souhaitez-vous signaler ?</span>
          <select bind:value={category} class="block w-full rounded-lg border border-line-strong bg-surface p-3 text-ink">
            {#each categories as c (c.id)}<option value={c.title}>{c.title}</option>{/each}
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
      {/if}
    </div>
  </div>
</section>
