<script lang="ts" module>
export type AnomalyKind = 'REF_MORTE' | 'CADUC' | 'FALAISE' | 'CONFLIT' | 'VIDE'
</script>

<script lang="ts">
// Schéma de la carte du droit : un point par article, un trait par renvoi. Les positions sont
// calculées (spirale de Fermat, graine fixe) : le dessin ne prétend représenter aucun compte réel.
let { active = null }: { active?: AnomalyKind | null } = $props()

const W = 1200
const H = 460
const GOLDEN = Math.PI * (3 - Math.sqrt(5))

interface Node {
  x: number
  y: number
}

interface Cluster {
  code: string
  name: string
  cx: number
  cy: number
  nodes: Node[]
}

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function cluster(code: string, name: string, cx: number, cy: number, count: number, spread: number, seed: number) {
  const r = rng(seed)
  const nodes: Node[] = []
  for (let i = 0; i < count; i++) {
    const radius = spread * Math.sqrt(i + 0.6)
    const angle = i * GOLDEN
    nodes.push({
      x: cx + radius * Math.cos(angle) * 1.18 + (r() - 0.5) * 6,
      y: cy + radius * Math.sin(angle) * 0.92 + (r() - 0.5) * 6,
    })
  }
  return { code, name, cx, cy, nodes }
}

const clusters: Cluster[] = [
  cluster('CGI', 'Code général des impôts', 250, 245, 96, 17.5, 7),
  cluster('CSS', 'Code de la sécurité sociale', 640, 238, 84, 17.5, 11),
  cluster('CCH', 'Code de la construction et de l’habitation', 990, 248, 60, 17.5, 13),
]

// Renvois internes : voisins de la spirale (indices i + 8 et i + 13), qui dessinent un maillage régulier.
const inner = clusters.flatMap((c) =>
  c.nodes.flatMap((n, i) =>
    [8, 13]
      .map((step) => c.nodes[i + step])
      .filter((m): m is Node => m !== undefined)
      .map((m) => ({ a: n, b: m })),
  ),
)

function pick(code: string, index: number): Node {
  const c = clusters.find((k) => k.code === code)
  const n = c?.nodes[index]
  if (!n) throw new Error(`nœud ${code}:${index} absent`)
  return n
}

function nearest(code: string, x: number, y: number): Node {
  const c = clusters.find((k) => k.code === code)
  if (!c) throw new Error(`grappe ${code} absente`)
  return c.nodes.reduce((best, n) => (Math.hypot(n.x - x, n.y - y) < Math.hypot(best.x - x, best.y - y) ? n : best))
}

