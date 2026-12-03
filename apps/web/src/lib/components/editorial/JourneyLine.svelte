<script lang="ts">
import { formatInt } from '#lib/format.ts'
import type { Level, LevelCounts } from '#lib/levels.ts'
import StageIllustration, { type IllustrationKind } from './StageIllustration.svelte'

export interface JourneyStationMeta {
  handle?: string | null
  dateLabel?: string | null
  stateLabel?: string | null
  pending?: boolean
}

/**
 * Ligne de métro unifiée du parcours d'un article de loi (N0 → N5).
 * Horizontale sur desktop, rail vertical sur mobile. Les segments franchis sont pleins dans la
 * rampe émeraude ; la station courante porte l'anneau pulsé (seule boucle animée) et son état.
 */
let {
  currentLevel = 'N0',
  currentStateLabel = null,
  counts = null,
  stationMeta = {},
  interactive = false,
  selected = $bindable<Level | null>(null),
  showIllustrations = false,
}: {
  currentLevel?: Level
  currentStateLabel?: string | null
  counts?: LevelCounts | null
  stationMeta?: Partial<Record<Level, JourneyStationMeta>>
  interactive?: boolean
  selected?: Level | null
  showIllustrations?: boolean
} = $props()

interface StationDef {
  level: Level
  verb: string
  tagline: string
  illustration: IllustrationKind
}

const STATIONS: StationDef[] = [
  { level: 'N0', verb: 'Importer', tagline: 'Texte officiel LEGI horodaté', illustration: 'texte' },
  { level: 'N1', verb: 'Analyser', tagline: 'Règle découpée et typée', illustration: 'analyse' },
  { level: 'N2', verb: 'Traduire', tagline: 'Code Catala qui compile', illustration: 'traduction' },
  { level: 'N3', verb: 'Tester', tagline: 'Exemples officiels verts', illustration: 'oracles' },
  { level: 'N4', verb: 'Éprouver', tagline: '10 000 foyers et red team', illustration: 'epreuve' },
  { level: 'N5', verb: 'Relire', tagline: 'Revue signée par un juriste', illustration: 'relecture' },
]

const ORDER: Level[] = ['N0', 'N1', 'N2', 'N3', 'N4', 'N5']
const currentIdx = $derived(currentLevel === 'REF' ? 5 : Math.max(0, ORDER.indexOf(currentLevel)))
</script>

