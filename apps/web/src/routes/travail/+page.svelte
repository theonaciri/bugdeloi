<script lang="ts">
import LevelBadge from '#lib/components/LevelBadge.svelte'
import Term from '#lib/components/Term.svelte'

const CATEGORY_LIST = [
  { key: 'calculable', label: 'Calculable' },
  { key: 'mixte', label: 'Mixte (calculable + appréciation / hors périmètre)' },
  { key: 'non_chiffre', label: 'Règle non chiffrée' },
  { key: 'hors_perimetre', label: 'Hors périmètre, relu' },
  { key: 'a_relire', label: 'Exclusion à relire' },
  { key: 'autre', label: 'À préciser' },
] as const

const CATEGORY_LABEL: Record<string, string> = {
  calculable: 'Calculable',
  mixte: 'Mixte',
  non_chiffre: 'Règle non chiffrée',
  hors_perimetre: 'Hors périmètre, relu',
  a_relire: 'Exclusion à relire',
  autre: 'À préciser',
}

import { formatInt } from '#lib/format.ts'
import { LEVELS, levelName } from '#lib/levels.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
const CODES = $derived(data.codes)
const CODE_KEYS = $derived(Object.keys(data.codes) as Array<keyof typeof data.codes>)

function hrefFor(params: { niveau?: string; categorie?: string; code?: string; page?: number }) {
  const n = params.niveau ?? data.niveau
  const cat = params.categorie ?? (n === 'analyses' ? data.categorie : 'all')
  const c = params.code ?? data.code
  const p = params.page ?? 1
  const qs = new URLSearchParams()
  qs.set('niveau', n)
  if (n === 'analyses' && cat !== 'all') qs.set('categorie', cat)
  if (c !== 'all') qs.set('code', c)
  if (p > 1) qs.set('page', String(p))
  return `/travail?${qs.toString()}`
}
</script>

<svelte:head>
  <title>Parcourir le travail par niveau de preuve · BugDeLoi</title>
  <meta
    name="description"
    content="Explorez tous les articles de loi en vigueur filtrés par niveau de preuve (N0 à N4 et ★ Référence) et par code."
  />
</svelte:head>

