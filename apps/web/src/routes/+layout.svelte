<script lang="ts">
import '../app.css'
import { Bot, HeartHandshake, Menu, Search, X } from '@lucide/svelte'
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

const nav = [
  { href: '/carte', label: 'Carte' },
  { href: '/taches', label: 'Tâches' },
  { href: '/live', label: 'En direct' },
  { href: '/anomalies', label: 'Constats' },
  { href: '/experiences', label: 'Simulateurs' },
  { href: '/contributeurs', label: 'Contributeurs' },
  { href: '/methode', label: 'Méthode' },
]

const current = (item: { href: string; matchPrefix?: string }) => {
  const prefix = item.matchPrefix ?? item.href
  return page.url.pathname === prefix || page.url.pathname.startsWith(`${prefix}/`)
}
</script>

<svelte:head>
  <link rel="icon" href={icon} type="image/svg+xml" />
</svelte:head>

<a
  href="#contenu"
  class="sr-only-focusable fixed left-3 top-3 z-50 rounded-[var(--radius)] border border-brand bg-surface px-4 py-2 text-sm font-semibold text-ink shadow-md"
>
  Aller au contenu
</a>

<!-- Bandeau permanent citoyen (AGENTS.md §9.5) -->
<div class="bg-[var(--banner-bg)] text-[var(--banner-ink)]">
  <div class="container-wide flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-2 text-xs">
    <p class="text-[0.76rem] text-[var(--banner-ink)]/90">
      Site citoyen indépendant · pas un service officiel · pas un conseil juridique
    </p>
    <div class="hidden items-center gap-4 text-[0.74rem] sm:flex">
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

