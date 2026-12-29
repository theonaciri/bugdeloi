<script lang="ts">
import '../app.css'
import { ArrowRight, Bot, HeartHandshake, Menu, Search, X } from '@lucide/svelte'
import { type BugDeLoiWebMcpState, initBugDeLoiWebMcp } from '#lib/agent/webmcp.ts'
import FictionalNotice from '#lib/components/FictionalNotice.svelte'
import PatternDefs from '#lib/components/PatternDefs.svelte'
import { AgentDrawer, Button, CommandSearch } from '#lib/components/ui/index.ts'
import { setShellActions } from '#lib/context/shell.ts'
import { PHOTO_LIST } from '#lib/photos.ts'
import { cn } from '#lib/utils/cn.ts'
import { page } from '$app/state'
import icon from '../../../../assets/icon.svg'
import type { LayoutProps } from './$types'

let { children, data }: LayoutProps = $props()

let searchOpen = $state(false)
let agentOpen = $state(false)
let mobileNavOpen = $state(false)
let webMcpState = $state<BugDeLoiWebMcpState>({
  ready: false,
  webMcpDetected: false,
  webMcpTarget: 'none',
  registeredTools: [],
  uiComponentsCount: 0,
  lastAction: null,
})

setShellActions({
  openSearch: () => {
    searchOpen = true
  },
  openAgent: () => {
    agentOpen = true
  },
  getWebMcpState: () => webMcpState,
})

$effect(() => {
  return initBugDeLoiWebMcp((next) => {
    webMcpState = next
  })
})

const tools = [
  { href: '/editeur', label: 'Bac à sable Catala' },
  { href: '/controle', label: 'Contrôle d’un brouillon' },
  { href: '/impact', label: 'Impact d’un amendement' },
  { href: '/api/v1/reference', label: 'API de référence (JSON)' },
]

// Rubriques secondaires : menu mobile, sous les rubriques principales.
const extra = [
  { href: '/certificats', label: 'Articles certifiés' },
  { href: '/modeles', label: 'Modèles d’IA' },
]

const nav = [
  { href: '/methode', label: 'Comprendre' },
  {
    href: '/carte',
    label: 'Explorer',
    alsoMatch: ['/experiences', '/anomalies', '/travail', '/article', '/references'],
  },
  { href: '/#outils', label: 'Outils', alsoMatch: ['/editeur', '/controle', '/impact'] },
  { href: '/live', label: 'En direct', alsoMatch: ['/taches'] },
  { href: '/contributeurs', label: 'Contributeurs', alsoMatch: ['/a', '/modeles'] },
]

/** Rubrique active (style) : la page courante ou une page rattachée. */
const current = (item: { href: string; alsoMatch?: string[] }) => {
  const path = page.url.pathname
  const prefixes = [item.href, ...(item.alsoMatch ?? [])]
  return prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
}

/** Page courante au sens strict (aria-current) : seulement la destination exacte du lien. */
const isPage = (item: { href: string }) => page.url.pathname === item.href

const hideMobileBar = $derived(
  page.url.pathname === '/' ||
    page.url.pathname.startsWith('/anomalies/') ||
    page.url.pathname === '/join' ||
    page.url.pathname.startsWith('/join/') ||
    page.url.pathname === '/taches' ||
    page.url.pathname.startsWith('/taches/'),
)
const ogImageUrl = $derived(`${page.url.origin}/images/og-bugdeloi.png`)
</script>

<svelte:head>
  <link rel="icon" href={icon} type="image/svg+xml" />
  <meta property="og:site_name" content="BugDeLoi" />
  <meta property="og:type" content="website" />
  <meta property="og:image" content={ogImageUrl} />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content={ogImageUrl} />
</svelte:head>

<a
  href="#contenu"
  class="fixed left-3 top-3 z-50 rounded-[var(--radius)] border border-brand bg-surface px-4 py-2 text-small font-semibold text-ink shadow-md [clip-path:inset(50%)] focus:[clip-path:none]"
>
  Aller au contenu
</a>

<!-- Bandeau permanent citoyen (AGENTS.md §9.5) -->
<div class="bg-[var(--banner-bg)] text-[var(--banner-ink)]">
  <div class="container-wide flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-2">
    <p class="text-[0.8125rem] text-[var(--banner-ink)]/90">
      Site citoyen indépendant · pas un service officiel · pas un conseil juridique
    </p>
    <div class="hidden items-center gap-4 text-[0.8125rem] sm:flex">
      <button
        type="button"
        onclick={() => (agentOpen = true)}
        class="inline-flex items-center gap-1.5 text-[var(--banner-ink)]/85 hover:text-white cursor-pointer"
      >
        <Bot class="size-3.5 text-obs-emerald" aria-hidden="true" />
        <span>Accès agents IA · MCP</span>
      </button>
      <a href="/status" class="text-[var(--banner-ink)]/80 no-underline hover:text-white hover:underline">
        État du service
      </a>
    </div>
  </div>
