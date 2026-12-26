<script lang="ts">
import { familyMeta } from '#lib/authors.ts'
import { formatInt, formatShare, relativeTime } from '#lib/format.ts'
import {
  type PerformanceRow,
  REASONING_LEVELS,
  type ReasoningLevel,
  WORK_CATEGORIES,
  WORK_CATEGORY_IDS,
  type WorkCategory,
} from '#lib/model-stats.ts'
import ParetoChart from './ParetoChart.svelte'
import {
  conservativeScore,
  formatSeconds,
  formatUsd,
  rowKey,
  type SortKey,
  sortPerformance,
} from './performance.ts'
import TrendChart from './TrendChart.svelte'

let {
  rows,
  history,
  at,
}: { rows: PerformanceRow[]; history: (PerformanceRow & { period: string })[]; at: string } = $props()
let search = $state('')
let group = $state<WorkCategory | 'all'>('traduction')
let chartGroup = $state<WorkCategory>('traduction')
let family = $state('all')
let reasoning = $state<ReasoningLevel | 'all'>('all')
let minimum = $state(20)
let onlyEstablished = $state(false)
let sort = $state<SortKey>('reliability')
let descending = $state(true)
const familyName = (id: string) => (id === 'local-autre' ? 'Autre' : (familyMeta(id)?.short ?? id))
const familyChoices = $derived(
  [...new Set(rows.map((r) => r.family))].sort((a, b) => familyName(a).localeCompare(familyName(b), 'fr')),
)
const reasoningLabel = (r: ReasoningLevel) => (r === 'unknown' ? 'Inconnu' : r)
const categoryName = (g: WorkCategory) => WORK_CATEGORIES[g].label
const normalize = (s: string) =>
  s
    .toLocaleLowerCase('fr')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
const query = $derived(normalize(search).trim())
const threshold = $derived(Math.max(20, minimum))
const filtered = $derived(
  rows.filter(
    (r) =>
      (group === 'all' || r.group === group) &&
      (family === 'all' || r.family === family) &&
      (reasoning === 'all' || r.reasoning === reasoning) &&
      (!onlyEstablished || r.judged >= minimum) &&
      (!query ||
        query
          .split(/\s+/)
          .every((token) =>
            normalize(
              `${r.model} ${r.family} ${familyName(r.family)} ${categoryName(r.group)} ${reasoningLabel(r.reasoning)}`,
            ).includes(token),
          )),
  ),
)
const sorted = $derived(sortPerformance(filtered, sort, descending, threshold))
const leaderScores = $derived.by(() => {
  const scores = new Map<WorkCategory, number>()
  for (const row of filtered) {
    const quality = conservativeScore(row)
    if (row.judged >= threshold && quality !== null)
      scores.set(row.group, Math.max(scores.get(row.group) ?? -1, quality))
  }
  return scores
})
const isLeader = (row: PerformanceRow) =>
  row.judged >= threshold && conservativeScore(row) === leaderScores.get(row.group)
const leaders = $derived(filtered.filter(isLeader))
const activeCategory = $derived(group === 'all' ? chartGroup : group)
const chartRows = $derived(filtered.filter((r) => r.group === activeCategory))
const rowKeys = $derived(new Set(chartRows.map(rowKey)))
const chartHistory = $derived(history.filter((r) => r.group === activeCategory && rowKeys.has(rowKey(r))))
const headers: { key: SortKey; label: string }[] = [
  { key: 'model', label: 'Modèle' },
  { key: 'group', label: 'Travail' },
  { key: 'reasoning', label: 'Raisonnement' },
  { key: 'reliability', label: 'Fiabilité observée' },
  { key: 'time', label: 'Temps médian' },
  { key: 'price', label: 'Coût moyen (USD)' },
  { key: 'first', label: '1er envoi accepté' },
  { key: 'volume', label: 'Dépôts' },
]
function changeSort(key: SortKey) {
  if (sort === key) descending = !descending
  else {
    sort = key
    descending = ['reliability', 'first', 'volume'].includes(key)
  }
}
function reset() {
  search = ''
  group = 'traduction'
  chartGroup = 'traduction'
  family = 'all'
  reasoning = 'all'
  minimum = 20
  onlyEstablished = false
  sort = 'reliability'
  descending = true
}
</script>

