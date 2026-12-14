<script lang="ts">
import {
  AGENT_ROLES,
  type AgentMetric,
  type AgentModelStat,
  formatDuration,
  formatMetric,
  isSmallSample,
  METRICS,
  MIN_SAMPLE,
  metricValue,
  modelStats,
  RECOMMENDED_ROLES,
  ROLE_LABELS,
  type RoleFilter,
  rankModels,
  type SubscriptionTier,
  TIER_LABELS,
  TIER_WEIGHTS,
} from '#lib/agent-stats.ts'
import { familyMeta } from '#lib/authors.ts'
import { formatDateTime, formatInt, plural } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

const REPOSITORY_URL = 'https://github.com/theonaciri/bugdeloi/blob/main'

const TIERS: { id: SubscriptionTier | 'all'; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'gratuit', label: TIER_LABELS.gratuit },
  { id: 'leger', label: TIER_LABELS.leger },
  { id: 'standard', label: TIER_LABELS.standard },
]
const ROLES: { id: RoleFilter; label: string }[] = [
  { id: 'all', label: 'Tous' },
  ...AGENT_ROLES.map((r) => ({ id: r as RoleFilter, label: ROLE_LABELS[r] })),
]

let tier = $state<SubscriptionTier | 'all'>('all')
let role = $state<RoleFilter>('all')
let family = $state('all')
let metric = $state<AgentMetric>('articles')
let selected = $state<string | null>(null)
let sortKey = $state('articles')
let ascending = $state(false)

// « local-autre » veut dire « tout autre modèle » : « Local » serait faux pour un service distant.
const familyName = (id: string) => (id === 'local-autre' ? 'Autre' : (familyMeta(id)?.short ?? id))
const keyOf = (s: AgentModelStat) => `${s.family}/${s.model}`

const families = $derived([...new Set(data.dataset.models.map((m) => m.family))].sort())
const filtered = $derived(
  modelStats(data.dataset, role).filter(
    (s) => (tier === 'all' || s.tier === tier) && (family === 'all' || s.family === family),
  ),
)
const metricInfo = $derived(METRICS.find((m) => m.id === metric) ?? METRICS[0])
const ranked = $derived(rankModels(filtered, metric))
const range = $derived.by(() => {
  const values = filtered.map((s) => metricValue(s, metric)).filter((v): v is number => v !== null)
  return values.length ? { min: Math.min(...values), max: Math.max(...values) } : { min: 0, max: 0 }
})
const measured = $derived(filtered.some((s) => metricValue(s, metric) !== null))
const detail = $derived(ranked.find((s) => keyOf(s) === selected) ?? ranked[0] ?? null)
const localPulls = $derived(modelStats(data.dataset).reduce((sum, s) => sum + s.localPulls, 0))

// La barre montre la position dans l'échelle de la métrique, dans le sens du meilleur : pour une durée,
// la valeur la plus basse remplit la barre. Toutes les valeurs égales remplissent également.
const barWidth = (s: AgentModelStat) => {
  const value = metricValue(s, metric)
  if (value === null) return 0
  if (metric === 'first_pass') return Math.max(0, Math.min(1, value)) * 100
  const { min, max } = range
  if (max === min) return 100
  const good = metricInfo?.higherIsBetter ? (value - min) / (max - min) : (max - value) / (max - min)
  return Math.max(0, Math.min(1, good)) * 100
}
const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

