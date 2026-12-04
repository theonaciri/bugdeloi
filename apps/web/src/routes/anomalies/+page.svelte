<script lang="ts">
import { FINDING_TYPE_LABEL, FINDING_TYPES, findingCategory } from '@bugdeloi/core/findings'
import { ArrowLeft, ArrowRight } from '@lucide/svelte'
import { etatLabel, formatInt, formatLegiDate } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
const list = $derived(data.list)
const isReference = $derived(data.category === 'renvois')
const title = $derived(isReference ? 'Renvois vers des textes abrogés' : 'Anomalies')
const lastPage = $derived(Math.max(1, Math.ceil(list.total / list.pageSize)))

const filters = $derived([
  { type: null, label: 'Tous les types' },
  ...FINDING_TYPES.filter(
    (type) => findingCategory(type) === 'anomalies' && (data.counts.byType[type] || type === list.activeType),
  ).map((type) => ({ type, label: FINDING_TYPE_LABEL[type] })),
])

function listHref(type: string | null, page = 1) {
  const params = new URLSearchParams()
  if (isReference) params.set('category', 'renvois')
  if (type) params.set('type', type)
  if (page > 1) params.set('page', String(page))
  const query = params.toString()
  return query ? `/anomalies?${query}` : '/anomalies'
}

function readableClaim(claim: string) {
  return claim
    .replace(/ \(LEGIARTI[0-9]+\)/gu, '')
    .replace(/\b[0-9]{4}-[0-9]{2}-[0-9]{2}\b/gu, formatLegiDate)
    .replace(' a un lien de citation vers ', ' cite ')
    .replace(
      /, la dernière a l'état ([A-Z_]+)/u,
      (_, status: string) => `. Statut de la dernière version : ${etatLabel(status).toLowerCase()}`,
    )
    .replace(' ; fin le ', ', avec une fin au ')
}
</script>

<svelte:head>
  <title>{title} · BugDeLoi</title>
  <meta
    name="description"
    content="Les anomalies et les renvois vers des textes abrogés reproduits par une chaîne indépendante."
  />
</svelte:head>

<header class="border-b border-line bg-bg py-12 sm:py-16">
  <div class="container-page space-y-8">
    <div class="max-w-[58ch] space-y-3">
      <h1 class="text-display text-ink">{title}</h1>
      <p class="text-body text-muted">
        {#if isReference}
          Les renvois vers des textes abrogés renseignent sur la rédaction des codes. Certains renvois maintiennent une règle transitoire.
        {:else}
          Le registre présente les anomalies reproduites par une chaîne indépendante. Chaque fiche donne accès au certificat.
        {/if}
      </p>
    </div>

    <dl class="grid gap-3 sm:grid-cols-2" aria-label="Compteurs des constats">
      <div class="finding-count">
        <dt><a href="/anomalies" aria-current={!isReference ? 'page' : undefined}>Anomalies</a></dt>
        <dd class="mt-2 font-display text-display font-extrabold text-ink tabular">{formatInt(data.counts.anomalies)}</dd>
      </div>
      <div class="finding-count">
        <dt><a href="/anomalies?category=renvois" aria-current={isReference ? 'page' : undefined}>Renvois vers des textes abrogés</a></dt>
        <dd class="mt-2 font-display text-display font-extrabold text-ink tabular">{formatInt(data.counts.renvois)}</dd>
      </div>
    </dl>

    <nav aria-label="Liens associés" class="flex flex-wrap gap-x-6 gap-y-2 text-small font-semibold">
      <a href={isReference ? '/methode#compteur-renvois' : '/methode#compteur-anomalies'}>Méthode de comptage</a>
      <a href="/feed.atom?category={data.category}">Flux Atom</a>
      <a href="/anomalies/cimetiere">Cimetière des signalements écartés</a>
      <a href="/anomalies/arrondis">Points d’arrondi du corpus</a>
    </nav>
  </div>
</header>

<section class="bg-surface py-12 sm:py-16" aria-labelledby="signalements">
  <div class="container-page space-y-6">
    <h2 id="signalements" class="text-title text-ink">Certificats</h2>

    {#if !isReference && filters.length > 1}
      <nav aria-label="Filtrer les signalements par type" class="seg-control">
        {#each filters as filter (filter.type)}
          <a
            href={listHref(filter.type)}
            aria-current={list.activeType === filter.type ? 'true' : undefined}
            class="seg-btn no-underline"
          >
            <span>{filter.label}</span>
          </a>
        {/each}
      </nav>
    {/if}

    {#if list.items.length > 0}
      <ul class="divide-y divide-line rounded-[var(--radius-lg)] border border-line bg-bg">
        {#each list.items as item (item.id)}
          <li>
            <a href="/anomalies/{item.id}" class="finding-row">
              <span class="min-w-0 flex-1 space-y-1">
                <span class="flex flex-wrap items-center gap-2">
                  <span class="font-display text-body font-bold text-ink">
                    {item.type === 'SYNTAXE' ? 'Défaut typographique' : item.typeLabel}
                  </span>
                  {#if item.articleCode || item.articleNum}
                    <span class="code-tag code-tag-neutral">
                      {item.articleCode}{item.articleCode && item.articleNum ? ' · ' : ''}{item.articleNum ? `Art. ${item.articleNum}` : ''}
                    </span>
                  {/if}
                </span>
                <span class="block text-small text-muted">{readableClaim(item.claim)}</span>
              </span>
              <ArrowRight class="size-4 shrink-0 text-muted" aria-hidden="true" />
            </a>
          </li>
        {/each}
      </ul>
    {:else if list.page > lastPage}
      <p class="text-body text-muted">
        Cette page est vide. <a href={listHref(list.activeType, lastPage)}>Aller à la dernière page</a>.
      </p>
    {:else}
      <p class="text-body text-muted">Aucun constat reproduit dans cette liste.</p>
    {/if}

    {#if list.total > list.pageSize && list.page <= lastPage}
      <nav aria-label="Pages des signalements" class="flex items-center justify-between gap-4 pt-2">
        {#if list.page > 1}
          <a href={listHref(list.activeType, list.page - 1)} rel="prev" class="btn btn-secondary text-small">
            <ArrowLeft class="size-4" aria-hidden="true" />
            <span>Page précédente</span>
          </a>
        {:else}
          <span></span>
        {/if}
        <span class="text-small text-muted tabular">Page {formatInt(list.page)} sur {formatInt(lastPage)}</span>
        {#if list.page < lastPage}
          <a href={listHref(list.activeType, list.page + 1)} rel="next" class="btn btn-secondary text-small">
            <span>Page suivante</span>
            <ArrowRight class="size-4" aria-hidden="true" />
          </a>
        {:else}
          <span></span>
        {/if}
      </nav>
    {/if}
  </div>
</section>

<style>
  .finding-count {
    padding: 1.1rem 1.2rem;
    border-radius: var(--radius-lg);
    border: 1px solid var(--line);
    background: var(--surface);
  }
  .finding-row {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 1rem 1.2rem;
    text-decoration: none;
    transition: background-color 140ms ease;
  }
  .finding-row:hover {
    background: var(--surface);
    text-decoration: none;
  }
</style>
