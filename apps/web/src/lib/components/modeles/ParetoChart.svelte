<script lang="ts">
import { scaleLinear } from 'd3-scale'
import { familyMeta } from '#lib/authors.ts'
import { formatInt, formatShare } from '#lib/format.ts'
import { type PerformanceRow, wilsonFloor } from '#lib/model-stats.ts'
import { formatSeconds, formatUsd, paretoFrontier, rowKey } from './performance.ts'

let { rows, minimum, category }: { rows: PerformanceRow[]; minimum: number; category: string } = $props()
let axis = $state<'time' | 'price'>('time')
let focus = $state('')

const label = (r: PerformanceRow) =>
  `${r.model} · ${familyMeta(r.family)?.short ?? r.family} · ${r.reasoning === 'unknown' ? 'raisonnement inconnu' : r.reasoning}`
const points = $derived.by(() =>
  rows.flatMap((row) => {
    const x = axis === 'time' ? row.judgedMedianSeconds : row.costJudgedUsd
    const n = axis === 'time' ? row.judgedTimed : row.costJudged
    const kept = axis === 'time' ? row.judgedTimedKept : row.costKept
    if (x === null || !Number.isFinite(x) || n <= 0) return []
    return [{ key: rowKey(row), row, x, n, kept, y: wilsonFloor(kept, n) * 100, eligible: n >= minimum }]
  }),
)
const frontier = $derived(paretoFrontier(points))
const frontierKeys = $derived(new Set(frontier.map((p) => p.key)))
const selected = $derived(points.find((p) => p.key === focus) ?? frontier[0] ?? points[0])
const width = 720
const height = 340
const left = 72
const right = 660
const top = 18
const bottom = 280
const xScale = $derived(
  scaleLinear()
    .domain([0, Math.max(...points.map((p) => p.x), 0) || 1])
    .nice(5)
    .range([left, right]),
)
const yScale = scaleLinear().domain([0, 100]).range([bottom, top])
const xLabel = (value: number) =>
  axis === 'time'
    ? `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(value)} s`
    : formatUsd(value)
const measure = (value: number) => (axis === 'time' ? formatSeconds(value) : formatUsd(value))
const scoreLabel = (value: number) => formatShare(value, 100) ?? 'Non disponible'
const polyline = $derived(frontier.map((p) => `${xScale(p.x)},${yScale(p.y)}`).join(' '))
</script>

