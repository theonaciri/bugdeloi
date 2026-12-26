<script lang="ts">
import { scaleLinear } from 'd3-scale'
import { familyMeta } from '#lib/authors.ts'
import { formatInt, formatShare } from '#lib/format.ts'
import { type PerformanceRow, wilsonFloor } from '#lib/model-stats.ts'
import {
  consecutiveSegments,
  DAY_MS,
  dayIndex,
  formatSeconds,
  formatUsd,
  sortPerformance,
  variantKey,
} from './performance.ts'

let {
  rows,
  history,
  minimum,
  category,
  at,
}: {
  rows: PerformanceRow[]
  history: (PerformanceRow & { period: string })[]
  minimum: number
  category: string
  at: string
} = $props()
type Metric = 'floor' | 'rate' | 'time' | 'price'
let metric = $state<Metric>('floor')
let days = $state(30)
let chosen = $state<string[] | null>(null)
let focus = $state('')
const labels = {
  floor: 'Borne basse à 95 %',
  rate: 'Part gardée observée',
  time: 'Temps médian',
  price: 'Coût moyen rapporté',
} as const
const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', timeZone: 'UTC' })
const label = (r: PerformanceRow) =>
  `${r.model} · ${familyMeta(r.family)?.short ?? r.family} · ${r.reasoning === 'unknown' ? 'raisonnement inconnu' : r.reasoning}`
const latest = $derived(dayIndex(at.slice(0, 10)))
const first = $derived(Math.min(latest, ...history.map((r) => dayIndex(r.period)).filter(Number.isFinite)))
const from = $derived(Math.max(latest - days + 1, first))
const variants = $derived(sortPerformance(rows, 'reliability', true, minimum))
const keys = $derived(new Set(variants.map(variantKey)))
const defaults = $derived(variants.slice(0, 3).map(variantKey))
const shown = $derived.by(() => {
  if (chosen === null) return defaults
  const matching = chosen.filter((key) => keys.has(key))
  return chosen.length > 0 && matching.length === 0 ? defaults : matching
})
function toggle(key: string) {
  chosen = shown.includes(key) ? shown.filter((k) => k !== key) : [...shown, key].slice(0, 5)
}
const quality = $derived(metric === 'rate' || metric === 'floor')
const value = (row: PerformanceRow): number | null => {
  if (metric === 'time') return row.medianSeconds
  if (metric === 'price') return row.costUsd
  if (row.judged <= 0) return null
  return (metric === 'rate' ? row.kept / row.judged : wilsonFloor(row.kept, row.judged)) * 100
}
const series = $derived(
  shown.flatMap((key, index) => {
    const row = variants.find((r) => variantKey(r) === key)
    if (!row) return []
    const points = history
      .filter((r) => variantKey(r) === key)
      .flatMap((r) => {
        const day = dayIndex(r.period)
        const v = value(r)
        if (!Number.isFinite(day) || day < from || day > latest || v === null || !Number.isFinite(v))
          return []
        return [{ row: r, day, v, key: JSON.stringify([key, r.period]), index }]
      })
      .sort((a, b) => a.day - b.day)
    return [{ row, key, index, points, segments: consecutiveSegments(points) }]
  }),
)
const points = $derived(series.flatMap((s) => s.points))
const selected = $derived(points.find((p) => p.key === focus) ?? points.at(-1))
const width = 720
const height = 340
const left = 74
const right = 660
const top = 16
const bottom = 280
const xScale = $derived(
  scaleLinear()
    .domain([Math.min(from, latest - 0.5), Math.max(latest, from + 0.5)])
    .range([left, right]),
)
const yScale = $derived(
  scaleLinear()
    .domain([0, quality ? 100 : Math.max(0, ...points.map((p) => p.v)) || 1])
    .nice(4)
    .range([bottom, top]),
)
const xTicks = $derived(
  [...new Set([from, ...xScale.ticks(5).filter(Number.isInteger), latest])]
    .filter(Number.isFinite)
    .sort((a, b) => a - b),
)
const formatDate = (day: number) => dateFmt.format(new Date(day * DAY_MS))
const formatValue = (v: number) =>
  quality ? formatShare(v, 100) : metric === 'time' ? formatSeconds(v) : formatUsd(v)
const formatTick = (v: number) =>
  quality
    ? formatShare(v, 100)
    : metric === 'time'
      ? `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(v)} s`
      : formatUsd(v)
