<script lang="ts">
import { ArrowRight } from '@lucide/svelte'
import Term from '#lib/components/Term.svelte'
import VisionFigure from '#lib/components/viz/VisionFigure.svelte'
import { findingListHref } from '#lib/finding-links.ts'
import { formatInt } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

const state = $derived(data.state)
const plural = (n: number, one: string, many: string) => (n > 1 ? many : one)
</script>

<svelte:head>
  <title>Ce que la carte rendrait possible · BugDeLoi</title>
  <meta
    name="description"
    content="Ce qu’une carte complète de la loi calculable permettrait : repérer les défauts du texte en continu, mesurer un changement avant le vote, partager une référence commune et écrire la loi avec des contrôles. Et ce qu’elle ne fera pas."
  />
</svelte:head>

<header class="band-wash">
  <div class="container-wide grid gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-center">
    <div class="space-y-6">
      <h1 class="text-4xl tracking-tight text-ink sm:text-5xl">Ce qu’une carte complète de la loi rendrait possible</h1>
      <p class="max-w-[48ch] text-lg leading-relaxed text-muted">
        Aujourd’hui, chaque article se lit seul. Une carte relie chaque article à ceux qu’il cite et rend chaque calcul
        rejouable. La loi devient un objet que chacun peut contrôler, avant comme après son vote.
      </p>
      <nav aria-label="Sur cette page">
        <ul class="flex flex-wrap gap-2 text-sm font-semibold">
          <li><a class="pill-link" href="#defauts">Repérer les défauts</a></li>
          <li><a class="pill-link" href="#impact">Mesurer un changement</a></li>
          <li><a class="pill-link" href="#reference">Une référence commune</a></li>
          <li><a class="pill-link" href="#redaction">Écrire avec des contrôles</a></li>
          <li><a class="pill-link" href="#limites">Limites</a></li>
          <li><a class="pill-link" href="#aujourdhui">Où en est la carte</a></li>
        </ul>
      </nav>
    </div>
    <figure class="vision-figure">
      <VisionFigure kind="carte" labelledby="fig-carte" />
      <figcaption id="fig-carte">
        À gauche, des articles sans lien visible. À droite, les mêmes articles reliés par leurs renvois : la carte montre
        un renvoi cassé (trait rouge pointillé) et signale les points à examiner (drapeaux).
      </figcaption>
    </figure>
  </div>
</header>

<!-- 1. Défauts -->
<section id="defauts" class="scroll-mt-20 border-t border-line" aria-labelledby="defauts-title">
  <div class="container-wide space-y-10 py-14 sm:py-20">
    <div class="vision-row">
      <div class="space-y-4">
        <p class="step-number" aria-hidden="true">1</p>
        <h2 id="defauts-title" class="text-display text-ink max-w-[20ch]">Repérer les défauts du texte en continu</h2>
        <p class="vision-lead">
          Un renvoi vers un article abrogé, un cas qu’aucun alinéa ne règle, deux règles qui se contredisent : ces défauts
          sont invisibles tant que les textes ne sont pas reliés.
        </p>
        <p class="vision-lead">
          Sur une carte, des programmes les cherchent à chaque mise à jour du texte officiel. Chaque constat reçoit un
          <Term id="certificat">certificat</Term> que n’importe qui peut rejouer.
        </p>
      </div>
      <figure class="vision-figure">
        <VisionFigure kind="boucle" labelledby="fig-boucle" />
        <figcaption id="fig-boucle">
          Le texte officiel est relu chaque nuit par des détecteurs. Chaque constat entre dans un registre public avec un
          certificat rejouable.
        </figcaption>
      </figure>
    </div>

    <div class="vision-row">
      <div class="space-y-4">
        <h3 class="text-title font-display font-bold text-ink">Les effets qui n’apparaissent qu’en combinant les textes</h3>
        <p class="vision-lead">
          L’impôt, les prestations et l’aide au logement relèvent de codes différents. Chacun peut être cohérent seul.
          Additionnés, ils peuvent faire baisser le revenu disponible quand le revenu brut monte.
        </p>
        <p class="vision-lead">
          Seule une carte qui chaîne les calculs d’un code à l’autre peut montrer ce saut, appelé
          <Term id="falaise">falaise</Term>.
        </p>
      </div>
      <figure class="vision-figure">
        <VisionFigure kind="chaine" labelledby="fig-chaine" />
        <figcaption id="fig-chaine">
          Schéma de principe, sans échelle : trois règles continues dont la somme baisse sur une plage de revenu (trait
          rouge).
        </figcaption>
      </figure>
    </div>

    <p class="text-small">
      <a class="inline-flex items-center gap-1 font-semibold" href={findingListHref()}>
        Consulter le registre des anomalies <ArrowRight class="size-3.5" aria-hidden="true" />
      </a>
    </p>
  </div>
