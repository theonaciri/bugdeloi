<script lang="ts">
import { CopyButton } from '#lib/components/ui/index.ts'
import EvidenceBadge from '#lib/components/v2/EvidenceBadge.svelte'
import LawPassage from '#lib/components/v2/LawPassage.svelte'
import Rejeu from '#lib/components/v2/Rejeu.svelte'
import { lienDepot } from '#lib/foyer.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
const e = $derived(data.enquete)
</script>

<svelte:head>
  <title>{e.titre} · BugDeLoi</title>
  <meta name="description" content={e.chapeau} />
  <meta property="og:title" content={e.titre} />
  <meta property="og:description" content={e.chapeau} />
</svelte:head>

<article class="container-wide">
  <header>
    <p class="retour"><a href="/enquetes">Toutes les enquêtes</a></p>
    <div class="une">
      <div>
        <p class="choc">{e.chiffreChoc.valeur}</p>
        <p class="legende">{e.chiffreChoc.legende}</p>
      </div>
      <div class="titre">
        <h1>{e.titre}</h1>
        <p class="chapeau">{e.chapeau}</p>
      </div>
    </div>
    <div class="statut">
      <EvidenceBadge statut={e.statut} />
      <p>{e.statutDetail}</p>
    </div>
  </header>

  <div class="corps" class:seul={!e.foyerTemoin}>
    <section aria-labelledby="histoire" class="histoire">
      <h2 id="histoire">Ce qui se passe</h2>
      {#each e.histoire as p (p)}<p>{p}</p>{/each}
    </section>
    {#if e.foyerTemoin}
      {#key e.slug}
        <section aria-labelledby="rejeu"><Rejeu temoin={e.foyerTemoin} /></section>
      {/key}
    {/if}
  </div>

  <section aria-labelledby="loi" class="loi">
    <h2 id="loi">Ce que dit la loi</h2>
    <div class="passages">
      {#each e.ceQueDitLaLoi as p (p.legiarti + p.extrait)}
        <LawPassage passage={p} surligne={p.surligne} />
      {/each}
    </div>
    <div class="change">
      <h3>Ce que cela change</h3>
      <ul>
        {#each e.ceQueCelaChange as c (c)}<li>{c}</li>{/each}
      </ul>
    </div>
  </section>

  <details class="tiroir">
    <summary>Limites, rejeu et sources</summary>
    <div class="contenu">
      <div>
        <h3>Limites</h3>
        <ul>
          {#each e.limites as l (l)}<li>{l}</li>{/each}
        </ul>
      </div>
      <div>
        <h3>Refaire le calcul</h3>
        <div class="atelier commande">
          <code>{e.commandeRejeu}</code>
          <CopyButton text={e.commandeRejeu} tone="observatory" />
        </div>
        <h3>Sources</h3>
        <ul>
          {#each e.sources as s (s.nom)}
            <li>
              <a href={s.url ?? lienDepot(s.chemin ?? '')} rel="external noopener" target="_blank">{s.nom}</a>
            </li>
          {/each}
        </ul>
      </div>
    </div>
  </details>

  <p class="suivante">Enquête suivante : <a href={`/enquetes/${data.suivante.slug}`}>{data.suivante.titre}</a></p>
</article>

<style>
  article {
    padding-block: 1.5rem 4rem;
  }
  .retour {
    font-size: var(--fs-small);
    font-weight: 600;
  }
  .une {
    display: grid;
    gap: 1.5rem 3rem;
    padding-block: clamp(1.5rem, 4vw, 3rem);
  }
  .choc {
    font-family: var(--font-mono);
    font-size: clamp(3.5rem, 9vw, 6.5rem);
    font-weight: 700;
    line-height: 0.95;
    letter-spacing: -0.07em;
    white-space: nowrap;
  }
  .legende {
    margin-top: 0.75rem;
    max-width: 24ch;
  }
  .titre {
    display: grid;
    gap: 1rem;
    align-content: start;
  }
  h1 {
    font-size: clamp(2rem, 4.4vw, 3.5rem);
    line-height: 1.08;
  }
  .chapeau {
    font-size: var(--fs-claim);
    line-height: 1.55;
  }
  .statut {
    display: grid;
    gap: 0.4rem 2rem;
    border-block: 1px solid var(--ink);
    padding-block: 1rem;
    align-items: baseline;
  }
  .statut p {
    font-size: var(--fs-small);
    max-width: 65ch;
  }
  .corps {
    display: grid;
    gap: 2.5rem 3rem;
    padding-block: clamp(2rem, 5vw, 3.5rem);
  }
  .histoire {
    display: grid;
    gap: 1rem;
    align-content: start;
  }
  h2 {
    font-size: var(--fs-display);
  }
  h3 {
    font-size: var(--fs-title);
  }
  .loi {
    border-top: 1px solid var(--ink);
    padding-block: clamp(2rem, 5vw, 3.5rem);
  }
  .passages {
    display: grid;
    gap: 2.5rem 3rem;
    margin-top: 1.75rem;
  }
  ul {
    list-style: disc;
    padding-left: 1.2rem;
    max-width: 62ch;
  }
  li + li {
    margin-top: 0.5rem;
  }
  .change {
    margin-top: 3rem;
    background: var(--surface-2);
    padding: 1.5rem;
  }
  .change ul,
  .contenu ul {
    margin-top: 0.75rem;
  }
  .tiroir {
    border-block: 1px solid var(--ink);
  }
  summary {
    cursor: pointer;
    font-weight: 700;
    padding-block: 1rem;
  }
  .contenu {
    display: grid;
    gap: 2rem 3rem;
    padding-block: 1rem 2rem;
  }
  .contenu > div {
    min-width: 0;
  }
  .commande {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.9rem 1rem;
    margin-block: 0.75rem 1.75rem;
  }
  code {
    overflow-wrap: anywhere;
  }
  .suivante {
    margin-top: 2rem;
    max-width: none;
  }
  @media (min-width: 60rem) {
    .une {
      grid-template-columns: auto minmax(0, 1fr);
    }
    .statut {
      grid-template-columns: 9rem minmax(0, 1fr);
    }
    .corps:not(.seul) {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
    }
    .passages {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .contenu {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