// Renvois entre codes : arcs au-dessus ou au-dessous des grappes.
const crossPairs: [string, number, string, number][] = [
  ['CGI', 40, 'CSS', 52],
  ['CGI', 61, 'CSS', 30],
  ['CSS', 70, 'CCH', 33],
  ['CSS', 45, 'CCH', 50],
  ['CGI', 77, 'CCH', 41],
  ['CGI', 22, 'CSS', 66],
]
const cross = crossPairs.map(([ca, ia, cb, ib], k) => {
  const a = pick(ca, ia)
  const b = pick(cb, ib)
  const lift = k % 2 === 0 ? -1 : 1
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2 + lift * (60 + Math.abs(b.x - a.x) * 0.12)
  return `M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
})

interface Marker {
  kind: AnomalyKind
  node: Node
  label: string
  lx: number
  ly: number
  anchor: 'start' | 'end' | 'middle'
}

// Les étiquettes forment une ligne au-dessus des grappes ; chaque repère est pris près de son étiquette.
const LABEL_Y = 26
const deadSource = nearest('CGI', 400, 120)
const deadTarget: Node = { x: 452, y: 64 }
const conflictNode = nearest('CSS', 640, 110)
const conflictFrom = [nearest('CSS', 560, 200), nearest('CSS', 720, 190)]
const gapNode = nearest('CCH', 1050, 130)
const cliffNode = nearest('CSS', 790, 120)
const expiredNode = nearest('CGI', 150, 110)

const markers: Marker[] = [
  { kind: 'CADUC', node: expiredNode, label: 'Période échue', lx: 120, ly: LABEL_Y, anchor: 'middle' },
  { kind: 'REF_MORTE', node: deadTarget, label: 'Renvoi vers un texte abrogé', lx: 400, ly: LABEL_Y, anchor: 'middle' },
  { kind: 'CONFLIT', node: conflictNode, label: 'Règles contradictoires', lx: 640, ly: LABEL_Y, anchor: 'middle' },
  { kind: 'FALAISE', node: cliffNode, label: 'Effet de seuil', lx: 840, ly: LABEL_Y, anchor: 'middle' },
  { kind: 'VIDE', node: gapNode, label: 'Cas sans règle', lx: 1080, ly: LABEL_Y, anchor: 'middle' },
]

const hidden = new Set([gapNode])
</script>

<figure class="atlas" data-active={active ?? undefined}>
  <svg
    viewBox="0 0 {W} {H}"
    role="img"
    aria-labelledby="atlas-title atlas-desc"
    class="block h-auto w-full"
  >
    <title id="atlas-title">Schéma de la carte du droit calculable</title>
    <desc id="atlas-desc">
      Schéma limité à trois des codes suivis : des grappes de points représentent les articles du Code général des
      impôts, du Code de la sécurité sociale et du Code de la construction. Des traits relient les articles qui se citent. Cinq repères signalent les sortes
      d'anomalies recherchées : un renvoi vers un texte abrogé, une période échue, un effet de seuil, deux règles
      contradictoires et un cas sans règle.
    </desc>

    <g class="edges">
      {#each inner as e, i (i)}
        <line x1={e.a.x} y1={e.a.y} x2={e.b.x} y2={e.b.y} />
      {/each}
    </g>
    <g class="cross">
      {#each cross as d, i (i)}
        <path {d} />
      {/each}
    </g>

    {#each clusters as c (c.code)}
      <g class="nodes">
        {#each c.nodes as n, i (i)}
          {#if !hidden.has(n)}
            <circle cx={n.x} cy={n.y} r="3.4" />
          {/if}
        {/each}
      </g>
      <text class="code-label" x={c.cx} y={H - 26} text-anchor="middle">{c.code}</text>
      <text class="code-name" x={c.cx} y={H - 6} text-anchor="middle">{c.name}</text>
    {/each}

    <!-- Renvoi mort : trait plein jusqu'à un article abrogé, dessiné en creux et barré. -->
    <g class="mark" data-kind="REF_MORTE">
      <path
        class="hot-line"
        d="M{deadSource.x} {deadSource.y} Q{(deadSource.x + deadTarget.x) / 2 + 40} {deadSource.y + 40} {deadTarget.x - 12} {deadTarget.y - 6}"
      />
      <circle class="ghost" cx={deadTarget.x} cy={deadTarget.y} r="9" />
      <path class="hot-line" d="M{deadTarget.x - 6} {deadTarget.y - 6} l12 12 M{deadTarget.x + 6} {deadTarget.y - 6} l-12 12" />
    </g>

    <!-- Règles contradictoires : deux renvois arrivent sur le même cas. -->
    <g class="mark" data-kind="CONFLIT">
      {#each conflictFrom as f, i (i)}
        <line class="hot-line" x1={f.x} y1={f.y} x2={conflictNode.x} y2={conflictNode.y} />
      {/each}
      <circle class="hot" cx={conflictNode.x} cy={conflictNode.y} r="7" />
    </g>

    <!-- Cas sans règle : une place vide dans le maillage. -->
    <g class="mark" data-kind="VIDE">
      <circle class="ghost" cx={gapNode.x} cy={gapNode.y} r="9" />
    </g>

    <!-- Effet de seuil : une marche descendante. -->
    <g class="mark" data-kind="FALAISE">
      <circle class="hot" cx={cliffNode.x} cy={cliffNode.y} r="7" />
      <path class="hot-line" d="M{cliffNode.x - 16} {cliffNode.y - 20} h10 v12 h10 v-6 h10" />
    </g>

    <!-- Période échue : un cadran dont l'aiguille est arrêtée. -->
    <g class="mark" data-kind="CADUC">
      <circle class="hot" cx={expiredNode.x} cy={expiredNode.y} r="7" />
      <circle class="ring" cx={expiredNode.x} cy={expiredNode.y} r="14" />
    </g>

    <g class="labels">
      {#each markers as m (m.kind)}
        <g class="mark-label" data-kind={m.kind}>
          <line
            x1={m.node.x}
            y1={m.node.y}
            x2={m.lx}
            y2={m.ly + 8}
          />
          <text x={m.lx} y={m.ly} text-anchor={m.anchor}>{m.label}</text>
        </g>
      {/each}
    </g>
  </svg>
  <figcaption class="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-small text-muted">
    <span class="legend"><svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="3.4" class="lg-node" /></svg>Un article</span>
    <span class="legend"><svg viewBox="0 0 24 12" aria-hidden="true"><line x1="1" y1="6" x2="23" y2="6" class="lg-edge" /></svg>Un renvoi entre articles</span>
    <span class="legend"><svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.5" class="lg-hot" /></svg>Une anomalie relevée</span>
    <span>Schéma : les positions ne représentent pas des comptes.</span>
  </figcaption>
</figure>

<style>
  .atlas svg {
    overflow: visible;
  }
  .edges line {
    stroke: var(--line-strong);
    stroke-width: 1;
  }
  .cross path {
    fill: none;
    stroke: var(--ink-subtle);
    stroke-width: 1.2;
    stroke-dasharray: 3 5;
    opacity: 0.7;
  }
  .nodes circle,
  .lg-node {
    fill: var(--ink-subtle);
  }
  .lg-edge {
    stroke: var(--line-strong);
    stroke-width: 2;
  }
  .lg-hot {
    fill: var(--coral);
  }
  .code-label {
    font-family: var(--font-display);
    font-weight: 800;
    font-size: 22px;
    fill: var(--ink);
    letter-spacing: 0.02em;
  }
  .code-name {
    font-size: 15px;
    fill: var(--ink-muted);
  }
  .hot {
    fill: var(--coral);
  }
  .ring {
    fill: none;
    stroke: var(--coral);
    stroke-width: 2;
    stroke-dasharray: 22 66;
  }
  .ghost {
    fill: var(--bg);
    stroke: var(--coral);
    stroke-width: 2;
    stroke-dasharray: 4 3;
  }
  .hot-line {
    fill: none;
    stroke: var(--coral);
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .mark-label line {
    stroke: var(--ink-muted);
    stroke-width: 1;
  }
  .mark-label text {
    font-size: 16px;
    font-weight: 700;
    fill: var(--ink);
  }
  .mark,
  .mark-label {
    transition: opacity 260ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .atlas[data-active] .mark,
  .atlas[data-active] .mark-label {
    opacity: 0.22;
  }
  .atlas[data-active='REF_MORTE'] [data-kind='REF_MORTE'],
  .atlas[data-active='CADUC'] [data-kind='CADUC'],
  .atlas[data-active='FALAISE'] [data-kind='FALAISE'],
  .atlas[data-active='CONFLIT'] [data-kind='CONFLIT'],
  .atlas[data-active='VIDE'] [data-kind='VIDE'] {
    opacity: 1;
  }
  .legend {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
  }
  .legend svg {
    height: 0.9rem;
    width: auto;
  }
  /* Sous 48rem, le schéma devient trop petit pour ses étiquettes : la liste qui suit les remplace. */
  @media (max-width: 47.99rem) {
    .labels {
      display: none;
    }
    .code-name {
      display: none;
    }
    .code-label {
      font-size: 40px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .mark,
    .mark-label {
      transition: none;
    }
  }
</style>
