<script lang="ts">
import { ArrowRight } from '@lucide/svelte'
import { untrack } from 'svelte'
import { formatInt } from '#lib/format.ts'
import { LEVEL_INFO, type Level, type LevelCounts } from '#lib/levels.ts'
import { countUp, observeVisibility, prefersReducedMotion } from '#lib/motion.ts'
import { goto } from '$app/navigation'

/**
 * Le mur des cases : chaque article en vigueur des codes suivis est UNE case, colorée selon son
 * niveau de preuve (comptes réels de l'instantané, aucun chiffre en dur). Les cases s'allument en
 * vague à l'entrée dans l'écran ; la légende filtre un niveau ; le survol nomme le code et le
 * niveau de la case. Les cases grises attendent un contributeur.
 */
export interface MosaicCode {
  id: string
  short: string
  title: string
  inForce: number
  byLevel: LevelCounts
}

let { codes, joinHref = '/join' }: { codes: MosaicCode[]; joinHref?: string } = $props()

/** Ordre d'affichage dans un bloc : le plus avancé en haut à gauche, puis les cases en attente. */
const ORDER: Level[] = ['REF', 'N4', 'N3', 'N2', 'N1', 'N0']
const LEGEND: Level[] = ['N1', 'N2', 'N3', 'N4', 'REF', 'N0']
const TOKEN: Record<Level, string> = {
  N0: '--level-n0',
  N1: '--level-n1',
  N2: '--level-n2',
  N3: '--level-n3',
  N4: '--level-n4',
  REF: '--level-ref',
}

const total = $derived(codes.reduce((s, c) => s + c.inForce, 0))
const totals = $derived.by(() => {
  const t: Record<Level, number> = { N0: 0, N1: 0, N2: 0, N3: 0, N4: 0, REF: 0 }
  for (const c of codes) for (const l of ORDER) t[l] += c.byLevel[l] ?? 0
  return t
})
const waiting = $derived(totals.N0)
const engaged = $derived(Math.max(0, total - waiting))

let pinned = $state<Level | null>(null)
let preview = $state<Level | null>(null)
const focus = $derived(preview ?? pinned)
let hover = $state<{ x: number; y: number; code: string; level: Level } | null>(null)

let wrap = $state<HTMLDivElement>()
let canvas = $state<HTMLCanvasElement>()
let tip = $state<HTMLDivElement>()

interface Block {
  code: MosaicCode
  x: number
  y: number
  cols: number
  rows: number
  cells: Level[]
}
let layout: { pitch: number; size: number; blocks: Block[]; width: number; height: number } | null = null
let progress = 1
let raf = 0
let started = false

function colors(): Record<Level, string> {
  const cs = getComputedStyle(document.documentElement)
  const out = {} as Record<Level, string>
  for (const l of ORDER) out[l] = cs.getPropertyValue(TOKEN[l]).trim() || '#ccc'
  return out
}

function compute(width: number, labels: HTMLElement[]): typeof layout {
  if (!codes.length || total === 0) return null
  // Les titres longs passent sur plusieurs lignes dans les colonnes étroites.
  const minWidth = 156
  const rowGap = 22
  const minRowWidth = minWidth * codes.length + rowGap * Math.max(0, codes.length - 1)
  const stacked = width < Math.max(640, minRowWidth)
  const gap = stacked ? 18 : rowGap
  const targetH = stacked ? 360 : 300
  const usable = stacked ? width : width - gap * (codes.length - 1)
  const pitch = Math.max(3, Math.min(6, Math.floor(Math.sqrt((usable * targetH) / total))))
  const size = pitch <= 3 ? pitch - 1 : pitch - 1.25
  const blocks: Block[] = []
  let x = 0
  let y = 0
  for (const code of codes) {
    const cells: Level[] = []
    for (const l of ORDER) for (let i = 0; i < (code.byLevel[l] ?? 0); i++) cells.push(l)
    let cols: number
    if (stacked) cols = Math.max(1, Math.floor(width / pitch))
    else {
      const spread = Math.max(0, usable - minWidth * codes.length)
      cols = Math.max(1, Math.floor((minWidth + (spread * code.inForce) / total) / pitch))
    }
    const rows = Math.ceil(cells.length / cols)
    blocks.push({ code, x, y, cols, rows, cells })
    if (stacked) y += rows * pitch + gap
    else x += cols * pitch + gap
  }
  // Écrire toutes les largeurs avant de mesurer les titres, y compris après chargement des polices.
  labels.forEach((label, i) => {
    const b = blocks[i]
    if (b) label.style.width = `${b.cols * pitch}px`
  })
  const heights = labels.map((label) => label.offsetHeight + 6)
  let offset = stacked ? 0 : Math.max(0, ...heights)
  blocks.forEach((b, i) => {
    const label = labels[i]
    if (!label) return
    const h = heights[i] ?? 0
    if (stacked) offset += h
    b.y += offset
    label.style.left = `${b.x}px`
    label.style.top = `${b.y - h}px`
    label.style.position = 'absolute'
  })
  const height = offset + (stacked ? y - gap : Math.max(...blocks.map((b) => b.rows)) * pitch)
  return { pitch, size, blocks, width, height }
}

