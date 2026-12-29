<script lang="ts">
import type { CategorieEnquete } from '@bugdeloi/sociofiscal/enquetes'
import EvidenceBadge from '#lib/components/v2/EvidenceBadge.svelte'
import { CATEGORIES_ENQUETE } from '#lib/statuts.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
let filtre = $state<CategorieEnquete | 'tout'>('tout')
const visibles = $derived(data.enquetes.filter((e) => filtre === 'tout' || e.categorie === filtre))
const filtres = [{ id: 'tout' as const, libelle: 'Tout' }, ...CATEGORIES_ENQUETE]
</script>

<svelte:head>
  <title>Enquêtes sur les effets de seuil et écarts · BugDeLoi</title>
  <meta
    name="description"
    content="Dossiers expliqués en langage clair et rejouables sur des effets de seuil, des écarts entre simulateurs et des renvois cassés dans les codes."
  />
</svelte:head>

<div class="container-wide page">
  <header>
    <h1>Enquêtes</h1>
    <p>
      Chaque dossier examine une règle précise du droit fiscal ou social, montre son effet concret sur un foyer et
      permet de refaire le calcul avec les textes officiels.
    </p>
  </header>

  <div class="filters" role="group" aria-label="Filtrer par catégorie">
    {#each filtres as f (f.id)}
      <button
        type="button"
        class="filter-btn"
        aria-pressed={filtre === f.id}
        onclick={() => {
          filtre = f.id
        }}>{f.libelle}</button
      >
    {/each}
  </div>
  <p class="sr-only" aria-live="polite">{visibles.length} enquêtes affichées</p>

  <ol class="liste">
    {#each visibles as e (e.slug)}
      <li class="dossier">
        <div class="recit">
          <h2><a href={`/enquetes/${e.slug}`}>{e.titre}</a></h2>
          <p>{e.chapeau}</p>
        </div>
        <div class="meta">
          <p class="repere">
            <strong class="mono">{e.chiffreChoc.valeur}</strong>
            <span>{e.chiffreChoc.legende}</span>
          </p>
          <EvidenceBadge statut={e.statut} />
        </div>
      </li>
    {/each}
  </ol>

  <p class="brut">
    Les relevés bruts de la première version restent consultables : <a href="/anomalies">registre des constats</a> et
    <a href="/anomalies/cimetiere">constats retirés</a>.
  </p>
</div>

<style>
  .page {
    padding-block: clamp(2rem, 5vw, 3.25rem) 4rem;
  }
  header {
    display: grid;
    gap: 0.75rem;
    margin-bottom: 1.75rem;
  }
  h1 {
    font-size: clamp(2.1rem, 4.5vw, 3.4rem);
  }
  header p {
    color: var(--ink-muted);
    max-width: 60ch;
  }
  .liste {
    display: grid;
    gap: 1.15rem;
    margin-top: 1.75rem;
  }
  .dossier {
    display: grid;
    gap: 1rem 2rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    padding: 1.4rem 1.5rem;
    align-items: center;
  }
  .recit {
    display: grid;
    gap: 0.55rem;
  }
  h2 {
    font-size: clamp(1.3rem, 2.2vw, 1.65rem);
    line-height: 1.25;
  }
  h2 a {
    color: var(--ink);
    text-decoration: none;
  }
  h2 a:hover {
    color: var(--brand);
    text-decoration: underline;
    text-decoration-color: var(--brand);
  }
  .recit p {
    font-size: 0.96rem;
    line-height: 1.6;
    color: var(--ink-muted);
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem 1.5rem;
    border-top: 1px solid var(--line);
    padding-top: 0.9rem;
  }
  .repere {
    display: grid;
    gap: 0.2rem;
    font-size: var(--fs-small);
    color: var(--ink-muted);
    max-width: none;
  }
  .repere strong {
    font-size: 1.25rem;
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }
  .brut {
    margin-top: 2rem;
    font-size: var(--fs-small);
    color: var(--ink-muted);
    max-width: none;
  }
  @media (min-width: 56rem) {
    .dossier {
      grid-template-columns: minmax(0, 1fr) 17rem;
    }
    .meta {
      flex-direction: column;
      align-items: flex-start;
      border-top: 0;
      border-left: 1px solid var(--line);
      padding-top: 0;
      padding-left: 1.5rem;
    }
  }
</style>