</div>

{#if data.fictional}<FictionalNotice />{/if}

<header class="sticky top-0 z-40 border-b border-line bg-bg/95 backdrop-blur-sm">
  <div class="container-wide flex h-16 items-center justify-between gap-4">
    <a href="/" class="flex items-center gap-2.5 text-ink no-underline shrink-0">
      <img src={icon} alt="" width="28" height="28" />
      <span class="font-display text-title font-extrabold tracking-tight text-ink">BugDeLoi</span>
    </a>

    <nav aria-label="Navigation principale" class="hidden lg:block">
      <ul class="flex items-center gap-1">
        {#each nav as item (item.href)}
          <li>
            <a
              href={item.href}
              aria-current={isPage(item) ? 'page' : undefined}
              data-active={current(item) ? 'true' : undefined}
              class={cn(
                'block whitespace-nowrap rounded-[var(--radius-pill)] px-3.5 py-1.5 text-small font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-ink hover:no-underline',
                'data-[active=true]:bg-surface data-[active=true]:text-ink data-[active=true]:shadow-xs',
              )}
            >
              {item.label}
            </a>
          </li>
        {/each}
      </ul>
    </nav>

    <div class="flex items-center gap-2.5 shrink-0">
      <button
        type="button"
        onclick={() => (searchOpen = true)}
        aria-label="Rechercher un article de loi ou un constat"
        class="inline-flex h-9 items-center gap-2 rounded-[var(--radius-pill)] border border-line bg-surface px-3.5 text-small font-medium text-muted transition-colors hover:border-line-strong hover:text-ink cursor-pointer"
      >
        <Search class="size-4" aria-hidden="true" />
        <span class="hidden md:inline">Chercher…</span>
        <kbd class="mono hidden rounded bg-surface-2 px-1.5 py-0.5 text-[0.75rem] text-muted sm:inline">/</kbd>
      </button>

      <div class="hidden sm:block">
        <Button href="/join" variant="primary" size="sm">
          <HeartHandshake class="size-4" aria-hidden="true" />
          <span>Participer</span>
        </Button>
      </div>

      <button
        type="button"
        onclick={() => (mobileNavOpen = !mobileNavOpen)}
        aria-expanded={mobileNavOpen}
        aria-label="Ouvrir le menu de navigation"
        class="inline-flex size-9 items-center justify-center rounded-[var(--radius-pill)] border border-line bg-surface text-ink lg:hidden cursor-pointer"
      >
        {#if mobileNavOpen}
          <X class="size-4" aria-hidden="true" />
        {:else}
          <Menu class="size-4" aria-hidden="true" />
        {/if}
      </button>
    </div>
  </div>

  {#if mobileNavOpen}
    <nav aria-label="Navigation mobile" class="border-t border-line bg-surface px-5 py-4 lg:hidden">
      <ul class="grid gap-1">
        {#each nav as item (item.href)}
          <li>
            <a
              href={item.href}
              onclick={() => (mobileNavOpen = false)}
              aria-current={isPage(item) ? 'page' : undefined}
              data-active={current(item) ? 'true' : undefined}
              class="block rounded-[var(--radius)] px-3.5 py-2.5 text-body font-semibold text-ink hover:bg-surface-2 data-[active=true]:bg-brand-soft data-[active=true]:text-brand-strong"
            >
              {item.label}
            </a>
          </li>
        {/each}
        {#each [...extra, ...tools] as tool (tool.href)}
          <li>
            <a
              href={tool.href}
              onclick={() => (mobileNavOpen = false)}
              aria-current={isPage(tool) ? 'page' : undefined}
              data-sveltekit-reload={tool.href.startsWith('/api/') ? '' : undefined}
              class="block rounded-[var(--radius)] py-2 pl-7 pr-3.5 text-small font-semibold text-muted hover:bg-surface-2 hover:text-ink"
            >
              {tool.label}
            </a>
          </li>
        {/each}
        <li class="pt-3 flex gap-2">
          <Button href="/join" variant="primary" size="sm" class="flex-1" onclick={() => (mobileNavOpen = false)}>
            Participer
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onclick={() => {
              mobileNavOpen = false
              agentOpen = true
            }}
          >
            MCP
          </Button>
        </li>
      </ul>
    </nav>
  {/if}
</header>

<PatternDefs />
<CommandSearch bind:open={searchOpen} />
<AgentDrawer bind:open={agentOpen} {webMcpState} />

<main id="contenu" tabindex="-1" class="outline-none">
  {@render children()}
</main>

<!-- Barre mobile unique dans la zone du pouce -->
{#if !hideMobileBar}
  <div class="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-4 py-2.5 backdrop-blur-sm sm:hidden">
    <a href="/join" class="btn btn-primary w-full py-2.5 text-small">
      <HeartHandshake class="size-4" aria-hidden="true" />
      <span>Contribuer avec mes crédits IA</span>
      <ArrowRight class="size-4" aria-hidden="true" />
    </a>
  </div>
{/if}

<!-- La barre mobile fixe ne doit jamais recouvrir le pied de page : l'espace est réservé après lui. -->
<footer class={cn('border-t border-line bg-surface', !hideMobileBar && 'pb-20 sm:pb-0')}>
  <div class="container-wide grid gap-10 py-14 text-small text-muted sm:grid-cols-2 lg:grid-cols-4">
    <div class="space-y-3">
      <a href="/" class="flex items-center gap-2 text-ink">
        <img src={icon} alt="" width="24" height="24" />
        <span class="font-display text-title font-extrabold">BugDeLoi</span>
      </a>
      <p class="leading-relaxed">
        Projet citoyen ouvert qui traduit le droit calculable français en programmes rejouables, explique chaque écart
        en clair et cite chaque contributeur.
      </p>
      <p class="pt-1">
        <a href="/join" class="inline-flex items-center gap-1.5 font-semibold text-brand-strong">
          <span>Contribuer avec mes crédits IA</span>
          <ArrowRight class="size-4" aria-hidden="true" />
        </a>
      </p>
    </div>

    <nav aria-label="Outils publics">
      <h2 class="mb-3 font-display text-small font-bold text-ink">Outils publics</h2>
      <ul class="space-y-2">
        {#each tools as tool (tool.href)}
          <li>
            <a href={tool.href} data-sveltekit-reload={tool.href.startsWith('/api/') ? '' : undefined}>{tool.label}</a>
          </li>
        {/each}
      </ul>
    </nav>

    <nav aria-label="Explorer">
      <h2 class="mb-3 font-display text-small font-bold text-ink">Explorer</h2>
      <ul class="space-y-2">
        <li><a href="/carte">Carte des codes suivis</a></li>
        <li><a href="/experiences">Simulateurs (impôt, allocations, RSA)</a></li>
        <li><a href="/taches">Tâches à prendre</a> · <a href="/live">Activité en direct</a></li>
        <li><a href="/anomalies">Constats et certificats</a></li>
        <li><a href="/anomalies/selection">Constats choisis et expliqués</a></li>
        <li><a href="/anomalies/cimetiere">Cimetière des constats</a></li>
        <li><a href="/references">Programmes de référence (Inria)</a></li>
      </ul>
    </nav>

    <nav aria-label="Communauté et transparence">
      <h2 class="mb-3 font-display text-small font-bold text-ink">Communauté et transparence</h2>
      <ul class="space-y-2">
        <li><a href="/contributeurs">Contributeurs et remerciements</a></li>
        <li><a href="/modeles">Modèles d’IA des contributeurs</a></li>
        <li><a href="/certificats">Articles certifiés par le noyau</a></li>
        <li><a href="/methode">Méthode, niveaux N0 à N4 et limites</a></li>
        <li><a href="/perspectives">Ce que la carte rendrait possible</a></li>
        <li><a href="/journal">Journal public</a> · <a href="/feed.atom">Flux Atom</a></li>
        <li><a href="/api/mcp">Serveur MCP</a> · <a href="/join.txt">Mode d’emploi brut</a></li>
        <li><a href="/registre">Registre des comptes</a> · <a href="/status">État du service</a></li>
      </ul>
    </nav>
  </div>

  <div class="border-t border-line bg-bg/80">
    <div class="container-wide flex flex-wrap items-center justify-between gap-4 py-4 text-[0.8125rem] text-subtle">
      <p>
        Textes officiels LEGI (DILA), Licence Ouverte 2.0. Seul Légifrance fait foi. Code GNU AGPL-3.0-or-later, zéro cookie.
      </p>
      <details class="relative">
        <summary class="cursor-pointer font-semibold text-muted hover:text-ink">Crédits photo (Wikimedia Commons)</summary>
        <ul class="mt-2 space-y-1 text-[0.8125rem] text-muted">
          {#each PHOTO_LIST as photo (photo.id)}
            <li>
              <a href={photo.sourceUrl} rel="external noopener" target="_blank">
                {photo.title} : {photo.credit} ({photo.license})
              </a>
            </li>
          {/each}
        </ul>
      </details>
    </div>
  </div>
</footer>