function draw() {
  if (!canvas || !layout) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const { width, height, pitch, size, blocks } = layout
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const col = colors()
  for (const b of blocks) {
    const diag = b.cols + b.rows
    for (let i = 0; i < b.cells.length; i++) {
      const lv = b.cells[i] as Level
      const cx = i % b.cols
      const cy = Math.floor(i / b.cols)
      // Vague diagonale : une case avancée s'allume quand la vague l'atteint.
      const lit = lv === 'N0' || progress >= 1 || (cx + cy) / diag <= progress
      const shown: Level = lit ? lv : 'N0'
      const dim = focus && focus !== lv
      ctx.globalAlpha = dim ? 0.16 : 1
      ctx.fillStyle = col[shown]
      ctx.fillRect(b.x + cx * pitch, b.y + cy * pitch, size, size)
    }
  }
  ctx.globalAlpha = 1
}

function relayout() {
  if (!wrap) return
  layout = compute(wrap.clientWidth, Array.from(wrap.querySelectorAll<HTMLElement>('.mosaic-label')))
  draw()
}

function play() {
  if (started) return
  started = true
  if (prefersReducedMotion()) {
    progress = 1
    draw()
    return
  }
  const start = performance.now()
  const dur = 1500
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / dur)
    progress = 1 - (1 - t) ** 3
    draw()
    if (t < 1) raf = requestAnimationFrame(tick)
  }
  progress = 0
  raf = requestAnimationFrame(tick)
}

// Dépendances voulues : le conteneur et les comptes. Le dessin (qui lit `canvas` et `focus`) est
// isolé par `untrack`, sinon un survol de légende relancerait l'effet et figerait le mur en gris.
$effect(() => {
  const el = wrap
  if (!el) return
  void codes
  untrack(() => {
    started = false
    relayout()
    if (!prefersReducedMotion()) {
      progress = 0
      draw()
    }
  })
  const ro = new ResizeObserver(() => relayout())
  ro.observe(el)
  for (const label of el.querySelectorAll('.mosaic-label')) ro.observe(label)
  // Sans IntersectionObserver, le rappel est synchrone : on l'isole aussi pour ne suivre que `wrap` et `codes`.
  const stop = untrack(() => observeVisibility(el, (v) => v && play(), { threshold: 0.3 }))
  return () => {
    ro.disconnect()
    stop()
    cancelAnimationFrame(raf)
    started = false
  }
})

$effect(() => {
  void focus
  draw()
})

$effect(() => {
  if (!tip) return
  if (hover) {
    tip.style.setProperty('--tx', `${hover.x}px`)
    tip.style.setProperty('--ty', `${hover.y}px`)
  }
})

function hit(ev: PointerEvent) {
  if (!layout || !canvas) return
  const r = canvas.getBoundingClientRect()
  const px = ev.clientX - r.left
  const py = ev.clientY - r.top
  for (const b of layout.blocks) {
    const cx = Math.floor((px - b.x) / layout.pitch)
    const cy = Math.floor((py - b.y) / layout.pitch)
    if (cx < 0 || cy < 0 || cx >= b.cols || cy >= b.rows) continue
    const lv = b.cells[cy * b.cols + cx]
    if (!lv) break
    hover = { x: px, y: py, code: b.code.short, level: lv }
    return b
  }
  hover = null
  return null
}

function click(ev: MouseEvent) {
  const b = hit(ev as PointerEvent)
  if (b) void goto(`/carte?code=${encodeURIComponent(b.code.short)}`)
}

const levelWord = (l: Level) => (l === 'N0' ? 'en attente' : LEVEL_INFO[l].label.toLowerCase())
</script>

