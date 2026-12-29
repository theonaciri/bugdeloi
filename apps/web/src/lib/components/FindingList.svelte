<script lang="ts">
import {
  FINDING_STATUS_LABEL,
  FINDING_TYPE_LABEL,
  FINDING_TYPES,
  findingCategory,
} from '@bugdeloi/core/findings'
import { ArrowLeft, ArrowRight } from '@lucide/svelte'
import FindingCounts from '#lib/components/FindingCounts.svelte'
import { FINDING_CATEGORY_LABEL, findingListHref } from '#lib/finding-links.ts'
import { etatLabel, formatInt, formatLegiDate } from '#lib/format.ts'
import type { findingList } from '#lib/server/finding-list.ts'

let { data }: { data: Awaited<ReturnType<typeof findingList>> } = $props()
const list = $derived(data.list)
const isReference = $derived(data.category === 'renvois')
const title = $derived(
  data.removed ? 'Cimetière des constats' : FINDING_CATEGORY_LABEL[data.category ?? 'anomalies'],
)
const selectedStage = $derived(
  data.stage && data.stage !== 'removed' ? FINDING_STATUS_LABEL[data.stage] : null,
)
const lastPage = $derived(Math.max(1, Math.ceil(list.total / list.pageSize)))

const filters = $derived([
  { type: null, label: 'Tous les types' },
  ...FINDING_TYPES.filter(
    (type) => findingCategory(type) === 'anomalies' && (data.counts.byType[type] || type === data.type),
  ).map((type) => ({ type, label: FINDING_TYPE_LABEL[type] })),
])

