<script lang="ts">
import { ArrowRight } from '@lucide/svelte'
import EvidenceBadge from '#lib/components/v2/EvidenceBadge.svelte'
import HeroInstrument from '#lib/components/v2/HeroInstrument.svelte'
import { euros } from '#lib/foyer.ts'
import { STATUTS } from '#lib/statuts.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
const titre = $derived(`Gagnez 1 € de plus. Perdez ${euros(data.perte)}.`)

const instruments = [
  {
    href: '/simuler',
    titre: 'Simulateur Boîte de Verre',
    texte: 'Décrivez votre foyer. Chaque montant s’ouvre sur sa formule et sur l’article qui le fixe.',
    action: 'Simuler mon foyer',
  },
  {
    href: '/reformes',
    titre: 'Banc d’essai des réformes',
    texte:
      'Changez une règle et comparez, en euros, le droit en vigueur et le scénario sur les mêmes foyers.',
    action: 'Tester une réforme',
  },
  {
    href: '/atelier',
    titre: 'Atelier et Oracle MCP',
    texte: 'Modifiez une règle en Catala, ou branchez votre assistant IA sur un calcul qui cite ses sources.',
    action: 'Ouvrir l’atelier',
  },
]
const chaine = [
  {
    titre: 'Le texte officiel',
    outil: 'LEGI (DILA)',
    texte: 'Chaque règle cite sa version exacte de l’article, mot pour mot.',
  },
  {
    titre: 'Le programme',
    outil: 'Catala 1.3.2',
    texte: 'La règle devient un programme, comparé au code M de la DGFiP et à OpenFisca selon leur champ.',
  },
  {
    titre: 'La trace',
    outil: 'Site et MCP',
    texte: 'Chaque montant garde les étapes de son calcul. Vous pouvez les ouvrir une par une.',
  },
]
</script>

<svelte:head>
  <title>BugDeLoi · La loi française, exécutée ligne par ligne</title>
  <meta
    name="description"
    content={`${titre} BugDeLoi exécute la loi sociale et fiscale ligne par ligne pour montrer ses falaises, comparer les simulateurs et tester les réformes.`}
  />
  <meta property="og:title" content={titre} />
  <meta property="og:description" content="La loi française s’exécute ligne par ligne." />
</svelte:head>

<section class="container-wide hero" aria-labelledby="titre">
  <div class="entete">
    <h1 id="titre">Gagnez 1 € de plus. <span>Perdez {euros(data.perte)}.</span></h1>
    <div class="chapeau">
      <p>
        La loi s’exécute ici ligne par ligne, pour révéler ses falaises, comparer les simulateurs publics et tester les
        réformes.
      </p>
      <div class="actions">
        <a href="/simuler" class="btn btn-primary">Simuler mon foyer</a>
        <a href="/enquetes" class="btn btn-secondary">Lire les {data.enquetes.length} enquêtes</a>
      </div>
    </div>
  </div>
  <HeroInstrument cas={data.cas} />
</section>