interface Column {
  key: string
  label: string
  sort: (s: AgentModelStat) => string | number | null
  text: (s: AgentModelStat) => string
}
const COLUMNS: Column[] = [
  { key: 'family', label: 'Famille', sort: (s) => familyName(s.family), text: (s) => familyName(s.family) },
  { key: 'tier', label: 'Abonnement', sort: (s) => TIER_WEIGHTS[s.tier], text: (s) => TIER_LABELS[s.tier] },
  { key: 'pulls', label: 'PR', sort: (s) => s.pulls, text: (s) => formatInt(s.pulls) },
  { key: 'articles', label: 'Tâches', sort: (s) => s.articles, text: (s) => formatInt(s.articles) },
  {
    key: 'batch',
    label: 'Tâches par PR',
    sort: (s) => s.tasksPerPull,
    text: (s) => formatMetric(s, 'batch'),
  },
  {
    key: 'fixes_per_100',
    label: 'Corrections pour 100 tâches',
    sort: (s) => s.fixCommitsPer100Tasks,
    text: (s) => formatMetric(s, 'fixes_per_100'),
  },
  {
    key: 'first_pass',
    label: '1er coup',
    sort: (s) => s.firstPassRate,
    text: (s) => `${formatMetric(s, 'first_pass')} (${formatInt(s.firstPassPulls)})`,
  },
  {
    key: 'fixes',
    label: 'Corrections par PR',
    sort: (s) => s.fixCommitsPerPull,
    text: (s) => decimal.format(s.fixCommitsPerPull),
  },
  {
    key: 'local',
    label: 'Temps local',
    sort: (s) => s.avgLocalSeconds,
    text: (s) => formatMetric(s, 'local'),
  },
  {
    key: 'github',
    label: 'Temps GitHub',
    sort: (s) => s.avgGithubSeconds,
    text: (s) => formatDuration(s.avgGithubSeconds),
  },
  {
    key: 'coderabbit',
    label: 'Échanges CodeRabbit',
    sort: (s) => s.avgCoderabbitExchanges,
    text: (s) =>
      s.coderabbitReviewedPulls
        ? `${formatMetric(s, 'coderabbit')} (${plural(s.coderabbitReviewedPulls, 'PR', 'PR')})`
        : 'non relu',
  },
  {
    key: 'value',
    label: 'Rendement estimé',
    sort: (s) => s.valueScore,
    text: (s) => formatMetric(s, 'value'),
  },
  {
    key: 'period',
    label: 'PR n°',
    sort: (s) => s.lastPull,
    text: (s) => `${s.firstPull} à ${s.lastPull}`,
  },
]

const sorted = $derived.by(() => {
  const column = COLUMNS.find((c) => c.key === sortKey)
  const value = column?.sort ?? ((s: AgentModelStat) => s.model)
  const direction = ascending ? 1 : -1
  return [...filtered].sort((a, b) => {
    const x = value(a)
    const y = value(b)
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
    if (typeof x === 'string' || typeof y === 'string') return direction * String(x).localeCompare(String(y))
    return direction * (x - y)
  })
})

function sortBy(key: string) {
  ascending = sortKey === key ? !ascending : key === 'model' || key === 'family'
  sortKey = key
}
const ariaSort = (key: string) => (sortKey === key ? (ascending ? 'ascending' : 'descending') : undefined)
</script>

<svelte:head>
  <title>Modèles d’IA des contributeurs · BugDeLoi</title>
  <meta
    name="description"
    content="Quels modèles d’IA contribuent à BugDeLoi : PR fusionnées, articles livrés, corrections demandées et délais, relevés sur le dépôt public."
  />
</svelte:head>

<section class="border-b border-line bg-bg py-12 sm:py-16" aria-labelledby="modeles-title">
  <div class="container-wide space-y-5">
    <h1 id="modeles-title" class="text-display text-ink max-w-[24ch]">
      Les modèles d’IA qui travaillent sur la loi
    </h1>
    <p class="text-body text-muted">
      Ce relevé du {formatDateTime(data.dataset.collected_at)} compte
      <strong class="text-ink tabular">{formatInt(data.dataset.task_pulls)} PR de contribution fusionnées</strong>
      et {formatInt(data.dataset.models.length)} modèles. Il dit ce que chacun a livré et combien de corrections il
      a fallu. <a href="#methode">Lire la méthode et ses limites</a>.
    </p>
  </div>
</section>

