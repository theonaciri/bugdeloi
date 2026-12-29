<script lang="ts">
import Term from '#lib/components/Term.svelte'
import { plural } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
const groups = $derived(Object.entries(Object.groupBy(data.articles, (article) => codeLabel(article.code))))

function codeLabel(code: string): string {
  const name = code.toLowerCase().trim()
  if (name === 'cgi' || name === 'code général des impôts') return 'Impôts (CGI)'
  if (name === 'css' || name === 'code de la sécurité sociale') return 'Sécurité sociale (CSS)'
  if (name === 'cch' || name.startsWith('code de la construction et de l')) return 'Logement (CCH)'
  return code
}
</script>

<svelte:head><title>Articles de référence ★ · BugDeLoi</title></svelte:head>

<header class="band-wash">
  <div class="container-wide py-12 sm:py-16">
    <h1 class="text-4xl tracking-tight sm:text-5xl">Articles formalisés par la recherche publique (★)</h1>
    <p class="mt-4 max-w-[54ch] text-lg leading-relaxed text-muted">Des équipes de recherche publique (notamment l’Inria) et des administrations ont formalisé des articles de loi en <Term id="catala">Catala</Term>. Le marqueur ★ identifie les articles en vigueur dont la suite de tests officielle réussit dans notre environnement épinglé. Ces travaux externes servent de référence et de point de comparaison.</p>
    <p class="mt-5"><a href="/methode/archive-v0#compteur-avancement">Comment l’étoile ★ est attribuée</a></p>
    <p class="mt-3"><strong>{plural(data.articles.length, 'article')} ★ dans cette liste</strong>{#if data.exclude} · <a href="/references">Inclure l’exemple de l’accueil</a>{/if}</p>
  </div>
</header>

<section class="border-t border-line">
  <div class="container-wide py-12 sm:py-16">
    {#if groups.length === 0}
      <p class="rounded-[var(--radius-xl)] border border-line bg-surface p-6 text-muted">Aucun article à afficher.</p>
    {/if}
    <div class="grid gap-5">
      {#each groups as [code, articles] (code)}
        <section class="rounded-[var(--radius-xl)] border border-line bg-surface p-6 shadow-xs">
          <h2 class="text-2xl sm:text-3xl">{code}</h2>
          <p class="mt-2 inline-flex rounded-full bg-gold-soft px-3 py-1 text-sm font-semibold text-gold">
            ★ {plural(articles?.length ?? 0, 'article')}
          </p>
          <ul class="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            {#each articles ?? [] as article (article.id)}
              <li><a href={`/article/${article.id}`}>Article {article.num ?? 'sans numéro'}</a></li>
            {/each}
          </ul>
        </section>
      {/each}
    </div>
  </div>
</section>