</section>

<!-- 2. Impact -->
<section id="impact" class="scroll-mt-20 border-t border-line bg-surface" aria-labelledby="impact-title">
  <div class="container-wide space-y-10 py-14 sm:py-20">
    <div class="vision-row">
      <div class="space-y-4">
        <p class="step-number" aria-hidden="true">2</p>
        <h2 id="impact-title" class="text-display text-ink max-w-[20ch]">Mesurer un changement avant le vote</h2>
        <p class="vision-lead">
          Un amendement modifie un article. La carte suit les renvois et liste les textes touchés : ceux qui le citent,
          ceux qui reprennent sa définition, ceux dont un seuil dépend de lui.
        </p>
        <p class="vision-lead">Un renvoi cassé ou un seuil déplacé se voit avant l’adoption, pas après.</p>
        <p class="vision-lead">
          Une première partie est en ligne : la page recense les articles en vigueur qui citent le texte modifié.
        </p>
        <p>
          <a class="inline-flex items-center gap-1 font-semibold" href="/impact">
            Simuler un amendement <ArrowRight class="size-4" aria-hidden="true" />
          </a>
        </p>
      </div>
      <figure class="vision-figure">
        <VisionFigure kind="onde" labelledby="fig-onde" />
        <figcaption id="fig-onde">
          L’article modifié est au centre. Les textes reliés à lui sont atteints : deux restent cohérents, deux sont
          signalés en rouge.
        </figcaption>
      </figure>
    </div>

    <div class="vision-row">
      <div class="space-y-4">
        <h3 class="text-title font-display font-bold text-ink">Qui gagne, qui perd</h3>
        <p class="vision-lead">
          Quand les règles sont formalisées, on peut calculer la règle actuelle et la règle proposée sur les mêmes foyers.
          L’écart se lit pour chaque niveau de revenu, avant que le texte s’applique.
        </p>
        <p class="vision-lead">
          Aujourd’hui, le bac à sable compare deux versions d’une traduction sur un scénario à la fois.
        </p>
        <p>
          <a class="inline-flex items-center gap-1 font-semibold" href="/editeur">
            Ouvrir le bac à sable <ArrowRight class="size-4" aria-hidden="true" />
          </a>
        </p>
      </div>
      <figure class="vision-figure">
        <VisionFigure kind="gagnants" labelledby="fig-gagnants" />
        <figcaption id="fig-gagnants">
          Schéma de principe, sans échelle. Le revenu est en abscisse, le montant perçu en ordonnée. Dans cet exemple,
          la règle proposée (pointillés) verse plus que la règle actuelle (trait plein) sur les revenus les plus bas, puis
          moins au-delà du point où les deux courbes se croisent.
        </figcaption>
      </figure>
    </div>
  </div>
</section>

<!-- 3. Référence commune -->
<section id="reference" class="scroll-mt-20 border-t border-line" aria-labelledby="reference-title">
  <div class="container-wide py-14 sm:py-20">
    <div class="vision-row">
      <div class="space-y-4">
        <p class="step-number" aria-hidden="true">3</p>
        <h2 id="reference-title" class="text-display text-ink max-w-[20ch]">Une référence commune pour ce que la loi calcule</h2>
        <p class="vision-lead">
          Simulateurs publics, logiciels de paie, outils des organismes : chacun réécrit les mêmes règles de son côté. Une
          lecture écrite en <Term id="catala">Catala</Term>, publique et rejouable, permet de les comparer sur les mêmes
          entrées.
        </p>
        <p class="vision-lead">
          Un écart devient un constat daté, avec l’alinéa en cause. Un simulateur peut aussi citer l’alinéa qui fixe chaque
          montant : chacun voit d’où vient le chiffre et peut faire valoir ses droits.
        </p>
        <p>
          <a class="inline-flex items-center gap-1 font-semibold" href="/api/v1/reference" data-sveltekit-reload>
            Ouvrir l’API de référence (JSON) <ArrowRight class="size-4" aria-hidden="true" />
          </a>
        </p>
      </div>
      <figure class="vision-figure">
        <VisionFigure kind="reference" labelledby="fig-reference" />
        <figcaption id="fig-reference">
          Une seule lecture du texte, écrite et rejouable, sert d’étalon à trois mises en œuvre. Deux donnent le même
          résultat ; la troisième s’en écarte (≠).
        </figcaption>
      </figure>
    </div>
  </div>
