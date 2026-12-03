<script lang="ts">
import { Check, Link2, Share2 } from '@lucide/svelte'
import { page } from '$app/state'

/**
 * Barre de partage citoyen sans aucun traceur ni script tiers.
 * Utilise l'API Web Share quand disponible, ou copie instantanément l'URL + message dans le presse-papiers.
 */
let {
  title,
  text,
  path = null,
  compact = false,
}: {
  title: string
  text: string
  path?: string | null
  compact?: boolean
} = $props()

let copied = $state(false)
let copyFailed = $state(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
let offerCopy = $state(false)

const shareUrl = $derived(path ? `${page.url.origin}${path}` : page.url.href)
const blueskyHref = $derived(
  `https://bsky.app/intent/compose?text=${encodeURIComponent(`${text} ${shareUrl}`)}`,
)
const linkedinHref = $derived(
  `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`,
)

/** Vrai si l'utilisateur a lui-même fermé la feuille de partage native. */
function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

async function shareOrCopy() {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url: shareUrl })
      return
    } catch (err) {
      // AbortError couvre l'annulation comme l'absence de cible : pas de copie automatique, mais un
      // bouton explicite « Copier le lien » apparaît (même en mode compact). Autre échec : copie.
      if (isAbort(err)) {
        offerCopy = true
        return
      }
    }
  }
  await copyLink()
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(`${text}\n${shareUrl}`)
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

<div class="share-bar" class:compact>
  <button type="button" onclick={shareOrCopy} class="share-btn share-primary">
    {#if copied}
      <Check class="size-3.5" aria-hidden="true" />
      <span>Lien copié</span>
    {:else}
      <Share2 class="size-3.5" aria-hidden="true" />
      <span>Partager</span>
    {/if}
  </button>

  {#if compact && offerCopy}
    <button type="button" onclick={copyLink} class="share-btn">
      <Link2 class="size-3.5" aria-hidden="true" />
      <span>{copied ? 'Copié' : 'Copier le lien'}</span>
    </button>
  {/if}

  {#if !compact}
    <button type="button" onclick={copyLink} class="share-btn">
      <Link2 class="size-3.5" aria-hidden="true" />
      <span>{copied ? 'Copié' : 'Copier le lien'}</span>
    </button>
    <a href={blueskyHref} rel="external noopener" target="_blank" class="share-btn no-underline">
      Bluesky ↗
    </a>
    <a href={linkedinHref} rel="external noopener" target="_blank" class="share-btn no-underline">
      LinkedIn ↗
    </a>
  {/if}
  {#if copyFailed}
    <label class="copy-fallback">
      <span>Copie impossible : sélectionnez le lien</span>
      <input type="text" readonly value={shareUrl} onfocus={(e) => e.currentTarget.select()} />
    </label>
  {/if}
  <span class="sr-only" aria-live="polite">{copied ? 'Lien copié.' : copyFailed ? 'Copie impossible, lien affiché.' : ''}</span>
</div>

<style>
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
  .share-bar {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
  }
  .share-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.42rem 0.8rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--line-strong);
    background: var(--surface);
    color: var(--ink);
    font-size: 0.8rem;
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    text-decoration: none;
    transition:
      background-color 140ms ease,
      border-color 140ms ease,
      color 140ms ease;
  }
  .share-btn:hover {
    background: var(--surface-2);
    border-color: var(--ink);
    color: var(--ink);
  }
  .share-primary {
    border-color: var(--brand-line);
    background: var(--brand-soft);
    color: var(--brand-strong);
  }
  .share-primary:hover {
    background: var(--brand);
    border-color: var(--brand);
    color: var(--brand-ink);
  }
  .compact .share-btn {
    padding: 0.32rem 0.68rem;
    font-size: 0.76rem;
  }
</style>
