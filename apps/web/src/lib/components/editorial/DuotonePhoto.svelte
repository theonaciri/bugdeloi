<script lang="ts">
import type { CodeTone, PublicPhoto } from '#lib/photos.ts'

/**
 * Photographie publique traitée en duotone aux couleurs du code (CGI or, CSS ciel, CCH corail,
 * ou encre). Crédit toujours lisible sous l'image en figcaption, jamais plaqué sur la photo.
 */
let {
  photo,
  tone = null,
  height = 'md',
  showCaption = false,
}: {
  photo: PublicPhoto
  tone?: CodeTone | null
  height?: 'sm' | 'md' | 'lg'
  showCaption?: boolean
} = $props()

const activeTone = $derived((tone ?? photo.code).toLowerCase())
</script>

<figure class="duo-wrap">
  <div class="duo-frame" data-tone={activeTone} data-height={height}>
    <img src={photo.src} alt={photo.alt} loading="eager" decoding="sync" />
  </div>
  <figcaption class="duo-credit">
    {#if showCaption}
      <span class="font-semibold text-ink">{photo.caption}</span>
      <span aria-hidden="true">·</span>
    {/if}
    <span>
      Photo :
      <a href={photo.sourceUrl} rel="external noopener" target="_blank">
        {photo.credit} ({photo.license})
      </a>
    </span>
  </figcaption>
</figure>

<style>
  .duo-wrap {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }
  .duo-frame {
    position: relative;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background: var(--code-cgi);
    height: 8.5rem;
  }
  .duo-frame[data-height='sm'] {
    height: 7.25rem;
  }
  .duo-frame[data-height='lg'] {
    height: 12.5rem;
  }
  .duo-frame[data-tone='cgi'] {
    background: var(--code-cgi);
  }
  .duo-frame[data-tone='css'] {
    background: var(--code-css);
  }
  .duo-frame[data-tone='cch'] {
    background: var(--code-cch);
  }
  /* Teinte neutre assez claire pour que la photo reste lisible en mode « multiply ». */
  .duo-frame[data-tone='ink'] {
    background: var(--ink-subtle);
  }
  .duo-frame img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    mix-blend-mode: multiply;
    filter: grayscale(1) contrast(1.15) brightness(1.06);
  }
  .duo-credit {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.35rem;
    font-size: 0.8125rem;
    color: var(--ink-subtle);
    line-height: 1.35;
  }
  .duo-credit a {
    color: var(--ink-muted);
    text-decoration: none;
  }
  .duo-credit a:hover {
    color: var(--brand-strong);
    text-decoration: underline;
  }
</style>
