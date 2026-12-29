<script lang="ts">
import { formatLegiDate, formatParisDay } from '#lib/format.ts'
import { inForceLabel, observationKind, observationState } from '#lib/observation-contract.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
const item = $derived(data.observation)
const article = $derived(
  [item.code, item.num ? `article ${item.num}` : item.articleId].filter(Boolean).join(' · '),
)
</script>

<svelte:head>
  <title>Observation n° {item.id} · BugDeLoi</title>
  <meta name="description" content="Suivi de l’observation n° {item.id} sur le constat {item.findingId}." />
</svelte:head>

<article>
  <header class="band-wash">
    <div class="container-wide space-y-5 py-12 sm:py-16">
      <p class="text-small"><a href="/anomalies/{item.findingId}#observation">← Retour au constat {item.findingId}</a></p>
      <h1 class="text-4xl tracking-tight sm:text-5xl">Observation n° {item.id}</h1>
      <p class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span class="pill pill-sky">{observationState(item)}</span>
        <span>{observationKind(item.kind)}</span>
        <time class="text-muted" datetime={formatParisDay(item.date)}>{formatLegiDate(formatParisDay(item.date))}</time>
      </p>
    </div>
  </header>

  <div class="border-t border-line bg-bg">
    <div class="container-wide py-12 sm:py-16">
      <div class="max-w-[62ch] space-y-10">
        {#if item.articleId}
          <section class="space-y-4" aria-labelledby="source">
            <h2 id="source" class="text-title">{item.passage ? 'Passage retrouvé dans LEGI' : 'Article cité'}</h2>
            {#if item.passage}
              <blockquote class="wrap-anywhere whitespace-pre-wrap rounded-[var(--radius-xl)] border border-line bg-surface p-5 font-law text-lg leading-relaxed">{item.passage}</blockquote>
            {/if}
            <p>
              {article}{#if item.versionStart}, version du {formatLegiDate(item.versionStart)}{/if}.
              <a href="https://www.legifrance.gouv.fr/codes/article_lc/{item.articleId}" rel="external">Lire sur Légifrance</a>
            </p>
            <p class="text-small text-muted">{inForceLabel(item)}</p>
            {#if item.text === 'modifie'}
              <p class="font-semibold">Le texte de cette version a changé dans LEGI depuis le dépôt.{item.passage ? ' Le passage ci-dessus vient du texte lu ce jour-là.' : ''}</p>
            {:else if item.text === 'absent'}
              <p class="font-semibold">Cette version n’est plus dans les textes suivis par BugDeLoi.</p>
            {/if}
          </section>
        {/if}
        <section class="space-y-3" aria-labelledby="portee">
          <h2 id="portee" class="text-title">Ce que cela établit</h2>
          <p>{item.passage ? 'Le passage existait dans cette version le jour du dépôt. ' : ''}Le programme ne dit pas si l’observation est juste. Elle ne change ni le statut du constat ni les compteurs.</p>
          <p class="text-muted">Explication reçue, non publiée. Elle est effacée 12 mois après sa réception.</p>
        </section>
      </div>
    </div>
  </div>
</article>
