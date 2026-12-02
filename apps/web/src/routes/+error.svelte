<script lang="ts">
import { ArrowRight } from '@lucide/svelte'
import { page } from '$app/state'
</script>

<svelte:head>
  <title>{page.status === 404 ? 'Page introuvable' : 'Problème technique'} · BugDeLoi</title>
</svelte:head>

<section class="bg-bg">
  <div class="container-page py-16 sm:py-24">
    <div class="max-w-2xl space-y-6">
      <!-- Illustration SVG : feuillet de loi déchiré (remplace le surtitre mono décoratif) -->
      <svg viewBox="0 0 96 96" width="76" height="76" class="text-ink" aria-hidden="true">
        <path
          d="M22 14h38l14 14v24l-9-5-9 7-10-6-9 7-15-6V14z"
          fill="var(--surface)"
          stroke="var(--ink)"
          stroke-width="2.5"
          stroke-linejoin="round"
        />
        <path
          d="M60 14v14h14"
          fill="var(--surface-2)"
          stroke="var(--ink)"
          stroke-width="2.5"
          stroke-linejoin="round"
        />
        <path
          d="M22 61l15 6 9-7 10 6 9-7 9 5v18H22V61z"
          fill="var(--brand-soft)"
          stroke="var(--brand)"
          stroke-width="2.5"
          stroke-linejoin="round"
        />
        <line x1="32" y1="34" x2="54" y2="34" stroke="var(--line-strong)" stroke-width="2.5" stroke-linecap="round" />
        <line x1="32" y1="43" x2="62" y2="43" stroke="var(--line-strong)" stroke-width="2.5" stroke-linecap="round" />
      </svg>

      {#if page.status === 404}
        <h1 class="text-display text-ink">Page introuvable</h1>
        <p class="text-body text-muted">
          {page.error?.message && page.error.message !== 'Page introuvable' ? `${page.error.message}. ` : ''}L’adresse
          demandée n’existe pas, ou cet article ne figure pas encore dans le corpus importé.
        </p>
        {#if page.url.pathname.startsWith('/article/')}
          <p class="text-body text-muted">
            Si l’identifiant d’article est exact, il appartient probablement à un code qui n’est pas encore importé.
            Vous pouvez consulter le texte officiel sur
            <a href="https://www.legifrance.gouv.fr" rel="external noopener">Légifrance</a>.
          </p>
        {/if}
      {:else}
        <h1 class="text-display text-ink">Service temporairement indisponible</h1>
        <p class="text-body text-muted">
          Une erreur technique s’est produite lors du chargement de cette page. Aucune donnée partielle n’est affichée
          en l’absence d’une réponse complète du serveur.
        </p>
      {/if}

      <div class="flex flex-wrap items-center gap-4 pt-2">
        <a href="/" class="btn btn-primary text-small">
          <span>Revenir à l’accueil</span>
          <ArrowRight class="size-4" aria-hidden="true" />
        </a>
        <a href="/carte" class="btn btn-secondary text-small">Explorer la carte</a>
        <a href="/status" class="text-small font-semibold text-muted no-underline hover:text-ink hover:underline">
          État du service
        </a>
      </div>
    </div>
  </div>
</section>
