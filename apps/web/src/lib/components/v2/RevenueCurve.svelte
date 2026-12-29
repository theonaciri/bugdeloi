<script lang="ts">
import type { Falaise, PointCourbe } from '@bugdeloi/sociofiscal/chasseur'
import { scaleLinear } from 'd3-scale'
import { euros, eurosSignes, nombre } from '#lib/foyer.ts'

/** Courbe du revenu disponible. S'adapte au thème clair par défaut ou au thème sombre dans .atelier. */
let {
  courbe,
  falaises,
  revenu,
  disponible,
  hauteur = 260,
  reperes = 1,
  onchoisir,
}: {
  courbe: PointCourbe[]
  falaises: Falaise[]
  revenu: number
  disponible: number
  hauteur?: number
  /** Nombre de falaises marquées par un point, les plus fortes d'abord. */
  reperes?: number
  onchoisir?: (revenu: number) => void
} = $props()

let largeur = $state(640)
const M = { haut: 28, droite: 28, bas: 30, gauche: 64 }

const x = $derived(
  scaleLinear()
    .domain([courbe[0]?.revenu ?? 0, courbe.at(-1)?.revenu ?? 1])
    .range([M.gauche, Math.max(M.gauche + 50, largeur - M.droite)]),
)
const y = $derived.by(() => {
  const valeurs = courbe.map((p) => p.revenuDisponible)
  return scaleLinear()
    .domain([Math.min(...valeurs), Math.max(...valeurs)])
    .nice(4)
    .range([hauteur - M.bas, M.haut])
})
const trace = $derived(
  courbe
    .map((p, i) => `${i ? 'L' : 'M'}${x(p.revenu).toFixed(1)} ${y(p.revenuDisponible).toFixed(1)}`)
    .join(''),
)
const parRevenu = $derived(new Map(courbe.map((p) => [p.revenu, p.revenuDisponible])))
const marquees = $derived(
  falaises
    .toSorted((a, b) => a.delta - b.delta)
    .slice(0, reperes)
    .flatMap((f) => {
      const [haut, bas] = [parRevenu.get(f.revenuAvant), parRevenu.get(f.revenuApres)]
      return haut === undefined || bas === undefined
        ? []
        : [{ f, x: x(f.revenuApres), y1: y(haut), y2: y(bas) }]
    }),
)
const principale = $derived(marquees[0])
const curseur = $derived({ x: x(revenu), y: y(disponible) })
const visible = $derived(revenu >= (x.domain()[0] ?? 0) && revenu <= (x.domain()[1] ?? 0))
const resume = $derived(
  `Revenu disponible selon le revenu perçu, de ${euros(x.domain()[0] ?? 0)} à ${euros(x.domain()[1] ?? 0)}.` +
    (principale
      ? ` Plus forte baisse : ${eurosSignes(principale.f.delta)} entre ${euros(principale.f.revenuAvant)} et ${euros(principale.f.revenuApres)}.`
      : ' Aucun effet de seuil supérieur à 10 € dans cette plage.'),
)
function clavier(e: KeyboardEvent, valeur: number) {
  if (e.key !== 'Enter' && e.key !== ' ') return
  e.preventDefault()
  onchoisir?.(valeur)
}
</script>

<div class="cadre" bind:clientWidth={largeur}>
  <svg
    viewBox={`0 0 ${largeur} ${hauteur}`}
    width={largeur}
    height={hauteur}
    role={onchoisir ? 'group' : 'img'}
    aria-label={resume}
  >
    {#each y.ticks(4) as t (t)}
      <line class="grille" x1={M.gauche} x2={largeur - M.droite} y1={y(t)} y2={y(t)} />
      <text class="axe" x={M.gauche - 8} y={y(t)} dy="0.32em" text-anchor="end">{nombre(t)}</text>
    {/each}
    {#each x.ticks(largeur < 480 ? 3 : 6) as t (t)}
      <text class="axe" x={x(t)} y={hauteur - 8} text-anchor="middle">{nombre(t)}</text>
    {/each}
    <text class="axe" x="0" y="13">Disponible (€/an)</text>

    <path class="courbe" d={trace} />
    {#if visible}
      <line class="curseur" x1={curseur.x} x2={curseur.x} y1={M.haut} y2={hauteur - M.bas} />
    {/if}
    {#each marquees as m (m.f.revenuApres)}
      <line class="falaise" x1={m.x} x2={m.x} y1={m.y1} y2={Math.max(m.y2, m.y1 + 3)} />
      {#if onchoisir}
        <g
          class="cible"
          role="button"
          tabindex="0"
          aria-label={`Aller à l’effet de seuil de ${euros(m.f.revenuApres)} : ${eurosSignes(m.f.delta)}`}
          onclick={() => onchoisir(m.f.revenuAvant)}
          onkeydown={(e) => clavier(e, m.f.revenuAvant)}
        >
          <circle cx={m.x} cy={m.y1} r="13" fill="transparent" />
          <path class="repere" d={`M${m.x} ${m.y1 - 3}l-5 -9h10z`} />
        </g>
      {/if}
    {/each}
    {#if principale}
      {@const aDroite = principale.x > largeur * 0.6}
      <text
        class="etiquette"
        x={principale.x + (aDroite ? -12 : 12)}
        y={Math.max(principale.y1 - 12, M.haut + 2)}
        text-anchor={aDroite ? 'end' : 'start'}>{eurosSignes(Math.round(principale.f.delta))}</text
      >
    {/if}
    {#if visible}
      <circle class="point" cx={curseur.x} cy={curseur.y} r="5.5" />
    {/if}
  </svg>
</div>

<style>
  .cadre {
    width: 100%;
    overflow: hidden;
  }
  svg {
    display: block;
    max-width: 100%;
  }
  .grille {
    stroke: var(--line);
  }
  .axe {
    fill: var(--ink-muted);
    font-family: var(--font-mono);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .courbe {
    fill: none;
    stroke: var(--brand);
    stroke-width: 2.25;
    stroke-linejoin: round;
  }
  .falaise {
    stroke: var(--vermillion);
    stroke-width: 4;
  }
  .repere {
    fill: var(--vermillion);
  }
  .cible {
    cursor: pointer;
  }
  .cible:hover .repere {
    fill: var(--ink);
  }
  .curseur {
    stroke: var(--line-strong);
    stroke-dasharray: 3 3;
  }
  .point {
    fill: var(--brand);
    stroke: var(--surface);
    stroke-width: 2.5;
  }
  .etiquette {
    fill: var(--ko);
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 700;
    paint-order: stroke;
    stroke: var(--surface);
    stroke-width: 4px;
  }
  :global(.atelier) .grille {
    stroke: var(--obs-line);
  }
  :global(.atelier) .axe {
    fill: var(--obs-muted);
  }
  :global(.atelier) .courbe {
    stroke: var(--obs-ink);
  }
  :global(.atelier) .curseur {
    stroke: var(--obs-trace);
  }
  :global(.atelier) .point {
    fill: var(--mark);
    stroke: var(--obs-bg);
  }
  :global(.atelier) .etiquette {
    fill: var(--obs-ink);
    stroke: var(--obs-bg);
  }
</style>
