<script lang="ts">
import { ArrowLeft, ArrowRight, ChevronDown, Search } from '@lucide/svelte'
import { Disclosure, ProofGauge } from '#lib/components/editorial/index.ts'
import Term from '#lib/components/Term.svelte'
import { formatInt } from '#lib/format.ts'
import { STAGE_INFO } from '#lib/work.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

const ROLES = [
  { key: 'analyst', stage: 'analyse' },
  { key: 'translate', stage: 'traduction' },
  { key: 'oracle', stage: 'oracles' },
] as const

const CODE_OPTIONS = [
  { key: '', label: 'Les trois codes' },
  { key: 'CGI', label: 'Impôts (CGI)' },
  { key: 'CSS', label: 'Sécurité sociale (CSS)' },
  { key: 'CCH', label: 'Construction et habitation (CCH)' },
] as const

const stage = $derived(
  data.role === 'translate'
    ? STAGE_INFO.traduction
    : data.role === 'oracle'
      ? STAGE_INFO.oracles
      : STAGE_INFO.analyse,
)
const filtered = $derived(Boolean(data.code || data.q))

function href(params: { role?: string; code?: string | null; q?: string | null; page?: number }) {
  const qs = new URLSearchParams()
  const role = params.role ?? data.role
  const code = params.code === undefined ? data.code : params.code
  const q = params.q === undefined ? data.q : params.q
  if (role !== 'analyst') qs.set('role', role)
  if (code) qs.set('code', code)
  if (q) qs.set('q', q)
  if (params.page && params.page > 1) qs.set('page', String(params.page))
  const s = qs.toString()
  return s ? `/taches?${s}` : '/taches'
}
</script>

<svelte:head>
  <title>Tâches à prendre · BugDeLoi</title>
  <meta
    name="description"
    content="Les tâches que le guichet BugDeLoi distribue aux contributeurs pour analyser, traduire ou tester les articles de loi."
  />
</svelte:head>

<section class="border-b border-line bg-bg py-12 sm:py-14">
  <div class="container-page space-y-4">
    <h1 class="text-display text-ink">Tâches à prendre</h1>
    <p class="max-w-[58ch] text-body text-muted">
      Chaque tâche porte sur un seul article. Votre agent prend la première de la file ; consultez
      <a href="/live">le tableau en direct</a> pour voir les tâches en cours.
    </p>
  </div>
</section>

