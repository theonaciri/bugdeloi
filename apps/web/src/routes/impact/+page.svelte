<script lang="ts">
import { ArrowRight, Check, Copy, ExternalLink, Search } from '@lucide/svelte'
import { formatInt, formatLegiDate, formatPeriod, plural } from '#lib/format.ts'
import type { ImpactAction, ImpactClassification } from '#lib/server/impact.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

let selectedCode = $state('')
let articleInput = $state('')
let selectedAction = $state<ImpactAction>('abroger')
let subdivisionInput = $state('')
let selectedDepth = $state<'1' | '2'>('1')
let activeFilter = $state<'all' | ImpactClassification>('all')
let copied = $state(false)

$effect(() => {
  selectedCode = data.query?.code || data.codes[0]?.shortTitle || ''
  articleInput = data.query?.article ?? ''
  selectedAction = data.query?.action ?? 'abroger'
  subdivisionInput = data.query?.subdivision ?? ''
  selectedDepth = data.query?.depth === 2 ? '2' : '1'
  activeFilter = 'all'
})

const result = $derived(data.result)
const okResult = $derived(result?.status === 'ok' ? result : null)

const filteredDirect = $derived.by(() => {
  if (!okResult) return []
  if (activeFilter === 'all') return okResult.direct
  return okResult.direct.filter((item) => item.classification === activeFilter)
})

const ACTION_LABELS: Record<ImpactAction, string> = {
  abroger: 'Abroger l’article',
  'supprimer-subdivision': 'Supprimer une subdivision',
  modifier: 'Modifier l’article',
}

const CLASS_META: Record<ImpactClassification, { label: string; shortLabel: string; pillClass: string }> = {
  casse: {
    label: 'Renvoi cassé (candidat)',
    shortLabel: 'Cassés',
    pillClass: 'pill pill-coral',
  },
  a_relire: {
    label: 'À relire',
    shortLabel: 'À relire',
    pillClass: 'pill pill-amber',
  },
  historique: {
    label: 'Renvoi historique',
    shortLabel: 'Historiques',
    pillClass: 'pill pill-neutral',
  },
  non_touche: {
    label: 'Non touché',
    shortLabel: 'Non touchés',
    pillClass: 'pill pill-emerald',
  },
  lien_sans_renvoi: {
    label: 'Lien sans renvoi reconnu',
    shortLabel: 'Liens sans renvoi',
    pillClass: 'pill pill-sky',
  },
}

function codeTagClass(code: string): string {
  const up = code.toUpperCase()
  if (up === 'CGI') return 'code-tag code-tag-cgi'
  if (up === 'CSS') return 'code-tag code-tag-css'
  if (up === 'CCH') return 'code-tag code-tag-cch'
  return 'code-tag code-tag-neutral'
}

const pageTitle = $derived.by(() => {
  if (!okResult) return 'Simuler l’impact d’un amendement · BugDeLoi'
  const op =
    okResult.query.action === 'abroger'
      ? 'Abroger'
      : okResult.query.action === 'modifier'
        ? 'Modifier'
        : `Supprimer ${okResult.normalizedSubdivision ?? okResult.query.subdivision} de`
  return `${op} l’article ${okResult.target.num} du ${okResult.target.code} · BugDeLoi`
})

async function copyShareUrl() {
  if (typeof window === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(window.location.href)
    copied = true
    setTimeout(() => {
      copied = false
    }, 2000)
  } catch {
    copied = false
  }
}
</script>

<svelte:head>
  <title>{pageTitle}</title>
  <meta
    name="description"
    content="Simulez l’impact structurel d’un amendement (abrogation, suppression d’une subdivision ou modification) sur les articles en vigueur qui citent le texte modifié."
  />
</svelte:head>

