<script lang="ts">
import JournalList from '#lib/components/JournalList.svelte'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
</script>

<svelte:head><title>Journal · BugDeLoi</title></svelte:head>

<header class="band-wash">
  <div class="container-wide py-12 sm:py-16">
    <h1 class="text-4xl tracking-tight sm:text-5xl">Journal public d’activité</h1>
    <p class="mt-4 max-w-[54ch] text-lg leading-relaxed text-muted">Chaque importation des textes officiels, chaque contrôle automatique et chaque reproduction indépendante est consigné ici dans l’ordre chronologique. Les opérations répétées au cours d’une même journée sont regroupées pour préserver la lisibilité du fil.</p>
    <div class="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm">
      <a href="/methode#compteur-journal">Comment ce journal est tenu</a>
      <a href="/feed.atom">S’abonner au fil RSS / Atom</a>
    </div>
  </div>
</header>

<section class="border-t border-line">
  <div class="container-wide py-10 sm:py-14">
    {#if data.entries.length === 0}
      <!-- État vide : son propre encadré suffit (pas de carte dans la carte). -->
      <JournalList entries={data.entries} />
    {:else}
      <div class="rounded-[var(--radius-xl)] border border-line bg-surface p-4 shadow-xs sm:p-6">
        <JournalList entries={data.entries} />
        {#if data.before || data.older}
          <nav class="mt-6 flex flex-wrap gap-4" aria-label="Pages du journal">
            {#if data.before}<a class="btn btn-secondary" href="/journal">Entrées plus récentes</a>{/if}
            {#if data.older}<a class="btn btn-secondary" href={`/journal?avant=${data.older}`}>Entrées plus anciennes</a>{/if}
          </nav>
        {/if}
      </div>
    {/if}
  </div>
</section>
