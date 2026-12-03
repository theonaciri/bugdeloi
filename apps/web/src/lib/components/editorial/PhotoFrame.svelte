<script lang="ts">
import { ExternalLink } from '@lucide/svelte'
import type { Snippet } from 'svelte'
import type { PublicPhoto } from '#lib/photos.ts'
import { cn } from '#lib/utils/cn.ts'

let {
  photo,
  aspect = 'wide',
  showCaption = false,
  class: className = '',
  overlay,
}: {
  photo: PublicPhoto
  aspect?: 'hero' | 'wide' | 'card' | 'tall'
  showCaption?: boolean
  class?: string
  overlay?: Snippet
} = $props()

const aspectClass = $derived(
  aspect === 'hero'
    ? 'aspect-[4/3] sm:aspect-[16/11]'
    : aspect === 'card'
      ? 'aspect-[16/10]'
      : aspect === 'tall'
        ? 'aspect-[4/5]'
        : 'aspect-[16/9]',
)
</script>

<figure class={cn('photo-frame group relative overflow-hidden rounded-[var(--radius-xl)] bg-surface-2', className)}>
  <div class={cn('relative w-full overflow-hidden', aspectClass)}>
    <img
      src={photo.src}
      alt={photo.alt}
      class="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
    />
    <div class="photo-vignette pointer-events-none absolute inset-0" aria-hidden="true"></div>

    {#if overlay}
      <div class="absolute inset-x-0 bottom-0 z-10 p-4 sm:p-5">
        {@render overlay()}
      </div>
    {/if}

    <a
      href={photo.sourceUrl}
      rel="external noopener"
      target="_blank"
      title={`Source Wikimedia Commons : ${photo.credit} (${photo.license})`}
      class="credit-pill absolute right-3 top-3 z-10 inline-flex items-center gap-1 rounded-[var(--radius-pill)] px-2.5 py-1 text-[0.72rem] font-medium no-underline backdrop-blur-md transition-opacity"
    >
      <span>{photo.credit} · {photo.license}</span>
      <ExternalLink class="size-3 shrink-0" aria-hidden="true" />
    </a>
  </div>

  {#if showCaption}
    <figcaption class="flex items-baseline justify-between gap-3 border-t border-line bg-surface px-4 py-2.5 text-xs text-muted">
      <span><strong class="font-semibold text-ink">{photo.title}</strong> : {photo.caption}</span>
    </figcaption>
  {/if}
</figure>

<style>
  .photo-vignette {
    background: linear-gradient(
      to top,
      rgb(20 21 28 / 0.62) 0%,
      rgb(20 21 28 / 0.16) 42%,
      rgb(20 21 28 / 0.08) 100%
    );
  }
  .credit-pill {
    background: rgb(20 21 28 / 0.62);
    color: #f8f9fc;
    border: 1px solid rgb(255 255 255 / 0.22);
  }
  .credit-pill:hover {
    background: rgb(20 21 28 / 0.84);
    color: #ffffff;
  }
</style>
