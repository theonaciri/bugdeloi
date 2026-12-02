<script lang="ts">
import { AlertTriangle, Check, ChevronDown, FileText, Radio, ShieldAlert } from '@lucide/svelte'
import type { Snippet } from 'svelte'
import { familyMeta, handleInitials, handleTone, INSTITUTIONAL_ACTORS } from '#lib/authors.ts'
import type { Level } from '#lib/levels.ts'
import ProofGauge from './ProofGauge.svelte'
import ShareButton from './ShareButton.svelte'

export type FactVerdictTone = 'ok' | 'watch' | 'ko' | 'live'
export type FactCode = 'CGI' | 'CSS' | 'CCH' | 'CORPUS'

export interface FactTab {
  id: string
  label: string
  content: Snippet
}

export interface FactContextLink {
  label: string
  href: string
  meta?: string
}

/**
 * Carte du Fil des vérifications (transposition directe de la clarté de faqt.fr sur bande encre).
 * Un visage perché sur le bord supérieur droit avec pointe de bulle, un énoncé en Figtree 500,
 * un seul tag de code, une bande de verdict rentrée de 12 px et un tiroir progressif.
 */
let {
  id = undefined,
  railLabel = null,
  claim,
  code = 'CGI',
  codeLabel,
  verdict,
  verdictTone = 'ok',
  level = 'N3',
  isRef = false,
  authorHandle = null,
  authorFamily = null,
  authorInstitution = null,
  defaultOpen = false,
  shareTitle = null,
  shareText = null,
  sharePath = null,
  contextLinks = [],
  summary,
  tabs = [],
}: {
  id?: string
  railLabel?: string | null
  claim: string
  code?: FactCode
  codeLabel: string
  verdict: string
  verdictTone?: FactVerdictTone
  level?: Level
  isRef?: boolean
  authorHandle?: string | null
  authorFamily?: string | null
  authorInstitution?: keyof typeof INSTITUTIONAL_ACTORS | null
  defaultOpen?: boolean
  shareTitle?: string | null
  shareText?: string | null
  sharePath?: string | null
  contextLinks?: FactContextLink[]
  summary?: Snippet
  tabs?: FactTab[]
} = $props()

let open = $state(false)
let activeTab = $state('')

$effect(() => {
  if (defaultOpen) open = true
})

$effect(() => {
  if (tabs.length > 0 && !tabs.some((t) => t.id === activeTab)) {
    activeTab = tabs[0]?.id ?? ''
  }
})

const actor = $derived(authorInstitution ? (INSTITUTIONAL_ACTORS[authorInstitution] ?? null) : null)
const cleanHandle = $derived(authorHandle ? authorHandle.replace(/^@/, '').trim() : null)
const fam = $derived(familyMeta(authorFamily))
const displayAuthor = $derived(actor ? actor.name : cleanHandle ? `@${cleanHandle}` : 'BugDeLoi')
const authorHref = $derived(!actor && cleanHandle ? `/a/${encodeURIComponent(cleanHandle)}` : null)
const avatarSrc = $derived(!actor && cleanHandle ? `/a/${encodeURIComponent(cleanHandle)}/avatar` : null)
const initials = $derived(actor ? actor.initials : cleanHandle ? handleInitials(cleanHandle) : 'BL')
const avatarTone = $derived(actor ? actor.tone : cleanHandle ? handleTone(cleanHandle) : 'emerald')

const codeTagClass = $derived(
  code === 'CGI'
    ? 'code-tag-cgi'
    : code === 'CSS'
      ? 'code-tag-css'
      : code === 'CCH'
        ? 'code-tag-cch'
        : 'code-tag-neutral',
)
const activeTabObj = $derived(tabs.find((t) => t.id === activeTab) ?? tabs[0] ?? null)
</script>

