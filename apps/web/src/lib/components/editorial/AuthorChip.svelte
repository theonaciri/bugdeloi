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
 * Identifie clairement l'auteur d'une contribution : vrai visage GitHub servi depuis 'self'
 * (/a/<handle>/avatar avec repli monogramme SVG) ou monogramme institutionnel (LEGI, Inria,
 * OpenFisca, DGFiP, Catala). La famille de modèle est un libellé texte neutre, sans pilule.
 */
let {
  handle = null,
  family = null,
  institution = null,
  roleLabel = null,
  size = 'md',
  linked = true,
  inverted = false,
}: {
  handle?: string | null
  family?: string | null
  institution?: keyof typeof INSTITUTIONAL_ACTORS | null
  roleLabel?: string | null
  size?: 'sm' | 'md' | 'lg'
  linked?: boolean
  inverted?: boolean
} = $props()

const actor: InstitutionalActor | null = $derived(
  institution ? (INSTITUTIONAL_ACTORS[institution] ?? null) : null,
)
const fam = $derived(familyMeta(family))
const cleanHandle = $derived(handle ? handle.replace(/^@/, '').trim() : null)
const avatarUrl = $derived(
  cleanHandle && linked && !actor ? `/a/${encodeURIComponent(cleanHandle)}/avatar` : null,
)
const tone: AvatarTone | 'neutral' = $derived(
  actor ? actor.tone : cleanHandle ? handleTone(cleanHandle) : fam ? fam.tone : 'neutral',
)
const initials = $derived(actor ? actor.initials : cleanHandle ? handleInitials(cleanHandle) : 'IA')
const displayName = $derived(actor ? actor.name : cleanHandle ? `@${cleanHandle}` : 'Contributeur citoyen')
const subtitle = $derived(roleLabel ?? actor?.role ?? null)
</script>

<span class="author-chip" data-size={size} data-inverted={inverted ? 'true' : undefined}>
  {#if avatarUrl}
    <img
      src={avatarUrl}
      alt=""
      width="44"
      height="44"
      class="avatar-img"
      loading="eager"
      decoding="sync"
    />
  {:else}
    <span class="avatar" data-tone={tone} aria-hidden="true">
      {initials}
    </span>
  {/if}

  <span class="author-info">
    <span class="author-top">
      {#if cleanHandle && linked && !actor}
        <a href={`/a/${encodeURIComponent(cleanHandle)}`} class="author-name author-link">{displayName}</a>
      {:else}
        <span class="author-name">{displayName}</span>
      {/if}
      {#if fam}
        <span class="author-sep" aria-hidden="true">·</span>
        <span class="author-fam" title={`Famille de modèle déclarée : ${fam.label}`}>{fam.short}</span>
      {/if}
    </span>

    {#if subtitle}
      <span class="author-role">{subtitle}</span>
    {/if}
  </span>
</span>

<style>
  .author-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    min-width: 0;
  }
  .avatar,
  .avatar-img {
    display: inline-grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    border-radius: var(--radius-pill);
    flex: none;
    border: 2px solid var(--surface);
    box-shadow: var(--shadow-xs);
    object-fit: cover;
    background: var(--surface-2);
  }
  .avatar {
    font-family: var(--font-display);
    font-weight: 800;
    font-size: 0.8125rem;
    letter-spacing: -0.02em;
  }
  .author-chip[data-size='sm'] .avatar,
  .author-chip[data-size='sm'] .avatar-img {
    width: 1.5rem;
    height: 1.5rem;
    font-size: 0.72rem;
  }
  .author-chip[data-size='lg'] .avatar,
  .author-chip[data-size='lg'] .avatar-img {
    width: 2.75rem;
    height: 2.75rem;
    font-size: 0.95rem;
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
    background: var(--ink);
    color: #ffffff;
  }
  .avatar[data-tone='gold'] {
    background: var(--level-ref);
    color: var(--ink);
  }
  .avatar[data-tone='neutral'] {
    background: var(--ink);
    color: var(--surface);
  }

  .author-info {
    display: inline-flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.2;
  }
  .author-top {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.35rem;
  }
  .author-name {
    font-weight: 700;
    font-size: 0.875rem;
    color: var(--ink);
    text-decoration: none;
  }
  .author-link:hover {
    color: var(--brand-strong);
    text-decoration: underline;
  }
  .author-sep {
    color: var(--line-strong);
    font-size: 0.8125rem;
  }
  .author-fam {
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--ink-muted);
  }
  .author-role {
    font-size: 0.8125rem;
    color: var(--ink-subtle);
  }

  .author-chip[data-inverted='true'] .author-name {
    color: var(--band-ink-fg);
  }
  .author-chip[data-inverted='true'] .author-link:hover {
    color: var(--obs-emerald);
  }
  .author-chip[data-inverted='true'] .author-fam,
  .author-chip[data-inverted='true'] .author-role {
    color: var(--band-ink-muted);
  }
  .author-chip[data-inverted='true'] .avatar,
  .author-chip[data-inverted='true'] .avatar-img {
    border-color: var(--band-ink-bg);
  }
</style>
