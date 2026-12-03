<script lang="ts">
import { StageIllustration } from '#lib/components/editorial/index.ts'
import { formatInt } from '#lib/format.ts'
import { LEVEL_INFO } from '#lib/levels.ts'
import { type BoardLane, COLUMN_INFO, COLUMNS, type Column, STAGE_INFO } from '#lib/work.ts'
import LiveNumber from './LiveNumber.svelte'
import TaskCard from './TaskCard.svelte'

/**
 * Tableau du travail (Kanban) lumineux et coloré : une ligne par étape du parcours,
 * quatre colonnes (À prendre → En cours → En relecture → Intégrées).
 */
let {
  lanes,
  maxCards = 3,
  tone = 'paper',
  caption,
}: { lanes: BoardLane[]; maxCards?: number; tone?: 'paper' | 'night'; caption: string } = $props()

const HINT: Record<Column, string> = {
  todo: 'file du guichet',
  doing: 'réservées maintenant',
  review: 'en attente de fusion',
  done: 'niveau atteint',
}

const COL_TONE: Record<Column, string> = {
  todo: 'neutral',
  doing: 'sky',
  review: 'amber',
  done: 'emerald',
}

function moreHref(lane: BoardLane, column: Column): string | null {
  const role = STAGE_INFO[lane.stage].roles[0]
  if (column === 'todo' && role) return `/taches?role=${role}`
  if (column === 'done') return `/travail?niveau=${STAGE_INFO[lane.stage].to}`
  return null
}
</script>

