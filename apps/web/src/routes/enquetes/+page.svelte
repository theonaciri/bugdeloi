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
  <title>Enquêtes : falaises, écarts et textes détournés · BugDeLoi</title>
  <meta
    name="description"
    content="Des cas chiffrés et rejouables où la loi fait perdre de l’argent, où deux simulateurs divergent, où un renvoi mène au mauvais article."
  />
</svelte:head>

<div class="container-wide page">
  <header>
    <h1>Enquêtes</h1>
    <p>Chaque dossier part d’un cas concret. Vous pouvez lire les textes, refaire le calcul et voir ses limites.</p>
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

  <ol>
    {#each visibles as e (e.slug)}
      <li>
        <div>
          <p class="choc">{e.chiffreChoc.valeur}</p>
          <p class="legende">{e.chiffreChoc.legende}</p>
        </div>
        <div class="recit">
          <h2><a href={`/enquetes/${e.slug}`}>{e.titre}</a></h2>
          <p>{e.chapeau}</p>
        </div>
        <EvidenceBadge statut={e.statut} />
      </li>
    {/each}
  </ol>

  <p class="brut">
    Les relevés bruts de la v0 restent consultables : <a href="/anomalies">registre des constats</a> et
    <a href="/anomalies/cimetiere">constats retirés</a>.
  </p>
</div>

<style>
  .page {
    padding-block: clamp(2rem, 5vw, 3.5rem) 4rem;
  }
  header {
    display: grid;
    gap: 0.75rem;
    margin-bottom: 2rem;
  }
  h1 {
    font-size: clamp(2.5rem, 6vw, 4.5rem);
  }
  ol {
    margin-top: 1.5rem;
    border-bottom: 1px solid var(--ink);
  }
  li {
    display: grid;
    gap: 1rem 2.5rem;
    border-top: 1px solid var(--ink);
    padding-block: 1.75rem;
    align-items: start;
  }
  .choc {
    font-family: var(--font-mono);
    font-size: clamp(2.5rem, 4.4vw, 3.75rem);
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.06em;
    white-space: nowrap;
  }
  .legende {
    margin-top: 0.5rem;
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
  .recit {
    display: grid;
    gap: 0.75rem;
  }
  h2 {
    font-size: clamp(1.4rem, 2.4vw, 1.9rem);
    line-height: 1.2;
  }
  h2 a {
    color: var(--ink);
    text-decoration-color: var(--line-strong);
  }
  .brut {
    margin-top: 2rem;
    font-size: var(--fs-small);
    color: var(--ink-muted);
    max-width: none;
  }
  @media (min-width: 60rem) {
    li {
      grid-template-columns: 17rem minmax(0, 1fr) 8rem;
    }
  }
</style>
