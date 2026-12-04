<script lang="ts">
import { FINDING_TYPE_LABEL, FINDING_TYPES, VERDICT_LABEL } from '@bugdeloi/core/findings'
import { ArrowLeft, ArrowRight } from '@lucide/svelte'
import { AuthorChip } from '#lib/components/editorial/index.ts'
import { etatLabel, formatDateTime, formatInt, formatLegiDate } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
const reproduced = $derived(data.reproduced)
const lastPage = $derived(Math.max(1, Math.ceil(reproduced.total / reproduced.pageSize)))

const filters = $derived([
  { type: null, label: 'Tous les types' },
  ...FINDING_TYPES.filter((type) => data.counts.reproducedByType[type] || type === reproduced.activeType).map(
    (type) => ({ type, label: FINDING_TYPE_LABEL[type] }),
  ),
])

function listHref(type: string | null, page = 1) {
  const params = new URLSearchParams()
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
  <title>Constats et signalements · BugDeLoi</title>
  <meta
    name="description"
    content="Les constats reproduits par une chaîne indépendante et les constats validés par le mainteneur."
  />
</svelte:head>

<header class="border-b border-line bg-bg py-12 sm:py-16">
  <div class="container-page space-y-8">
    <div class="max-w-[58ch] space-y-3">
      <h1 class="text-display text-ink">Constats et signalements</h1>
      <p class="text-body text-muted">
        Un constat entre dans le registre public dès qu’une chaîne indépendante retrouve le résultat. Le
        mainteneur consigne un verdict avant toute mise en avant.
      </p>
    </div>

    <dl class="grid gap-3 sm:grid-cols-2" aria-label="Compteurs des constats">
      <div class="finding-count">
        <dt><a href="/methode#compteur-relecture">Reproduits, non relus par un humain</a></dt>
        <dd class="mt-2 font-display text-display font-extrabold text-ink tabular">{formatInt(data.counts.reproduced)}</dd>
      </div>
      <div class="finding-count">
        <dt><a href="/methode#compteur-anomalies">Validés par le mainteneur</a></dt>
        <dd class="mt-2 font-display text-display font-extrabold text-ink tabular">{formatInt(data.counts.validated)}</dd>
      </div>
    </dl>

    <nav aria-label="Liens associés" class="flex flex-wrap gap-x-6 gap-y-2 text-small font-semibold">
      <a href="/methode#cycle">Cycle de vie d’un constat</a>
      <a href="/anomalies/cimetiere">Cimetière des signalements écartés</a>
      <a href="/anomalies/arrondis">Points d’arrondi du corpus</a>
    </nav>
  </div>
</header>

{#if data.findings.length > 0}
  <section class="border-b border-line bg-surface py-12 sm:py-14" aria-labelledby="anomalies-validees">
    <div class="container-page space-y-6">
      <h2 id="anomalies-validees" class="text-title text-ink">
        Constats validés par le mainteneur
      </h2>

      <ul class="grid max-w-4xl gap-6">
        {#each data.findings as item (item.id)}
          <li class="min-w-0 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              {#if item.qualification}
                <AuthorChip handle={item.qualification.reviewer} roleLabel="Mainteneur" size="sm" />
                <time class="text-small text-muted tabular" datetime={item.qualification.qualified_at}>
                  {formatDateTime(item.qualification.qualified_at)}
                </time>
              {:else}
                <AuthorChip institution="sweep" size="sm" />
              {/if}
            </div>
            <div class="rounded-[var(--radius-lg)] border border-line bg-bg p-5 space-y-2.5">
              <h3 class="text-title text-ink">{item.typeLabel}</h3>
              <p class="max-w-[54ch] text-body text-ink">{item.claim}</p>
              {#if item.qualification}
                <p class="text-small font-semibold text-brand-strong">{VERDICT_LABEL[item.qualification.verdict]}{item.status === 'published' ? ' · Mis en avant' : ''}</p>
              {/if}
              <a href="/anomalies/{item.id}" class="inline-flex items-center gap-1.5 text-small font-bold text-brand-strong no-underline hover:underline">
                <span>Ouvrir le certificat</span>
                <ArrowRight class="size-4" aria-hidden="true" />
              </a>
            </div>
          </li>
        {/each}
      </ul>
    </div>
  </section>
{/if}

<section class="bg-surface py-12 sm:py-16" aria-labelledby="signalements">
  <div class="container-page space-y-6">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div class="space-y-1">
        <h2 id="signalements" class="text-display text-ink">
          Constats reproduits, non relus par un humain
        </h2>
      </div>
    </div>

    <nav aria-label="Filtrer les signalements par type" class="seg-control">
      {#each filters as filter (filter.type)}
        <a
          href={listHref(filter.type)}
          aria-current={reproduced.activeType === filter.type ? 'true' : undefined}
          class="seg-btn no-underline"
        >
          <span>{filter.label}</span>
        </a>
      {/each}
    </nav>

    {#if reproduced.items.length > 0}
      <ul class="divide-y divide-line rounded-[var(--radius-lg)] border border-line bg-bg">
        {#each reproduced.items as item (item.id)}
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
              <span class="text-small font-semibold text-amber">{item.statusLabel}</span>
              <ArrowRight class="size-4 shrink-0 text-muted" aria-hidden="true" />
            </a>
          </li>
        {/each}
      </ul>
    {:else if reproduced.page > lastPage}
      <p class="text-body text-muted">
        Cette page est vide. <a href={listHref(reproduced.activeType, lastPage)}>Aller à la dernière page</a>.
      </p>
    {:else}
      <p class="text-body text-muted">Aucun constat reproduit dans cette liste.</p>
    {/if}

    {#if reproduced.total > reproduced.pageSize && reproduced.page <= lastPage}
      <nav aria-label="Pages des signalements" class="flex items-center justify-between gap-4 pt-2">
        {#if reproduced.page > 1}
          <a href={listHref(reproduced.activeType, reproduced.page - 1)} rel="prev" class="btn btn-secondary text-small">
            <ArrowLeft class="size-4" aria-hidden="true" />
            <span>Page précédente</span>
          </a>
        {:else}
          <span></span>
        {/if}
        <span class="text-small text-muted tabular">Page {formatInt(reproduced.page)} sur {formatInt(lastPage)}</span>
        {#if reproduced.page < lastPage}
          <a href={listHref(reproduced.activeType, reproduced.page + 1)} rel="next" class="btn btn-secondary text-small">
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