function listHref(type: string | null, page = 1, arrondis = data.showRounding) {
  const base = findingListHref(data.category, data.stage, type ?? undefined, page)
  if (!arrondis || type === 'ARRONDI') return base
  return base.includes('?') ? `${base}&arrondis=1` : `${base}?arrondis=1`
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
    content="Les anomalies, les renvois vers des textes abrogés et leurs étapes de traitement."
  />
</svelte:head>

<header class="border-b border-line bg-bg py-12 sm:py-16">
  <div class="container-page space-y-8">
    <div class="max-w-[58ch] space-y-3">
      <h1 class="text-display text-ink">{title}</h1>
      <p class="text-body text-muted">
        {#if data.removed}
          Le cimetière rassemble les constats retirés par un programme ou écartés par le mainteneur, avec leurs motifs.
        {:else if isReference}
          Les renvois vers des textes abrogés renseignent sur la rédaction des codes. Certains renvois maintiennent une règle transitoire.
        {:else}
          Le registre présente les anomalies dès leur détection. Chaque fiche donne accès au certificat.
        {/if}
      </p>
    </div>

    <FindingCounts counts={data.counts} activeCategory={data.category} activeStage={data.stage} activeType={data.type} />

    <nav aria-label="Liens associés" class="flex flex-wrap gap-x-6 gap-y-2 text-small font-semibold">
      <a href={isReference ? '/methode/archive-v0#compteur-renvois' : '/methode/archive-v0#compteur-anomalies'}>Méthode de comptage</a>
      {#if !data.removed}<a href="/feed.atom?category={data.category}">Flux Atom</a>{/if}
      {#if data.removed && data.category}<a href="/anomalies/cimetiere">Tous les constats du cimetière</a>{/if}
      {#if !data.removed}<a href="/anomalies/cimetiere">Cimetière des constats</a>{/if}
      <a href="/anomalies/selection">Constats choisis et expliqués</a>
      <a href="/anomalies/arrondis">Points d’arrondi du corpus</a>
    </nav>
  </div>
</header>

<section class="bg-surface py-12 sm:py-16" aria-labelledby="signalements">
  <div class="container-page space-y-6">
    <h2 id="signalements" class="text-title text-ink">{selectedStage ?? 'Constats'}</h2>
    {#if data.removed && data.category}
      <p class="text-small text-muted">{FINDING_CATEGORY_LABEL[data.category]}</p>
    {/if}

    {#if !data.removed && !isReference && filters.length > 1}
      <nav aria-label="Filtrer les signalements par type" class="seg-control">
        {#each filters as filter (filter.type)}
          <a
            href={listHref(filter.type)}
            aria-current={(data.type ?? null) === filter.type ? 'true' : undefined}
            class="seg-btn no-underline"
          >
            <span>{filter.label}</span>
          </a>
        {/each}
      </nav>
    {/if}

    {#if data.roundingCount > 0 && !data.showRounding}
      <aside
        aria-label="Écarts d’arrondi mis en retrait"
        class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-line bg-bg p-4"
      >
        <p class="text-small text-muted">
          <strong class="text-ink">
            {data.roundingCount === 1
              ? '1 écart d’arrondi masqué par défaut'
              : `${formatInt(data.roundingCount)} écarts d’arrondi masqués par défaut`}
          </strong>
          pour mettre en avant les défauts structurels
          (<a href="/methode/archive-v0#compteur-arrondis" class="underline hover:text-ink">méthode de ce décompte</a>).
        </p>
        <a href={listHref(data.type ?? null, 1, true)} class="btn btn-secondary text-small">
          {data.roundingCount === 1
            ? 'Afficher aussi l’écart d’arrondi'
            : `Afficher aussi les ${formatInt(data.roundingCount)} écarts d’arrondi`}
        </a>
      </aside>
    {:else if data.roundingCount > 0 && data.showRounding && data.type !== 'ARRONDI'}
      <aside
        aria-label="Écarts d’arrondi affichés"
        class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-line bg-bg p-4"
      >
        <p class="text-small text-muted">
          {data.roundingCount === 1
            ? '1 écart d’arrondi est affiché dans cette liste avec le libellé « Écart d’arrondi »'
            : `${formatInt(data.roundingCount)} écarts d’arrondi sont affichés dans cette liste avec le libellé « Écart d’arrondi »`}
          (<a href="/methode/archive-v0#compteur-arrondis" class="underline hover:text-ink">méthode de ce décompte</a>).
        </p>
        <a href={listHref(data.type ?? null, 1, false)} class="btn btn-secondary text-small">
          Masquer les écarts d’arrondi
        </a>
      </aside>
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
                  {#if item.isRounding}
                    <span class="pill pill-neutral">Écart d’arrondi</span>
                  {/if}
                  {#if item.articleCode || item.articleNum}
                    <span class="code-tag code-tag-neutral">
                      {item.articleCode}{item.articleCode && item.articleNum ? ' · ' : ''}{item.articleNum ? `Art. ${item.articleNum}` : ''}
                    </span>
                  {/if}
                </span>
                <span class="block text-small font-semibold">
                  {item.statusLabel}{#if item.signalLabel}<span class="font-normal text-muted"> · {item.signalLabel}</span>{/if}
                </span>
                <span class="block text-small text-muted">{readableClaim(item.claim)}</span>
                {#if data.removed}
                  <span class="block text-small">{item.removalReason ?? 'Motif absent du certificat.'}</span>
                {/if}
              </span>
              <ArrowRight class="size-4 shrink-0 text-muted" aria-hidden="true" />
            </a>
          </li>
        {/each}
      </ul>
    {:else if list.page > lastPage}
      <p class="text-body text-muted">
        Cette page est vide. <a href={listHref(data.type ?? null, lastPage)}>Aller à la dernière page</a>.
      </p>
    {:else if !data.showRounding && data.roundingCount > 0}
      <p class="text-body text-muted">
        Aucun défaut structurel dans cette liste. Les écarts d’arrondi sont masqués ci-dessus.
      </p>
    {:else}
      <p class="text-body text-muted">Aucun constat dans cette liste.</p>
    {/if}

    {#if list.total > list.pageSize && list.page <= lastPage}
      <nav aria-label="Pages des signalements" class="flex items-center justify-between gap-4 pt-2">
        {#if list.page > 1}
          <a href={listHref(data.type ?? null, list.page - 1)} rel="prev" class="btn btn-secondary text-small">
            <ArrowLeft class="size-4" aria-hidden="true" />
            <span>Page précédente</span>
          </a>
        {:else}
          <span></span>
        {/if}
        <span class="text-small text-muted tabular">Page {formatInt(list.page)} sur {formatInt(lastPage)}</span>
        {#if list.page < lastPage}
          <a href={listHref(data.type ?? null, list.page + 1)} rel="next" class="btn btn-secondary text-small">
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
