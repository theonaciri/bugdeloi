<script lang="ts">
import { relativeTime } from '#lib/format.ts'
import type { BoardCard, Column } from '#lib/work.ts'

/** Carte condensée en une ligne pour le tableau /live : avatar 20 px, article, horodatage relatif. */
let { card, column, tone = 'paper' }: { card: BoardCard; column: Column; tone?: 'paper' | 'night' } = $props()

const cleanHandle = $derived(card.handle ? card.handle.replace(/^@/, '').trim() : null)
</script>

<a href={`/taches/${card.taskId}`} class="task-card" class:task-card-night={tone === 'night'}>
  {#if cleanHandle}
    <img
      src={`/a/${encodeURIComponent(cleanHandle)}/avatar`}
      alt={`@${cleanHandle}`}
      title={`@${cleanHandle}${card.family ? ` · ${card.family}` : ''}`}
      width="20"
      height="20"
      class="tc-avatar"
      loading="eager"
      decoding="sync"
    />
  {/if}
  <span class="tc-label">{card.label}</span>
  {#if card.since && column !== 'todo'}
    <span class="tc-time tabular">{relativeTime(card.since)}</span>
  {/if}
</a>

<style>
  .task-card {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.7rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    color: var(--ink);
    text-decoration: none;
    transition:
      border-color 140ms ease,
      background-color 140ms ease;
    min-width: 0;
  }
  .task-card:hover {
    border-color: var(--brand);
    background: var(--bg);
    text-decoration: none;
  }
  .tc-avatar {
    width: 1.25rem;
    height: 1.25rem;
    border-radius: var(--radius-pill);
    object-fit: cover;
    flex-shrink: 0;
  }
  .tc-label {
    font-family: var(--font-display);
    font-size: 0.875rem;
    font-weight: 700;
    min-width: 0;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tc-time {
    font-size: 0.8125rem;
    color: var(--ink-subtle);
    flex-shrink: 0;
  }
  .task-card-night {
    background: var(--obs-surface);
    border-color: var(--obs-line-strong);
    color: var(--obs-ink);
  }
  .task-card-night:hover {
    border-color: var(--obs-emerald);
  }
  .task-card-night .tc-time {
    color: var(--obs-muted);
  }
</style>
