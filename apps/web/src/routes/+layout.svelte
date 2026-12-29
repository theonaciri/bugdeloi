<script lang="ts">
import '../app.css'
import { Menu, Search, X } from '@lucide/svelte'
import { type BugDeLoiWebMcpState, initBugDeLoiWebMcp } from '#lib/agent/webmcp.ts'
import FictionalNotice from '#lib/components/FictionalNotice.svelte'
import PatternDefs from '#lib/components/PatternDefs.svelte'
import { AgentDrawer, CommandSearch } from '#lib/components/ui/index.ts'
import { setShellActions } from '#lib/context/shell.ts'
import { PHOTO_LIST } from '#lib/photos.ts'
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
  { href: '/simuler', label: 'Simulateur' },
  { href: '/enquetes', label: 'Enquêtes' },
  { href: '/reformes', label: 'Réformes' },
  { href: '/atelier', label: 'API & IA' },
  { href: '/methode', label: 'Méthode' },
]
const outils = [
  { href: '/editeur', label: 'Bac à sable Catala' },
  { href: '/controle', label: 'Contrôle d’un brouillon de texte' },
  { href: '/impact', label: 'Impact d’un amendement' },
  { href: '/experiences/parlement', label: 'Amendements chiffrés' },
  { href: '/experiences/lisnard-2027', label: 'Dossier Lisnard 2027' },
]
const archives = [
  { href: '/carte', label: 'Carte des codes' },
  { href: '/anomalies', label: 'Registre des constats' },
  { href: '/anomalies/cimetiere', label: 'Constats retirés' },
  { href: '/certificats', label: 'Articles certifiés' },
  { href: '/contributeurs', label: 'Contributeurs' },
  { href: '/methode/archive-v0', label: 'Méthode de la v0' },
]
const transparence = [
  { href: '/status', label: 'État du service' },
  { href: '/journal', label: 'Journal public' },
  { href: 'https://github.com/theonaciri/bugdeloi', label: 'Code source' },
]

/** Rubrique active : la page ou l'une de ses sous-pages. `aria-current` reste réservé à la page exacte. */
const active = (href: string) => page.url.pathname === href || page.url.pathname.startsWith(`${href}/`)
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
  class="fixed left-3 top-3 z-50 rounded-[var(--radius)] border border-brand bg-surface px-4 py-2 text-small font-semibold text-ink [clip-path:inset(50%)] focus:[clip-path:none]"
>
  Aller au contenu
</a>

<!-- Bandeau citoyen permanent -->
<div class="border-b border-line bg-[var(--banner-bg)] text-[var(--banner-ink)]">
  <p class="container-wide py-2 text-[0.8125rem]">
    Projet citoyen indépendant · ni service officiel ni conseil juridique · textes issus de Légifrance (LEGI)
  </p>
</div>

{#if data.fictional}<FictionalNotice />{/if}

<header class="sticky top-0 z-40 border-b border-line bg-bg">
  <div class="container-wide flex h-16 items-center justify-between gap-4">
    <a
      href="/"
      aria-current={page.url.pathname === '/' ? 'page' : undefined}
      class="shrink-0 font-display text-[1.5rem] font-bold tracking-tight text-ink no-underline hover:text-ink"
    >
      BugDeLoi
    </a>

    <nav aria-label="Navigation principale" class="hidden h-full lg:block">
      <ul class="flex h-full items-stretch gap-7">
        {#each nav as item (item.href)}
          <li class="flex">
            <a
              href={item.href}
              aria-current={page.url.pathname === item.href ? 'page' : undefined}
              data-active={active(item.href) ? 'true' : undefined}
              class="nav-lien"
            >
              {item.label}
            </a>
          </li>
        {/each}
      </ul>
    </nav>

    <div class="flex shrink-0 items-center gap-2">
      <button
        type="button"
        onclick={() => (searchOpen = true)}
        aria-label="Rechercher un article de loi ou un constat"
        aria-keyshortcuts="/"
        class="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[var(--radius)] border border-line-strong px-3 text-small font-medium text-ink hover:border-ink"
      >
        <Search class="size-4" aria-hidden="true" />
        <span class="hidden md:inline">Chercher</span>
        <kbd class="mono hidden text-[0.8125rem] text-muted sm:inline">/</kbd>
      </button>
      <button
        type="button"
        onclick={() => (mobileNavOpen = !mobileNavOpen)}
        aria-expanded={mobileNavOpen}
        aria-controls="menu-mobile"
        aria-label={mobileNavOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
        class="inline-flex size-10 cursor-pointer items-center justify-center rounded-[var(--radius)] border border-line-strong text-ink lg:hidden"
      >
        {#if mobileNavOpen}
          <X class="size-5" aria-hidden="true" />
        {:else}
          <Menu class="size-5" aria-hidden="true" />
        {/if}
      </button>
    </div>
  </div>

  {#if mobileNavOpen}
    <nav id="menu-mobile" aria-label="Menu" class="container-wide border-t border-line pb-3 lg:hidden">
      <ul>
        {#each nav as item (item.href)}
          <li class="border-b border-line last:border-b-0">
            <a
              href={item.href}
              onclick={() => (mobileNavOpen = false)}
              aria-current={page.url.pathname === item.href ? 'page' : undefined}
              class="block py-3 font-display text-[1.25rem] font-semibold text-ink"
            >
              {item.label}
            </a>
          </li>
        {/each}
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

{#snippet liens(titre: string, liste: { href: string; label: string }[])}
  <nav aria-label={titre}>
    <h2 class="mb-3 font-sans text-small font-bold tracking-normal text-ink">{titre}</h2>
    <ul class="space-y-1">
      {#each liste as l (l.href)}
        <li><a href={l.href} class="inline-block py-0.5 text-ink">{l.label}</a></li>
      {/each}
    </ul>
  </nav>
{/snippet}

<footer class="border-t border-line bg-surface-2">
  <div class="container-wide grid gap-10 py-12 text-small sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
    <div class="space-y-3">
      <p class="font-display text-[1.5rem] font-bold tracking-tight">BugDeLoi</p>
      <p class="max-w-[38ch] leading-relaxed text-muted">
        Projet citoyen open source. Calcul fiscal et social exécutable et relié au texte officiel.
      </p>
    </div>
    {@render liens('Outils', outils)}
    {@render liens('Archives v0', archives)}
    {@render liens('Transparence', transparence)}
  </div>
  <div class="border-t border-line">
    <div class="container-wide flex flex-wrap items-start justify-between gap-4 py-4 text-[0.8125rem] text-muted">
      <p class="max-w-none">
        Textes officiels LEGI (DILA), Licence Ouverte 2.0. Seul Légifrance fait foi. Code AGPL-3.0-or-later. Zéro cookie.
      </p>
      <details>
        <summary class="cursor-pointer font-semibold">Crédits photo des pages d’archive</summary>
        <ul class="mt-2 space-y-1">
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

<style>
  .nav-lien {
    display: flex;
    align-items: center;
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--ink);
    border-block: 3px solid transparent;
  }
  .nav-lien:hover {
    color: var(--brand);
    text-decoration: none;
    border-bottom-color: var(--line-strong);
  }
  .nav-lien[data-active='true'] {
    color: var(--brand);
    border-bottom-color: var(--brand);
  }
</style>
