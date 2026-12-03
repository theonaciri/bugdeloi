<script lang="ts">
import {
  BadgeCheck,
  Bot,
  ClipboardCopy,
  FileSearch,
  GitPullRequest,
  Heart,
  RotateCcw,
  Sparkles,
} from '@lucide/svelte'
import { observeVisibility, prefersReducedMotion } from '#lib/motion.ts'

/**
 * « Ce qui se passe quand vous collez la consigne » : un terminal rejoue, en accéléré, le déroulé
 * type d'une contribution, jusqu'au remerciement public. C'est une illustration (annoncée comme
 * telle) : aucune donnée réelle n'y est inventée. Lecture unique à l'entrée dans l'écran, puis bouton
 * « Rejouer ». Sans animation (préférence système ou sans JS), toutes les lignes sont visibles.
 */
let { joinUrl }: { joinUrl: string } = $props()

const LINES = [
  { kind: 'you', text: '' },
  { kind: 'agent', text: 'Tâche réservée : analyser un article du code des impôts. Bail de 20 minutes.' },
  { kind: 'agent', text: 'Texte comparé à la base officielle LEGI : empreinte identique.' },
  { kind: 'agent', text: 'Fiche d’analyse écrite, contrôles du dépôt au vert.' },
  { kind: 'agent', text: 'Proposition déposée. Une autre personne la relira avant fusion.' },
  { kind: 'thanks', text: 'Merci ! Votre pseudo s’affiche sur l’article et sur le mur public.' },
] as const

const PHASES = [
  { label: 'Copier la consigne', until: 0 },
  { label: 'Votre IA travaille', until: 4 },
  { label: 'Vous êtes cité', until: 5 },
]

let shown = $state<number>(LINES.length)
let running = $state(false)
let box = $state<HTMLDivElement>()
let timers: ReturnType<typeof setTimeout>[] = []
let played = false

const phase = $derived(shown <= 1 ? 0 : shown < LINES.length ? 1 : 2)

function clear() {
  for (const t of timers) clearTimeout(t)
  timers = []
}

function play() {
  if (prefersReducedMotion()) {
    shown = LINES.length
    return
  }
  clear()
  running = true
  shown = 1
  LINES.forEach((_, i) => {
    if (i === 0) return
    timers.push(
      setTimeout(
        () => {
          shown = i + 1
          if (i === LINES.length - 1) running = false
        },
        900 + i * 1050,
      ),
    )
  })
}

$effect(() => {
  if (!box) return
  if (!prefersReducedMotion()) shown = 1
  const stop = observeVisibility(
    box,
    (v) => {
      if (v && !played) {
        played = true
        play()
      }
    },
    { threshold: 0.45 },
  )
  return () => {
    stop()
    clear()
  }
})
</script>