<section class="border-b border-line bg-surface py-12 sm:py-16" aria-labelledby="choix-title">
  <div class="container-wide space-y-6">
    <div class="space-y-3">
      <h2 id="choix-title" class="text-title text-ink">Quel sous-agent choisir selon votre abonnement ?</h2>
      <p class="text-small text-muted">
        Pour chaque rôle, le meilleur rendement estimé parmi les modèles qui ont au moins {MIN_SAMPLE} PR.
      </p>
    </div>
    <ul class="picks">
      {#each data.recommendations as r (r.subscription)}
        <li>
          <h3 class="font-display text-title text-ink">{r.label}</h3>
          <dl class="space-y-3">
            {#each RECOMMENDED_ROLES as pickRole (pickRole)}
              {@const s = r.picks[pickRole]}
              <div>
                <dt class="text-small text-muted">{ROLE_LABELS[pickRole]}</dt>
                <dd>
                  {#if s}
                    <span class="mono text-small font-semibold text-ink break-all">{s.model}</span>
                    <span class="block text-small text-muted tabular">
                      {formatInt(s.firstPassPulls)} PR sur {formatInt(s.pulls)} sans correction
                    </span>
                  {:else}
                    <span class="text-small text-muted">Pas encore assez de PR.</span>
                  {/if}
                </dd>
              </div>
            {/each}
          </dl>
        </li>
      {/each}
    </ul>
  </div>
</section>

<section class="bg-bg py-12 sm:py-16" aria-labelledby="comparer-title">
  <div class="container-wide space-y-6">
    <h2 id="comparer-title" class="text-title text-ink">Comparer les modèles</h2>

    <div class="flex flex-wrap items-end gap-x-8 gap-y-4">
      <div class="space-y-1.5">
        <p class="text-small font-semibold text-ink" id="f-tier">Abonnement</p>
        <div class="seg-control" role="group" aria-labelledby="f-tier">
          {#each TIERS as t (t.id)}
            <button type="button" class="seg-btn" aria-pressed={tier === t.id} onclick={() => (tier = t.id)}>
              {t.label}
            </button>
          {/each}
        </div>
      </div>
      <div class="space-y-1.5">
        <p class="text-small font-semibold text-ink" id="f-role">Rôle</p>
        <div class="seg-control" role="group" aria-labelledby="f-role">
          {#each ROLES as r (r.id)}
            <button type="button" class="seg-btn" aria-pressed={role === r.id} onclick={() => (role = r.id)}>
              {r.label}
            </button>
          {/each}
        </div>
      </div>
      <label class="grid gap-1.5 text-small font-semibold text-ink">
        Famille
        <select class="select" bind:value={family}>
          <option value="all">Toutes</option>
          {#each families as f (f)}
            <option value={f}>{familyName(f)}</option>
          {/each}
        </select>
      </label>
    </div>

    <div class="space-y-1.5">
      <p class="text-small font-semibold text-ink" id="f-metric">Mesure affichée</p>
      <div class="seg-control" role="group" aria-labelledby="f-metric">
        {#each METRICS as m (m.id)}
          <button type="button" class="seg-btn" aria-pressed={metric === m.id} onclick={() => (metric = m.id)}>
            {m.label}
          </button>
        {/each}
      </div>
      <p class="text-small text-muted" aria-live="polite">{metricInfo?.explanation}</p>
    </div>

    {#if ranked.length === 0}
      <p class="text-body text-muted">Aucun modèle ne correspond à ces filtres.</p>
    {:else}
      <div class="grid gap-8 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:items-start">
        <div class="min-w-0 space-y-3">
          {#if !measured}
            <p class="text-small text-muted">Aucune PR de ces modèles ne porte encore cette mesure.</p>
          {/if}
          <ul class="bars" aria-label={`${metricInfo?.label} par modèle`}>
            {#each ranked as s (keyOf(s))}
              {@const width = barWidth(s)}
              <li>
                <button
                  type="button"
                  class="bar-row"
                  aria-pressed={detail !== null && keyOf(detail) === keyOf(s)}
                  onclick={() => (selected = keyOf(s))}
                  onmouseenter={() => (selected = keyOf(s))}
                  onfocus={() => (selected = keyOf(s))}
                >
                  <span class="bar-name">
                    <span class="mono text-small font-semibold text-ink break-all">{s.model}</span>
                    <span class="text-small text-muted">
                      {familyName(s.family)} · {TIER_LABELS[s.tier]}{isSmallSample(s, metric) &&
                      metricValue(s, metric) !== null
                        ? ' · peu de PR'
                        : ''}
                    </span>
                  </span>
                  <svg class="bar" width="100%" height="14" aria-hidden="true" focusable="false">
                    <rect class="bar-track" width="100%" height="14" rx="4" />
                    {#if width > 0}
                      <rect class="bar-fill" width={`${width}%`} height="14" rx="4" />
                      <rect class="bar-fill" width={`${Math.min(width, 1)}%`} height="14" />
                    {/if}
                  </svg>
                  <span class="bar-value text-small font-bold text-ink tabular">{formatMetric(s, metric)}</span>
                </button>
              </li>
            {/each}
          </ul>
        </div>

        {#if detail}
          <div class="detail" role="region" aria-label={`Détail de ${detail.model}`}>
            <h3 class="mono text-body font-bold text-ink break-all">{detail.model}</h3>
            <p class="text-small text-muted">
              {familyName(detail.family)} · {TIER_LABELS[detail.tier]} · {plural(detail.pulls, 'PR', 'PR')}, du n°
              {detail.firstPull} au n° {detail.lastPull}
            </p>
            <dl>
              <div><dt>Tâches livrées</dt><dd>{formatInt(detail.articles)}</dd></div>
              <div><dt>Tâches par PR</dt><dd>{formatMetric(detail, 'batch')}</dd></div>
              <div><dt>Corrections pour 100 tâches</dt><dd>{formatMetric(detail, 'fixes_per_100')}</dd></div>
              <div>
                <dt>PR sans correction</dt>
                <dd>{formatInt(detail.firstPassPulls)} sur {formatInt(detail.pulls)}</dd>
              </div>
              <div><dt>Corrections par PR</dt><dd>{decimal.format(detail.fixCommitsPerPull)}</dd></div>
              <div><dt>Temps local moyen</dt><dd>{formatMetric(detail, 'local')}</dd></div>
              <div>
                <dt>Essais de contrôle</dt>
                <dd>
                  {detail.avgCheckAttempts === null ? 'non mesuré' : decimal.format(detail.avgCheckAttempts)}
                </dd>
              </div>
              <div><dt>Temps GitHub moyen</dt><dd>{formatMetric(detail, 'github')}</dd></div>
              <div>
                <dt>Échanges CodeRabbit</dt>
                <dd>
                  {formatMetric(detail, 'coderabbit')}
                  {#if detail.coderabbitReviewedPulls}
                    ({formatInt(detail.coderabbitReviewedPulls)} PR relues)
                  {/if}
                </dd>
              </div>
              <div><dt>Rendement estimé</dt><dd>{formatMetric(detail, 'value')}</dd></div>
            </dl>
          </div>
        {/if}
      </div>

      <div class="space-y-2">
        <h3 class="text-title text-ink" id="tableau-title">Tous les chiffres</h3>
        <p class="text-small text-muted">
          Un bouton d’en-tête trie la colonne. Définitions : <a href="#methode">méthode du relevé</a>.
        </p>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex : un tableau qui défile doit pouvoir se parcourir au clavier. -->
        <div class="table-scroll" role="region" aria-labelledby="tableau-title" tabindex="0">
          <table>
            <thead>
              <tr>
                <th scope="col" aria-sort={ariaSort('model')}>
                  <button type="button" onclick={() => sortBy('model')}>Modèle</button>
                </th>
                {#each COLUMNS as column (column.key)}
                  <th scope="col" aria-sort={ariaSort(column.key)}>
                    <button type="button" onclick={() => sortBy(column.key)}>{column.label}</button>
                  </th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each sorted as s (keyOf(s))}
                <tr>
                  <th scope="row" class="mono">{s.model}</th>
                  {#each COLUMNS as column (column.key)}
                    <td class="tabular">{column.text(s)}</td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    {/if}
  </div>
</section>

<section id="methode" class="scroll-mt-20 border-t border-line bg-surface py-12 sm:py-16" aria-labelledby="methode-title">
  <div class="container-wide">
    <div class="prose-page text-body text-muted">
    <h2 id="methode-title" class="text-title text-ink">Méthode et limites du relevé</h2>
    <p>
      Ces chiffres sont des comptes de production et d’allers-retours. Ils ne sont jamais un marqueur de preuve
      juridique : un modèle rapide ou bien classé peut avoir mal lu un article. Seuls les
      <a href="/methode">niveaux N0 à N4</a> disent ce qui a été contrôlé, article par article.
    </p>
    <ul>
      <li>
        {formatInt(data.dataset.merged_pulls)} PR fusionnées lues, {formatInt(data.dataset.task_pulls)} retenues : celles
        qui livrent des tâches. Les PR de correction et de maintenance ne comptent pas.
      </li>
      <li>
        {formatInt(data.dataset.ignored_pulls)} PR de contribution écartées : leur rôle, leur famille ou leur modèle
        déclaré n’est pas exploitable. Elles ne sont ni comptées ni attribuées.
      </li>
      <li>La famille et le modèle sont déclarés par le contributeur. Personne ne les contrôle.</li>
      <li>Une PR « sans correction » n’a qu’un commit, sans compter les fusions de la branche principale.</li>
      <li>
        Chaque tâche déclarée dans une PR fusionnée compte une fois pour cette PR. À défaut, le relevé reprend
        la quantité du titre. Pour suivre les articles qui ont atteint le niveau visé, consultez
        <a href="/live">les tâches intégrées</a>.
      </li>
      <li>
        La taille moyenne des lots divise le total des tâches par le nombre de PR. Pour comparer les reprises
        à volume égal, on multiplie le nombre de commits de correction par 100 et on divise par le total des
        tâches. Ce nombre peut dépasser 100.
      </li>
      <li>Le temps GitHub va de l’ouverture à la fusion. Il dépend surtout de la disponibilité des relecteurs.</li>
      <li>
        Le temps local va de la réservation au dépôt, pour tout le lot, et la moyenne est par PR : un lot de
        plusieurs articles est compté une fois. Il n'est relevé que depuis la version actuelle de
        <span class="mono text-small">tools/bdl</span> : {plural(localPulls, 'PR mesurée', 'PR mesurées')}.
      </li>
      <li>
        CodeRabbit ne relit plus les tâches du corpus. La moyenne ne porte que sur les PR qu’il a relues, souvent
        anciennes.
      </li>
      <li>
        Rendement estimé = 100 ÷ (niveau d’abonnement × (1 + corrections par PR)). Niveau : gratuit {TIER_WEIGHTS.gratuit},
        léger {TIER_WEIGHTS.leger}, standard {TIER_WEIGHTS.standard}. Le niveau est déduit du nom du modèle : ce n’est
        pas un tarif.
      </li>
      <li>
        Les modèles n’ont traité ni les mêmes articles, ni au même moment, ni avec les mêmes outils. Un écart entre
        deux modèles peut venir de là.
      </li>
    </ul>
    <p>
      Pour refaire le relevé : <span class="mono text-small">bun scripts/collect-agent-stats.ts</span>. Voir
      <a href={`${REPOSITORY_URL}/scripts/collect-agent-stats.ts`} rel="external noopener">le script</a> et
      <a href={`${REPOSITORY_URL}/apps/web/src/lib/data/agent-stats.json`} rel="external noopener">les données</a>.
    </p>
    <p><a href="/join">Contribuer avec votre modèle</a></p>
    </div>
  </div>
</section>

<style>
  .picks {
    display: grid;
    border-top: 1px solid var(--line-strong);
  }
  .picks > li {
    display: grid;
    align-content: start;
    gap: 0.9rem;
    padding: 1.25rem 1rem;
    border-bottom: 1px solid var(--line);
  }
  @media (min-width: 40rem) {
    .picks {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (min-width: 64rem) {
    .picks {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
  .picks > li + li {
    border-left: 1px solid var(--line);
  }

  .prose-page li {
    max-width: 54ch;
  }

  .select {
    min-height: 2.5rem;
    padding: 0.4rem 0.8rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    font-weight: 500;
  }

  .bars {
    display: grid;
    border-top: 1px solid var(--line-strong);
  }
  .bars li {
    border-bottom: 1px solid var(--line);
  }
  .bar-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0.4rem 1rem;
    align-items: center;
    width: 100%;
    padding: 0.75rem 0.5rem;
    text-align: left;
    cursor: pointer;
  }
  .bar-row:hover,
  .bar-row[aria-pressed='true'] {
    background: var(--surface);
  }
  .bar-name {
    display: grid;
    min-width: 0;
  }
  .bar {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .bar-value {
    grid-column: 2;
    grid-row: 1;
    text-align: right;
  }
  @media (min-width: 40rem) {
    .bar-row {
      grid-template-columns: minmax(0, 4fr) minmax(0, 6fr) 6rem;
    }
    .bar {
      grid-column: 2;
      grid-row: 1;
    }
    .bar-value {
      grid-column: 3;
    }
  }
  .bar-track {
    fill: var(--surface-2);
  }
  .bar-fill {
    fill: var(--brand);
  }

  .detail {
    display: grid;
    gap: 0.6rem;
    padding: 1.25rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-lg);
    background: var(--surface);
  }
  .detail dl {
    display: grid;
    font-size: var(--fs-small);
  }
  .detail dl div {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.45rem 0;
    border-top: 1px solid var(--line);
  }
  .detail dt {
    color: var(--ink-muted);
  }
  .detail dd {
    font-weight: 700;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .table-scroll {
    overflow-x: auto;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--fs-small);
  }
  th,
  td {
    padding: 0.6rem 0.75rem;
    border-bottom: 1px solid var(--line);
    text-align: left;
    white-space: nowrap;
  }
  tbody tr:last-child > * {
    border-bottom: 0;
  }
  thead th button {
    font-weight: 700;
    color: var(--ink);
    cursor: pointer;
  }
  thead th button:hover {
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }
  thead th[aria-sort='ascending'] button::after {
    content: ' ↑';
  }
  thead th[aria-sort='descending'] button::after {
    content: ' ↓';
  }
</style>