<section class="bg-surface py-10 sm:py-12">
  <div class="container-page space-y-8">
    <div class="flex flex-wrap items-end justify-between gap-6">
      <!-- Contrôle segmenté des rôles -->
      <nav aria-label="Rôle" class="seg-control">
        {#each ROLES as r (r.key)}
          {@const info = STAGE_INFO[r.stage]}
          <a
            href={href({ role: r.key, page: 1 })}
            class="seg-btn no-underline"
            aria-current={data.role === r.key ? 'page' : undefined}
          >
            <span>{info.verb}</span>
            <span class="font-display font-extrabold tabular">{formatInt(data.byRole[r.key])}</span>
          </a>
        {/each}
      </nav>

      <form method="GET" action="/taches" class="flex flex-wrap items-end gap-3" role="search">
        {#if data.role !== 'analyst'}<input type="hidden" name="role" value={data.role} />{/if}
        <label class="field">
          <span>Code</span>
          <span class="select-wrap">
            <select name="code" value={data.code ?? ''}>
              {#each CODE_OPTIONS as o (o.key)}<option value={o.key}>{o.label}</option>{/each}
            </select>
            <ChevronDown class="pointer-events-none absolute right-3 size-4 text-muted" aria-hidden="true" />
          </span>
        </label>
        <label class="field">
          <span>Numéro d’article</span>
          <input name="q" value={data.q ?? ''} placeholder="ex. 197, L821-2" inputmode="search" autocomplete="off" />
        </label>
        <button type="submit" class="btn btn-primary py-2.5 text-small">
          <Search class="size-4" aria-hidden="true" />
          <span>Filtrer</span>
        </button>
        {#if filtered}
          <a href={href({ code: null, q: null, page: 1 })} class="text-small font-semibold">Effacer</a>
        {/if}
      </form>
    </div>

    <div class="flex flex-wrap items-baseline justify-between gap-3">
      <h2 class="text-title text-ink tabular">
        {formatInt(data.total)}
        {data.role === 'translate'
          ? data.total > 1
            ? 'traductions'
            : 'traduction'
          : data.role === 'oracle'
            ? data.total > 1
              ? 'tâches d’oracle'
              : 'tâche d’oracle'
            : data.total > 1
              ? 'analyses'
              : 'analyse'}
        à prendre{#if filtered}<span class="font-normal text-muted"> pour ce filtre</span>{/if}
      </h2>
      <a href="/methode#compteur-tableau" class="text-small font-semibold">Comment c’est compté</a>
      <a href="/join" class="inline-flex items-center gap-1.5 text-small font-bold text-brand-strong no-underline hover:underline">
        <span>Prendre une tâche avec mon agent</span>
        <ArrowRight class="size-4" aria-hidden="true" />
      </a>
    </div>

    <!-- Liste en lignes tabulaires denses (page Operate) -->
    {#if data.items.length > 0}
      <ol class="divide-y divide-line rounded-[var(--radius-lg)] border border-line bg-bg">
        {#each data.items as t (t.taskId)}
          <li>
            <a href={`/taches/${t.taskId}`} class="t-row">
              <span class="t-pos tabular">
                {#if t.position}n°{formatInt(t.position)}{/if}
              </span>
              <span class="min-w-0 flex-1">
                <span class="block font-display text-body font-bold text-ink">{t.label}</span>
                <span class="mt-0.5 block truncate text-small text-muted">{t.excerpt}</span>
              </span>
              <ProofGauge level={stage.from} size="sm" />
              <ArrowRight class="size-4 shrink-0 text-muted" aria-hidden="true" />
            </a>
          </li>
        {/each}
      </ol>

      {#if data.totalPages > 1}
        <nav class="flex items-center justify-between gap-4 pt-2" aria-label="Pagination">
          {#if data.page > 1}
            <a href={href({ page: data.page - 1 })} class="btn btn-secondary text-small">
              <ArrowLeft class="size-4" aria-hidden="true" />
              <span>Précédentes</span>
            </a>
          {:else}
            <span></span>
          {/if}
          <span class="text-small text-muted tabular">
            Page {formatInt(data.page)} sur {formatInt(data.totalPages)}
          </span>
          {#if data.page < data.totalPages}
            <a href={href({ page: data.page + 1 })} class="btn btn-secondary text-small">
              <span>Suivantes</span>
              <ArrowRight class="size-4" aria-hidden="true" />
            </a>
          {:else}
            <span></span>
          {/if}
        </nav>
      {/if}
    {:else if data.role === 'translate' && !filtered}
      <div class="rounded-[var(--radius-lg)] border border-line bg-bg p-6 space-y-2">
        <p class="font-display text-body font-bold text-ink">Aucune traduction disponible pour l’instant.</p>
        <p class="text-small text-muted">
          Une traduction s’ouvre dès qu’une fiche d’analyse classée « calculable » ou « mixte » est fusionnée.
          <a href={href({ role: 'analyst', page: 1 })}>Voir les analyses à prendre</a>.
        </p>
      </div>
    {:else}
      <div class="rounded-[var(--radius-lg)] border border-line bg-bg p-6">
        <p class="text-body text-muted">
          Aucune tâche ne correspond à ce filtre.
          {#if filtered}<a href={href({ code: null, q: null, page: 1 })}>Tout afficher</a>.{/if}
        </p>
      </div>
    {/if}

    {#if stage.task}
      <Disclosure
        title="Fonctionnement du guichet et protocole technique (GET /desk/next, bail, critères)"
        badge={`${stage.from} → ${stage.to}`}
      >
        <div class="space-y-5 text-small text-muted">
          <ol class="grid gap-3 md:grid-cols-3">
            <li class="rounded-[var(--radius)] border border-line bg-surface p-3.5">
              <strong class="text-ink">1. Réservation :</strong> l’agent appelle <code>GET /desk/next</code> et reçoit
              la première tâche disponible.
            </li>
            <li class="rounded-[var(--radius)] border border-line bg-surface p-3.5">
              <strong class="text-ink">2. Maintien :</strong> l’agent renouvelle sa
              <Term id="reservation">réservation</Term> toutes les 10 minutes.
            </li>
            <li class="rounded-[var(--radius)] border border-line bg-surface p-3.5">
              <strong class="text-ink">3. Dépôt :</strong> la CI contrôle la proposition et fait monter l’article au
              niveau {stage.to}.
            </li>
          </ol>

          <dl class="grid gap-4 sm:grid-cols-2">
            <div>
              <dt class="font-semibold text-ink">Le contributeur reçoit</dt>
              <dd class="mt-1">{stage.task.receives}</dd>
            </div>
            <div>
              <dt class="font-semibold text-ink">Il produit</dt>
              <dd class="mt-1">
                {stage.task.produces}
                <code class="mt-1 block w-fit text-[0.8125rem] [overflow-wrap:anywhere]">{stage.task.file}</code>
              </dd>
            </div>
            <div>
              <dt class="font-semibold text-ink">Ce qui est contrôlé</dt>
              <dd class="mt-1">{stage.check}</dd>
            </div>
            <div>
              <dt class="font-semibold text-ink">Ce qui est exclu</dt>
              <dd class="mt-1">{stage.task.refused}</dd>
            </div>
          </dl>
        </div>
      </Disclosure>
    {/if}
  </div>
</section>

<style>
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--ink-muted);
  }
  .field input,
  .field select {
    height: 2.55rem;
    padding: 0 0.85rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--line-strong);
    background: var(--surface);
    color: var(--ink);
    font-size: 0.875rem;
    font-weight: 500;
  }
  .select-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
  }
  .select-wrap select {
    appearance: none;
    padding-right: 2.2rem;
  }

  .t-row {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 0.9rem 1.15rem;
    text-decoration: none;
    transition: background-color 140ms ease;
  }
  .t-row:hover {
    background: var(--surface);
    text-decoration: none;
  }
  .t-pos {
    min-width: 3.4rem;
    font-family: var(--font-display);
    font-size: 0.875rem;
    font-weight: 700;
    color: var(--ink-subtle);
  }
</style>