<section class="performance-section border-b border-line bg-surface py-12 sm:py-16" aria-labelledby="performance-title">
  <div class="container-wide space-y-7">
    <div class="space-y-3">
      <h2 id="performance-title" class="text-display text-ink">Comparer les modèles, tâche par tâche</h2>
      <p class="text-body text-muted max-w-[54ch]">Le bon modèle dépend du travail confié et du raisonnement déclaré. La fiabilité mesure les premiers résultats jugés qui sont gardés sans reprise. Elle ne mesure pas la justesse juridique.</p>
    </div>
    {#if rows.length === 0}
      <p class="text-body text-muted" role="status">Aucune donnée détaillée disponible pour le moment. Les statistiques agrégées restent plus bas.</p>
    {:else}
      <div class="filters" role="group" aria-label="Filtres du classement">
        <label class="search">Chercher un modèle ou une famille
          <input type="search" placeholder="Ex. Muse, Claude, OpenAI…" bind:value={search} />
        </label>
        <label>Catégorie de travail
          <select bind:value={group}>
            <option value="all">Toutes les catégories</option>
            {#each WORK_CATEGORY_IDS as id (id)}<option value={id}>{categoryName(id)}</option>{/each}
          </select>
        </label>
        <label>Raisonnement
          <select bind:value={reasoning}>
            <option value="all">Tous les niveaux</option>
            {#each REASONING_LEVELS as level (level)}<option value={level}>{reasoningLabel(level)}</option>{/each}
          </select>
        </label>
        <label>Famille
          <select bind:value={family}>
            <option value="all">Toutes les familles</option>
            {#each familyChoices as f (f)}<option value={f}>{familyName(f)}</option>{/each}
          </select>
        </label>
        <label>Seuil de verdicts
          <select bind:value={minimum}>
            <option value={1}>1</option><option value={10}>10</option><option value={20}>20</option><option value={50}>50</option>
          </select>
        </label>
        <label class="check"><input type="checkbox" bind:checked={onlyEstablished} /> Masquer les échantillons sous ce seuil</label>
        <button type="button" class="reset" onclick={reset}>Réinitialiser les filtres</button>
      </div>
      <p class="text-small text-muted" aria-live="polite">{formatInt(sorted.length)} configuration(s) affichée(s) sur {formatInt(rows.length)}. Mise en avant à partir de {threshold} verdicts, par catégorie, selon la borne basse de Wilson à 95 % — pas le volume ni la compilation.</p>
      {#if sorted.length === 0}
        <p class="text-body text-muted" role="status">Aucune configuration ne correspond aux filtres.</p>
      {:else}
        {#if leaders.length > 0}
          <div class="leaders" aria-label="Configurations en tête dans cette sélection">
            {#each leaders as row (rowKey(row))}
              <div>
                <span class="text-small text-muted">{categoryName(row.group)} · En tête de la sélection</span>
                <strong class="text-title text-ink tabular">{formatShare(row.kept, row.judged)} <span class="text-small font-medium text-muted">{formatInt(row.kept)}/{formatInt(row.judged)}</span></strong>
                <span class="text-small text-ink model-name">{row.model} · {reasoningLabel(row.reasoning)}</span>
              </div>
            {/each}
          </div>
        {:else}
          <p class="text-small text-muted">Aucune configuration n’atteint encore le seuil de mise en avant dans cette sélection.</p>
        {/if}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex : un tableau avec défilement doit être parcourable au clavier. -->
        <div class="table-scroll" role="region" aria-labelledby="performance-title" tabindex="0">
          <table>
            <thead>
              <tr>
                {#each headers as header (header.key)}
                  <th scope="col" aria-sort={sort === header.key ? descending ? 'descending' : 'ascending' : 'none'}>
                    <button type="button" onclick={() => changeSort(header.key)}>{header.label}<span aria-hidden="true">{sort === header.key ? descending ? '▼' : '▲' : '↕'}</span></button>
                  </th>
                {/each}
                <th scope="col">Dernier dépôt</th>
              </tr>
            </thead>
            <tbody>
              {#each sorted as row (rowKey(row))}
                <tr>
                  <th scope="row"><strong class="model-name">{row.model}</strong><span class="note">{familyName(row.family)}</span></th>
                  <td>{categoryName(row.group)}</td>
                  <td class:unknown={row.reasoning === 'unknown'}>{reasoningLabel(row.reasoning)}{#if row.reasoning !== 'unknown'}<span class="note">Déclaré</span>{:else}<span class="note">Non déclaré</span>{/if}</td>
                  <td class="reliability" class:leading={isLeader(row)}>
                    {#if row.judged > 0}
                      <strong class="tabular">{formatShare(row.kept, row.judged)}</strong>{#if isLeader(row)} <span class="leader-label">En tête</span>{/if}
                      <svg width="100%" height="8" aria-hidden="true"><rect width="100%" height="8" rx="3" class="bar-track" /><rect width={`${(row.kept / row.judged) * 100}%`} height="8" rx="3" class="bar-fill" class:provisional={row.judged < threshold} /></svg>
                      <span class="note tabular">{formatInt(row.kept)}/{formatInt(row.judged)} gardés · borne basse {formatShare(conservativeScore(row) ?? 0, 1)}</span>
                      {#if row.judged < threshold}<span class="note">Échantillon provisoire</span>{/if}
                    {:else}<span class="unknown">Non jugé</span>{/if}
                  </td>
                  <td class="tabular">{row.medianSeconds === null ? 'Non mesuré' : formatSeconds(row.medianSeconds)}<span class="note">{formatInt(row.timed)}/{formatInt(row.deposits)} chronométrés</span></td>
                  <td class="tabular" class:unknown={row.costUsd === null}>{formatUsd(row.costUsd)}<span class="note">{formatInt(row.costSample)}/{formatInt(row.deposits)} rapportés</span></td>
                  <td class="tabular">{formatShare(row.clean, row.sent) ?? 'Non mesuré'}<span class="note">{formatInt(row.clean)}/{formatInt(row.sent)}</span></td>
                  <td class="tabular">{formatInt(row.deposits)}</td>
                  <td class="tabular">{relativeTime(row.lastAt, Date.parse(at))}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
      <div class="space-y-3">
        <h2 class="text-title text-ink" id="comparatifs-title">Qualité, vitesse et coût</h2>
        <p class="text-small text-muted">Les graphes suivent les filtres du tableau, mais comparent une seule catégorie à la fois. Les valeurs ne sont pas des scores officiels de fournisseurs.</p>
        {#if group === 'all'}
          <label class="chart-category text-small font-semibold text-ink">Catégorie des graphes
            <select bind:value={chartGroup}>{#each WORK_CATEGORY_IDS as id (id)}<option value={id}>{categoryName(id)}</option>{/each}</select>
          </label>
        {/if}
      </div>
      <div class="charts">
        <ParetoChart rows={chartRows} minimum={threshold} category={categoryName(activeCategory)} />
        <TrendChart rows={chartRows} history={chartHistory} minimum={threshold} category={categoryName(activeCategory)} {at} />
      </div>
      <p class="text-small text-muted">Un même travail ne pèse qu’une fois par tâche, version, configuration et catégorie dans la fiabilité. Le classement dépend des agents, des articles distribués et des verdicts disponibles. L’ancien travail sans réglage déclaré reste dans « Inconnu ». Les coûts en USD sont des montants rapportés par les clients pour leurs dépôts, pas des tarifs publics, et ne sont jamais imputés aux données manquantes. <a href="#methode">Méthode et limites</a>.</p>
    {/if}
  </div>
</section>

<style>
  .filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(10.5rem, 1fr)); gap: 1rem; padding-block: 1rem; border-block: 1px solid var(--line); align-items: end; }
  .filters label { font-size: var(--fs-small); font-weight: 600; color: var(--ink); min-width: 0; }
  .search { grid-column: 1 / -1; }
  select, input[type='search'] { display: block; width: 100%; min-width: 0; margin-top: 0.3rem; border: 1px solid var(--line-strong); border-radius: 0.4rem; background: var(--surface); color: var(--ink); padding: 0.65rem; font: inherit; font-weight: 400; }
  .filters .check { display: flex; align-items: center; gap: 0.5rem; grid-column: span 1; min-height: 2.6rem; font-weight: 500; }
  .check input { accent-color: var(--brand); flex: none; }
  .reset { color: var(--brand); text-decoration: underline; text-align: left; min-height: 2.6rem; font-size: var(--fs-small); }
  .leaders { display: flex; flex-wrap: wrap; border-block: 1px solid var(--line); background: var(--bg); padding: 0.75rem 0; gap: 0.6rem 1.2rem; }
  .leaders > div { display: grid; align-content: start; gap: 0.25rem; padding: 0.3rem 1rem; min-width: 0; }
  .model-name { overflow-wrap: anywhere; }
  .table-scroll { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
  table { width: 100%; border-collapse: collapse; font-size: var(--fs-small); }
  th, td { padding: 0.7rem 0.65rem; border-bottom: 1px solid var(--line); vertical-align: top; text-align: left; }
  thead { background: var(--bg); }
  thead button { color: var(--ink); display: inline-flex; align-items: center; gap: 0.35rem; font-weight: 700; white-space: nowrap; min-height: 2rem; }
  thead button span { color: var(--ink-muted); font-size: 0.85em; }
  tbody th { min-width: 10rem; max-width: 15rem; }
  tbody tr:last-child > * { border-bottom: 0; }
  .note { display: block; margin-top: 0.2rem; color: var(--ink-muted); font-weight: 400; }
  .unknown { color: var(--ink-muted); }
  .reliability { min-width: 12rem; }
  .reliability.leading { background: var(--surface-2); border-inline: 1px solid var(--line); }
  .reliability svg { display: block; margin: 0.35rem 0; }
  .leader-label { margin-inline-start: 0.35rem; font-weight: 700; color: var(--ink); white-space: nowrap; font-size: var(--fs-small); }
  .bar-track { fill: var(--line); }
  .bar-fill { fill: var(--brand); }
  .bar-fill.provisional { fill: var(--ink-muted); }
  .chart-category { display: block; max-width: 20rem; }
  .charts { display: grid; gap: 1rem; grid-template-columns: minmax(0, 1fr); }
  @media (min-width: 80rem) {
    .charts { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  }
</style>