const coverage = (r: PerformanceRow) =>
  metric === 'time'
    ? `${formatInt(r.timed)}/${formatInt(r.deposits)} chronométrés`
    : metric === 'price'
      ? `${formatInt(r.costSample)}/${formatInt(r.deposits)} prix rapportés`
      : `${formatInt(r.kept)}/${formatInt(r.judged)} gardés`
</script>

<figure class="chart">
  <div class="space-y-2">
    <h3 class="text-title text-ink">Évolution par modèle et raisonnement</h3>
    <p class="text-small text-muted">{category} · Comparaison des dépôts réalisés chaque jour, selon les verdicts connus aujourd’hui.</p>
    <div class="chart-controls">
      <label class="text-small font-semibold text-ink">Mesure
        <select bind:value={metric}>
          {#each (Object.entries(labels) as [Metric, string][]) as [key, name] (key)}<option value={key}>{name}</option>{/each}
        </select>
      </label>
      <label class="text-small font-semibold text-ink">Période
        <select bind:value={days}><option value={7}>7 jours</option><option value={30}>30 jours</option><option value={90}>90 jours</option></select>
      </label>
    </div>
  </div>
  <fieldset class="series-nav">
    <legend class="text-small font-semibold text-ink">Configurations à comparer (5 au plus)</legend>
    {#if variants.length === 0}<p class="text-small text-muted">Aucune dans cette sélection.</p>{/if}
    <div class="variant-controls">
      {#each variants as row (variantKey(row))}
        <label class="variant text-small" class:checked={shown.includes(variantKey(row))}>
          <input type="checkbox" checked={shown.includes(variantKey(row))} disabled={!shown.includes(variantKey(row)) && shown.length >= 5} onchange={() => toggle(variantKey(row))} />
          <span>{label(row)}</span>
        </label>
      {/each}
    </div>
    {#if variants.length > 0}
      <button type="button" class="reset text-small" onclick={() => (chosen = null)}>Choisir les trois mieux établies</button>
    {/if}
  </fieldset>
  {#if points.length === 0}
    <p class="empty text-body text-muted" role="status">Aucune observation de cette mesure dans la période et les configurations choisies. Une donnée absente n’est pas un zéro.</p>
  {:else}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex : la région de graphique défilable reste accessible au clavier. -->
    <div class="chart-scroll" role="region" aria-label="Évolution des configurations, défilement horizontal possible" tabindex="0">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby="trend-svg-title trend-svg-desc">
        <title id="trend-svg-title">{labels[metric]} par date de dépôt UTC</title>
        <desc id="trend-svg-desc">Chaque série correspond à un modèle et un niveau de raisonnement. Les périodes sans donnée ne sont pas reliées. Les valeurs sont accessibles sous le graphique.</desc>
        {#each yScale.ticks(4) as y (y)}
          <line class="grid" x1={left} x2={right} y1={yScale(y)} y2={yScale(y)} /><text class="tick" x={left - 10} y={yScale(y) + 4} text-anchor="end">{formatTick(y)}</text>
        {/each}
        {#each xTicks as x (x)}
          <line class="grid" x1={xScale(x)} x2={xScale(x)} y1={top} y2={bottom} /><text class="tick" x={xScale(x)} y={bottom + 23} text-anchor="middle">{formatDate(x)}</text>
        {/each}
        <path class="axis" d={`M${left} ${top}V${bottom}H${right}`} />
        <text class="axis-label" x="14" y={(top + bottom) / 2} text-anchor="middle" transform={`rotate(-90 14 ${(top + bottom) / 2})`}>{labels[metric]}</text>
        <text class="axis-label" x={(left + right) / 2} y={height - 8} text-anchor="middle">Jour du dépôt (UTC)</text>
        {#each series as serie (serie.key)}
          {#each serie.segments as segment (segment[0]?.key)}
            {#if segment.length > 1}<polyline class={`series-line series-${serie.index}`} points={segment.map((p) => `${xScale(p.day)},${yScale(p.v)}`).join(' ')} />{/if}
          {/each}
          {#each serie.points as p (p.key)}
            <circle class={`series-point series-${serie.index}`} class:provisional={quality && p.row.judged < minimum} cx={xScale(p.day)} cy={yScale(p.v)} r="4.5"><title>{label(p.row)}, {p.row.period} : {formatValue(p.v)} · {coverage(p.row)}</title></circle>
          {/each}
        {/each}
        {#if selected}<circle class="cursor" cx={xScale(selected.day)} cy={yScale(selected.v)} r="9" />{/if}
      </svg>
    </div>
    <ul class="chart-legend text-small text-muted" aria-label="Légende des séries">
      {#each series as serie (serie.key)}
        <li><i class={`series-key series-${serie.index}`}></i> {label(serie.row)}{serie.points.length === 0 ? ' (aucune donnée)' : ''}</li>
      {/each}
    </ul>
    {#if quality}<p class="text-small text-muted">Les points creux ont moins de {minimum} verdicts dans leur journée.</p>{/if}
    <label class="text-small font-semibold text-ink point-label">Explorer un jour et une configuration
      <select value={selected?.key ?? ''} onchange={(e) => (focus = e.currentTarget.value)}>
        {#each points as point (point.key)}<option value={point.key}>{point.row.period} · {label(point.row)}</option>{/each}
      </select>
    </label>
    {#if selected}
      <p class="text-small text-muted tabular" aria-live="polite"><strong class="text-ink">{formatValue(selected.v)}</strong> · {coverage(selected.row)} · {formatInt(selected.row.deposits)} dépôts</p>
    {/if}
  {/if}
  <figcaption class="text-small text-muted">Les jours sans mesure ou verdict ne sont pas interpolés. Les verdicts tardifs révisent les cohortes des jours passés : ce n’est pas une série d’instantanés figés. Les tâches distribuées et les conditions de travail évoluent ; ces courbes ne mesurent pas la progression d’un modèle sur un banc d’essai identique.</figcaption>
</figure>

<style>
  .chart { margin: 0; padding: 1rem; border: 1px solid var(--line); border-radius: var(--radius); display: grid; gap: 1rem; min-width: 0; background: var(--surface); }
  .chart-controls { display: grid; gap: 0.6rem; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); }
  select { display: block; width: 100%; min-width: 0; margin-top: 0.3rem; border: 1px solid var(--line-strong); border-radius: 0.4rem; background: var(--surface); color: var(--ink); padding: 0.6rem; font: inherit; }
  .series-nav { min-width: 0; }
  .variant-controls { display: flex; flex-wrap: wrap; gap: 0.35rem 0.7rem; max-height: 10rem; overflow-y: auto; padding: 0.35rem 0; }
  .variant { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2rem; overflow-wrap: anywhere; min-width: 0; color: var(--ink-muted); }
  .variant.checked { color: var(--ink); font-weight: 600; }
  .variant input { accent-color: var(--brand); }
  .reset { text-decoration: underline; color: var(--brand); padding: 0.3rem 0; min-height: 2rem; }
  .chart-scroll { overflow-x: auto; }
  .chart-scroll svg { display: block; width: 100%; min-width: 34rem; }
  .grid { stroke: var(--line); stroke-width: 0.8; }
  .axis { stroke: var(--ink-muted); fill: none; }
  .tick { font-size: 14px; fill: var(--ink-muted); }
  .axis-label { font-size: 15px; fill: var(--ink); font-weight: 600; }
  .series-0 { color: #0d7a56; }
  .series-1 { color: #0369a1; }
  .series-2 { color: #b3123f; }
  .series-3 { color: #8b5c10; }
  .series-4 { color: #57438c; }
  .series-line { fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linejoin: round; }
  .series-line.series-1 { stroke-dasharray: 5 3; }
  .series-line.series-2 { stroke-dasharray: 2 3; }
  .series-line.series-3 { stroke-dasharray: 8 4 2 4; }
  .series-line.series-4 { stroke-dasharray: 9 3; }
  .series-point { fill: currentColor; stroke: var(--surface); stroke-width: 1.5; }
  .series-point.provisional { fill: var(--surface); stroke: currentColor; stroke-width: 1.5; }
  .series-key { width: 0.85rem; height: 0.2rem; background: currentColor; display: inline-block; flex: none; }
  .series-key.series-1 { background: transparent; border-top: 2px dashed; }
  .series-key.series-2 { background: transparent; border-top: 2px dotted; }
  .series-key.series-3, .series-key.series-4 { background: transparent; border-top: 2px dashed; }
  .cursor { fill: none; stroke: var(--ink); stroke-width: 1.5; }
  .chart-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 0.45rem 1rem; }
  .chart-legend li { display: inline-flex; align-items: center; gap: 0.4rem; overflow-wrap: anywhere; }
  .empty { padding: 2rem 0; border-block: 1px solid var(--line); }
  figcaption { border-top: 1px solid var(--line); padding-top: 0.8rem; }
</style>
