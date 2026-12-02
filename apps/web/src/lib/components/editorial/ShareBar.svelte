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

const shareUrl = $derived(path ? `${page.url.origin}${path}` : page.url.href)
const blueskyHref = $derived(
  `https://bsky.app/intent/compose?text=${encodeURIComponent(`${text} ${shareUrl}`)}`,
)
const linkedinHref = $derived(
  `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`,
)

async function shareOrCopy() {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url: shareUrl })
      return
    } catch {
      // L'utilisateur a annulé ou le navigateur bloque : on copie le lien.
    }
  }
  await copyLink()
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(`${text}\n${shareUrl}`)
    copied = true
    setTimeout(() => {
      copied = false
    }, 2200)
  } catch {
    copied = false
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
</div>

<style>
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