<header class="sticky top-0 z-40 border-b border-line/85 bg-surface/92 backdrop-blur-md">
  <div class="container-wide flex h-17 items-center justify-between gap-3">
    <a href="/" class="flex items-center gap-2.5 text-ink no-underline shrink-0">
      <img src={icon} alt="" width="30" height="30" />
      <span class="font-display text-[1.35rem] font-extrabold tracking-tight text-ink">BugDeLoi</span>
      <span class="hidden rounded-[var(--radius-pill)] bg-brand-soft px-2.5 py-0.5 text-[0.72rem] font-bold text-brand-strong 2xl:inline">
        Observatoire citoyen
      </span>
    </a>

    <nav aria-label="Navigation principale" class="hidden xl:block">
      <ul class="flex items-center gap-0.5">
        {#each nav as item (item.href)}
          <li>
            <a
              href={item.href}
              aria-current={current(item) ? 'page' : undefined}
              class={cn(
                'block whitespace-nowrap rounded-[var(--radius-pill)] px-3.5 py-1.5 text-[0.88rem] font-semibold text-muted no-underline transition-colors hover:bg-surface-2 hover:text-ink',
                'aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand-strong',
              )}
            >
              {item.label}
            </a>
          </li>
        {/each}
      </ul>
    </nav>

    <div class="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onclick={() => (searchOpen = true)}
        aria-label="Rechercher un article de loi ou un constat"
        class="inline-flex h-9 items-center gap-2 rounded-[var(--radius-pill)] border border-line bg-bg px-3.5 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:bg-surface-2 hover:text-ink cursor-pointer"
      >
        <Search class="size-3.5" aria-hidden="true" />
        <span class="hidden md:inline">Chercher un article…</span>
        <kbd class="mono hidden rounded bg-surface px-1.5 py-0.5 text-[0.65rem] text-muted sm:inline">/</kbd>
      </button>

      <div class="hidden sm:block">
        <Button href="/join" variant="primary" size="sm">
          <HeartHandshake class="size-3.5" aria-hidden="true" />
          <span>Participer</span>
        </Button>
      </div>

      <button
        type="button"
        onclick={() => (mobileNavOpen = !mobileNavOpen)}
        aria-expanded={mobileNavOpen}
        aria-label="Ouvrir le menu de navigation"
        class="inline-flex size-9 items-center justify-center rounded-[var(--radius-pill)] border border-line bg-bg text-ink xl:hidden cursor-pointer"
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
    <nav aria-label="Navigation mobile" class="border-t border-line bg-surface px-5 py-4 xl:hidden">
      <ul class="grid gap-1">
        {#each nav as item (item.href)}
          <li>
            <a
              href={item.href}
              onclick={() => (mobileNavOpen = false)}
              aria-current={current(item) ? 'page' : undefined}
              class="block rounded-[var(--radius)] px-3.5 py-2 text-sm font-semibold text-ink no-underline hover:bg-surface-2 aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand-strong"
            >
              {item.label}
            </a>
          </li>
        {/each}
        <li class="pt-3 flex gap-2">
          <Button href="/join" variant="primary" size="sm" class="flex-1" onclick={() => (mobileNavOpen = false)}>
            Participer avec mes tokens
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

<footer class="border-t border-line bg-surface">
  <div class="container-wide grid gap-10 py-14 text-sm text-muted md:grid-cols-2 lg:grid-cols-4">
    <div class="space-y-3">
      <a href="/" class="flex items-center gap-2 text-ink no-underline">
        <img src={icon} alt="" width="26" height="26" />
        <span class="font-display text-lg font-extrabold">BugDeLoi</span>
      </a>
      <p class="leading-relaxed">
        Projet citoyen ouvert qui formalise le droit calculable français en programmes vérifiables, explique chaque écart
        en clair et cite chaque contributeur.
      </p>
      <p class="pt-1">
        <a href="/join" class="font-semibold text-brand-strong">Donner mes tokens restants →</a>
      </p>
    </div>

    <nav aria-label="Explorer">
      <h2 class="mb-3 font-display text-sm font-bold text-ink">Explorer</h2>
      <ul class="space-y-2">
        <li><a href="/carte">Carte des trois codes (CGI, CSS, CCH)</a></li>
        <li><a href="/experiences">Simulateurs (impôt, allocations, RSA)</a></li>
        <li><a href="/taches">Tâches à prendre</a> · <a href="/live">Activité en direct</a></li>
        <li><a href="/anomalies">Constats et certificats</a></li>
        <li><a href="/anomalies/cimetiere">Cimetière des constats écartés</a></li>
        <li><a href="/references">Programmes de référence ★ (Inria)</a></li>
      </ul>
    </nav>

    <nav aria-label="Communauté et transparence">
      <h2 class="mb-3 font-display text-sm font-bold text-ink">Communauté et transparence</h2>
      <ul class="space-y-2">
        <li><a href="/contributeurs">Mur des contributeurs et remerciements</a></li>
        <li><a href="/methode">Méthode, niveaux N0 à N5 et limites</a></li>
        <li><a href="/journal">Journal public</a> · <a href="/feed.atom">Flux Atom</a></li>
        <li><a href="/api/mcp">Serveur MCP (/api/mcp)</a> · <a href="/join.txt">/join.txt</a></li>
        <li><a href="/registre">Registre des comptes</a> · <a href="/status">État du service</a></li>
        <li><a href="/design-system">Système de design</a></li>
      </ul>
    </nav>

    <div class="space-y-3 text-xs leading-relaxed">
      <h2 class="font-display text-sm font-bold text-ink">Sources, licences et photos</h2>
      <p>
        Textes officiels issus de la base LEGI (DILA), Licence Ouverte 2.0. Le texte publié sur Légifrance fait foi.
      </p>
      <p>
        Code publié sous licence GNU AGPL-3.0-or-later. Aucun cookie, aucun traceur tiers et aucune clé API stockée.
      </p>
      <details class="pt-1">
        <summary class="cursor-pointer font-semibold text-ink">Crédits photographiques (Wikimedia Commons)</summary>
        <ul class="mt-2 space-y-1">
          {#each PHOTO_LIST as photo (photo.id)}
            <li>
              <a href={photo.sourceUrl} rel="external noopener" target="_blank">{photo.title}</a> : {photo.credit} ({photo.license})
            </li>
          {/each}
        </ul>
      </details>
    </div>
  </div>
</footer>
