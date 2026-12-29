<script lang="ts">
import { REVIEW_SENTENCE, reviewReason, waitingSentence } from '@bugdeloi/core/observations'
import { formatLegiDate, formatParisDay } from '#lib/format.ts'
import { inForceLabel, observationKind, observationState } from '#lib/observation-contract.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
const item = $derived(data.observation)
const reason = $derived(item.outcome && item.reason ? reviewReason(item.outcome, item.reason) : null)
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
        <section class="space-y-3" aria-labelledby="reponse">
          <h2 id="reponse" class="text-title">Réponse</h2>
          {#if item.outcome && item.reviewedAt}
            <p class="font-semibold">{REVIEW_SENTENCE[item.outcome]}</p>
            {#if reason}<p>{reason}</p>{/if}
            {#if item.objection}
              <dl class="space-y-2 border-y border-line py-3">
                <div><dt class="text-small text-muted">Objection déjà essayée</dt><dd>{item.objection.hypothese}</dd></div>
                <div><dt class="text-small text-muted">Résultat consigné</dt><dd>{item.objection.resultat}</dd></div>
              </dl>
            {/if}
            {#each item.reviewPassages ?? [] as p (p.article + p.passage)}
              <figure class="space-y-1">
                <blockquote class="wrap-anywhere whitespace-pre-wrap border-y border-line py-3 font-law text-lg leading-relaxed">{p.passage}</blockquote>
                <figcaption class="text-small"><a href="https://www.legifrance.gouv.fr/codes/article_lc/{p.article}" rel="external">{p.article} sur Légifrance</a></figcaption>
              </figure>
            {/each}
            <p class="text-small text-muted">
              Examen du {formatLegiDate(formatParisDay(item.reviewedAt))} par deux modèles d’IA, d’Anthropic et de Google, sans voir la réponse de l’autre.
              {#if item.reviewPassages?.length}Un programme a retrouvé les passages dans LEGI.{/if} Ce n’est pas une preuve : une IA peut se tromper.
            </p>
            {#if item.outcome === 'element_nouveau'}<p>L’observation est dans la liste à réexaminer.</p>{/if}
          {:else if item.state === 'recue'}
            <p>{waitingSentence(item)}</p>
          {:else}
            <p>Observation examinée.</p>
          {/if}
        </section>
        <section class="space-y-3" aria-labelledby="portee">
          <h2 id="portee" class="text-title">Ce que cela établit</h2>
          <p>{item.passage ? 'Le passage existait dans cette version le jour du dépôt. ' : ''}Rien ici ne dit que l’observation est juste ou fausse. Elle ne change ni le statut du constat ni les compteurs.</p>
          <p class="text-muted">Explication reçue, non publiée. Elle est effacée 12 mois après sa réception.</p>
        </section>
      </div>
    </div>
  </div>
</article>