</section>

<!-- 4. Rédaction -->
<section id="redaction" class="scroll-mt-20 border-t border-line bg-surface" aria-labelledby="redaction-title">
  <div class="container-wide py-14 sm:py-20">
    <div class="vision-row">
      <div class="space-y-4">
        <p class="step-number" aria-hidden="true">4</p>
        <h2 id="redaction-title" class="text-display text-ink max-w-[20ch]">Écrire la loi avec des contrôles</h2>
        <p class="vision-lead">
          Les contrôles qui tournent sur les textes en vigueur peuvent tourner sur un projet de texte. Le rédacteur voit les
          renvois cassés, les arrondis non précisés et les cas sans règle pendant qu’il écrit.
        </p>
        <p class="vision-lead">
          Le même outil peut produire la version consolidée et suivre, d’une version à l’autre, le nombre de renvois et
          d’exceptions que le texte accumule.
        </p>
        <p>
          <a class="inline-flex items-center gap-1 font-semibold" href="/controle">
            Contrôler un projet de texte <ArrowRight class="size-4" aria-hidden="true" />
          </a>
        </p>
      </div>
      <figure class="vision-figure">
        <VisionFigure kind="redaction" labelledby="fig-redaction" />
        <figcaption id="fig-redaction">Un projet de texte relu par les contrôles : trois lignes reçoivent une remarque dans la marge.</figcaption>
      </figure>
    </div>
  </div>
</section>

<!-- 5. Limites -->
<section id="limites" class="scroll-mt-20 border-t border-line" aria-labelledby="limites-title">
  <div class="container-wide space-y-10 py-14 sm:py-20">
    <h2 id="limites-title" class="text-display text-ink max-w-[20ch]">Ce que la carte ne fera pas</h2>

    <div class="vision-row">
      <div class="space-y-4">
        <h3 class="text-title font-display font-bold text-ink">Elle ne remplace pas le jugement</h3>
        <p class="vision-lead">
          « Faute grave », « délai raisonnable » : ces notions ne se calculent pas. La carte les reçoit comme des
          <Term id="appreciation">entrées d’appréciation</Term>, fournies par une personne, et ne les fabrique jamais.
        </p>
        <p class="vision-lead">
          Un constat n’est pas non plus un verdict. Il dit ce qu’un programme a relevé ; une personne peut ensuite juger
          s’il s’agit d’un défaut du texte, d’un choix assumé ou d’une erreur de notre part.
        </p>
      </div>
      <figure class="vision-figure">
        <VisionFigure kind="appreciation" labelledby="fig-appreciation" />
        <figcaption id="fig-appreciation">
          Le calcul reçoit des données (revenu, nombre d’enfants) et une appréciation humaine (pointillés verts). Il
          n’invente pas cette appréciation.
        </figcaption>
      </figure>
    </div>

    <div class="vision-row">
      <div class="space-y-4">
        <h3 class="text-title font-display font-bold text-ink">Sa couverture avance par couches</h3>
        <p class="vision-lead">
          Relier les textes par leurs renvois couvre vite des codes entiers. Formaliser un calcul et l’éprouver contre des
          sources indépendantes prend bien plus de temps. Chaque couche est donc plus étroite que la précédente.
        </p>
      </div>
      <figure class="vision-figure">
        <VisionFigure kind="couches" labelledby="fig-couches" />
        <figcaption id="fig-couches">
          Schéma de principe : les largeurs ne sont pas à l’échelle. Les comptes réels figurent dans la section suivante.
        </figcaption>
      </figure>
    </div>
  </div>
</section>

