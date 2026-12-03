<script lang="ts">
import { VERDICT_LABEL } from '@bugdeloi/core/findings'
import { ArrowLeft, ArrowRight } from '@lucide/svelte'
import { AuthorChip } from '#lib/components/editorial/index.ts'
import { etatLabel, formatDateTime, formatInt, formatLegiDate } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
const pending = $derived(data.pending)
const totalReproduced = $derived(pending.refMorteCount + pending.syntaxeCount)
const totalQualified = $derived(data.findings.length)
const totalPublished = $derived(data.findings.filter((f) => f.status === 'published').length)
const lastPage = $derived(Math.max(1, Math.ceil(pending.total / pending.pageSize)))

const filters = $derived([
  { type: null, label: 'Tous', count: totalReproduced },
  { type: 'REF_MORTE', label: 'Renvois vers un article abrogé', count: pending.refMorteCount },
  { type: 'SYNTAXE', label: 'Défauts typographiques', count: pending.syntaxeCount },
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

const funnelSteps = $derived([
  {
    key: 'candidate',
    label: 'Candidats',
    count: pending.candidateCount + totalReproduced + totalQualified,
    meaning: 'Repérés par un détecteur automatique',
    fill: 'var(--surface-2)',
    bar: 'var(--line-strong)',
  },
  {
    key: 'reproduced',
    label: 'Reproduits',
    count: totalReproduced,
    meaning: 'Confirmés par deux programmes indépendants',
    fill: 'var(--amber-soft)',
    bar: 'var(--amber-vivid)',
  },
  {
    key: 'qualified',
    label: 'Qualifiés',
    count: totalQualified,
    meaning: 'Verdict humain motivé et commité',
    fill: 'var(--brand-soft)',
    bar: 'var(--brand)',
  },
  {
    key: 'published',
    label: 'Publiés',
    count: totalPublished,
    meaning: 'Comptés publiquement avec certificat',
    fill: 'var(--brand-soft)',
    bar: 'var(--brand-strong)',
  },
])
</script>

<svelte:head>
  <title>Constats et signalements · BugDeLoi</title>
  <meta
    name="description"
    content="Entonnoir de qualification des signalements BugDeLoi : candidats, reproduits par deux programmes indépendants, qualifiés par un juriste et publiés."
  />
</svelte:head>

<header class="border-b border-line bg-bg py-12 sm:py-16">
  <div class="container-page space-y-8">
    <div class="max-w-[58ch] space-y-3">
      <h1 class="text-display text-ink">Constats et signalements</h1>
      <p class="text-body text-muted">
        Un signalement n’entre jamais dans un compteur public avant reproduction par deux chaînes indépendantes et
        verdict humain signé.
      </p>
    </div>

    <!-- Entonnoir visuel en 4 marches (SVG + chiffres serveur exacts) -->
    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Entonnoir de qualification des constats">
      {#each funnelSteps as step, idx (step.key)}
        <div class="funnel-step" data-step={idx}>
          <div class="flex items-center justify-between gap-2">
            <span class="font-display text-small font-bold text-muted">{idx + 1}. {step.label}</span>
            <svg viewBox="0 0 28 10" width="28" height="10" aria-hidden="true">
              <rect x="0" y="2" width={28 - idx * 5} height="6" rx="3" fill={step.bar} />
            </svg>
          </div>
          <p class="mt-2 font-display text-display font-extrabold text-ink tabular">{formatInt(step.count)}</p>
          <p class="mt-1 text-small text-muted">{step.meaning}</p>
        </div>
      {/each}
    </div>

    <nav aria-label="Liens associés" class="flex flex-wrap gap-x-6 gap-y-2 text-small font-semibold">
      <a href="/methode#cycle">Protocole de qualification</a>
      <a href="/anomalies/cimetiere">Cimetière des signalements écartés</a>
      <a href="/anomalies/arrondis">Points d’arrondi du corpus</a>
    </nav>
  </div>
</header>

{#if data.findings.length > 0}
  <section class="border-b border-line bg-surface py-12 sm:py-14" aria-labelledby="anomalies-validees">
    <div class="container-page space-y-6">
      <h2 id="anomalies-validees" class="text-title text-ink">
        Constats qualifiés par un juriste ({formatInt(data.findings.length)})
      </h2>

      <ul class="grid max-w-4xl gap-6">
        {#each data.findings as item (item.id)}
          <li class="min-w-0 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              {#if item.qualification}
                <AuthorChip handle={item.qualification.reviewer} roleLabel="Relecture humaine" size="sm" />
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
                <p class="text-small font-semibold text-brand-strong">{VERDICT_LABEL[item.qualification.verdict]}</p>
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
          En attente de relecture humaine ({formatInt(totalReproduced)})
        </h2>
        <p class="text-small text-muted">
          Confirmés par deux programmes indépendants ; chaque dossier attend un verdict humain motivé.
        </p>
      </div>
    </div>

    <nav aria-label="Filtrer les signalements par type" class="seg-control">
      {#each filters as filter (filter.type)}
        <a
          href={listHref(filter.type)}
          aria-current={pending.activeType === filter.type ? 'true' : undefined}
          class="seg-btn no-underline"
        >
          <span>{filter.label}</span>
          <span class="font-display font-extrabold tabular">{formatInt(filter.count)}</span>
        </a>
      {/each}
    </nav>

    {#if pending.items.length > 0}
      <ul class="divide-y divide-line rounded-[var(--radius-lg)] border border-line bg-bg">
        {#each pending.items as item (item.id)}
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
              <span class="shrink-0 text-small font-semibold text-amber">Reproduit</span>
              <ArrowRight class="size-4 shrink-0 text-muted" aria-hidden="true" />
            </a>
          </li>
        {/each}
      </ul>
    {:else if pending.page > lastPage}
      <p class="text-body text-muted">
        Cette page est vide. <a href={listHref(pending.activeType, lastPage)}>Aller à la dernière page</a>.
      </p>
    {:else}
      <p class="text-body text-muted">Aucun signalement en attente de relecture dans cette liste.</p>
    {/if}

    {#if pending.total > pending.pageSize && pending.page <= lastPage}
      <nav aria-label="Pages des signalements" class="flex items-center justify-between gap-4 pt-2">
        {#if pending.page > 1}
          <a href={listHref(pending.activeType, pending.page - 1)} rel="prev" class="btn btn-secondary text-small">
            <ArrowLeft class="size-4" aria-hidden="true" />
            <span>Page précédente</span>
          </a>
        {:else}
          <span></span>
        {/if}
        <span class="text-small text-muted tabular">Page {formatInt(pending.page)} sur {formatInt(lastPage)}</span>
        {#if pending.page < lastPage}
          <a href={listHref(pending.activeType, pending.page + 1)} rel="next" class="btn btn-secondary text-small">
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
  .funnel-step {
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
