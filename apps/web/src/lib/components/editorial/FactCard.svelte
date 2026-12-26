<script lang="ts">
import { AlertTriangle, Check, ChevronDown, FileText, Radio, ShieldAlert } from '@lucide/svelte'
import { type Snippet, untrack } from 'svelte'
import { familyMeta, INSTITUTIONAL_ACTORS } from '#lib/authors.ts'
import type { Level } from '#lib/levels.ts'
import type { CodeTone } from '#lib/photos.ts'
import { tabKeys } from '#lib/tabs.ts'
import ProofGauge from './ProofGauge.svelte'
import ShareButton from './ShareButton.svelte'

export type FactVerdictTone = 'ok' | 'watch' | 'ko' | 'live'
export type FactCode = Exclude<CodeTone, 'INK'> | 'CORPUS'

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
 * Carte du Fil des vérifications sur bande encre.
 * Distingue strictement la personne contributrice (portrait perché + lien profil) des sources
 * de comparaison (OpenFisca, Inria) et des outils de rejeu (Catala, détecteurs). La jauge de
 * preuve n'est affichée que pour un article doté d'un niveau enregistré en base.
 */
let {
  id = undefined,
  railLabel = null,
  claim,
  code = 'CGI',
  codeLabel,
  verdict,
  verdictTone = 'ok',
  level = null,
  isRef = false,
  authorHandle = null,
  authorFamily = null,
  authorLinked = true,
  authorInstitution = null,
  provenanceLabel = null,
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
  level?: Level | null
  isRef?: boolean
  authorHandle?: string | null
  authorFamily?: string | null
  authorLinked?: boolean
  authorInstitution?: keyof typeof INSTITUTIONAL_ACTORS | null
  provenanceLabel?: string | null
  defaultOpen?: boolean
  shareTitle?: string | null
  shareText?: string | null
  sharePath?: string | null
  contextLinks?: FactContextLink[]
  summary?: Snippet
  tabs?: FactTab[]
} = $props()

let open = $state(untrack(() => defaultOpen))
let activeTab = $state(untrack(() => tabs[0]?.id ?? ''))
const uid = $props.id()

$effect(() => {
  if (tabs.length > 0 && !tabs.some((t) => t.id === activeTab)) {
    activeTab = tabs[0]?.id ?? ''
  }
})

const actor = $derived(authorInstitution ? (INSTITUTIONAL_ACTORS[authorInstitution] ?? null) : null)
const cleanHandle = $derived(authorHandle ? authorHandle.replace(/^@/, '').trim() : null)
const fam = $derived(familyMeta(authorFamily))
const isHuman = $derived(Boolean(cleanHandle && !actor))
const displayAuthor = $derived(isHuman ? `@${cleanHandle}` : (actor?.name ?? 'BugDeLoi'))
const authorHref = $derived(
  isHuman && authorLinked && cleanHandle ? `/a/${encodeURIComponent(cleanHandle)}` : null,
)
const avatarSrc = $derived(
  isHuman && authorLinked && cleanHandle ? `/a/${encodeURIComponent(cleanHandle)}/avatar` : null,
)
const provenanceKind = $derived(
  provenanceLabel ??
    (isHuman
      ? fam
        ? `Contribution · ${fam.short}`
        : 'Contribution citoyenne'
      : actor?.id === 'catala' || actor?.id === 'sweep'
        ? `Outil de rejeu · ${actor.role}`
        : actor
          ? `Source de comparaison · ${actor.role}`
          : null),
)

const codeTagClass = $derived(code === 'CORPUS' ? 'code-tag-neutral' : `code-tag-${code.toLowerCase()}`)
const activeTabObj = $derived(tabs.find((t) => t.id === activeTab) ?? tabs[0] ?? null)
</script>

<article {id} class="fact-item">
  {#if railLabel}
    <span class="fact-rail-label tabular">{railLabel}</span>
  {/if}

  <div class="fact-col">
    <!-- En-tête : portrait perché uniquement pour une vraie personne contributrice -->
    <div class="fact-header">
      <div class="fact-author-line">
        {#if authorHref}
          <a href={authorHref} class="fact-author-name">{displayAuthor}</a>
        {:else}
          <span class="fact-author-name">{displayAuthor}</span>
        {/if}
        {#if provenanceKind}
          <span class="fact-author-meta">· {provenanceKind}</span>
        {/if}
      </div>

      {#if avatarSrc}
        <div class="fact-perch" aria-hidden="true">
          <img src={avatarSrc} alt="" width="56" height="56" class="perch-img" loading="eager" decoding="sync" />
        </div>
      {/if}
    </div>

    <!-- Carte blanche énoncé + 1 tag unique -->
    <div class="fact-card">
      <p class="fact-claim" class:has-perch={Boolean(avatarSrc)}>{claim}</p>
      <div class="fact-tag-row">
        <span class={`code-tag ${codeTagClass}`}>{codeLabel}</span>
      </div>
    </div>

    <!-- Bande de verdict rentrée de 12 px -->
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
          {#if level}
            <ProofGauge {level} {isRef} size="sm" inverted={verdictTone !== 'watch'} />
          {:else}
            <span class="verdict-action">{open ? 'Masquer' : 'Voir comment'}</span>
          {/if}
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
              <div class="seg-control" role="tablist" aria-label="Détails de la vérification" use:tabKeys>
                {#each tabs as t (t.id)}
                  <button
                    type="button"
                    role="tab"
                    id={`${uid}-tab-${t.id}`}
                    aria-controls={`${uid}-panel`}
                    tabindex={activeTab === t.id ? 0 : -1}
                    class="seg-btn"
                    aria-selected={activeTab === t.id}
                    onclick={() => (activeTab = t.id)}
                  >
                    {t.label}
                  </button>
                {/each}
              </div>

              {#if activeTabObj}
                <div
                  role="tabpanel"
                  id={`${uid}-panel`}
                  aria-labelledby={`${uid}-tab-${activeTabObj.id}`}
                  class="fact-tabpanel"
                >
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
    grid-template-columns: 4.5rem minmax(0, 1fr);
    gap: 1.25rem;
    align-items: start;
  }

  .fact-rail-label {
    padding-top: 0.75rem;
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
    min-height: 2.25rem;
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

  .perch-img {
    display: block;
    width: 3.5rem;
    height: 3.5rem;
    border-radius: var(--radius-pill);
    object-fit: cover;
    border: 3px solid var(--band-ink-bg);
    box-shadow: var(--shadow);
  }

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
  }
  .fact-claim.has-perch {
    padding-right: 2.5rem;
  }

  .fact-tag-row {
    margin-top: 0.95rem;
  }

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
  .verdict-action {
    font-size: 0.875rem;
    font-weight: 600;
    opacity: 0.92;
  }
  .verdict-chevron {
    display: inline-flex;
    transition: transform 180ms ease;
  }
  .verdict-chevron[data-open='true'] {
    transform: rotate(180deg);
  }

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
    .fact-claim.has-perch {
      padding-right: 0;
    }
    .fact-verdict-wrap {
      margin-inline: 0.45rem;
    }
  }
</style>
