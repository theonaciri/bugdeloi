<script lang="ts">
import { Code2, ExternalLink } from '@lucide/svelte'
import EmptyState from '#lib/components/EmptyState.svelte'
import { AuthorChip, Disclosure, ShareBar } from '#lib/components/editorial/index.ts'
import LevelBadge from '#lib/components/LevelBadge.svelte'
import ArticleJourney from '#lib/components/work/ArticleJourney.svelte'
import { etatLabel, formatDateTime, formatLegiDate, formatPeriod, linkTypeLabel } from '#lib/format.ts'
import { emptyLevelCounts, LEVEL_INFO } from '#lib/levels.ts'
import { ROLE_LABEL } from '#lib/work.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
const a = $derived(data.article)
const title = $derived(a.num ? `Article ${a.num}` : a.id)

let activeTab = $state<'texte' | 'doctrine' | 'liens'>('texte')
</script>

<svelte:head>
  <title>{title} · {a.text.short ?? a.text.title} · BugDeLoi</title>
  <meta
    name="description"
    content="{title} du {a.text.title} : texte officiel LEGI, parcours de vérification N0 à N5, auteurs et historique des versions."
  />
</svelte:head>

<article>
  <header class="band-wash border-b border-line">
    <div class="container-wide space-y-6 py-10 sm:py-14">
      <nav aria-label="Fil d’Ariane" class="text-sm">
        <ol class="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-muted">
          <li>
            {#if a.text.code}<a href="/carte?code={a.text.code}">{a.text.title}</a>{:else}{a.text.title}{/if}
          </li>
          {#each a.crumbs as c (c.id)}
            <li class="flex items-baseline gap-2">
              <span aria-hidden="true">›</span>
              {#if a.text.code}<a href="/carte?code={a.text.code}&s={c.id}">{c.title}</a>{:else}{c.title}{/if}
            </li>
          {/each}
          <li class="flex items-baseline gap-2">
            <span aria-hidden="true">›</span>
            <span aria-current="page" class="font-semibold text-ink">{title}</span>
          </li>
        </ol>
      </nav>

      <div class="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-start">
        <div class="space-y-3">
          <div class="flex flex-wrap items-center gap-2.5">
            <LevelBadge level={a.level} flags={a.flags} />
            <span class="pill pill-neutral">{etatLabel(a.etat)}</span>
          </div>
          <h1 class="text-3xl tracking-tight text-ink sm:text-5xl">{title}</h1>
          <p class="font-display text-lg font-semibold text-ink/90 sm:text-xl">{a.text.title}</p>
          <p class="text-sm text-muted">Version applicable {formatPeriod(a.dateDebut, a.dateFin)}</p>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          {#if a.catalaFile}
            <a
              href="https://github.com/theonaciri/bugdeloi/blob/main/{a.catalaFile}"
              rel="external noopener"
              target="_blank"
              class="btn btn-primary text-sm"
            >
              <Code2 class="size-4" aria-hidden="true" />
              <span>Code Catala ({a.level})</span>
            </a>
          {/if}
          <a href={data.legifrance} rel="external noopener" target="_blank" class="btn btn-secondary text-sm">
            <span>Légifrance</span>
            <ExternalLink class="size-3.5" aria-hidden="true" />
          </a>
          <ShareBar
            title={`${title} · ${a.text.title} · BugDeLoi`}
            text={`${title} du ${a.text.title} (${a.level}) sur BugDeLoi.`}
            path={`/article/${a.id}`}
            compact
          />
        </div>
      </div>

      <!-- Auteurs identifiés sur cet article -->
      {#if data.contributors.length > 0 || a.coverage.length > 0}
        <div class="flex flex-wrap items-center gap-3 rounded-[var(--radius-lg)] border border-line bg-surface/90 px-4 py-3">
          <span class="text-xs font-bold uppercase tracking-wide text-muted">Auteurs & sources :</span>
          {#each data.contributors as c (c.taskId)}
            <a href={`/taches/${c.taskId}`} class="no-underline">
              <AuthorChip
                handle={c.handle}
                family={c.family}
                roleLabel={ROLE_LABEL[c.role] ?? c.role}
                size="sm"
                linked={false}
              />
            </a>
          {/each}
          {#if a.level === 'REF' || a.coverage.length > 0}
            <AuthorChip institution="inria" size="sm" />
          {/if}
        </div>
      {/if}

      <!-- Rail visuel N0 → N5 -->
      <ArticleJourney levels={emptyLevelCounts()} articleLevel={a.level} showCounts={false} compact />
    </div>
  </header>

  <div class="bg-surface">
    <div class="container-wide grid gap-10 py-10 sm:py-14 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div class="min-w-0 space-y-8">
        <!-- Onglets clairs façon faqt.fr -->
        <div class="tab-bar" role="tablist" aria-label="Sections de l’article">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'texte'}
            class="tab-pill"
            onclick={() => (activeTab = 'texte')}
          >
            Texte officiel
          </button>
          {#if data.doctrine.length > 0}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'doctrine'}
              class="tab-pill"
              onclick={() => (activeTab = 'doctrine')}
            >
              Doctrine BOFiP ({data.doctrine.length})
            </button>
          {/if}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'liens'}
            class="tab-pill"
            onclick={() => (activeTab = 'liens')}
          >
            Versions ({a.versions.length}) & liens ({a.links.length})
          </button>
        </div>

        {#if activeTab === 'texte'}
          <section aria-labelledby="texte" class="space-y-4">
            <div class="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="texte" class="text-2xl font-bold text-ink">Texte officiel de l’article</h2>
              <span class="text-xs text-muted">Seul le texte publié sur Légifrance fait foi.</span>
            </div>
            {#if data.contentSafe}
              <div class="legal-text overflow-x-auto rounded-[var(--radius-xl)] border border-line bg-bg p-6 sm:p-8">
                {@html data.contentSafe}
              </div>
            {:else}
              <EmptyState title="Les archives ne contiennent pas de texte pour cette version." />
            {/if}
            {#if data.notaSafe}
              <div class="rounded-[var(--radius-lg)] border border-amber-line bg-amber-soft/50 p-5">
                <h3 class="font-display text-base font-bold text-amber">Note officielle (Nota)</h3>
                <div class="legal-text mt-2 text-base">{@html data.notaSafe}</div>
              </div>
            {/if}
          </section>
        {:else if activeTab === 'doctrine'}
          <section aria-labelledby="doctrine-tab" class="space-y-4">
            <h2 id="doctrine-tab" class="text-2xl font-bold text-ink">Doctrine fiscale (BOFiP)</h2>
            <p class="text-sm leading-relaxed text-muted">
              L’administration fiscale publie des commentaires pour expliquer comment elle applique la loi. BugDeLoi les
              présente toujours séparément du texte voté : tout écart peut faire l’objet d’un signalement.
            </p>
            <ul class="grid gap-3">
              {#each data.doctrine as entry (entry.bofipRef)}
                <li class="rounded-[var(--radius-lg)] border border-line bg-bg p-5">
                  <a href={entry.url} rel="external noopener" target="_blank" class="font-mono text-xs font-bold text-brand-strong">
                    {entry.bofipRef} ↗
                  </a>
                  <p class="mt-1 font-display text-base font-bold text-ink">{entry.title}</p>
                  <p class="mt-1.5 text-sm leading-relaxed text-muted">{entry.note}</p>
                </li>
              {/each}
            </ul>
          </section>
        {:else}
          <section aria-labelledby="versions" class="space-y-8">
            <div class="space-y-3">
              <h2 id="versions" class="text-2xl font-bold text-ink">Historique des versions</h2>
              <div class="overflow-x-auto rounded-[var(--radius-lg)] border border-line">
                <table class="w-full min-w-[32rem] border-collapse text-left text-sm">
                  <thead class="bg-bg text-xs uppercase text-muted">
                    <tr class="border-b border-line">
                      <th scope="col" class="px-4 py-2.5">Identifiant</th>
                      <th scope="col" class="px-4 py-2.5">État</th>
                      <th scope="col" class="px-4 py-2.5">Début</th>
                      <th scope="col" class="px-4 py-2.5">Fin</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-line">
                    {#each a.versions as v (v.id)}
                      <tr aria-current={v.id === a.id ? 'true' : undefined} class={v.id === a.id ? 'bg-brand-soft/35' : ''}>
                        <td class="px-4 py-2.5">
                          {#if v.id === a.id}
                            <span class="mono font-bold text-ink">{v.id}</span> <span class="text-xs text-brand-strong">(actuelle)</span>
                          {:else if v.inDb}
                            <a class="mono" href="/article/{v.id}">{v.id}</a>
                          {:else}
                            <a class="mono" href={data.versionLinks[v.id]} rel="external noopener" target="_blank">{v.id} ↗</a>
                          {/if}
                        </td>
                        <td class="px-4 py-2.5">{v.inDb ? etatLabel(v.etat) : 'Légifrance'}</td>
                        <td class="px-4 py-2.5 tabular">{v.dateDebut ? formatLegiDate(v.dateDebut) : 'Inconnue'}</td>
                        <td class="px-4 py-2.5 tabular">{v.dateFin ? formatLegiDate(v.dateFin) : 'Inconnue'}</td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            </div>

            <div class="space-y-3">
              <h2 id="liens" class="text-2xl font-bold text-ink">Articles liés</h2>
              {#if a.links.length === 0}
                <EmptyState title="Aucun lien enregistré pour cette version." />
              {:else}
                <div class="overflow-x-auto rounded-[var(--radius-lg)] border border-line">
                  <table class="w-full min-w-[32rem] border-collapse text-left text-sm">
                    <thead class="bg-bg text-xs uppercase text-muted">
                      <tr class="border-b border-line">
                        <th scope="col" class="px-4 py-2.5">Type</th>
                        <th scope="col" class="px-4 py-2.5">Sens</th>
                        <th scope="col" class="px-4 py-2.5">Texte lié</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-line">
                      {#each a.links as l, i (i)}
                        <tr class="align-top">
                          <td class="px-4 py-2.5">{linkTypeLabel(l.typeLien)}</td>
                          <td class="px-4 py-2.5 text-muted">
                            {#if l.sens === 'source'}
                              {l.typeLien === 'CITATION' ? 'Cet article cite' : 'Depuis cet article'}
                            {:else if l.sens === 'cible'}
                              {l.typeLien === 'CITATION' ? 'Cité par' : 'Vers cet article'}
                            {:else}
                              Non précisé
                            {/if}
                          </td>
                          <td class="px-4 py-2.5">
                            {#if l.label}<span class="block font-medium text-ink">{l.label}</span>{/if}
                            <span class="text-xs text-muted">
                              {[l.targetNature, l.targetTextNum, l.targetNum ? `art. ${l.targetNum}` : null, l.targetDate ? formatLegiDate(l.targetDate) : null]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                            {#if l.targetId}
                              <span class="block text-xs">
                                {#if l.internal}
                                  <a class="mono" href="/article/{l.targetId}">{l.targetId}</a>
                                {:else if data.targetLinks[l.targetId]}
                                  <a class="mono" href={data.targetLinks[l.targetId]} rel="external noopener" target="_blank">{l.targetId} ↗</a>
                                {:else}
                                  <span class="mono">{l.targetId}</span>
                                {/if}
                              </span>
                            {/if}
                          </td>
                        </tr>
                      {/each}
                    </tbody>
                  </table>
                </div>
                {#if a.linksTruncated}<p class="text-xs text-muted">Liste limitée aux {a.links.length} premiers liens.</p>{/if}
              {/if}
            </div>
          </section>
        {/if}
      </div>

      <!-- Colonne droite : résumé clair + tiroir technique -->
      <aside class="min-w-0 space-y-5">
        <section class="rounded-[var(--radius-xl)] border border-line bg-bg p-5 space-y-3" aria-labelledby="niveau">
          <h2 id="niveau" class="font-display text-lg font-bold text-ink">Ce que garantit ce niveau</h2>
          <p class="text-sm leading-relaxed text-muted">
            {#if a.level === 'N0'}
              Seul le texte officiel est importé. Aucune analyse ni traduction n’est encore intégrée.
            {:else}
              {LEVEL_INFO[a.level].meaning}
            {/if}
          </p>
          {#if a.levelUpdatedAt}
            <p class="text-xs text-subtle">Mis à jour le {formatDateTime(a.levelUpdatedAt)}</p>
          {/if}
          <div class="flex flex-wrap gap-3 pt-1 text-xs font-bold">
            <a href="/methode#niveaux">Échelle N0 → N5</a>
            {#if a.level === 'N0' || a.level === 'N1' || a.level === 'N2'}
              <a href="/join" class="text-brand-strong">Aider à faire monter cet article →</a>
            {/if}
          </div>
        </section>

        {#if a.coverage.length > 0}
          <section class="rounded-[var(--radius-xl)] border border-gold-line bg-gold-soft/45 p-5 space-y-3" aria-labelledby="couverture">
            <h2 id="couverture" class="font-display text-lg font-bold text-ink">Recherche publique (Inria ★)</h2>
            <ul class="space-y-2 text-xs">
              {#each a.coverage as c (`${c.source}:${c.file}:${c.legiarti}`)}
                <li class="rounded-[var(--radius)] bg-surface p-3 border border-line">
                  <span class="font-bold text-ink">{c.source}</span>
                  <span class="mono block wrap-anywhere text-muted">{c.file}{c.line ? `:${c.line}` : ''}</span>
                  {#if c.heading}<span class="mt-0.5 block text-muted">{c.heading}</span>{/if}
                </li>
              {/each}
            </ul>
          </section>
        {/if}

        <Disclosure title="Empreinte cryptographique & détails LEGI" badge="SHA-256">
          <p class="text-xs leading-relaxed text-muted">
            Si une virgule du texte change, cette empreinte change aussi. Elle garantit que le code Catala cite la
            version officielle à l’identique.
          </p>
          <dl class="mt-3 space-y-2.5 text-xs">
            <div><dt class="font-bold text-muted">LEGIARTI</dt><dd class="mono text-ink">{a.id}</dd></div>
            {#if a.type}<div><dt class="font-bold text-muted">Type LEGI</dt><dd class="mono text-ink">{a.type}</dd></div>{/if}
            <div><dt class="font-bold text-muted">SHA-256</dt><dd class="mono break-all text-ink">{a.textSha256}</dd></div>
            <div><dt class="font-bold text-muted">Dernière synchronisation</dt><dd class="text-ink">{formatDateTime(a.updatedAt)}</dd></div>
          </dl>
        </Disclosure>
      </aside>
    </div>
  </div>
</article>

<style>
  .tab-bar {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    padding: 0.25rem;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    border: 1px solid var(--line);
  }
  .tab-pill {
    padding: 0.48rem 1rem;
    border-radius: var(--radius-pill);
    font-size: 0.85rem;
    font-weight: 700;
    color: var(--ink-muted);
    background: transparent;
    cursor: pointer;
  }
  .tab-pill[aria-selected='true'] {
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-xs);
  }
</style>