<header class="band-wash">
  <div class="container-wide space-y-8 py-10 sm:py-14">
    <div class="space-y-4">
      <h1 class="text-4xl tracking-tight text-ink sm:text-5xl">Simuler l’impact d’un amendement</h1>
      <p class="impact-lead">
        Choisissez un article codifié et une opération : la page recense les articles en vigueur qui le citent et signale
        les renvois susceptibles de casser, à relire avant le vote.
      </p>
    </div>

    <form method="GET" action="/impact" class="impact-form card" aria-label="Paramètres de simulation d’un amendement">
      <div class="form-grid">
        <div class="field">
          <label for="impact-code">Code</label>
          <select id="impact-code" name="code" bind:value={selectedCode} required>
            {#each data.codes as c (c.id)}
              <option value={c.shortTitle}>{c.shortTitle} — {c.title}</option>
            {/each}
          </select>
        </div>

        <div class="field">
          <label for="impact-article">Numéro d’article</label>
          <input
            id="impact-article"
            name="article"
            type="text"
            bind:value={articleInput}
            placeholder="197, L. 521-1, 4 B…"
            autocomplete="off"
            required
          />
        </div>

        <div class="field">
          <label for="impact-action">Opération</label>
          <select id="impact-action" name="action" bind:value={selectedAction}>
            <option value="abroger">{ACTION_LABELS.abroger}</option>
            <option value="supprimer-subdivision">{ACTION_LABELS['supprimer-subdivision']}</option>
            <option value="modifier">{ACTION_LABELS.modifier}</option>
          </select>
        </div>

        {#if selectedAction === 'supprimer-subdivision'}
          <div class="field">
            <label for="impact-subdivision">Subdivision à supprimer</label>
            <input
              id="impact-subdivision"
              name="subdivision"
              type="text"
              bind:value={subdivisionInput}
              placeholder="I, 5, 2°, alinéa 1…"
              autocomplete="off"
              required
            />
          </div>
        {/if}

        <div class="field">
          <label for="impact-depth">Profondeur</label>
          <select id="impact-depth" name="depth" bind:value={selectedDepth}>
            <option value="1">1 saut (renvois directs)</option>
            <option value="2">2 sauts (citants indirects inclus)</option>
          </select>
        </div>
      </div>

      <div class="form-actions">
        <button type="submit" class="btn btn-primary">
          <Search class="size-4" aria-hidden="true" />
          Simuler l’impact
        </button>
        {#if okResult}
          <button type="button" class="btn btn-secondary" onclick={copyShareUrl}>
            {#if copied}
              <Check class="size-4" aria-hidden="true" />
              Lien copié
            {:else}
              <Copy class="size-4" aria-hidden="true" />
              Copier le lien
            {/if}
          </button>
        {/if}
      </div>
    </form>

    {#if data.examples.length > 0}
      <section class="space-y-3" aria-labelledby="examples-title">
        <h2 id="examples-title" class="text-small font-semibold text-muted">Exemples en un clic</h2>
        <ul class="examples-list">
          {#each data.examples as ex (ex.href)}
            <li>
              <a class="example-link" href={ex.href}>
                <span class="example-label">{ex.label}</span>
                <span class="example-desc">{ex.description}</span>
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  </div>
</header>

{#if result && result.status === 'not_found'}
  <section class="border-t border-line bg-surface" aria-live="polite">
    <div class="container-wide py-10">
      <div class="notice-box" role="status">
        <h2 class="text-title font-display font-bold text-ink">Article ou paramètre introuvable</h2>
        <p class="mt-2 text-body text-ink">{result.message}</p>
        <p class="mt-2 text-small text-muted">
          Vérifiez le code sélectionné ou essayez l’un des exemples ci-dessus.
        </p>
      </div>
    </div>
  </section>
{/if}

{#if okResult}
  <section class="border-t border-line bg-surface" aria-labelledby="synthese-title">
    <div class="container-wide space-y-8 py-12 sm:py-16">
      <div class="target-header">
        <div class="space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class={codeTagClass(okResult.target.code)}>{okResult.target.code}</span>
            <span class="pill pill-neutral">{ACTION_LABELS[okResult.query.action]}</span>
            {#if okResult.normalizedSubdivision}
              <span class="pill pill-coral">Subdivision : {okResult.normalizedSubdivision}</span>
            {/if}
          </div>
          <h2 id="synthese-title" class="text-display text-ink">
            Article {okResult.target.num} du {okResult.target.code}
          </h2>
          <p class="text-small text-muted">
            Version en vigueur ({formatPeriod(okResult.target.dateDebut, okResult.target.dateFin)})
            {#if okResult.target.asOf}
              · projection au {formatLegiDate(okResult.target.asOf)}
            {/if}
            · niveau {okResult.target.level} · calculé en {formatInt(okResult.durationMs)} ms
          </p>
          <p class="text-small">
            <a class="inline-flex items-center gap-1 font-semibold" href={`/article/${okResult.target.id}`}>
              Ouvrir la fiche complète de l’article <ExternalLink class="size-3.5" aria-hidden="true" />
            </a>
          </p>
        </div>

        {#if okResult.target.excerpt}
          <blockquote class="target-excerpt legal-text">
            {okResult.target.excerpt}
          </blockquote>
        {/if}
      </div>

      <dl class="tally" aria-label="Synthèse chiffrée de l’impact">
        <div>
          <dt>
            Articles en vigueur citant cet article
            {#if okResult.summary.byCode.length > 0}
              <span class="text-small text-muted">
                ({okResult.summary.byCode.map((b) => `${b.code} : ${formatInt(b.count)}`).join(' · ')})
              </span>
            {/if}
          </dt>
          <dd class="tabular">{formatInt(okResult.summary.total)}</dd>
        </div>
        <div>
          <dt>Renvois cassés (candidats)</dt>
          <dd class="tabular tally-coral">{formatInt(okResult.summary.casse)}</dd>
        </div>
        <div>
          <dt>Renvois à relire</dt>
          <dd class="tabular tally-amber">{formatInt(okResult.summary.a_relire)}</dd>
        </div>
        <div>
          <dt>Renvois historiques (rédaction antérieure ou transitoire)</dt>
          <dd class="tabular">{formatInt(okResult.summary.historique)}</dd>
        </div>
        {#if okResult.query.action === 'supprimer-subdivision'}
          <div>
            <dt>Articles non touchés (autre subdivision citée)</dt>
            <dd class="tabular tally-emerald">{formatInt(okResult.summary.non_touche)}</dd>
          </div>
        {/if}
        <div>
          <dt>Liens LEGI sans renvoi reconnu dans le texte</dt>
          <dd class="tabular">{formatInt(okResult.summary.lien_sans_renvoi)}</dd>
        </div>
        {#if okResult.query.depth === 2}
          <div>
            <dt>Citants indirects à 2 sauts (liens LEGI seuls)</dt>
            <dd class="tabular">{formatInt(okResult.summary.indirect)}</dd>
          </div>
        {/if}
      </dl>
    </div>
  </section>

  <section class="border-t border-line" aria-labelledby="direct-title">
    <div class="container-wide space-y-6 py-12 sm:py-16">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div class="space-y-1">
          <h2 id="direct-title" class="text-title font-display font-bold text-ink">
            Articles en vigueur qui citent l’article {okResult.target.num}
          </h2>
          <p class="text-small text-muted">
            {plural(filteredDirect.length, 'article affiché', 'articles affichés')} sur {formatInt(okResult.summary.total)}.
          </p>
        </div>

        {#if okResult.summary.total > 0}
          <div class="seg-control" role="group" aria-label="Filtrer par classement">
            <button
              type="button"
              class="seg-btn"
              aria-pressed={activeFilter === 'all'}
              onclick={() => (activeFilter = 'all')}
            >
              Tous ({formatInt(okResult.summary.total)})
            </button>
            {#each ['casse', 'a_relire', 'historique', 'non_touche', 'lien_sans_renvoi'] as cls (cls)}
              {@const key = cls as ImpactClassification}
              {@const count = okResult.summary[key]}
              {#if count > 0}
                <button
                  type="button"
                  class="seg-btn"
                  aria-pressed={activeFilter === key}
                  onclick={() => (activeFilter = key)}
                >
                  {CLASS_META[key].shortLabel} ({formatInt(count)})
                </button>
              {/if}
            {/each}
          </div>
        {/if}
      </div>

      {#if filteredDirect.length === 0}
        <p class="text-body text-muted">
          Aucun article en vigueur des codes suivis ne correspond à ce filtre pour cet article.
        </p>
      {:else}
        <ol class="impact-list">
          {#each filteredDirect as item (item.id)}
            <li class="impact-item">
              <div class="impact-item-head">
                <div class="flex flex-wrap items-center gap-2">
                  <span class={codeTagClass(item.code)}>{item.code}</span>
                  <a class="impact-article-link" href={`/article/${item.id}`}>
                    Article {item.num}
                  </a>
                  <span class="mono text-small text-subtle">{item.id}</span>
                </div>
                <span class={CLASS_META[item.classification].pillClass}>
                  {CLASS_META[item.classification].label}
                </span>
              </div>

              <div class="impact-item-meta text-small text-muted">
                {#if item.subdivisionCited}
                  <span>Subdivision citée : <strong>{item.subdivisionCited}</strong></span>
                {/if}
                {#if item.historicalPhrase}
                  <span>Contexte historique : « {item.historicalPhrase} »</span>
                {/if}
                {#if item.occurrenceCount > 1}
                  <span>{formatInt(item.occurrenceCount)} occurrences dans l’article</span>
                {/if}
                <span>Source : {item.viaLink ? 'lien LEGI' : 'texte seul'}</span>
              </div>

              {#if item.excerpt}
                <p class="impact-excerpt legal-text">
                  {item.excerpt.before}{#if item.excerpt.match}<mark>{item.excerpt.match}</mark>{/if}{item.excerpt.after}
                </p>
              {/if}
            </li>
          {/each}
        </ol>
      {/if}
    </div>
  </section>

  {#if okResult.query.depth === 2}
    <section class="border-t border-line bg-surface" aria-labelledby="indirect-title">
      <div class="container-wide space-y-6 py-12 sm:py-16">
        <div class="space-y-2">
          <h2 id="indirect-title" class="text-title font-display font-bold text-ink">
            Citants indirects à 2 sauts (liens LEGI seuls)
          </h2>
          <p class="text-small text-muted">
            Articles en vigueur qui citent au moins un article directement touché (cassé ou à relire), relevés par les
            liens LEGI <code class="mono">CITATION</code> sans relecture textuelle.
          </p>
          {#if okResult.indirectParentsCapped || okResult.indirectTruncated}
            <p class="text-small text-muted">
              Affichage borné pour préserver le temps de réponse (au plus 40 articles intermédiaires et 200 citants indirects).
            </p>
          {/if}
        </div>

        {#if okResult.indirect.length === 0}
          <p class="text-body text-muted">Aucun citant indirect en vigueur trouvé par les liens LEGI.</p>
        {:else}
          <ul class="indirect-list">
            {#each okResult.indirect as ind (ind.id)}
              <li class="indirect-item">
                <div class="flex flex-wrap items-center gap-2">
                  <span class={codeTagClass(ind.code)}>{ind.code}</span>
                  <a class="font-semibold" href={`/article/${ind.id}`}>Article {ind.num}</a>
                </div>
                <div class="text-small text-muted">
                  via
                  {#each ind.via as v, i (v.id)}
                    {#if i > 0}, {/if}<a href={`/article/${v.id}`}>{v.code} {v.num}</a>
                  {/each}
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </section>
  {/if}
{/if}

<section class="border-t border-line bg-surface-2" aria-labelledby="limits-title">
  <div class="container-wide space-y-4 py-12 sm:py-14">
    <h2 id="limits-title" class="text-title font-display font-bold text-ink">Limites méthodologiques</h2>
    <ul class="limits-list text-body text-muted">
      <li>
        <strong>Candidats mécaniques, pas qualification juridique.</strong> Chaque classement résulte d’une lecture
        automatique des liens LEGI et des mentions d’articles. Une relecture humaine reste indispensable pour apprécier
        la portée juridique réelle d’un amendement.
      </li>
      <li>
        <strong>Périmètre des codes suivis.</strong> Seuls les codes présents dans la base publique
        ({data.codes.map((c) => c.shortTitle).join(', ') || 'aucun code chargé'}) sont explorés, à leur date de projection LEGI.
      </li>
      <li>
        <strong>Renvois implicites et effets de fond.</strong> Les renvois sans numéro (« au présent chapitre »,
        « à l’article précédent ») et les effets indirects de calcul ne sont pas tous détectés. Le second saut repose
        uniquement sur les liens LEGI.
      </li>
    </ul>
    <p class="text-small">
      <a class="inline-flex items-center gap-1 font-semibold" href="/methode">
        Consulter la méthode complète <ArrowRight class="size-3.5" aria-hidden="true" />
      </a>
    </p>
  </div>
</section>

<style>
  .impact-lead {
    max-width: 54ch;
    font-size: var(--fs-body);
    line-height: 1.65;
    color: var(--ink-muted);
  }

  .impact-form {
    padding: 1.5rem;
    display: grid;
    gap: 1.25rem;
  }

  .form-grid {
    display: grid;
    gap: 1rem;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
  }

  .field {
    display: grid;
    gap: 0.4rem;
    align-content: start;
  }

  .field label {
    font-size: var(--fs-small);
    font-weight: 600;
    color: var(--ink);
  }

  .field input,
  .field select {
    width: 100%;
    padding: 0.62rem 0.85rem;
    border-radius: var(--radius-sm);
    border: 1.5px solid var(--line-strong);
    background: var(--surface);
    color: var(--ink);
    font-size: var(--fs-small);
    line-height: 1.4;
  }

  .field input:focus-visible,
  .field select:focus-visible {
    border-color: var(--brand);
  }

  .form-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
  }

  .examples-list {
    display: grid;
    gap: 0.75rem;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
  }

  .example-link {
    display: grid;
    gap: 0.25rem;
    padding: 0.85rem 1rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    text-decoration: none;
    transition:
      border-color 140ms ease,
      background-color 140ms ease;
  }

  .example-link:hover,
  .example-link:focus-visible {
    border-color: var(--brand-line);
    background: var(--brand-soft);
    text-decoration: none;
  }

  .example-label {
    font-weight: 600;
    font-size: var(--fs-small);
    color: var(--brand-strong);
  }

  .example-desc {
    font-size: 0.8125rem;
    line-height: 1.45;
    color: var(--ink-muted);
  }

  .notice-box {
    max-width: 48rem;
    padding: 1.25rem 1.5rem;
    border-radius: var(--radius);
    border: 1px solid var(--amber-line);
    background: var(--amber-soft);
  }

  .target-header {
    display: grid;
    gap: 1.5rem;
    align-items: start;
  }

  @media (min-width: 64rem) {
    .target-header {
      grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
      gap: 3rem;
    }
  }

  .target-excerpt {
    margin: 0;
    padding: 1rem 1.25rem;
    border-radius: var(--radius);
    background: var(--bg);
    border: 1px solid var(--line);
    font-size: 0.98rem;
    line-height: 1.65;
    color: var(--ink);
  }

  .tally {
    display: grid;
    max-width: 50rem;
    border-top: 1px solid var(--line-strong);
  }

  .tally > div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 1.5rem;
    padding: 0.8rem 0;
    border-bottom: 1px solid var(--line);
  }

  .tally dt {
    color: var(--ink);
  }

  .tally dd {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.5rem;
    font-weight: 800;
    color: var(--ink);
  }

  .tally-coral {
    color: var(--coral);
  }

  .tally-amber {
    color: var(--amber);
  }

  .tally-emerald {
    color: var(--brand-strong);
  }

  .impact-list {
    display: grid;
    border-top: 1px solid var(--line-strong);
  }

  .impact-item {
    display: grid;
    gap: 0.55rem;
    padding: 1.1rem 0;
    border-bottom: 1px solid var(--line);
  }

  .impact-item-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .impact-article-link {
    font-family: var(--font-display);
    font-size: 1.1rem;
    font-weight: 700;
    color: var(--brand-strong);
  }

  .impact-item-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1.1rem;
  }

  .impact-excerpt {
    max-width: 62ch;
    font-size: 0.98rem;
    line-height: 1.65;
    color: var(--ink);
  }

  .indirect-list {
    display: grid;
    border-top: 1px solid var(--line-strong);
  }

  .indirect-item {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem 1.5rem;
    padding: 0.65rem 0;
    border-bottom: 1px solid var(--line);
  }

  .limits-list {
    display: grid;
    gap: 0.65rem;
    list-style: disc;
    padding-left: 1.25rem;
    max-width: 54ch;
  }
</style>