<!-- 6. Où en est la carte : seuls nombres de la page, calculés depuis l'instantané. -->
<section id="aujourdhui" class="scroll-mt-20 border-t border-line bg-surface" aria-labelledby="aujourdhui-title">
  <div class="container-wide space-y-8 py-14 sm:py-20">
    <h2 id="aujourdhui-title" class="text-display text-ink max-w-[20ch]">Où en est la carte aujourd’hui</h2>
    {#if state}
      <dl class="tally">
        <div>
          <dt>
            Articles en vigueur recensés, dans {formatInt(state.codes)}
            {plural(state.codes, 'code suivi', 'codes suivis')}
          </dt>
          <dd><a href="/methode/archive-v0#compteur-articles" class="tabular">{formatInt(state.inForce)}</a></dd>
        </div>
        <div>
          <dt>Articles traduits en programme par BugDeLoi (niveaux N2 à N4)</dt>
          <dd><a href="/methode/archive-v0#compteur-formalisations" class="tabular">{formatInt(state.translated)}</a></dd>
        </div>
        <div>
          <dt>Anomalies au registre</dt>
          <dd><a href={findingListHref('anomalies')} class="tabular">{formatInt(state.anomalies)}</a></dd>
        </div>
        <div>
          <dt>Renvois vers des textes abrogés</dt>
          <dd><a href={findingListHref('renvois')} class="tabular">{formatInt(state.renvois)}</a></dd>
        </div>
      </dl>
      <p class="text-small text-muted">
        Ces nombres sont calculés à partir de la base publique. Chaque définition figure dans
        <a href="/methode/archive-v0#compteurs">le calcul des compteurs</a>.
      </p>
    {:else}
      <p class="vision-lead">Les comptes sont indisponibles pour le moment. Réessayez dans quelques minutes.</p>
    {/if}
    <div class="space-y-3">
      <h3 class="text-title font-display font-bold text-ink">Les jalons en ligne</h3>
      <ul class="milestones">
        {#if state}
          <li>
            Extension à {formatInt(state.codes)} {plural(state.codes, 'code', 'codes')} : {state.codeShorts.join(', ')}.
          </li>
        {/if}
        <li>
          <a href="/editeur">Bac à sable Catala</a>, exécuté par un service local isolé (<code>bugdeloi-sandbox</code>).
        </li>
        <li><a href="/controle">Contrôle d’un projet de texte</a>, pour les codes CGI, CSS et CCH.</li>
        <li><a href="/impact">Simulation d’impact d’un amendement</a> sur les renvois.</li>
        <li>
          <a
            href="https://github.com/theonaciri/bugdeloi/blob/main/docs/notes/cartographie-code-de-la-route.md"
            rel="external noopener"
            target="_blank">Cartographie du Code de la route</a
          > : structure, règles calculables, sources de référence et plan de traduction.
        </li>
        <li>
          <a href="/api/v1/reference" data-sveltekit-reload>API de référence</a> des constantes, seuils, taux et dates
          (N2 à N4).
        </li>
      </ul>
    </div>

    <div class="flex flex-wrap gap-x-6 gap-y-3 font-semibold">
      <a class="inline-flex items-center gap-1" href="/carte">Explorer la carte <ArrowRight class="size-4" aria-hidden="true" /></a>
      <a class="inline-flex items-center gap-1" href="/taches">Prendre une tâche <ArrowRight class="size-4" aria-hidden="true" /></a>
      <a class="inline-flex items-center gap-1" href="/methode/archive-v0">Lire la méthode et ses limites <ArrowRight class="size-4" aria-hidden="true" /></a>
    </div>
  </div>
</section>

<style>
  .milestones {
    display: grid;
    gap: 0.5rem;
    max-width: 68ch;
    list-style: disc;
    padding-left: 1.25rem;
    color: var(--ink-muted);
  }
  .vision-row {
    display: grid;
    gap: 2rem;
    align-items: center;
  }
  @media (min-width: 64rem) {
    .vision-row {
      grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
      gap: 4rem;
    }
  }
  .vision-lead {
    max-width: 52ch;
    font-size: var(--fs-body);
    line-height: 1.65;
    color: var(--ink-muted);
  }
  .step-number {
    font-family: var(--font-display);
    font-size: 2.75rem;
    font-weight: 800;
    line-height: 1;
    color: var(--brand);
    font-variant-numeric: tabular-nums;
  }
  .vision-figure {
    display: grid;
    gap: 0.85rem;
    margin: 0;
    max-width: 36rem;
  }
  .vision-figure figcaption {
    max-width: 50ch;
    text-wrap: pretty;
    font-size: var(--fs-small);
    line-height: 1.55;
    color: var(--ink-muted);
  }
  .pill-link {
    display: block;
    padding: 0.45rem 0.8rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--brand-strong);
    text-decoration: none;
  }
  .pill-link:hover,
  .pill-link:focus-visible {
    border-color: var(--brand-line);
    background: var(--brand-soft);
  }
  /* Décompte réglé comme un résultat de vote : libellé à gauche, nombre à droite. */
  .tally {
    display: grid;
    max-width: 48rem;
    border-top: 1px solid var(--line-strong);
  }
  .tally > div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 1.5rem;
    padding: 0.9rem 0;
    border-bottom: 1px solid var(--line);
  }
  .tally dt {
    color: var(--ink);
  }
  .tally dd {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.6rem;
    font-weight: 800;
  }
  .tally dd a {
    color: var(--brand-strong);
    text-decoration: none;
  }
  .tally dd a:hover,
  .tally dd a:focus-visible {
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }
</style>
