<script lang="ts">
import {
  type AvatarTone,
  familyMeta,
  handleInitials,
  handleTone,
  INSTITUTIONAL_ACTORS,
  type InstitutionalActor,
} from '#lib/authors.ts'

/**
 * Identifie clairement l'auteur d'une contribution : citoyen (@pseudo GitHub cliquable vers /a/<pseudo>),
 * famille de modèle IA utilisée (Anthropic, OpenAI, Google, Mistral…), ou source institutionnelle
 * (LEGI, Inria, OpenFisca, DGFiP, Catala).
 */
let {
  handle = null,
  family = null,
  institution = null,
  roleLabel = null,
  size = 'md',
  linked = true,
}: {
  handle?: string | null
  family?: string | null
  institution?: keyof typeof INSTITUTIONAL_ACTORS | null
  roleLabel?: string | null
  size?: 'sm' | 'md' | 'lg'
  linked?: boolean
} = $props()

const actor: InstitutionalActor | null = $derived(
  institution ? (INSTITUTIONAL_ACTORS[institution] ?? null) : null,
)
const fam = $derived(familyMeta(family))
const cleanHandle = $derived(handle ? handle.replace(/^@/, '').trim() : null)
const tone: AvatarTone | 'neutral' = $derived(
  actor ? actor.tone : cleanHandle ? handleTone(cleanHandle) : fam ? fam.tone : 'neutral',
)
const initials = $derived(actor ? actor.initials : cleanHandle ? handleInitials(cleanHandle) : 'IA')
const displayName = $derived(actor ? actor.name : cleanHandle ? `@${cleanHandle}` : 'Contributeur citoyen')
const subtitle = $derived(roleLabel ?? actor?.role ?? null)
</script>

<span class="author-chip" data-size={size}>
  <span class="avatar" data-tone={tone} aria-hidden="true">
    {initials}
  </span>

  <span class="author-info">
    {#if cleanHandle && linked && !actor}
      <a href={`/a/${encodeURIComponent(cleanHandle)}`} class="author-name author-link">{displayName}</a>
    {:else}
      <span class="author-name">{displayName}</span>
    {/if}

    {#if subtitle}
      <span class="author-role">{subtitle}</span>
    {/if}
  </span>

  {#if fam}
    <span class="fam-pill" data-tone={fam.tone} title={`Famille de modèle déclarée : ${fam.label}`}>
      <svg class="fam-glyph" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
        {#if fam.glyph === 'spark'}
          <path d="M8 1.5L9.8 6.2L14.5 8L9.8 9.8L8 14.5L6.2 9.8L1.5 8L6.2 6.2Z" fill="currentColor" />
        {:else if fam.glyph === 'orbit'}
          <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8" />
          <circle cx="8" cy="8" r="2.1" fill="currentColor" />
        {:else if fam.glyph === 'prism'}
          <path d="M8 1.8L14 13H2Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
        {:else if fam.glyph === 'wind'}
          <path d="M2 5.5h8.5M2 8.5h12M4.5 11.5h7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        {:else if fam.glyph === 'human'}
          <circle cx="8" cy="5.2" r="2.7" fill="currentColor" />
          <path d="M3 13.5c.8-2.6 2.7-4 5-4s4.2 1.4 5 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        {:else}
          <rect x="3" y="3" width="10" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8" />
        {/if}
      </svg>
      <span>{fam.short}</span>
    </span>
  {/if}
</span>

<style>
  .author-chip {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    min-width: 0;
  }
  .avatar {
    display: inline-grid;
    place-items: center;
    width: 1.9rem;
    height: 1.9rem;
    border-radius: var(--radius-pill);
    font-family: var(--font-display);
    font-weight: 800;
    font-size: 0.72rem;
    letter-spacing: -0.02em;
    flex: none;
    border: 2px solid var(--surface);
    box-shadow: 0 2px 6px -2px rgb(20 21 28 / 0.22);
  }
  .author-chip[data-size='sm'] .avatar {
    width: 1.55rem;
    height: 1.55rem;
    font-size: 0.65rem;
  }
  .author-chip[data-size='lg'] .avatar {
    width: 2.6rem;
    height: 2.6rem;
    font-size: 0.92rem;
  }
  .avatar[data-tone='emerald'] {
    background: var(--brand);
    color: var(--brand-ink);
  }
  .avatar[data-tone='sky'] {
    background: var(--sky);
    color: #ffffff;
  }
  .avatar[data-tone='amber'] {
    background: var(--amber);
    color: #ffffff;
  }
  .avatar[data-tone='coral'] {
    background: var(--coral);
    color: #ffffff;
  }
  .avatar[data-tone='indigo'] {
    background: var(--indigo);
    color: #ffffff;
  }
  .avatar[data-tone='gold'] {
    background: var(--gold);
    color: #ffffff;
  }
  .avatar[data-tone='neutral'] {
    background: var(--ink);
    color: var(--surface);
  }
  .author-info {
    display: inline-flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.15;
  }
  .author-name {
    font-weight: 700;
    font-size: 0.88rem;
    color: var(--ink);
    overflow-wrap: anywhere;
  }
  .author-chip[data-size='sm'] .author-name {
    font-size: 0.82rem;
  }
  .author-chip[data-size='lg'] .author-name {
    font-size: 1.02rem;
  }
  .author-link {
    color: var(--ink);
    text-decoration: none;
  }
  .author-link:hover {
    color: var(--brand);
    text-decoration: underline;
  }
  .author-role {
    font-size: 0.74rem;
    color: var(--ink-muted);
    margin-top: 0.1rem;
  }
  .fam-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    padding: 0.18rem 0.55rem;
    border-radius: var(--radius-pill);
    font-size: 0.72rem;
    font-weight: 600;
    line-height: 1.2;
  }
  .fam-pill[data-tone='emerald'] {
    background: var(--brand-soft);
    color: var(--brand-strong);
  }
  .fam-pill[data-tone='sky'] {
    background: var(--sky-soft);
    color: var(--sky);
  }
  .fam-pill[data-tone='amber'] {
    background: var(--amber-soft);
    color: var(--amber);
  }
  .fam-pill[data-tone='coral'] {
    background: var(--coral-soft);
    color: var(--coral);
  }
  .fam-pill[data-tone='indigo'] {
    background: var(--indigo-soft);
    color: var(--indigo);
  }
  .fam-pill[data-tone='gold'] {
    background: var(--gold-soft);
    color: var(--gold);
  }
  .fam-pill[data-tone='neutral'] {
    background: var(--surface-2);
    color: var(--ink-muted);
  }
  .fam-glyph {
    flex: none;
  }
</style>
