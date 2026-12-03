<script lang="ts">
import { Check, Copy, ExternalLink, Share2 } from '@lucide/svelte'
import { tick } from 'svelte'
import { page } from '$app/state'

/**
 * Bouton de partage unique : utilise navigator.share quand disponible, sinon ouvre un petit
 * panneau discret (copier le lien, Bluesky, LinkedIn, Mastodon). Jamais 4 pilules dans un en-tête.
 */
let {
  title,
  text,
  path = null,
  label = 'Partager',
  inverted = false,
}: {
  title: string
  text: string
  path?: string | null
  label?: string
  inverted?: boolean
} = $props()

let open = $state(false)
let copied = $state(false)
let copyFailed = $state(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
let offerOptions = $state(false)
let wrapEl = $state<HTMLDivElement>()

const url = $derived(path ? `${page.url.origin}${path}` : page.url.href)
const blueskyHref = $derived(`https://bsky.app/intent/compose?text=${encodeURIComponent(`${text}\n${url}`)}`)
const linkedinHref = $derived(
  `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
)
const mastodonHref = $derived(
  `https://mastodonshare.com/?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`,
)

/** Vrai si l'utilisateur a lui-même fermé la feuille de partage native. */
function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

async function triggerShare() {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url })
      return
    } catch (err) {
      // AbortError couvre l'annulation comme l'absence de cible de partage : on ne déclenche rien,
      // mais un bouton « Autres options » reste proposé. Autre échec : menu de secours.
      if (isAbort(err)) {
        offerOptions = true
        return
      }
    }
  }
  open = !open
}

/** Ouverture explicite après AbortError : le bouton disparaît, le focus va sur la première option. */
async function openOptions() {
  open = true
  await tick()
  wrapEl?.querySelector<HTMLElement>('.share-popover .share-item')?.focus()
}

/** Fermeture du menu : Échap (focus rendu au bouton) ou clic en dehors. */
$effect(() => {
  if (!open) return
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    open = false
    wrapEl?.querySelector<HTMLButtonElement>('.share-trigger')?.focus()
  }
  const onPointer = (e: PointerEvent) => {
    if (wrapEl && !wrapEl.contains(e.target as Node)) open = false
  }
  document.addEventListener('keydown', onKey)
  document.addEventListener('pointerdown', onPointer)
  return () => {
    document.removeEventListener('keydown', onKey)
    document.removeEventListener('pointerdown', onPointer)
  }
})

async function copyLink() {
  try {
    await navigator.clipboard.writeText(url)
    copied = true
    copyFailed = false
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      copied = false
    }, 2200)
  } catch {
    // Presse-papiers refusé : on affiche le lien à copier à la main.
    copied = false
    copyFailed = true
  }
}
</script>

<div class="share-wrap" bind:this={wrapEl} data-inverted={inverted ? 'true' : undefined}>
  <button
    type="button"
    class="share-trigger"
    aria-expanded={open}
    onclick={triggerShare}
  >
    <Share2 class="size-4" aria-hidden="true" />
    <span>{label}</span>
  </button>
  {#if offerOptions && !open}
    <button type="button" class="share-more" onclick={openOptions}>Autres options de partage</button>
  {/if}

  {#if open}
    <div class="share-popover" role="region" aria-label="Options de partage">
      <button type="button" class="share-item" onclick={copyLink}>
        {#if copied}
          <Check class="size-4 text-brand" aria-hidden="true" />
          <span>Lien copié</span>
        {:else}
          <Copy class="size-4" aria-hidden="true" />
          <span>Copier le lien</span>
        {/if}
      </button>
      {#if copyFailed}
        <label class="copy-fallback">
          <span>Copie impossible : sélectionnez le lien</span>
          <input type="text" readonly value={url} onfocus={(e) => e.currentTarget.select()} />
        </label>
      {/if}
      <span class="sr-only" aria-live="polite">{copied ? 'Lien copié.' : copyFailed ? 'Copie impossible, lien affiché.' : ''}</span>
      <a href={blueskyHref} target="_blank" rel="external noopener" class="share-item" onclick={() => (open = false)}>
        <ExternalLink class="size-3.5" aria-hidden="true" />
        <span>Bluesky</span>
      </a>
      <a href={linkedinHref} target="_blank" rel="external noopener" class="share-item" onclick={() => (open = false)}>
        <ExternalLink class="size-3.5" aria-hidden="true" />
        <span>LinkedIn</span>
      </a>
      <a href={mastodonHref} target="_blank" rel="external noopener" class="share-item" onclick={() => (open = false)}>
        <ExternalLink class="size-3.5" aria-hidden="true" />
        <span>Mastodon</span>
      </a>
    </div>
  {/if}
</div>

<style>
  .share-more {
    margin-left: 0.5rem;
    font-size: 0.8125rem;
    font-weight: 700;
    color: var(--brand-strong);
    text-decoration: underline;
    background: none;
    cursor: pointer;
  }
  .copy-fallback {
    display: grid;
    gap: 0.3rem;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--ink);
  }
  .copy-fallback input {
    width: 100%;
    min-width: 12rem;
    padding: 0.35rem 0.5rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line-strong);
    background: var(--surface);
    font-family: var(--font-mono);
    font-size: 0.8125rem;
  }
  .share-wrap {
    position: relative;
    display: inline-flex;
  }
  .share-trigger {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.45rem 0.9rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--line-strong);
    background: var(--surface);
    color: var(--ink);
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
    transition:
      background-color 140ms ease,
      border-color 140ms ease;
  }
  .share-trigger:hover {
    background: var(--surface-2);
    border-color: var(--ink);
  }
  .share-wrap[data-inverted='true'] .share-trigger {
    background: var(--band-ink-surface);
    border-color: var(--band-ink-line);
    color: var(--band-ink-fg);
  }
  .share-wrap[data-inverted='true'] .share-trigger:hover {
    border-color: var(--band-ink-fg);
  }
  .share-popover {
    position: absolute;
    bottom: calc(100% + 0.5rem);
    right: 0;
    z-index: 30;
    min-width: 11.5rem;
    padding: 0.35rem;
    border-radius: var(--radius-lg);
    border: 1px solid var(--line-strong);
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-lg);
    display: grid;
    gap: 0.15rem;
  }
  .share-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.7rem;
    border-radius: var(--radius-sm);
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--ink);
    text-decoration: none;
    background: transparent;
    cursor: pointer;
    text-align: left;
  }
  .share-item:hover {
    background: var(--surface-2);
    color: var(--brand-strong);
    text-decoration: none;
  }
</style>