<article {id} class="fact-item">
  {#if railLabel}
    <span class="fact-rail-label tabular">{railLabel}</span>
  {/if}

  <div class="fact-col">
    <!-- En-tête auteur + portrait perché sur le bord droit de la carte -->
    <div class="fact-header">
      <div class="fact-author-line">
        {#if authorHref}
          <a href={authorHref} class="fact-author-name">{displayAuthor}</a>
        {:else}
          <span class="fact-author-name">{displayAuthor}</span>
        {/if}
        {#if fam}
          <span class="fact-author-meta">· {fam.short}</span>
        {:else if actor}
          <span class="fact-author-meta">· {actor.role}</span>
        {/if}
      </div>

      <div class="fact-perch" aria-hidden="true">
        {#if avatarSrc}
          <img src={avatarSrc} alt="" width="56" height="56" class="perch-img" loading="eager" decoding="sync" />
        {:else}
          <span class="perch-mono" data-tone={avatarTone}>{initials}</span>
        {/if}
      </div>
    </div>

    <!-- Carte blanche énoncé + 1 tag unique -->
    <div class="fact-card">
      <p class="fact-claim">{claim}</p>
      <div class="fact-tag-row">
        <span class={`code-tag ${codeTagClass}`}>{codeLabel}</span>
      </div>
    </div>

    <!-- Bande de verdict rentrée de 12 px, façon faqt.fr -->
    <div class="fact-verdict-wrap">
      <button
        type="button"
        class="fact-verdict"
        data-tone={verdictTone}
        aria-expanded={open}
        onclick={() => (open = !open)}
      >
        <span class="verdict-left">
          <span class="verdict-icon" aria-hidden="true">
            {#if verdictTone === 'ok'}
              <Check class="size-3.5" strokeWidth={3} />
            {:else if verdictTone === 'watch'}
              <AlertTriangle class="size-3.5" strokeWidth={2.5} />
            {:else if verdictTone === 'ko'}
              <ShieldAlert class="size-3.5" strokeWidth={2.5} />
            {:else}
              <Radio class="size-3.5" strokeWidth={2.5} />
            {/if}
          </span>
          <span class="verdict-text">{verdict}</span>
        </span>

        <span class="verdict-right">
          <ProofGauge {level} {isRef} size="sm" inverted={verdictTone !== 'watch'} />
          <span class="verdict-chevron" data-open={open ? 'true' : undefined} aria-hidden="true">
            <ChevronDown class="size-4" />
          </span>
        </span>
      </button>

      {#if open}
        <div class="fact-drawer">
          {#if summary}
            <div class="fact-summary">
              {@render summary()}
            </div>
          {/if}

          {#if tabs.length > 0}
            <div class="fact-tabs-wrap">
              <div class="seg-control" role="tablist" aria-label="Détails de la vérification">
                {#each tabs as t (t.id)}
                  <button
                    type="button"
                    role="tab"
                    class="seg-btn"
                    aria-selected={activeTab === t.id}
                    onclick={() => (activeTab = t.id)}
                  >
                    {t.label}
                  </button>
                {/each}
              </div>

              {#if activeTabObj}
                <div role="tabpanel" class="fact-tabpanel">
                  {@render activeTabObj.content()}
                </div>
              {/if}
            </div>
          {/if}

          {#if shareTitle && shareText}
            <div class="fact-drawer-foot">
              <ShareButton title={shareTitle} text={shareText} path={sharePath} />
            </div>
          {/if}
        </div>
      {/if}
    </div>

    <!-- Contexte discret entre deux cartes sur le rail (façon faqt.fr) -->
    {#if contextLinks.length > 0}
      <ul class="fact-context" aria-label="Sources et méthode liées">
        {#each contextLinks as ctx (ctx.href + ctx.label)}
          <li>
            <FileText class="size-3.5 shrink-0 text-[var(--band-ink-muted)]" aria-hidden="true" />
            <a href={ctx.href} class="fact-ctx-link">{ctx.label}</a>
            {#if ctx.meta}
              <span class="fact-ctx-meta">· {ctx.meta}</span>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</article>

<style>
  .fact-item {
    position: relative;
    display: grid;
    grid-template-columns: 4.25rem minmax(0, 1fr);
    gap: 1.25rem;
    align-items: start;
  }

  .fact-rail-label {
    padding-top: 1.15rem;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--band-ink-muted);
    text-align: right;
  }

  .fact-col {
    position: relative;
    min-width: 0;
    padding-left: 1.5rem;
  }

  .fact-col::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0;
    bottom: -2rem;
    width: 2px;
    background: rgb(243 241 236 / 0.28);
  }

  .fact-header {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    padding-inline: 0.25rem 0.9rem;
    min-height: 2.75rem;
  }

  .fact-author-line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.4rem;
    padding-bottom: 0.5rem;
  }

  .fact-author-name {
    font-family: var(--font-display);
    font-size: 1rem;
    font-weight: 700;
    color: var(--band-ink-fg);
    text-decoration: none;
  }
  a.fact-author-name:hover {
    color: var(--obs-emerald);
    text-decoration: underline;
  }
  .fact-author-meta {
    font-size: 0.875rem;
    color: var(--band-ink-muted);
  }

  /* Portrait perché sur le bord supérieur droit de la carte blanche + pointe de bulle */
  .fact-perch {
    position: relative;
    z-index: 3;
    margin-bottom: -14px;
    flex: none;
  }

  .fact-perch::after {
    content: '';
    position: absolute;
    bottom: 6px;
    left: -10px;
    width: 0;
    height: 0;
    border-left: 7px solid transparent;
    border-right: 7px solid transparent;
    border-bottom: 10px solid var(--surface);
  }

  .perch-img,
  .perch-mono {
    display: grid;
    place-items: center;
    width: 3.5rem;
    height: 3.5rem;
    border-radius: var(--radius-pill);
    object-fit: cover;
    border: 3px solid var(--band-ink-bg);
    box-shadow: var(--shadow);
  }

  .perch-mono {
    font-family: var(--font-display);
    font-weight: 800;
    font-size: 1.05rem;
    letter-spacing: -0.02em;
  }
  .perch-mono[data-tone='emerald'] {
    background: var(--brand);
    color: #ffffff;
  }
  .perch-mono[data-tone='sky'] {
    background: var(--sky);
    color: #ffffff;
  }
  .perch-mono[data-tone='amber'] {
    background: var(--code-cgi);
    color: var(--ink);
  }
  .perch-mono[data-tone='coral'] {
    background: var(--coral);
    color: #ffffff;
  }
  .perch-mono[data-tone='gold'] {
    background: var(--level-ref);
    color: var(--ink);
  }
  .perch-mono[data-tone='indigo'],
  .perch-mono[data-tone='neutral'] {
    background: var(--surface-2);
    color: var(--ink);
  }

  /* Carte blanche épurée (façon faqt.fr) */
  .fact-card {
    position: relative;
    z-index: 2;
    background: var(--surface);
    color: var(--ink);
    border-radius: var(--radius-xl);
    padding: 1.45rem 1.55rem 1.25rem;
    box-shadow: var(--shadow-lg);
  }

  .fact-claim {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--fs-claim);
    font-weight: 500;
    line-height: 1.42;
    color: var(--ink);
    padding-right: 2.5rem;
  }

  .fact-tag-row {
    margin-top: 0.95rem;
  }

  /* Bande de verdict rentrée de 12 px */
  .fact-verdict-wrap {
    margin-inline: 0.75rem;
    position: relative;
    z-index: 1;
  }

  .fact-verdict {
    width: 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.8rem 1.1rem;
    border-radius: 0 0 var(--radius-lg) var(--radius-lg);
    cursor: pointer;
    text-align: left;
    transition: filter 140ms ease;
  }
  .fact-verdict:hover {
    filter: brightness(1.04);
  }

  .fact-verdict[data-tone='ok'] {
    background: linear-gradient(90deg, var(--verdict-ok-from), var(--verdict-ok-to));
    color: var(--verdict-ok-ink);
  }
  .fact-verdict[data-tone='watch'] {
    background: linear-gradient(90deg, var(--verdict-watch-from), var(--verdict-watch-to));
    color: var(--verdict-watch-ink);
  }
  .fact-verdict[data-tone='ko'] {
    background: linear-gradient(90deg, var(--verdict-ko-from), var(--verdict-ko-to));
    color: var(--verdict-ko-ink);
  }
  .fact-verdict[data-tone='live'] {
    background: linear-gradient(90deg, var(--verdict-live-from), var(--verdict-live-to));
    color: var(--verdict-live-ink);
  }

  .verdict-left {
    display: inline-flex;
    align-items: center;
    gap: 0.65rem;
    min-width: 0;
  }
  .verdict-icon {
    display: inline-grid;
    place-items: center;
    width: 1.65rem;
    height: 1.65rem;
    border-radius: var(--radius-pill);
    background: #ffffff;
    color: var(--ink);
    flex-shrink: 0;
  }
  .fact-verdict[data-tone='ok'] .verdict-icon {
    color: var(--verdict-ok-to);
  }
  .fact-verdict[data-tone='ko'] .verdict-icon {
    color: var(--verdict-ko-to);
  }
  .fact-verdict[data-tone='live'] .verdict-icon {
    color: var(--verdict-live-to);
  }
  .verdict-text {
    font-family: var(--font-display);
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: -0.015em;
  }

  .verdict-right {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    margin-left: auto;
  }
  .verdict-chevron {
    transition: transform 180ms ease;
  }
  .verdict-chevron[data-open='true'] {
    transform: rotate(180deg);
  }

  /* Tiroir de preuves dépliable */
  .fact-drawer {
    margin-top: -0.5rem;
    padding: 1.5rem 1.25rem 1.25rem;
    background: var(--bg);
    color: var(--ink);
    border-radius: 0 0 var(--radius-lg) var(--radius-lg);
    border: 1px solid var(--line);
    border-top: 0;
    display: grid;
    gap: 1.15rem;
  }

  .fact-summary {
    font-size: 0.95rem;
    line-height: 1.55;
    color: var(--ink);
  }

  .fact-tabs-wrap {
    display: grid;
    gap: 0.85rem;
    min-width: 0;
  }

  .fact-tabpanel {
    min-width: 0;
  }

  .fact-drawer-foot {
    display: flex;
    justify-content: flex-end;
    padding-top: 0.75rem;
    border-top: 1px solid var(--line);
  }

  /* Liens de contexte discrets sur le rail */
  .fact-context {
    margin: 1rem 0 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 0.45rem;
  }
  .fact-context li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.875rem;
    color: var(--band-ink-muted);
  }
  .fact-ctx-link {
    color: var(--band-ink-muted);
    text-decoration: none;
  }
  .fact-ctx-link:hover {
    color: var(--band-ink-fg);
    text-decoration: underline;
  }
  .fact-ctx-meta {
    color: rgb(243 241 236 / 0.55);
  }

  @media (max-width: 44rem) {
    .fact-item {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.35rem;
    }
    .fact-rail-label {
      padding-top: 0;
      padding-left: 1.15rem;
      text-align: left;
    }
    .fact-col {
      padding-left: 1.05rem;
    }
    .fact-claim {
      padding-right: 0;
    }
    .fact-verdict-wrap {
      margin-inline: 0.45rem;
    }
  }
</style>
