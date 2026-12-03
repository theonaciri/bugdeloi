<script lang="ts">
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FlaskConical,
  Info,
  Sparkles,
  Zap,
} from '@lucide/svelte'
import { type Snippet, untrack } from 'svelte'
import type { INSTITUTIONAL_ACTORS } from '#lib/authors.ts'
import { tabKeys } from '#lib/tabs.ts'
import AuthorChip from './AuthorChip.svelte'
import ShareBar from './ShareBar.svelte'

export type VerdictTone = 'emerald' | 'sky' | 'amber' | 'coral' | 'indigo' | 'gold' | 'neutral'

export interface VerificationTab {
  id: string
  label: string
}

/**
 * Carte de vérification inspirée directement du motif signature de faqt.fr :
 * - En-tête auteur/horodatage au-dessus de la carte ;
 * - Feuille blanche arrondie avec l'énoncé clair en français courant et ses étiquettes ;
 * - Tiroir de statut/verdict vivement coloré niché juste dessous, cliquable pour déplier
 *   l'explication, les actions rapides (Partager, Légifrance, Fiche) et les onglets techniques.
 */
let {
  timestamp = null,
  authorHandle = null,
  authorFamily = null,
  authorInstitution = null,
  authorRole = null,
  headline,
  quote = null,
  tags = [],
  verdictLabel,
  verdictMeta = null,
  tone = 'emerald',
  icon = 'check',
  summary = null,
  detailHref = null,
  detailLabel = 'Ouvrir la fiche complète',
  legifranceUrl = null,
  shareText = null,
  sharePath = null,
  defaultOpen = false,
  tabs = [],
  activeTab = $bindable<string>(''),
  topExtra,
  children,
}: {
  timestamp?: string | null
  authorHandle?: string | null
  authorFamily?: string | null
  authorInstitution?: keyof typeof INSTITUTIONAL_ACTORS | null
  authorRole?: string | null
  headline: string
  quote?: string | null
  tags?: string[]
  verdictLabel: string
  verdictMeta?: string | null
  tone?: VerdictTone
  icon?: 'check' | 'alert' | 'zap' | 'lab' | 'star' | 'info'
  summary?: string | null
  detailHref?: string | null
  detailLabel?: string
  legifranceUrl?: string | null
  shareText?: string | null
  sharePath?: string | null
  defaultOpen?: boolean
  tabs?: VerificationTab[]
  activeTab?: string
  topExtra?: Snippet
  children?: Snippet<[string]>
} = $props()

// État initial lu une fois (rendu serveur compris) : `defaultOpen` atteint le HTML servi.
let open = $state(untrack(() => defaultOpen))
const uid = $props.id()
// Onglet affiché, calculé aussi côté serveur (l'$effect de synchronisation ne s'exécute qu'au client).
const shownTab = $derived(activeTab || (tabs[0]?.id ?? ''))

$effect(() => {
  if (tabs.length > 0 && !activeTab) {
    activeTab = tabs[0]?.id ?? ''
  }
})

const IconComponent = $derived(
  {
    check: CheckCircle2,
    alert: AlertTriangle,
    zap: Zap,
    lab: FlaskConical,
    star: Sparkles,
    info: Info,
  }[icon],
)
</script>

