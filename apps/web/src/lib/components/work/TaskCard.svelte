<script lang="ts">
import { AuthorChip } from '#lib/components/editorial/index.ts'
import { relativeTime } from '#lib/format.ts'
import type { BoardCard, Column } from '#lib/work.ts'

/** Une tâche sur le tableau : l'article, l'auteur (avatar + famille IA) et depuis quand. */
let { card, column, tone = 'paper' }: { card: BoardCard; column: Column; tone?: 'paper' | 'night' } = $props()

const verb: Record<Column, string> = {
  todo: '',
  doing: 'réservée',
  review: 'déposée',
  done: 'intégrée',
}
</script>

<a href={`/taches/${card.taskId}`} class="task-card" class:task-card-night={tone === 'night'}>
  <span class="block font-display text-[0.94rem] font-bold leading-snug [overflow-wrap:anywhere]">
    {card.label}
  </span>

  {#if card.handle}
    <span class="mt-2 block">
      <AuthorChip handle={card.handle} family={card.family} size="sm" linked={false} />
    </span>
  {/if}

  {#if card.since && column !== 'todo'}
    <span class="meta mt-1.5 block text-[0.73rem] leading-snug">
      {verb[column]} {relativeTime(card.since)}
    </span>
  {/if}
</a>

<style>
  .task-card {
    display: block;
    padding: 0.7rem 0.8rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    color: var(--ink);
    text-decoration: none;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 150ms ease,
      transform 160ms cubic-bezier(0.16, 1, 0.3, 1),
      box-shadow 160ms ease;
    min-width: 0;
  }
  .meta {
    color: var(--ink-muted);
  }
  .task-card-night .meta {
    color: var(--obs-muted);
  }
  .task-card:hover {
    border-color: var(--brand);
    transform: translateY(-1px);
    box-shadow: var(--shadow);
  }
  .task-card-night {
    background: var(--obs-surface);
    border-color: var(--obs-line-strong);
    color: var(--obs-ink);
  }
  .task-card-night:hover {
    border-color: var(--obs-emerald);
  }
</style>