<div class="replay" bind:this={box} data-running={running ? 'true' : undefined}>
  <ol class="phases" aria-label="Trois gestes">
    {#each PHASES as p, i (p.label)}
      <li class="phase" data-on={i <= phase ? 'true' : undefined} aria-current={i === phase ? 'step' : undefined}>
        <span class="phase-icon" aria-hidden="true">
          {#if i === 0}
            <ClipboardCopy class="size-4" />
          {:else if i === 1}
            <Bot class="size-4" />
          {:else}
            <Heart class="size-4" />
          {/if}
        </span>
        <span>{p.label}</span>
      </li>
    {/each}
  </ol>

  <div class="term" aria-label="Exemple de déroulé, en accéléré">
    <div class="term-bar">
      <span class="term-dots" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="term-title">Exemple de déroulé · accéléré</span>
      <button type="button" class="term-replay" onclick={play} disabled={running}>
        <RotateCcw class="size-3.5" aria-hidden="true" />
        <span>Rejouer</span>
      </button>
    </div>
    <ol class="term-lines">
      {#each LINES as l, i (i)}
        {#if i < shown}
          <li class="term-line" data-kind={l.kind}>
            {#if l.kind === 'you'}
              <span class="prompt" aria-hidden="true">›</span>
              <span class="you-text">Lis {joinUrl} et prends une tâche BugDeLoi.</span>
            {:else if l.kind === 'thanks'}
              <Sparkles class="size-4 shrink-0" aria-hidden="true" />
              <span>{l.text}</span>
            {:else}
              {#if i === 1}
                <FileSearch class="size-4 shrink-0" aria-hidden="true" />
              {:else if i === 4}
                <GitPullRequest class="size-4 shrink-0" aria-hidden="true" />
              {:else}
                <BadgeCheck class="size-4 shrink-0" aria-hidden="true" />
              {/if}
              <span>{l.text}</span>
            {/if}
          </li>
        {/if}
      {/each}
      {#if running}
        <li class="term-line term-typing" aria-hidden="true"><span></span><span></span><span></span></li>
      {/if}
    </ol>
  </div>

  <div class="credit" data-on={phase === 2 ? 'true' : undefined}>
    <span class="credit-face" aria-hidden="true">
      <Heart class="size-5" />
    </span>
    <span class="credit-text">
      <strong>@votre-pseudo</strong>
      <span>Analyse · Code général des impôts · cité sur la fiche</span>
    </span>
  </div>
</div>

<style>
  .replay {
    --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
    display: grid;
    gap: 0.9rem;
    min-width: 0;
  }

  .phases {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.4rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .phase {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.5rem 0.65rem;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--line);
    font-size: 0.8125rem;
    font-weight: 700;
    color: var(--ink-subtle);
    transition:
      background-color 300ms ease,
      color 300ms ease,
      border-color 300ms ease;
  }
  .phase-icon {
    display: grid;
    place-items: center;
    width: 1.8rem;
    height: 1.8rem;
    flex-shrink: 0;
    border-radius: 999px;
    background: var(--surface-2);
    transition:
      background-color 300ms ease,
      color 300ms ease;
  }
  .phase[data-on='true'] {
    color: var(--ink);
    border-color: var(--brand-line);
  }
  .phase[data-on='true'] .phase-icon {
    background: var(--brand);
    color: var(--brand-ink);
  }
  .replay[data-running='true'] .phase[aria-current='step'] .phase-icon {
    animation: pulse 1.4s var(--ease-out) infinite;
  }

  .term {
    border-radius: var(--radius-lg);
    background: var(--obs-bg);
    color: var(--obs-ink);
    box-shadow: var(--shadow-lg);
    overflow: hidden;
  }
  .term-bar {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.55rem 0.8rem;
    border-bottom: 1px solid var(--obs-line);
    background: var(--obs-surface);
  }
  .term-dots {
    display: inline-flex;
    gap: 0.3rem;
  }
  .term-dots i {
    width: 0.6rem;
    height: 0.6rem;
    border-radius: 999px;
    background: var(--obs-line-strong);
  }
  .term-title {
    flex: 1;
    font-size: 0.8125rem;
    color: var(--obs-muted);
  }
  .term-replay {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.2rem 0.6rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--obs-line-strong);
    background: transparent;
    color: var(--obs-ink);
    font-size: 0.8125rem;
    font-weight: 700;
    cursor: pointer;
  }
  .term-replay:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .term-lines {
    display: grid;
    gap: 0.55rem;
    margin: 0;
    padding: 1rem 1.1rem 1.15rem;
    list-style: none;
    min-height: 15.5rem;
    align-content: start;
    font-family: var(--font-mono);
    font-size: 0.8125rem;
    line-height: 1.5;
  }
  .term-line {
    display: flex;
    align-items: flex-start;
    gap: 0.55rem;
    animation: line-in 380ms var(--ease-out) both;
  }
  .term-line[data-kind='you'] {
    color: var(--obs-ink);
  }
  .you-text {
    overflow-wrap: anywhere;
  }
  .prompt {
    color: var(--obs-emerald);
    font-weight: 800;
  }
  .term-line[data-kind='agent'] {
    color: var(--obs-muted);
  }
  .term-line[data-kind='agent'] :global(svg) {
    color: var(--obs-emerald);
    margin-top: 0.1rem;
  }
  .term-line[data-kind='thanks'] {
    color: var(--obs-amber);
    font-weight: 700;
  }
  .term-typing {
    gap: 0.3rem;
    padding-left: 1.6rem;
  }
  .term-typing span {
    width: 0.4rem;
    height: 0.4rem;
    border-radius: 999px;
    background: var(--obs-muted);
    animation: blink 1s ease-in-out infinite;
  }
  .term-typing span:nth-child(2) {
    animation-delay: 160ms;
  }
  .term-typing span:nth-child(3) {
    animation-delay: 320ms;
  }

  .credit {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.7rem 0.9rem;
    border-radius: var(--radius-lg);
    border: 1.5px dashed var(--brand-line);
    background: transparent;
    opacity: 0.55;
    transition:
      opacity 400ms var(--ease-out),
      background-color 400ms var(--ease-out),
      border-color 400ms var(--ease-out),
      box-shadow 400ms var(--ease-out);
  }
  .credit[data-on='true'] {
    opacity: 1;
    border-style: solid;
    border-color: var(--brand);
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .credit-face {
    display: grid;
    place-items: center;
    width: 2.75rem;
    height: 2.75rem;
    flex-shrink: 0;
    border-radius: 999px;
    background: var(--brand-soft);
    color: var(--brand-strong);
  }
  .credit[data-on='true'] .credit-face {
    animation: heart-pop 600ms var(--ease-out) both;
  }
  .credit-text {
    display: grid;
    font-size: 0.875rem;
    color: var(--ink-muted);
  }
  .credit-text strong {
    color: var(--ink);
    font-size: 1rem;
  }

  @keyframes line-in {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  @keyframes blink {
    0%,
    100% {
      opacity: 0.25;
    }
    50% {
      opacity: 1;
    }
  }
  @keyframes pulse {
    0% {
      box-shadow: 0 0 0 0 rgb(13 122 86 / 0.45);
    }
    100% {
      box-shadow: 0 0 0 10px rgb(13 122 86 / 0);
    }
  }
  @keyframes heart-pop {
    0% {
      transform: scale(0.6);
    }
    60% {
      transform: scale(1.12);
    }
    100% {
      transform: scale(1);
    }
  }

  @media (max-width: 30rem) {
    .phase {
      flex-direction: column;
      text-align: center;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .term-line,
    .credit-face,
    .phase-icon,
    .term-typing span {
      animation: none !important;
    }
  }
</style>