<section class="band-wash border-b border-line">
  <div class="container-wide py-12 sm:py-16">
    <h1 class="max-w-4xl text-[2.4rem] leading-[1.02] text-ink sm:text-[3.4rem]">
      Parcourir le travail par niveau de preuve
    </h1>
    <p class="mt-4 max-w-[54ch] text-lg leading-relaxed text-muted">
      Filtrez les articles en vigueur par niveau de preuve (de N0 Brut à N4 Éprouvé, ainsi que le marqueur ★
      Référence) et par code afin de consulter chaque fiche et son programme <Term id="catala">Catala</Term>.
    </p>

    <!-- Filtres par niveau de preuve -->
    <div class="mt-8 space-y-4">
      <div class="flex flex-wrap items-center gap-2" role="navigation" aria-label="Filtrer par niveau de preuve">
        <a
          href={hrefFor({ niveau: 'formalises', page: 1 })}
          aria-current={data.niveau === 'formalises' ? 'page' : undefined}
          class="filter-pill gap-2 px-4 py-2 text-sm"
        >
          <span>Formalisés (N1 à N4 et ★)</span>
          <span class="text-xs tabular text-muted">{formatInt(data.formalisesTotal)}</span>
        </a>
        <a
          href={hrefFor({ niveau: 'analyses', categorie: 'all', page: 1 })}
          aria-current={data.niveau === 'analyses' ? 'page' : undefined}
          class="filter-pill gap-2 px-4 py-2 text-sm"
        >
          <span>Analyses (détail N1)</span>
          <span class="text-xs tabular text-muted">{formatInt(data.analysesTotal)}</span>
        </a>
        {#each LEVELS as lvl (lvl)}
          <a
            href={hrefFor({ niveau: lvl, page: 1 })}
            aria-current={data.niveau === lvl ? 'page' : undefined}
            class="filter-pill gap-2 px-4 py-2 text-sm"
          >
            <span>{levelName(lvl)}</span>
            <span class="text-xs tabular text-muted">{formatInt(data.counts[lvl])}</span>
          </a>
        {/each}
        <a
          href={hrefFor({ niveau: 'all', page: 1 })}
          aria-current={data.niveau === 'all' ? 'page' : undefined}
          class="filter-pill gap-2 px-4 py-2 text-sm"
        >
          <span>Tous</span>
          <span class="text-xs tabular text-muted">{formatInt(data.allTotal)}</span>
        </a>
      </div>

      <!-- Sous-filtres par catégorie d'analyse -->
      {#if data.niveau === 'analyses'}
        <div class="flex flex-wrap items-center gap-2" role="navigation" aria-label="Filtrer par catégorie d'analyse">
          <a
            href={hrefFor({ niveau: 'analyses', categorie: 'all', page: 1 })}
            aria-current={data.categorie === 'all' ? 'page' : undefined}
            class="filter-pill gap-1.5 px-3.5 py-1.5 text-xs"
          >
            <span>Toutes les analyses</span>
            <span class="tabular text-muted">{formatInt(data.analysesTotal)}</span>
          </a>
          {#each CATEGORY_LIST as cat (cat.key)}
            <a
              href={hrefFor({ niveau: 'analyses', categorie: cat.key, page: 1 })}
              aria-current={data.categorie === cat.key ? 'page' : undefined}
              class="filter-pill gap-1.5 px-3.5 py-1.5 text-xs"
            >
              <span>{cat.label}</span>
              <span class="tabular text-muted">{formatInt(data.analysesByCategory[cat.key])}</span>
            </a>
          {/each}
        </div>
      {/if}

      <!-- Filtres par code -->
      <div class="flex flex-wrap items-center gap-2" role="navigation" aria-label="Filtrer par code">
        <a
          href={hrefFor({ code: 'all', page: 1 })}
          aria-current={data.code === 'all' ? 'page' : undefined}
          class="filter-pill px-3.5 py-1.5 text-xs"
        >
          Tous les codes
        </a>
        {#each CODE_KEYS as key (key)}
          <a
            href={hrefFor({ code: key, page: 1 })}
            aria-current={data.code === key ? 'page' : undefined}
            class="filter-pill px-3.5 py-1.5 text-xs"
          >
            {CODES[key].title}
          </a>
        {/each}
      </div>
    </div>
  </div>
</section>

<section class="bg-bg">
  <div class="container-wide py-12 sm:py-16">
    <div class="flex flex-wrap items-baseline justify-between gap-4">
      <p class="text-sm text-muted">
        <strong class="font-semibold text-ink tabular">{formatInt(data.totalMatching)}</strong>
        article{data.totalMatching > 1 ? 's' : ''} trouvé{data.totalMatching > 1 ? 's' : ''}
        {#if data.totalPages > 1}
          · page {data.page} / {data.totalPages}
        {/if}
      </p>
      <a href="/methode/archive-v0" class="text-sm font-semibold text-brand-strong no-underline hover:underline">
        Comprendre les niveaux N0 à N4 →
      </a>
    </div>

    {#if data.niveau === 'analyses' && data.analysesItems.length > 0}
      <div class="mt-6 overflow-x-auto rounded-[var(--radius-xl)] border border-line bg-surface shadow-xs">
        <table class="w-full min-w-[44rem] border-collapse text-left text-sm">
          <thead>
            <tr class="border-b border-line bg-surface-2 text-xs uppercase tracking-wide text-muted">
              <th scope="col" class="px-4 py-3 font-semibold">Catégorie</th>
              <th scope="col" class="px-4 py-3 font-semibold">Article</th>
              <th scope="col" class="px-4 py-3 font-semibold">Interface proposée</th>
              <th scope="col" class="px-4 py-3 font-semibold">LEGIARTI</th>
              <th scope="col" class="px-4 py-3 font-semibold">Fiche d’analyse</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line">
            {#each data.analysesItems as entry (entry.id)}
              <tr class="transition-colors hover:bg-bg">
                <td class="px-4 py-3">
                  <span class="inline-block rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-ink">
                    {CATEGORY_LABEL[entry.category] ?? entry.category}
                  </span>
                </td>
                <td class="px-4 py-3 font-semibold text-ink">
                  <a href="/article/{entry.id}" class="text-brand-strong no-underline hover:underline">
                    {entry.title}
                  </a>
                </td>
                <td class="px-4 py-3 font-mono text-xs text-muted">
                  {entry.interfaceName ?? 'Aucune'}
                </td>
                <td class="px-4 py-3 font-mono text-xs text-muted">{entry.id}</td>
                <td class="px-4 py-3 text-xs">
                  <a
                    href="https://github.com/theonaciri/bugdeloi/blob/main/{entry.file}"
                    rel="external"
                    class="font-mono text-brand-strong no-underline hover:underline"
                  >
                    {entry.file} →
                  </a>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else if data.items.length > 0}
      <div class="mt-6 overflow-x-auto rounded-[var(--radius-xl)] border border-line bg-surface shadow-xs">
        <table class="w-full min-w-[40rem] border-collapse text-left text-sm">
          <thead>
            <tr class="border-b border-line bg-surface-2 text-xs uppercase tracking-wide text-muted">
              <th scope="col" class="px-4 py-3 font-semibold">Niveau</th>
              <th scope="col" class="px-4 py-3 font-semibold">Article</th>
              <th scope="col" class="px-4 py-3 font-semibold">Code</th>
              <th scope="col" class="px-4 py-3 font-semibold">LEGIARTI</th>
              <th scope="col" class="px-4 py-3 font-semibold">Programme</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line">
            {#each data.items as item (item.id)}
              <tr class="transition-colors hover:bg-bg">
                <td class="px-4 py-3">
                  <LevelBadge level={item.level} />
                </td>
                <td class="px-4 py-3 font-semibold text-ink">
                  <a href="/article/{item.id}" class="text-brand-strong no-underline hover:underline">
                    Article {item.num ?? item.id}
                  </a>
                </td>
                <td class="px-4 py-3 text-muted">{item.codeTitle}</td>
                <td class="px-4 py-3 font-mono text-xs text-muted">{item.id}</td>
                <td class="px-4 py-3 text-xs">
                  {#if item.catalaFile}
                    <a
                      href="https://github.com/theonaciri/bugdeloi/blob/main/{item.catalaFile}"
                      rel="external"
                      class="font-mono text-brand-strong no-underline hover:underline"
                    >
                      {item.catalaFile} →
                    </a>
                  {:else if item.level === 'REF'}
                    <a href="/references" class="text-muted no-underline hover:underline">Source Inria ★ →</a>
                  {:else}
                    <span class="text-muted">Non formalisé</span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      {#if data.totalPages > 1}
        <nav aria-label="Pagination" class="mt-6 flex items-center justify-between text-sm">
          <div>
            {#if data.page > 1}
              <a
                href={hrefFor({ page: data.page - 1 })}
                class="filter-pill px-4 py-2 font-semibold"
              >
                ← Page précédente
              </a>
            {/if}
          </div>
          <span class="text-xs text-muted tabular">Page {data.page} sur {data.totalPages}</span>
          <div>
            {#if data.page < data.totalPages}
              <a
                href={hrefFor({ page: data.page + 1 })}
                class="filter-pill px-4 py-2 font-semibold"
              >
                Page suivante →
              </a>
            {/if}
          </div>
        </nav>
      {/if}
    {:else}
      <div class="mt-6 rounded-[var(--radius-xl)] border border-line bg-surface shadow-xs p-8 text-center">
        <p class="font-display text-lg font-semibold text-ink">Aucun article à ce niveau pour l’instant.</p>
        <p class="mt-2 text-sm text-muted">
          Chaque contribution communautaire fait progresser les articles de N0 vers N4.
        </p>
        <a
          href="/join"
          class="btn btn-primary mt-4"
        >
          Contribuer à la traduction →
        </a>
      </div>
    {/if}
  </div>
</section>

<style>
  .filter-pill {
    display: inline-flex;
    align-items: center;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--ink);
    font-weight: 600;
    text-decoration: none;
    transition: border-color 140ms ease, background-color 140ms ease;
  }
  .filter-pill:hover {
    border-color: var(--brand);
  }
  .filter-pill[aria-current='page'] {
    border-color: var(--brand);
    background: var(--brand-soft);
    color: var(--brand-strong);
  }
</style>
