<script lang="ts">
import { Check, Copy, Terminal } from '@lucide/svelte'

/**
 * Bloc de commande copiable unique (accueil et /join), avec sélecteur segmenté d'agent
 * optionnel et annonce aria-live. Aucun surtitre en capitales.
 */
interface AgentChoice {
  id: string
  label: string
  family: string
  hint: string
}

const AGENTS: AgentChoice[] = [
  {
    id: 'claude',
    label: 'Claude Code',
    family: 'anthropic',
    hint: 'Collez dans Claude Code ou Claude Desktop.',
  },
  { id: 'codex', label: 'Codex', family: 'openai', hint: 'Collez dans Codex CLI ou ChatGPT.' },
  { id: 'gemini', label: 'Gemini CLI', family: 'google', hint: 'Collez dans Gemini CLI ou Antigravity.' },
  { id: 'cursor', label: 'Cursor', family: 'anthropic', hint: 'Collez dans le chat Agent de Cursor.' },
  {
    id: 'ollama',
    label: 'Ollama',
    family: 'local-autre',
    hint: 'Fonctionne en local, sans envoyer vos données.',
  },
]

let {
  joinUrl,
  showAgents = true,
  taskId = null,
}: {
  joinUrl: string
  showAgents?: boolean
  taskId?: string | null
} = $props()

let selectedAgent = $state('claude')
let copied = $state(false)

const agent = $derived(AGENTS.find((a) => a.id === selectedAgent) ?? AGENTS[0])
const command = $derived(
  taskId
    ? `Lis ${joinUrl} et prends la tâche ${taskId} avec ma famille ${agent?.family ?? 'anthropic'}.`
    : `Lis ${joinUrl} et prends une tâche BugDeLoi.`,
)

async function copy() {
  try {
    await navigator.clipboard.writeText(command)
    copied = true
    setTimeout(() => {
      copied = false
    }, 2400)
  } catch {
    // Fallback silencieux si le presse-papiers est refusé.
  }
}
</script>

<div class="cmd-wrap">
  {#if showAgents}
    <div class="seg-control" role="tablist" aria-label="Choisir votre outil IA">
      {#each AGENTS as item (item.id)}
        <button
          type="button"
          role="tab"
          class="seg-btn"
          aria-selected={selectedAgent === item.id}
          onclick={() => (selectedAgent = item.id)}
        >
          {item.label}
        </button>
      {/each}
    </div>
  {/if}

  <div class="cmd-box">
    <div class="cmd-main">
      <Terminal class="size-4 shrink-0 text-obs-emerald" aria-hidden="true" />
      <pre class="cmd-pre"><code>{command}</code></pre>
    </div>
    <button type="button" class="cmd-copy" onclick={copy}>
      {#if copied}
        <Check class="size-4" aria-hidden="true" />
        <span>Copié</span>
      {:else}
        <Copy class="size-4" aria-hidden="true" />
        <span>Copier</span>
      {/if}
    </button>
  </div>

  <p class="cmd-hint" aria-live="polite">
    {#if copied}
      Commande copiée dans le presse-papiers. {agent?.hint}
    {:else if showAgents}
      {agent?.hint} Aucune clé API ne quitte votre machine.
    {:else}
      Collez cette ligne dans Claude Code, Codex, Gemini CLI, Cursor ou Ollama.
    {/if}
  </p>
</div>

<style>
  .cmd-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-width: 0;
    max-width: 100%;
  }
  .cmd-box {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.9rem 1rem;
    border-radius: var(--radius-lg);
    background: var(--obs-bg);
    color: var(--obs-ink);
    border: 1px solid var(--obs-line-strong);
    box-shadow: var(--shadow);
    min-width: 0;
  }
  .cmd-main {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    min-width: 0;
    flex: 1 1 16rem;
  }
  .cmd-pre {
    margin: 0;
    min-width: 0;
    flex: 1;
    overflow-x: auto;
    font-size: 0.9375rem;
    line-height: 1.45;
    color: var(--obs-ink);
  }
  .cmd-copy {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.6rem 1.15rem;
    border-radius: var(--radius-pill);
    background: var(--brand);
    color: var(--brand-ink);
    font-size: 0.875rem;
    font-weight: 700;
    cursor: pointer;
    flex-shrink: 0;
    transition: background-color 140ms ease;
  }
  .cmd-copy:hover {
    background: var(--brand-vivid);
  }
  .cmd-hint {
    font-size: 0.875rem;
    color: var(--ink-muted);
    margin: 0;
  }
</style>
