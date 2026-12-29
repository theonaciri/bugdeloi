<script lang="ts">
import { DATE_DE_CALCUL, HYPOTHESES } from '@bugdeloi/sociofiscal'
import { onMount } from 'svelte'
import EvidenceBadge from '#lib/components/v2/EvidenceBadge.svelte'
import { formatLegiDate } from '#lib/format.ts'
import { lienDepot } from '#lib/foyer.ts'
import { goto } from '$app/navigation'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

// Les anciens liens (/methode#niveaux, /methode#g-…) visaient la méthode v0, déplacée.
onMount(() => {
  const ancre = location.hash.slice(1)
  if (ancre && !document.getElementById(ancre)) goto(`/methode/archive-v0#${ancre}`, { replaceState: true })
})

/** Mesures publiées dans le dépôt. Chacune renvoie au fichier qui la produit. */
const controles = [
  {
    quoi: 'Programmes Catala 1.3.2',
    resultat: '30 essais réussis sur 30 avec clerk',
    portee: 'Impôt 2026, allocations familiales, aide au logement, RSA, prime d’activité.',
    chemin: 'packages/sociofiscal/src/catala.test.ts',
  },
  {
    quoi: 'Moteur du site contre Catala',
    resultat: '0,00 € d’écart sur plus de 1 200 foyers',
    portee:
      'Les deux calculs viennent du projet : ce contrôle porte sur la fidélité du moteur, pas sur la lecture.',
    chemin: 'packages/sociofiscal/src/catala.test.ts',
  },
  {
    quoi: 'Code M de la DGFiP',
    resultat: '12 000 foyers, aucun écart au-delà de l’arrondi',
    portee:
      'Noyau de l’impôt seulement. Résidence alternée et article 195, ajoutés depuis, n’ont pas encore été comparés.',
    chemin: 'replications/c0.10-dgfip/DIFFERENTIAL-10K.md',
  },
  {
    quoi: 'OpenFisca-France',
    resultat: '49 écarts sur 1 794 foyers',
    portee:
      'Tous disparaissent quand deux conventions d’arrondi changent. Cela ne dit pas quel calcul est le bon.',
    chemin: 'replications/ecarts-fiscaux/README.md',
  },
  {
    quoi: 'Programmes de l’Inria',
    resultat: 'Rejoués pendant la v0',
    portee: 'Les aides de la nouvelle chaîne n’ont pas encore été comparées à une référence extérieure.',
    chemin: 'replications/c0.3/summary.json',
  },
]
const vocabulaire = [
  ['Candidat', 'Un programme a relevé quelque chose. Personne ne l’a encore confirmé.'],
  ['Reproduit', 'Un second calcul, indépendant, retrouve le même constat.'],
  ['Qualifié', 'Une personne habilitée a tranché.'],
]
const archives = [
  { href: '/carte', nom: 'Carte des codes' },
  { href: '/anomalies', nom: 'Registre des constats' },
  { href: '/anomalies/cimetiere', nom: 'Constats retirés' },
  { href: '/certificats', nom: 'Articles certifiés' },
  { href: '/references', nom: 'Programmes de référence' },
  { href: '/status', nom: 'État du service' },
  { href: '/methode/archive-v0', nom: 'Méthode, niveaux N0 à N4 et glossaire' },
  { href: lienDepot('docs/ARCHIVE-V0.md'), nom: 'Inventaire de l’archive' },
]
</script>

<svelte:head>
  <title>Méthode et transparence · BugDeLoi</title>
  <meta
    name="description"
    content="Ce que garantissent les badges Compilé, Confronté et Éprouvé, comment les calculs sont comparés, et ce qu’ils ne disent pas."
  />
</svelte:head>

