<script lang="ts">
import { garantie, motif, part, repartition } from '#lib/certificats.ts'
import { formatDateTime, formatInt, formatLegiDate, plural } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

const releve = $derived(data.releve)
const depot = $derived(`https://github.com/theonaciri/bugdeloi/blob/${data.releve?.revision ?? 'main'}`)
const perimes = $derived(releve ? releve.fiches.filter((f) => f.perime).length : 0)
const abstentions = $derived(
  releve ? Object.entries(releve.bilan.abstentions).sort((a, b) => b[1] - a[1]) : [],
)
const natures = $derived(repartition(releve?.fiches ?? []))
const reconnue = $derived(releve ? part(releve.bilan.certifies, releve.bilan.articles) : null)
const corriges = $derived(releve?.defauts?.filter((d) => d.etat === 'corrigé').length ?? 0)
const renvois = $derived(releve ? releve.bilan.presque.filter((p) => p.motif === 'renvoi_non_resolu') : [])
</script>

<svelte:head>
  <title>Articles certifiés par le noyau · BugDeLoi</title>
  <meta
    name="description"
    content="Articles de loi traduits en programme sans règle écrite par une IA, avec leurs preuves, leur périmètre et les raisons des refus."
  />
</svelte:head>

<section class="border-b border-line bg-bg py-12 sm:py-16" aria-labelledby="certificats-title">
  <div class="container-wide space-y-5">
    <h1 id="certificats-title" class="text-display text-ink max-w-[24ch]">Articles certifiés par le noyau</h1>
    {#if releve}
      <p class="text-body text-muted">
        Le {formatLegiDate(releve.bilan.examines_le)}, le noyau a examiné
        {plural(releve.bilan.articles, 'article en vigueur', 'articles en vigueur')}. Il en a certifié
        <strong class="text-ink tabular">{formatInt(releve.bilan.certifies)}</strong> et s’est abstenu pour les autres.
        {#if perimes}
          Depuis, {plural(perimes, 'certificat a cessé', 'certificats ont cessé')} de valoir.
        {:else}
          Tous ces certificats valent encore.
        {/if}
      </p>
      <p class="text-body text-muted">
        Le noyau lit un article avec une grammaire fixe et en tire un programme. Un seul mot non compris, et il n’émet aucun
        certificat. Aucune IA n’écrit de règle. Chaque article indique ce qui a été prouvé, et ce qui a seulement été
        transcrit ou essayé.
      </p>
      <p class="text-small text-muted">
        État comparé à notre copie de LEGI le {formatDateTime(releve.controleLe)}.
        <a href="#limites">Lire ce qu’un certificat ne dit pas</a>.
      </p>
    {:else}
      <p class="text-body text-muted">Le relevé n’est pas disponible pour le moment. Rechargez la page dans quelques instants.</p>
    {/if}
  </div>
</section>

{#if releve}
  <section class="border-b border-line bg-surface py-12 sm:py-16" aria-labelledby="liste-title">
    <div class="container-wide space-y-6">
      <h2 id="liste-title" class="text-title text-ink">Ce que dit chaque article certifié</h2>
      <ul class="liste">
        {#each releve.fiches as f (f.legiarti)}
          <li>
            <h3 class="text-body font-bold text-ink">
              <a href={`/article/${f.legiarti}#certificat`}>{f.num}</a>
              <span class="text-small font-normal text-muted">{f.code}</span>
            </h3>
            {#each f.resumes as r, i (i)}<p class="text-small text-ink">{r}</p>{/each}
            <p class="text-small text-muted tabular">
              {#if f.perime}
                Certificat périmé : {f.perime}.
              {:else}
                {garantie(f)}. Valable depuis le {formatLegiDate(f.validite.debut)}{f
                  .validite.fin
                  ? `, jusqu’au ${formatLegiDate(f.validite.fin)}`
                  : ''}.
              {/if}
            </p>
          </li>
        {/each}
      </ul>
    </div>
  </section>

  <section class="border-b border-line bg-bg py-12 sm:py-16" aria-labelledby="refus-title">
    <div class="container-wide space-y-6">
      <div class="space-y-3">
        <h2 id="refus-title" class="text-title text-ink">Pourquoi le noyau s’abstient</h2>
        <p class="text-body text-muted">
          Une abstention ne dit rien de la qualité d’un article. Elle dit que le noyau ne sait pas encore le lire sans risque.
        </p>
      </div>
      <dl class="motifs">
        {#each abstentions as [code, nombre] (code)}
          <div><dt>{motif(code)}</dt><dd class="tabular">{formatInt(nombre)}</dd></div>
        {/each}
      </dl>
      {#if renvois.length}
        <div class="space-y-3">
          <h3 class="text-body font-bold text-ink">Renvois sans passage applicable</h3>
          <p class="text-small text-muted">
            Ces articles visent un passage absent de nos données, abrogé, ou que le noyau ne sait pas situer avec certitude. Ce sont des candidats, pas des erreurs établies.
          </p>
          <ul class="space-y-2">
            {#each renvois as p (p.legiarti)}
              <li class="text-small text-ink"><a href={`/article/${p.legiarti}`}>{p.num}</a> : {p.detail}.</li>
            {/each}
          </ul>
        </div>
      {/if}
    </div>
  </section>
{/if}

{#if releve}
  <section class="border-b border-line bg-surface py-12 sm:py-16" aria-labelledby="mesures-title">
    <div class="container-wide space-y-6">
      <h2 id="mesures-title" class="text-title text-ink">Mesures</h2>
      <div class="mesures">
        <div>
          <h3 class="text-body font-bold text-ink">Part reconnue</h3>
          <p class="text-small text-ink tabular">
            {plural(releve.bilan.certifies, 'article certifié', 'articles certifiés')} sur
            {plural(releve.bilan.articles, 'article examiné', 'articles examinés')}{reconnue ? `, soit ${reconnue}` : ''}.
          </p>
          <p class="text-small text-muted">
            Méthode : le noyau examine les articles en vigueur de notre copie de LEGI, puis compte ceux qu’il certifie. Relevé du
            {formatLegiDate(releve.bilan.examines_le)}.
          </p>
        </div>
        <div>
          <h3 class="text-body font-bold text-ink">Ce qui est prouvé</h3>
          <p class="text-small text-ink">Sur les {plural(releve.fiches.length, 'certificat publié', 'certificats publiés')} :</p>
          <ul class="text-small text-ink tabular">
            <li>{formatInt(natures.règles)} avec des règles prouvées par le solveur ;</li>
            {#if natures.propriétés}
              <li>{formatInt(natures.propriétés)} avec la seule règle de départage prouvée, programme essayé ;</li>
            {/if}
            <li>{formatInt(natures.transcription)} avec une simple transcription de valeurs, sans règle à prouver.</li>
          </ul>
          <p class="text-small text-muted">
            Méthode : compté dans les certificats publiés, périmés compris.
            <a href={`${depot}/docs/NOYAU.md`} rel="external noopener">Ce que prouve le solveur</a>.
          </p>
        </div>
        <div>
          <h3 class="text-body font-bold text-ink">Abstentions</h3>
          <p class="text-small text-ink">
            <a href="#refus-title">Le nombre d’abstentions pour chaque motif</a> figure plus haut.
          </p>
        </div>
        <div>
          <h3 class="text-body font-bold text-ink">Défauts échappés</h3>
          {#if !releve.defauts}
            <p class="text-small text-ink">Le registre des défauts n’est pas lisible pour le moment.</p>
          {:else}
            <p class="text-small text-ink tabular">
              {#if releve.defauts.length}
                {plural(releve.defauts.length, 'défaut découvert', 'défauts découverts')}, dont
                {plural(corriges, 'corrigé', 'corrigés')}.
              {:else}
                0 relevé.
              {/if}
            </p>
            {#if releve.defauts.length}
              <ul class="text-small text-ink">
                {#each releve.defauts as d (d.id)}
                  <li>
                    {d.id}, {d.etat}, découvert le {formatLegiDate(d.date)},
                    <a href={`/article/${d.legiarti}`}>{d.legiarti}</a> : {d.constat}
                    Témoin : {d.temoin.entree} → {d.temoin.resultat}.
                    {#if d.etat === 'corrigé'}
                      <a href={`https://github.com/theonaciri/bugdeloi/pull/${d.correctif}`} rel="external noopener">Correctif #{d.correctif}</a>.
                      Test : {d.test}.
                    {/if}
                  </li>
                {/each}
              </ul>
            {:else}
              <p class="text-small text-ink">Cela ne veut pas dire qu’aucun défaut n’existe.</p>
            {/if}
          {/if}
          <p class="text-small text-muted">
            Méthode : défauts trouvés après fusion dans un certificat publié, notés à la main dès leur découverte. Ceux trouvés en relecture avant
            fusion n’y sont pas.
            <a href={`${depot}/docs/noyau-defauts.json`} rel="external noopener">Lire le registre</a>.
          </p>
        </div>
        <div>
          <h3 class="text-body font-bold text-ink">Coût d’une certification</h3>
          <p class="text-small text-ink">
            Aucun dépôt d’agent par certificat : le noyau n’appelle aucune IA pour certifier. Cela tient à sa construction.
          </p>
          <p class="text-small text-muted">
            Non mesuré : le travail pour écrire la grammaire et pour la relire.
            <a href={`${depot}/docs/NOYAU.md`} rel="external noopener">Lire la méthode</a>.
          </p>
        </div>
      </div>
    </div>
  </section>
{/if}

<section id="limites" class="scroll-mt-20 bg-surface py-12 sm:py-16" aria-labelledby="limites-title">
  <div class="container-wide">
    <div class="prose-page text-body text-muted">
      <h2 id="limites-title" class="text-title text-ink">Ce qu’un certificat ne dit pas</h2>
      <ul>
        <li>
          Il ne dit pas le sens des mots. « Le montant mentionné à l’article L. 213-1 » vaut 120 € : le certificat ne dit pas à
          qui ce montant s’applique.
        </li>
        <li>Il ne tient compte ni de la jurisprudence ni des usages.</li>
        <li>
          Le lien entre une phrase et sa règle tient à une forme écrite à l’avance, relue et testée. Une erreur dans cette forme
          fausserait tous les certificats qui l’emploient.
        </li>
        <li>
          Il est indépendant des <a href="/methode/archive-v0">niveaux N0 à N4</a> : il n’en donne aucun et n’atteste rien sur les fiches
          écrites par des IA.
        </li>
        <li>
          Il cesse de valoir quand l’article, ou un article qu’il cite, change dans LEGI. Cette page le signale environ une
          minute après l’arrivée du changement dans notre copie.
        </li>
      </ul>
      <p>
        Chacun peut tout recalculer :
        <a href={`${depot}/docs/NOYAU.md`} rel="external noopener">méthode, garanties et commandes</a>.
      </p>
    </div>
  </div>
</section>

<style>
  .prose-page li {
    max-width: 54ch;
  }
  .liste,
  .motifs {
    display: grid;
    border-top: 1px solid var(--line-strong);
  }
  .liste li {
    display: grid;
    gap: 0.3rem;
    padding: 0.9rem 0;
    border-bottom: 1px solid var(--line);
  }
  .liste p,
  .mesures p,
  .mesures li {
    max-width: 54ch;
  }
  .mesures {
    display: grid;
    gap: 2rem 2.5rem;
  }
  .mesures > div {
    display: grid;
    align-content: start;
    gap: 0.4rem;
  }
  @media (min-width: 64rem) {
    .liste,
    .mesures {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: 2.5rem;
    }
  }
  .motifs {
    max-width: 44rem;
    font-size: var(--fs-small);
  }
  .motifs div {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.6rem 0;
    border-bottom: 1px solid var(--line);
  }
  .motifs dd {
    font-weight: 700;
  }
</style>