<div class="board" class:board-night={tone === 'night'} role="table" aria-label={caption}>
  <div class="board-row board-header" role="row">
    <div class="cell head-cell" role="columnheader">Étape</div>
    {#each COLUMNS as col (col)}
      <div class="cell head-cell" role="columnheader">
        <span class="col-pill pill-{COL_TONE[col]}">{COLUMN_INFO[col].label}</span>
        <span class="hint mt-1 block text-[0.74rem] font-normal">{HINT[col]}</span>
      </div>
    {/each}
  </div>

  {#each lanes as lane (lane.stage)}
    {@const info = STAGE_INFO[lane.stage]}
    <div class="board-row" role="row" class:lane-closed={!info.open}>
      <div class="cell lane-head" role="rowheader">
        <StageIllustration kind={lane.stage} size={40} />
        <span class="min-w-0">
          <span class="block font-display text-[1.05rem] font-bold leading-tight">{info.verb}</span>
          <span class="block text-[0.76rem] text-[var(--b-muted)]">{info.from} → {info.to} {LEVEL_INFO[info.to].label}</span>
          <span class="mt-1 inline-flex items-center gap-1.5 text-[0.72rem] font-semibold" class:text-open={info.open}>
            {#if info.open}<span class="open-dot" aria-hidden="true"></span>{/if}
            {info.open ? 'Ouverte au guichet' : 'Bientôt ouverte'}
          </span>
        </span>
      </div>

      {#if info.open}
        {#each COLUMNS as col (col)}
          {@const n = lane.counts[col]}
          {@const cards = lane.cards[col].slice(0, maxCards)}
          {@const more = moreHref(lane, col)}
          <div class="cell" role="cell" data-column={col}>
            <span class="col-label" aria-hidden="true">{COLUMN_INFO[col].label}</span>
            <span class="count" class:count-zero={n === 0}>
              <LiveNumber value={n} />
            </span>
            <span class="unit">{col === 'done' ? (n > 1 ? 'articles' : 'article') : n > 1 ? 'tâches' : 'tâche'}</span>
            {#if cards.length > 0}
              <div class="mt-3 grid gap-2">
                {#each cards as card (card.taskId)}
                  <TaskCard {card} column={col} {tone} />
                {/each}
              </div>
            {:else if n === 0 && maxCards > 0}
              <p class="ghost">
                {#if col === 'doing'}
                  Personne pour l’instant · <a href="/join" class="font-semibold text-brand-strong">Prendre une tâche</a>
                {:else if col === 'review'}
                  Rien en attente
                {:else}
                  Aucune pour l’instant
                {/if}
              </p>
            {/if}
            {#if more && n > cards.length && maxCards > 0}
              <a class="more" href={more}>{col === 'todo' ? `Voir les ${formatInt(n)} tâches` : 'Voir les articles'}</a>
            {/if}
            {#if col === 'todo' && lane.waiting > 0 && lane.stage !== 'analyse'}
              <p class="waiting">
                {#if lane.stage === 'traduction'}
                  + {formatInt(lane.waiting)} articles analysés non traduisibles (hors périmètre, à préciser ou texte modifié)
                {:else}
                  + {formatInt(lane.waiting)} articles au niveau {info.from} sans tâche ouverte
                {/if}
              </p>
            {/if}
          </div>
        {/each}
      {:else}
        <div class="cell closed-cell" role="cell">
          <span class="col-label" aria-hidden="true">À prendre · En cours · En relecture</span>
          <p class="ghost-strong">
            Étape pas encore ouverte au guichet.
            {#if lane.waiting > 0}
              <strong>{formatInt(lane.waiting)}</strong> {lane.waiting > 1 ? 'articles l’attendent' : 'article l’attend'} au niveau {info.from}.
            {:else}
              Aucun article ne l’attend encore.
            {/if}
          </p>
        </div>
        <div class="cell" role="cell" data-column="done">
          <span class="col-label" aria-hidden="true">{COLUMN_INFO.done.label}</span>
          <span class="count" class:count-zero={lane.counts.done === 0}><LiveNumber value={lane.counts.done} /></span>
          <span class="unit">{lane.counts.done > 1 ? 'articles' : 'article'}</span>
        </div>
      {/if}
    </div>
  {/each}
</div>

<style>
  .board {
    --b-line: var(--line);
    --b-ink: var(--ink);
    --b-muted: var(--ink-muted);
    --b-cell: var(--surface);
    --b-head: var(--bg);
    --b-open: var(--brand-strong);
    color: var(--b-ink);
    border: 1px solid var(--b-line);
    border-radius: var(--radius-xl);
    overflow: hidden;
    box-shadow: var(--shadow);
  }
  .board-night {
    --b-line: var(--obs-line-strong);
    --b-ink: var(--obs-ink);
    --b-muted: var(--obs-muted);
    --b-cell: var(--obs-bg);
    --b-head: var(--obs-surface);
    --b-open: var(--obs-emerald);
  }
  .board-row {
    display: grid;
    grid-template-columns: minmax(13rem, 1.18fr) repeat(4, minmax(0, 1fr));
    border-top: 1px solid var(--b-line);
  }
  .board-row:first-child {
    border-top: 0;
  }
  .cell {
    padding: 1rem 0.95rem 1.1rem;
    border-left: 1px solid var(--b-line);
    background: var(--b-cell);
    min-width: 0;
  }
  .cell:first-child {
    border-left: 0;
  }
  .head-cell {
    background: var(--b-head);
    font-size: 0.78rem;
    font-weight: 700;
    padding-block: 0.85rem;
  }
  .col-pill {
    display: inline-flex;
    align-items: center;
    padding: 0.2rem 0.6rem;
    border-radius: var(--radius-pill);
    font-size: 0.74rem;
    font-weight: 700;
  }
  .lane-head {
    display: flex;
    gap: 0.75rem;
    align-items: flex-start;
    background: var(--b-head);
  }
  .text-open {
    color: var(--b-open);
  }
  .open-dot {
    width: 0.45rem;
    height: 0.45rem;
    border-radius: var(--radius-pill);
    background: var(--brand-vivid);
  }
  .hint {
    color: var(--b-muted);
  }
  .closed-cell {
    grid-column: span 3;
    display: flex;
    align-items: center;
    background: repeating-linear-gradient(
      -45deg,
      transparent 0 10px,
      color-mix(in oklab, var(--b-line) 45%, transparent) 10px 11px
    );
  }
  .count {
    display: block;
    font-family: var(--font-display);
    font-weight: 800;
    font-size: 1.95rem;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .count-zero {
    color: var(--b-muted);
  }
  .unit {
    display: block;
    margin-top: 0.22rem;
    font-size: 0.74rem;
    color: var(--b-muted);
  }
  .col-label {
    display: none;
  }
  .ghost {
    margin-top: 0.65rem;
    padding: 0.55rem 0.65rem;
    border: 1px dashed var(--b-line);
    border-radius: var(--radius);
    font-size: 0.75rem;
    color: var(--b-muted);
  }
  .ghost-strong {
    font-size: 0.86rem;
    line-height: 1.5;
    color: var(--b-muted);
    max-width: 52ch;
  }
  .ghost-strong strong {
    color: var(--b-ink);
    font-family: var(--font-display);
  }
  .waiting {
    margin-top: 0.65rem;
    font-size: 0.74rem;
    line-height: 1.45;
    color: var(--b-muted);
  }
  .more {
    display: inline-block;
    margin-top: 0.65rem;
    font-size: 0.78rem;
    font-weight: 600;
  }
  @media (max-width: 63.99rem) {
    .board-header {
      display: none;
    }
    .board-row {
      grid-template-columns: minmax(0, 1fr);
    }
    .lane-head {
      border-left: 0;
    }
    .cell {
      border-top: 1px solid var(--b-line);
      border-left: 0;
      display: grid;
      grid-template-columns: 7.5rem auto minmax(0, 1fr);
      column-gap: 0.75rem;
      align-items: baseline;
    }
    .cell > :not(.col-label):not(.count):not(.unit) {
      grid-column: 1 / -1;
    }
    .lane-head {
      display: flex;
    }
    .closed-cell {
      display: block;
    }
    .closed-cell .col-label {
      margin-bottom: 0.35rem;
    }
    .col-label {
      display: block;
      font-size: 0.7rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--b-muted);
    }
  }
</style>