<div class="container-wide page">
  <header>
    <h1>Ce que nous affirmons, et ce que nous ne savons pas</h1>
    <p>Chaque résultat publié dit comment il a été contrôlé, sur quel périmètre et avec quelles limites.</p>
  </header>

  <section aria-labelledby="badges">
    <h2 id="badges">Trois badges, cumulatifs</h2>
    <div class="badges">
      {#each data.badges as b (b.id)}
        <article>
          <h3><EvidenceBadge statut={b.id} lien={false} /></h3>
          <p><strong>Il garantit.</strong> {b.garantit}</p>
          <p><strong>Il ne garantit pas.</strong> {b.neGarantitPas}</p>
          <p class="compte">
            {b.dossiers === 0
              ? 'Aucune enquête ne l’a encore obtenu.'
              : `${b.dossiers} ${b.dossiers > 1 ? 'enquêtes le portent' : 'enquête le porte'} aujourd’hui.`}
          </p>
        </article>
      {/each}
    </div>
  </section>

  <section aria-labelledby="chaine">
    <h2 id="chaine">Une seule chaîne de calcul</h2>
    <p>
      Le simulateur, les enquêtes, les réformes et l’API appellent le même paquet, <code>@bugdeloi/sociofiscal</code>. Il
      applique le droit au {formatLegiDate(DATE_DE_CALCUL)}. Un test l’oblige à donner les mêmes montants que les
      programmes Catala, au centime.
    </p>
    <dl class="controles">
      {#each controles as c (c.quoi)}
        <div>
          <dt>{c.quoi}</dt>
          <dd class="resultat">{c.resultat}</dd>
          <dd>{c.portee} <a href={lienDepot(c.chemin)} rel="external noopener" target="_blank">Voir la mesure</a></dd>
        </div>
      {/each}
    </dl>
  </section>

  <section aria-labelledby="limites" class="deux">
    <div>
      <h2 id="limites">Limites du modèle</h2>
      <ul class="puces">
        {#each HYPOTHESES as h (h)}<li>{h}</li>{/each}
      </ul>
    </div>
    <div>
      <h2 id="neutralite">Neutralité</h2>
      <p>
        Toutes les réformes et tous les programmes suivent la même méthode : mêmes foyers, mêmes hypothèses affichées,
        même présentation des écarts. BugDeLoi mesure un effet et ne recommande aucun vote.
      </p>
      <h2 id="vocabulaire">Des mots tenus</h2>
      <dl class="mots">
        {#each vocabulaire as [mot, sens] (mot)}
          <div><dt>{mot}</dt><dd>{sens}</dd></div>
        {/each}
      </dl>
      <p>
        Un modèle d’IA ne juge jamais un résultat. Nous ne disons « prouvé » que d’une propriété précise, sur un
        périmètre donné.
      </p>
    </div>
  </section>

  <section aria-labelledby="archive" class="archive">
    <h2 id="archive">Archive v0</h2>
    <p>
      La première version suivait huit codes, article par article. Elle est gelée depuis le 29 décembre 2026 et garde ses
      propres niveaux de preuve, sans équivalence avec les trois badges.
    </p>
    <ul>
      {#each archives as a (a.href)}<li><a href={a.href}>{a.nom}</a></li>{/each}
    </ul>
  </section>
</div>

<style>
  .page {
    padding-block: clamp(2rem, 5vw, 3.5rem) 4rem;
  }
  header {
    display: grid;
    gap: 1rem;
    padding-bottom: 2.5rem;
  }
  h1 {
    font-size: clamp(2.25rem, 5vw, 4rem);
    max-width: 20ch;
  }
  header p {
    font-size: var(--fs-claim);
  }
  h2 {
    font-size: var(--fs-display);
    scroll-margin-top: 6rem;
  }
  section {
    border-top: 1px solid var(--ink);
    padding-block: 2rem clamp(2.5rem, 6vw, 4.5rem);
  }
  section p {
    margin-top: 0.9rem;
  }
  .badges {
    display: grid;
    gap: 2rem;
    margin-top: 1.5rem;
  }
  article {
    border-top: 1px solid var(--line);
    padding-top: 1rem;
  }
  article h3 {
    font-family: var(--font-sans);
    letter-spacing: 0;
  }
  .compte {
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
  .controles {
    margin-top: 1.75rem;
    border-bottom: 1px solid var(--line);
  }
  .controles div {
    display: grid;
    gap: 0.3rem 2rem;
    border-top: 1px solid var(--line);
    padding-block: 1rem;
  }
  dt {
    font-weight: 700;
  }
  .resultat {
    font-family: var(--font-mono);
    font-size: 0.9375rem;
    font-weight: 600;
  }
  .deux {
    display: grid;
    gap: 2.5rem 4rem;
  }
  .puces {
    list-style: disc;
    padding-left: 1.2rem;
    margin-top: 1rem;
  }
  .puces li + li {
    margin-top: 0.5rem;
  }
  #vocabulaire {
    margin-top: 2.5rem;
  }
  .mots {
    margin-top: 1rem;
  }
  .mots div {
    border-top: 1px solid var(--line);
    padding-block: 0.7rem;
  }
  .archive ul {
    display: grid;
    gap: 0 2rem;
    margin-top: 1.25rem;
  }
  .archive li {
    border-top: 1px solid var(--line);
    padding-block: 0.6rem;
  }
  @media (min-width: 60rem) {
    .badges {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .controles div {
      grid-template-columns: 15rem 19rem minmax(0, 1fr);
      align-items: baseline;
    }
    .deux,
    .archive ul {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
