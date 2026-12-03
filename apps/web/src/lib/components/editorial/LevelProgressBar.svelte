<script lang="ts">
import { formatInt } from '#lib/format.ts'
import { type Level, type LevelCounts, levelName, levelSlug } from '#lib/levels.ts'

/**
 * Barre multicolore de la répartition des niveaux (★, N5, N4, N3, N2, N1, N0) en SVG pur
 * (aucun attribut `style=`, compatible avec la CSP stricte par empreintes).
 * Les largeurs sont ajustées : une largeur minimale de 14 unités sur 1 000 est appliquée avant
 * normalisation, pour qu'un niveau non nul reste visible ; la largeur finale peut donc être un peu
 * inférieure à 14 unités, et les très petits niveaux paraissent plus larges que leur part réelle. Les comptes exacts sont dans `aria-label`,
 * dans le `<title>` de chaque segment et dans la légende.
 */
let {
  counts,
  height = 12,
  showLegend = true,
  label = 'Répartition des articles par niveau de preuve',
}: {
  counts: LevelCounts
  height?: number
  showLegend?: boolean
  label?: string
} = $props()

const ORDER: Level[] = ['REF', 'N5', 'N4', 'N3', 'N2', 'N1', 'N0']
const total = $derived(ORDER.reduce((sum, l) => sum + counts[l], 0))

/** Alternative textuelle complète : la couleur ne porte jamais seule la répartition. */
const description = $derived(
  total <= 0
    ? `${label} : aucun article`
    : `${label} : ${ORDER.filter((l) => counts[l] > 0)
        .map((l) => `${levelName(l)} ${formatInt(counts[l])}`)
        .join(', ')}`,
)
const engaged = $derived(total - counts.N0)

const segments = $derived.by(() => {
  if (total <= 0) return []
  const present = ORDER.filter((l) => counts[l] > 0)
  const gap = present.length > 1 ? 6 : 0
  const usable = 1000 - gap * (present.length - 1)
  // Largeur minimale lisible pour les petits niveaux non nuls (au moins 14 / 1000)
  const raw = present.map((level) => ({
    level,
    count: counts[level],
    pct: (counts[level] / total) * 100,
    w: Math.max(14, (counts[level] / total) * usable),
  }))
  const sumW = raw.reduce((s, r) => s + r.w, 0)
  const scale = usable / sumW
  let x = 0
  return raw.map((r) => {
    const w = r.w * scale
    const seg = { ...r, x, w }
    x += w + gap
    return seg
  })
})
</script>

<div class="space-y-2.5">
  <svg
    class="block w-full overflow-visible"
    viewBox="0 0 1000 {height}"
    preserveAspectRatio="none"
    role="img"
    aria-label={description}
  >
    {#if segments.length === 0}
      <rect x="0" y="0" width="1000" {height} rx={height / 2} class="lvl-fill-n0" />
    {:else}
      {#each segments as seg (seg.level)}
        <rect
          x={seg.x}
          y="0"
          width={seg.w}
          {height}
          rx={height / 2}
          class="lvl-fill-{levelSlug(seg.level)}"
        >
          <title>{levelName(seg.level)} : {formatInt(seg.count)} articles ({seg.pct.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %)</title>
        </rect>
      {/each}
    {/if}
  </svg>

  {#if !showLegend && total > 0}
    <p class="text-xs text-muted">
      <span class="font-semibold text-ink tabular">{formatInt(engaged)}</span> sur
      <span class="tabular">{formatInt(total)}</span> au-delà de N0 Brut
    </p>
  {/if}

  {#if showLegend && segments.length > 0}
    <ul class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
      {#each segments as seg (seg.level)}
        <li class="inline-flex items-center gap-1.5">
          <span class="seg-dot lvl-bg-{levelSlug(seg.level)}" aria-hidden="true"></span>
          <span class="font-semibold text-ink">{seg.level === 'REF' ? '★' : seg.level}</span>
          <span class="tabular">{formatInt(seg.count)}</span>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .seg-dot {
    width: 0.6rem;
    height: 0.6rem;
    border-radius: var(--radius-pill);
    display: inline-block;
    flex: none;
  }
</style>
