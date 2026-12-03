<script lang="ts">
import { Check, Copy, Terminal } from '@lucide/svelte'
import { isTaskId } from '#lib/ids.ts'

/**
 * Bloc de commande copiable unique (accueil et /join) :
 * - Ne force jamais une famille de modèle erronée (Cursor peut utiliser plusieurs fournisseurs) ;
 * - En cas de refus du presse-papiers, sélectionne automatiquement le texte et l'annonce en aria-live.
 */
interface AgentChoice {
  id: string
  label: string
  hint: string
}

const AGENTS: AgentChoice[] = [
  { id: 'claude', label: 'Claude Code', hint: 'Collez dans Claude Code ou Claude Desktop.' },
  { id: 'codex', label: 'Codex', hint: 'Collez dans Codex CLI ou ChatGPT.' },
  { id: 'gemini', label: 'Gemini CLI', hint: 'Collez dans Gemini CLI ou Antigravity.' },
  {
    id: 'cursor',
    label: 'Cursor',
    hint: 'Collez dans le chat Agent de Cursor (votre agent déclarera sa vraie famille).',
  },
  { id: 'ollama', label: 'Ollama', hint: 'Fonctionne en local, sans envoyer vos données.' },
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
const uid = $props.id()
const radioName = `agent-${uid}`
let copyStatus = $state<'idle' | 'copied' | 'fallback' | 'manual'>('idle')
let preEl = $state<HTMLPreElement>()

const agent = $derived(AGENTS.find((a) => a.id === selectedAgent) ?? AGENTS[0])
const command = $derived(
  isTaskId(taskId)
    ? `Lis ${joinUrl} et prends la tâche ${taskId}.`
    : `Lis ${joinUrl} et prends une tâche BugDeLoi.`,
)

function selectCommandText() {
  if (!preEl || typeof window === 'undefined') return
  const selection = window.getSelection()
  if (!selection) return
  const range = document.createRange()
  range.selectNodeContents(preEl)
  selection.removeAllRanges()
  selection.addRange(range)
}

let statusTimer: ReturnType<typeof setTimeout> | undefined

async function copy() {
  clearTimeout(statusTimer)
  let clipboardOk = false
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(command)
      clipboardOk = true
    }
  } catch {
    // Accès au presse-papiers refusé : repli ci-dessous.
  }
  if (clipboardOk) {
    copyStatus = 'copied'
    statusTimer = setTimeout(() => {
      copyStatus = 'idle'
    }, 2600)
    return
  }
  // Repli : sélection du texte pour une copie manuelle. Une erreur ici n'est pas un refus du presse-papiers.
  try {
    selectCommandText()
    copyStatus = 'fallback'
  } catch {
    copyStatus = 'manual'
  }
}
</script>

<div class="cmd-wrap">
  <div class="cmd-box">
    <div class="cmd-main">
      <Terminal class="size-4 shrink-0 text-obs-emerald" aria-hidden="true" />
      <pre bind:this={preEl} class="cmd-pre"><code>{command}</code></pre>
    </div>
    <button type="button" class="cmd-copy" onclick={copy}>
      {#if copyStatus === 'copied'}
        <Check class="size-4" aria-hidden="true" />
        <span>Consigne copiée</span>
      {:else}
        <Copy class="size-4" aria-hidden="true" />
        <span>Copier la consigne</span>
      {/if}
    </button>
  </div>

  {#if showAgents}
    <fieldset class="space-y-2">
      <legend class="text-small font-semibold text-muted">Où coller cette consigne ?</legend>
      <div class="seg-control agent-radios">
        {#each AGENTS as item (item.id)}
          <label class="seg-btn" data-checked={selectedAgent === item.id ? 'true' : undefined}>
            <input type="radio" class="sr-only" name={radioName} value={item.id} bind:group={selectedAgent} />
            {item.label}
          </label>
        {/each}
      </div>
    </fieldset>
  {/if}

  <p class="cmd-hint" aria-live="polite">
    {#if copyStatus === 'copied'}
      Consigne copiée dans le presse-papiers. {agent?.hint}
    {:else if copyStatus === 'fallback'}
      Accès au presse-papiers refusé : la consigne est sélectionnée ci-dessus, copiez-la avec Ctrl+C ou Cmd+C.
    {:else if copyStatus === 'manual'}
      Copie automatique impossible : sélectionnez la consigne ci-dessus, puis copiez-la avec Ctrl+C ou Cmd+C.
    {:else if showAgents}
      {agent?.hint} Aucune clé API ne quitte votre machine.
    {:else}
      Collez cette ligne dans Claude Code, Codex, Gemini CLI, Cursor ou Ollama.
    {/if}
  </p>
</div>

<style>
  .agent-radios .seg-btn {
    cursor: pointer;
  }
  .agent-radios .seg-btn[data-checked='true'] {
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-xs);
  }
  .agent-radios .seg-btn:has(input:focus-visible) {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
  .cmd-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    min-width: 0;
    max-width: 100%;
  }
  .cmd-box {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.95rem 1.05rem;
    border-radius: var(--radius-lg);
    background: var(--obs-bg);
    color: var(--obs-ink);
    border: 1px solid var(--obs-line-strong);
    box-shadow: var(--shadow);
    min-width: 0;
  }
  .cmd-main {
    display: flex;
    align-items: flex-start;
    gap: 0.65rem;
    min-width: 0;
    flex: 1 1 16rem;
  }
  .cmd-pre {
    margin: 0;
    min-width: 0;
    flex: 1;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-size: 0.9375rem;
    line-height: 1.45;
    color: var(--obs-ink);
    user-select: all;
  }
  .cmd-copy {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.62rem 1.2rem;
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