<div class="mosaic">
  <div class="mosaic-head">
    <p class="mosaic-lede">
      <strong class="mosaic-big tabular" use:countUp={waiting}>{formatInt(waiting)}</strong>
      <span>
        articles attendent encore quelqu’un.
        <span class="text-muted">Chaque case est un article en vigueur ; {formatInt(engaged)} sont déjà engagés.</span>
      </span>
    </p>
    <a href={joinHref} class="btn btn-primary">
      <span>Colorier une case</span>
      <ArrowRight class="size-4" aria-hidden="true" />
    </a>
  </div>

  <div class="mosaic-canvas" bind:this={wrap}>
    <p class="sr-only">
      Mur de {formatInt(total)} cases, une par article en vigueur : {formatInt(engaged)} engagées au niveau N1 ou
      au-delà (ou marquées Référence), {formatInt(waiting)} encore au niveau N0 Brut.
    </p>
    {#each codes as code (code.id)}
      <a class="mosaic-label" href={`/carte?code=${encodeURIComponent(code.short)}`}>
        <span><strong>{code.short}</strong> · {code.title}</span>
        <span class="text-muted tabular">{formatInt(code.inForce)} articles</span>
      </a>
    {/each}
    <canvas
      bind:this={canvas}
      aria-hidden="true"
      onpointermove={hit}
      onpointerleave={() => (hover = null)}
      onclick={click}
    ></canvas>
    <div class="mosaic-tip" bind:this={tip} data-show={hover ? 'true' : undefined} aria-hidden="true">
      {#if hover}
        <strong>{hover.code}</strong> · {hover.level === 'REF' ? '★ Référence' : `${hover.level} ${levelWord(hover.level)}`}
      {/if}
    </div>
  </div>

  <div class="mosaic-legend" role="group" aria-label="Isoler un niveau sur le mur">
    {#each LEGEND as l (l)}
      <button
        type="button"
        class="legend-chip"
        data-level={l}
        aria-pressed={pinned === l}
        onclick={() => (pinned = pinned === l ? null : l)}
        onpointerenter={() => (preview = l)}
        onpointerleave={() => (preview = null)}
      >
        <span class="legend-dot" aria-hidden="true"></span>
        <span class="legend-name">{l === 'REF' ? '★ Réf.' : l} {l === 'REF' ? '' : LEVEL_INFO[l].label}</span>
        <span class="legend-count tabular">{formatInt(totals[l])}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  .mosaic {
    display: grid;
    gap: 1.25rem;
    min-width: 0;
  }
  .mosaic-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem 2rem;
  }
  .mosaic-lede {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.3rem 0.75rem;
    margin: 0;
    max-width: 52rem;
    font-size: var(--fs-body);
    color: var(--ink);
  }
  .mosaic-big {
    font-family: var(--font-display);
    font-size: clamp(2.4rem, 5vw, 3.6rem);
    font-weight: 800;
    line-height: 1;
    letter-spacing: -0.03em;
    color: var(--ink);
  }
  .mosaic-canvas {
    position: relative;
    min-width: 0;
  }
  .mosaic-label {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.125rem 0.75rem;
    color: var(--ink);
    font-size: 0.875rem;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  .mosaic-label:hover,
  .mosaic-label:focus-visible {
    text-decoration: underline;
  }
  .mosaic-canvas canvas {
    display: block;
    cursor: pointer;
    touch-action: pan-y;
  }
  .mosaic-tip {
    --tx: 0px;
    --ty: 0px;
    position: absolute;
    left: 0;
    top: 0;
    z-index: 2;
    pointer-events: none;
    padding: 0.3rem 0.6rem;
    border-radius: var(--radius-sm);
    background: var(--ink);
    color: var(--band-ink-fg);
    font-size: 0.8125rem;
    white-space: nowrap;
    opacity: 0;
    transform: translate(calc(var(--tx) + 12px), calc(var(--ty) - 36px));
    transition: opacity 120ms ease;
  }
  .mosaic-tip[data-show='true'] {
    opacity: 1;
  }

  .mosaic-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .legend-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.35rem 0.7rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--line);
    background: var(--surface);
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--ink);
    cursor: pointer;
    transition:
      border-color 150ms ease,
      background-color 150ms ease;
  }
  .legend-chip:hover,
  .legend-chip[aria-pressed='true'] {
    border-color: var(--ink);
  }
  .legend-chip[aria-pressed='true'] {
    background: var(--surface-2);
  }
  .legend-count {
    color: var(--ink-muted);
  }
  .legend-dot {
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 3px;
    border: 1px solid rgb(17 18 24 / 0.15);
  }
  .legend-chip[data-level='N0'] .legend-dot {
    background: var(--level-n0);
  }
  .legend-chip[data-level='N1'] .legend-dot {
    background: var(--level-n1);
  }
  .legend-chip[data-level='N2'] .legend-dot {
    background: var(--level-n2);
  }
  .legend-chip[data-level='N3'] .legend-dot {
    background: var(--level-n3);
  }
  .legend-chip[data-level='N4'] .legend-dot {
    background: var(--level-n4);
  }
  .legend-chip[data-level='REF'] .legend-dot {
    background: var(--level-ref);
  }
</style>