<figure class="chart">
  <div class="chart-heading space-y-2">
    <h3 class="text-title text-ink">Frontière efficacité–fiabilité</h3>
    <p class="text-small text-muted">{category} · Plus haut = fiabilité mieux établie ; plus à gauche = moins de temps ou de coût.</p>
    <div class="seg-control" role="group" aria-label="Axe horizontal de la comparaison">
      <button type="button" class="seg-btn" aria-pressed={axis === 'time'} onclick={() => (axis = 'time')}>Temps</button>
      <button type="button" class="seg-btn" aria-pressed={axis === 'price'} onclick={() => (axis = 'price')}>Prix rapportés</button>
    </div>
  </div>
  {#if points.length === 0}
    <p class="empty text-body text-muted" role="status">
      {axis === 'price' ? 'Aucun dépôt jugé avec un prix USD renseigné dans cette sélection.' : 'Aucun dépôt jugé et chronométré dans cette sélection.'}
    </p>
  {:else}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex : la région de graphique défilable reste accessible au clavier. -->
    <div class="chart-scroll" role="region" aria-label="Graphique de Pareto, défilement horizontal possible" tabindex="0">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby="pareto-svg-title pareto-svg-desc">
        <title id="pareto-svg-title">Fiabilité conservatrice et {axis === 'time' ? 'temps médian' : 'coût moyen USD rapporté'}</title>
        <desc id="pareto-svg-desc">{points.length} configurations comparables. {frontier.length} sur la frontière. Les points creux sont des échantillons de moins de {minimum} textes jugés ; ils ne font pas partie de la frontière. Le sélecteur sous le graphique donne les valeurs de chaque point.</desc>
        {#each [0, 25, 50, 75, 100] as tick (tick)}
          <line class="grid" x1={left} x2={right} y1={yScale(tick)} y2={yScale(tick)} />
          <text class="tick" x={left - 12} y={yScale(tick) + 4} text-anchor="end">{tick} %</text>
        {/each}
        {#each xScale.ticks(4) as tick (tick)}
          <line class="grid" x1={xScale(tick)} x2={xScale(tick)} y1={top} y2={bottom} />
          <text class="tick" x={xScale(tick)} y={bottom + 23} text-anchor="middle">{xLabel(tick)}</text>
        {/each}
        <path class="axis" d={`M${left} ${top}V${bottom}H${right}`} />
        <text class="axis-label" x="16" y={(top + bottom) / 2} text-anchor="middle" transform={`rotate(-90 16 ${(top + bottom) / 2})`}>Borne basse à 95 %</text>
        <text class="axis-label" x={(left + right) / 2} y={height - 8} text-anchor="middle">{axis === 'time' ? 'Temps médian par dépôt jugé (secondes)' : 'Coût moyen rapporté par dépôt jugé (USD)'}</text>
        {#if frontier.length > 1}<polyline points={polyline} class="frontiere" />{/if}
        {#each points as point (point.key)}
          <circle cx={xScale(point.x)} cy={yScale(point.y)} r={frontierKeys.has(point.key) ? 6 : 4.5} class:frontier-point={frontierKeys.has(point.key)} class:provisional={!point.eligible} class="point">
            <title>{label(point.row)} : {measure(point.x)}, {scoreLabel(point.y)} (borne basse), {point.kept}/{point.n} gardés</title>
          </circle>
        {/each}
        {#if selected}
          <circle cx={xScale(selected.x)} cy={yScale(selected.y)} r="10" class="cursor" />
        {/if}
      </svg>
    </div>
    <div class="point-explorer">
      <label class="text-small font-semibold text-ink">Explorer une configuration
        <select value={selected?.key ?? ''} onchange={(e) => (focus = e.currentTarget.value)}>
          {#each points as p (p.key)}<option value={p.key}>{label(p.row)}{frontierKeys.has(p.key) ? ' · frontière' : ''}</option>{/each}
        </select>
      </label>
      {#if selected}
        <dl aria-live="polite" class="selected-values text-small tabular">
          <div><dt>{axis === 'time' ? 'Temps médian' : 'Coût moyen rapporté'}</dt><dd>{measure(selected.x)}</dd></div>
          <div><dt>Part gardée</dt><dd>{formatShare(selected.kept, selected.n)} · {formatInt(selected.kept)}/{formatInt(selected.n)}</dd></div>
          <div><dt>Borne basse à 95 %</dt><dd>{scoreLabel(selected.y)}</dd></div>
          <div><dt>Couverture de la cohorte jugée</dt><dd>{formatInt(selected.n)}/{formatInt(selected.row.judged)}</dd></div>
        </dl>
      {/if}
    </div>
    <div class="chart-legend text-small text-muted">
      <span><i class="legend-frontier"></i> Frontière non dominée</span>
      <span><i class="legend-point"></i> Configuration</span>
      <span><i class="legend-provisional"></i> Échantillon provisoire</span>
    </div>
    <p class="text-small text-muted" role="status">{formatInt(points.length)} configurations avec les deux mesures sur un même ensemble de dépôts jugés ; {formatInt(rows.length - points.length)} sans données suffisantes pour figurer sur ce graphique. {frontier.length ? `${formatInt(frontier.length)} non dominée(s).` : `Aucune frontière établie avec au moins ${minimum} verdicts par configuration.`}</p>
  {/if}
  <figcaption class="text-small text-muted">Une configuration est non dominée si aucune autre de la même catégorie n’est au moins aussi fiable et au moins aussi rapide (ou peu coûteuse), avec une amélioration stricte sur au moins un axe. La qualité utilise la borne basse de Wilson sur les seuls dépôts jugés qui renseignent cet axe. Les prix sont rapportés par les clients, non confirmés par une facture.</figcaption>
</figure>

<style>
  .chart { margin: 0; padding: 1rem; border: 1px solid var(--line); border-radius: var(--radius); display: grid; gap: 1rem; min-width: 0; background: var(--surface); }
  .chart-scroll { overflow-x: auto; }
  .chart-scroll svg { display: block; width: 100%; min-width: 34rem; }
  .grid { stroke: var(--line); stroke-width: 0.8; }
  .axis { stroke: var(--ink-muted); fill: none; }
  .tick { font-size: 14px; fill: var(--ink-muted); }
  .axis-label { font-size: 15px; fill: var(--ink); font-weight: 600; }
  .point { fill: var(--ink-muted); stroke: var(--surface); stroke-width: 1.5; }
  .point.frontier-point { fill: var(--brand); }
  .point.provisional { fill: var(--surface); stroke: var(--ink-muted); stroke-width: 1.5; }
  .frontiere { fill: none; stroke: var(--brand); stroke-width: 2.2; stroke-linejoin: round; }
  .cursor { fill: none; stroke: var(--ink); stroke-width: 1.5; }
  .empty { padding: 2rem 0; border-block: 1px solid var(--line); }
  .point-explorer { display: grid; gap: 0.6rem; }
  .point-explorer select { display: block; width: 100%; max-width: 100%; margin-top: 0.3rem; border: 1px solid var(--line-strong); border-radius: 0.4rem; background: var(--surface); color: var(--ink); padding: 0.6rem; font: inherit; }
  .selected-values { display: grid; grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr)); gap: 1rem; padding: 0.7rem 0; border-block: 1px solid var(--line); }
  .selected-values dt { color: var(--ink-muted); }
  .selected-values dd { color: var(--ink); font-weight: 700; }
  .chart-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.2rem; }
  .chart-legend span { display: inline-flex; align-items: center; gap: 0.4rem; }
  .chart-legend i { display: inline-block; width: 0.7rem; height: 0.7rem; border-radius: 50%; flex: none; }
  .legend-frontier { background: var(--brand); }
  .legend-point { background: var(--ink-muted); }
  .legend-provisional { border: 1.5px solid var(--ink-muted); }
  figcaption { max-width: 50ch; text-wrap: pretty; border-top: 1px solid var(--line); padding-top: 0.8rem; }
</style>