<section class="container-wide bloc" aria-labelledby="failles">
  <div class="tete">
    <h2 id="failles">Les grandes failles documentées</h2>
    <a href="/enquetes">Toutes les enquêtes</a>
  </div>
  <ol class="failles">
    {#each data.enquetes as e (e.slug)}
      <li>
        <p class="choc">{e.chiffreChoc.valeur}</p>
        <p class="legende">{e.chiffreChoc.legende}</p>
        <h3><a href={`/enquetes/${e.slug}`}>{e.titre}</a></h3>
        <EvidenceBadge statut={e.statut} />
      </li>
    {/each}
  </ol>
</section>

<section class="instruments" aria-labelledby="instruments">
  <div class="container-wide bloc">
    <h2 id="instruments">Trois instruments publics</h2>
    <ul class="colonnes">
      {#each instruments as i (i.href)}
        <li>
          <h3>{i.titre}</h3>
          <p>{i.texte}</p>
          <a href={i.href} class="action">{i.action} <ArrowRight class="size-4" aria-hidden="true" /></a>
        </li>
      {/each}
    </ul>
  </div>
</section>

<section class="container-wide bloc" aria-labelledby="preuve">
  <div class="tete">
    <h2 id="preuve">Une chaîne de preuve ouverte</h2>
    <a href="/methode">Lire la méthode et ses limites</a>
  </div>
  <ol class="chaine">
    {#each chaine as c, i (c.titre)}
      <li>
        <p class="outil mono">{c.outil}</p>
        <h3>{c.titre}</h3>
        <p>{c.texte}</p>
        {#if i < chaine.length - 1}
          <ArrowRight class="fleche size-5" aria-hidden="true" />
        {/if}
      </li>
    {/each}
  </ol>
  <dl class="badges">
    {#each STATUTS as s (s.id)}
      <div>
        <dt><EvidenceBadge statut={s.id} /></dt>
        <dd>{s.garantit}</dd>
      </div>
    {/each}
  </dl>
</section>

<style>
  .hero {
    padding-block: clamp(1.75rem, 4vw, 3rem) clamp(3rem, 7vw, 5rem);
  }
  .entete {
    display: grid;
    gap: 1.25rem 3rem;
    margin-bottom: clamp(1.5rem, 3vw, 2.25rem);
  }
  h1 {
    font-size: clamp(2.35rem, 6.4vw, 5.25rem);
  }
  h1 span {
    display: block;
    text-decoration: underline;
    text-decoration-color: var(--vermillion);
    text-decoration-thickness: 0.07em;
    text-underline-offset: 0.12em;
    text-decoration-skip-ink: none;
  }
  .chapeau {
    display: grid;
    gap: 1.25rem;
    align-content: end;
  }
  .chapeau p {
    font-size: var(--fs-claim);
    line-height: 1.5;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
  .bloc {
    padding-block: clamp(3rem, 7vw, 5.5rem);
  }
  h2 {
    font-size: var(--fs-display);
  }
  .tete {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem 2rem;
  }
  .tete a {
    font-weight: 600;
  }
  /* Grille à filets : le fond de la liste dessine les traits de 1 px entre les cases. */
  .failles {
    display: grid;
    gap: 1px;
    margin-top: 2rem;
    background: var(--line);
    border-block: 1px solid var(--ink);
  }
  .failles li {
    display: grid;
    grid-template-rows: auto auto 1fr auto;
    gap: 0.35rem;
    background: var(--bg);
    padding: 1.5rem 0;
  }
  .choc {
    font-family: var(--font-mono);
    font-size: clamp(2.75rem, 5vw, 4.25rem);
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.06em;
    font-variant-numeric: tabular-nums;
  }
  .legende {
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
  .failles h3 {
    font-size: 1.375rem;
    line-height: 1.25;
    margin-block: 1.75rem 0.5rem;
  }
  h3 a {
    color: var(--ink);
    text-decoration-color: var(--line-strong);
  }
  .instruments {
    background: var(--surface-2);
    border-block: 1px solid var(--ink);
  }
  .colonnes,
  .chaine,
  .badges {
    display: grid;
    gap: 2rem;
    margin-top: 2rem;
  }
  .colonnes li {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    border-top: 1px solid var(--ink);
    padding-top: 1.1rem;
  }
  .colonnes h3,
  .chaine h3 {
    font-size: var(--fs-title);
  }
  .action {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: auto;
    padding-block: 0.4rem;
    font-weight: 650;
  }
  .chaine li {
    position: relative;
    display: grid;
    gap: 0.5rem;
    align-content: start;
    border: 1px solid var(--ink);
    padding: 1.25rem;
  }
  .outil {
    font-size: var(--fs-small);
    font-weight: 600;
    color: var(--brand-strong);
  }
  .chaine :global(.fleche) {
    position: absolute;
    bottom: -1.65rem;
    left: 50%;
    rotate: 90deg;
    translate: -50% 0;
  }
  .badges {
    gap: 1.25rem 2rem;
    margin-top: 2.5rem;
  }
  .badges dd {
    margin-top: 0.4rem;
    font-size: var(--fs-small);
    line-height: 1.55;
    color: var(--ink-muted);
  }
  @media (min-width: 40rem) {
    .failles {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .failles li {
      padding-inline: 1.5rem;
    }
  }
  @media (min-width: 60rem) {
    h1 {
      white-space: nowrap;
    }
    .entete {
      grid-template-columns: auto minmax(0, 1fr);
    }
    .failles {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .colonnes,
    .chaine,
    .badges {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .chaine :global(.fleche) {
      bottom: auto;
      left: auto;
      top: 50%;
      right: -1.65rem;
      rotate: 0deg;
      translate: 0 -50%;
    }
  }
</style>