<ol class="journey-line" aria-label="Parcours de vérification en 6 étapes">
  {#each STATIONS as st, idx (st.level)}
    {@const done = counts ? false : idx < currentIdx}
    {@const active = counts ? selected === st.level : idx === currentIdx}
    {@const meta = stationMeta[st.level]}
    {@const count = counts ? counts[st.level] : null}
    <li
      class="j-station"
      data-done={done ? 'true' : undefined}
      data-active={active ? 'true' : undefined}
      data-level={st.level.toLowerCase()}
    >
      <div class="j-track" aria-hidden="true">
        <span class="j-seg j-seg-before" data-filled={idx === 0 ? 'none' : !counts && idx <= currentIdx ? 'true' : 'false'}></span>
        <span class="j-node" data-done={done ? 'true' : undefined} data-active={active ? 'true' : undefined}>
          <span class="j-code tabular">{st.level}</span>
        </span>
        <span class="j-seg j-seg-after" data-filled={idx === STATIONS.length - 1 ? 'none' : !counts && idx < currentIdx ? 'true' : 'false'}></span>
      </div>

      {#if interactive}
        <button
          type="button"
          class="j-body j-btn"
          aria-pressed={selected === st.level}
          onclick={() => (selected = selected === st.level ? null : st.level)}
        >
          {#if showIllustrations}
            <StageIllustration kind={st.illustration} size={40} />
          {/if}
          <span class="j-verb">{st.verb}</span>
          <span class="j-tagline">{st.tagline}</span>
          {#if count !== null}
            <span class="j-count tabular">{formatInt(count)}</span>
          {/if}
        </button>
      {:else}
        <div class="j-body">
          {#if showIllustrations}
            <StageIllustration kind={st.illustration} size={40} />
          {/if}
          <span class="j-verb">{st.verb}</span>
          <span class="j-tagline">{st.tagline}</span>

          {#if active && (currentStateLabel || meta?.stateLabel)}
            <span class="j-state">{meta?.stateLabel ?? currentStateLabel}</span>
          {/if}

          {#if meta?.handle}
            <a href={`/a/${encodeURIComponent(meta.handle)}`} class="j-who">
              <img
                src={`/a/${encodeURIComponent(meta.handle)}/avatar`}
                alt=""
                width="20"
                height="20"
                class="j-avatar"
                loading="eager"
                decoding="sync"
              />
              <span>@{meta.handle}</span>
            </a>
          {/if}
          {#if meta?.dateLabel}
            <span class="j-date tabular">{meta.dateLabel}</span>
          {/if}
          {#if count !== null}
            <span class="j-count tabular">{formatInt(count)}</span>
          {/if}
        </div>
      {/if}
    </li>
  {/each}
</ol>

<style>
  .journey-line {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 0;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .j-station {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    min-width: 0;
  }

  .j-track {
    display: flex;
    align-items: center;
    width: 100%;
    height: 2.4rem;
  }

  .j-seg {
    flex: 1;
    height: 3px;
    border-top: 3px dashed var(--line-strong);
  }
  .j-seg[data-filled='none'] {
    border-top-color: transparent;
  }
  .j-seg[data-filled='true'] {
    border-top-style: solid;
    border-top-color: var(--brand);
  }

  .j-node {
    position: relative;
    display: inline-grid;
    place-items: center;
    width: 2.15rem;
    height: 2.15rem;
    border-radius: var(--radius-pill);
    background: var(--surface);
    border: 2px solid var(--line-strong);
    color: var(--ink-muted);
    flex-shrink: 0;
    transition:
      background-color 150ms ease,
      border-color 150ms ease;
  }

  .j-node[data-done='true'] {
    background: var(--brand);
    border-color: var(--brand);
    color: #ffffff;
  }
  .j-station[data-level='n1'] .j-node[data-done='true'] {
    background: var(--level-n1);
    border-color: var(--level-n3);
    color: var(--level-n1-ink);
  }
  .j-station[data-level='n2'] .j-node[data-done='true'] {
    background: var(--level-n2);
    border-color: var(--level-n3);
    color: var(--level-n2-ink);
  }
  .j-station[data-level='n3'] .j-node[data-done='true'] {
    background: var(--level-n3);
    border-color: var(--level-n3);
    color: #ffffff;
  }
  .j-station[data-level='n4'] .j-node[data-done='true'] {
    background: var(--level-n4);
    border-color: var(--level-n4);
    color: #ffffff;
  }
  .j-station[data-level='n5'] .j-node[data-done='true'] {
    background: var(--level-n5);
    border-color: var(--level-n5);
    color: #ffffff;
  }

  .j-node[data-active='true'] {
    width: 2.4rem;
    height: 2.4rem;
    background: var(--brand);
    border-color: var(--brand-strong);
    color: #ffffff;
  }
  .j-node[data-active='true']::after {
    content: '';
    position: absolute;
    inset: -5px;
    border-radius: var(--radius-pill);
    border: 2px solid var(--brand-vivid);
    opacity: 0.6;
    animation: bdl-pulse 2.4s cubic-bezier(0.22, 1, 0.36, 1) infinite;
  }

  .j-code {
    font-family: var(--font-display);
    font-size: 0.8125rem;
    font-weight: 800;
    line-height: 1;
  }

  .j-body {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
    padding: 0.65rem 0.5rem 0.4rem;
    min-width: 0;
  }

  .j-btn {
    width: 100%;
    border-radius: var(--radius);
    background: transparent;
    cursor: pointer;
    transition: background-color 140ms ease;
  }
  .j-btn:hover {
    background: var(--surface-2);
  }
  .j-btn[aria-pressed='true'] {
    background: var(--brand-soft);
  }

  .j-verb {
    font-family: var(--font-display);
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--ink);
  }

  .j-tagline {
    font-size: 0.8125rem;
    line-height: 1.35;
    color: var(--ink-muted);
    max-width: 15ch;
  }

  .j-state {
    margin-top: 0.2rem;
    padding: 0.16rem 0.55rem;
    border-radius: var(--radius-pill);
    background: var(--brand-soft);
    color: var(--brand-strong);
    font-size: 0.8125rem;
    font-weight: 700;
  }

  .j-who {
    margin-top: 0.2rem;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--ink);
    text-decoration: none;
  }
  .j-who:hover {
    color: var(--brand-strong);
    text-decoration: underline;
  }
  .j-avatar {
    width: 1.25rem;
    height: 1.25rem;
    border-radius: var(--radius-pill);
    object-fit: cover;
  }

  .j-date {
    font-size: 0.8125rem;
    color: var(--ink-subtle);
  }

  .j-count {
    margin-top: 0.15rem;
    font-family: var(--font-display);
    font-size: 0.95rem;
    font-weight: 800;
    color: var(--ink);
  }

  @media (max-width: 52rem) {
    .journey-line {
      grid-template-columns: minmax(0, 1fr);
    }
    .j-station {
      flex-direction: row;
      align-items: stretch;
      text-align: left;
      gap: 0.85rem;
    }
    .j-track {
      flex-direction: column;
      width: 2.4rem;
      height: auto;
      flex-shrink: 0;
    }
    .j-seg {
      width: 3px;
      height: auto;
      border-top: 0;
      border-left: 3px dashed var(--line-strong);
    }
    .j-seg[data-filled='none'] {
      border-left-color: transparent;
    }
    .j-seg[data-filled='true'] {
      border-left-style: solid;
      border-left-color: var(--brand);
    }
    .j-body {
      align-items: flex-start;
      padding: 0.55rem 0 0.95rem;
    }
    .j-tagline {
      max-width: none;
    }
  }
</style>