<article class="v-card" data-tone={tone}>
  {#if timestamp || authorHandle || authorInstitution}
    <div class="v-meta">
      {#if timestamp}
        <span class="v-time tabular">{timestamp}</span>
      {/if}
      {#if authorHandle || authorInstitution}
        <AuthorChip
          handle={authorHandle}
          family={authorFamily}
          institution={authorInstitution}
          roleLabel={authorRole}
          size="sm"
        />
      {/if}
    </div>
  {/if}

  <div class="v-stack">
    <!-- Feuille blanche principale -->
    <div class="v-sheet">
      <h3 class="v-headline">{headline}</h3>
      {#if quote}
        <blockquote class="v-quote">{quote}</blockquote>
      {/if}
      {#if topExtra}
        <div class="mt-3">
          {@render topExtra()}
        </div>
      {/if}
      {#if tags.length > 0}
        <ul class="v-tags" aria-label="Thèmes">
          {#each tags as tag (tag)}
            <li class="v-tag">{tag}</li>
          {/each}
        </ul>
      {/if}
    </div>

    <!-- Tiroir coloré niché juste sous la feuille (signature faqt.fr) -->
    <div class="v-drawer" data-tone={tone} data-open={open}>
      <button
        type="button"
        class="v-trigger"
        aria-expanded={open}
        onclick={() => (open = !open)}
      >
        <span class="v-trigger-main">
          <IconComponent class="size-4.5 shrink-0" aria-hidden="true" />
          <span class="font-bold">{verdictLabel}</span>
        </span>
        <span class="v-trigger-right">
          {#if verdictMeta}
            <span class="v-verdict-meta">{verdictMeta}</span>
          {/if}
          <ChevronDown class="v-chevron size-4 shrink-0" aria-hidden="true" />
        </span>
      </button>

      {#if open}
        <div class="v-expanded">
          {#if summary}
            <p class="v-summary">{summary}</p>
          {/if}

          <div class="v-actions">
            {#if shareText}
              <ShareBar title={headline} text={shareText} path={sharePath} compact />
            {/if}
            {#if detailHref}
              <a href={detailHref} class="v-action-link">
                {detailLabel} →
              </a>
            {/if}
            {#if legifranceUrl}
              <a href={legifranceUrl} rel="external noopener" target="_blank" class="v-action-link">
                Texte sur Légifrance <ExternalLink class="size-3.5" aria-hidden="true" />
              </a>
            {/if}
          </div>

          {#if tabs.length > 0}
            <div class="v-tablist" role="tablist" aria-label="Détails de la vérification" use:tabKeys>
              {#each tabs as tab (tab.id)}
                <button
                  type="button"
                  role="tab"
                  id={`${uid}-tab-${tab.id}`}
                  aria-controls={`${uid}-panel`}
                  tabindex={shownTab === tab.id ? 0 : -1}
                  aria-selected={shownTab === tab.id}
                  class="v-tab"
                  onclick={() => (activeTab = tab.id)}
                >
                  {tab.label}
                </button>
              {/each}
            </div>
          {/if}

          {#if children}
            <div
              class="v-body"
              id={`${uid}-panel`}
              role={tabs.length > 0 ? 'tabpanel' : undefined}
              aria-labelledby={tabs.length > 0 ? `${uid}-tab-${shownTab}` : undefined}
            >
              {@render children(shownTab)}
            </div>
          {/if}
        </div>
      {/if}
    </div>
  </div>
</article>

<style>
  .v-card {
    display: grid;
    gap: 0.55rem;
    min-width: 0;
  }
  .v-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    padding-inline: 0.25rem;
  }
  .v-time {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--ink-subtle);
  }
  .v-stack {
    position: relative;
  }
  .v-sheet {
    position: relative;
    z-index: 2;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    padding: 1.2rem 1.35rem 1.15rem;
    box-shadow: var(--shadow);
  }
  .v-headline {
    font-family: var(--font-display);
    font-size: 1.18rem;
    font-weight: 700;
    line-height: 1.28;
    color: var(--ink);
  }
  .v-quote {
    margin-top: 0.75rem;
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    background: var(--surface-2);
    font-family: var(--font-law);
    font-size: 1.02rem;
    line-height: 1.62;
    color: var(--ink-muted);
  }
  .v-tags {
    margin-top: 0.85rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .v-tag {
    display: inline-flex;
    align-items: center;
    padding: 0.18rem 0.62rem;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    color: var(--ink-muted);
    font-size: 0.74rem;
    font-weight: 600;
  }

  /* Tiroir coloré niché sous la carte blanche (signature faqt.fr) */
  .v-drawer {
    position: relative;
    z-index: 1;
    margin-top: -0.75rem;
    margin-inline: 0.55rem;
    padding-top: 0.75rem;
    border-bottom-left-radius: var(--radius-lg);
    border-bottom-right-radius: var(--radius-lg);
    border: 1px solid transparent;
    border-top: 0;
    transition: box-shadow 180ms ease;
  }
  .v-drawer[data-tone='emerald'] {
    background: var(--brand);
    color: var(--brand-ink);
  }
  .v-drawer[data-tone='sky'] {
    background: var(--sky);
    color: #ffffff;
  }
  .v-drawer[data-tone='amber'] {
    background: var(--amber);
    color: #ffffff;
  }
  .v-drawer[data-tone='coral'] {
    background: var(--coral);
    color: #ffffff;
  }
  .v-drawer[data-tone='indigo'] {
    background: var(--indigo);
    color: #ffffff;
  }
  .v-drawer[data-tone='gold'] {
    background: var(--gold);
    color: #ffffff;
  }
  .v-drawer[data-tone='neutral'] {
    background: var(--surface-2);
    color: var(--ink);
    border-color: var(--line);
  }

  .v-trigger {
    width: 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    padding: 0.68rem 1.05rem;
    background: transparent;
    color: inherit;
    font-size: 0.88rem;
    text-align: left;
    cursor: pointer;
  }
  .v-trigger-main {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }
  .v-trigger-right {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    margin-left: auto;
  }
  .v-verdict-meta {
    font-size: 0.76rem;
    font-weight: 600;
    padding: 0.14rem 0.55rem;
    border-radius: var(--radius-pill);
    background: rgb(255 255 255 / 0.18);
  }
  .v-drawer[data-tone='neutral'] .v-verdict-meta {
    background: var(--surface);
    color: var(--ink-muted);
  }
  .v-drawer :global(.v-chevron) {
    transition: transform 200ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .v-drawer[data-open='true'] :global(.v-chevron) {
    transform: rotate(180deg);
  }

  /* Panneau déplié lisible sur fond papier clair */
  .v-expanded {
    background: var(--surface);
    color: var(--ink);
    margin: 0 0.35rem 0.35rem;
    padding: 1.1rem 1.15rem 1.2rem;
    border-radius: calc(var(--radius-lg) - 0.25rem);
    display: grid;
    gap: 0.95rem;
  }
  .v-summary {
    font-size: 0.95rem;
    line-height: 1.62;
    color: var(--ink);
  }
  .v-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.85rem;
    padding-bottom: 0.85rem;
    border-bottom: 1px solid var(--line);
  }
  .v-action-link {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--brand-strong);
    text-decoration: none;
  }
  .v-action-link:hover {
    text-decoration: underline;
  }
  .v-tablist {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    padding: 0.25rem;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
  }
  .v-tab {
    flex: 1 1 auto;
    padding: 0.42rem 0.85rem;
    border-radius: var(--radius-pill);
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--ink-muted);
    background: transparent;
    cursor: pointer;
    transition:
      background-color 140ms ease,
      color 140ms ease,
      box-shadow 140ms ease;
  }
  .v-tab[aria-selected='true'] {
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-xs);
  }
  .v-body {
    min-width: 0;
  }
</style>
