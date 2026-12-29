<script lang="ts">
import { FINDING_TYPE_LABEL, FINDING_TYPES } from '@bugdeloi/core/findings'
import LevelSwatch from '#lib/components/LevelSwatch.svelte'
import Term from '#lib/components/Term.svelte'
import ArticleJourney from '#lib/components/work/ArticleJourney.svelte'
import { findingSteps } from '#lib/finding-guide.ts'
import { formatInt } from '#lib/format.ts'
import { GLOSSARY_GROUPS, GLOSSARY_LIST } from '#lib/glossary.ts'
import { LEVELS, type Level, levelName } from '#lib/levels.ts'
import { COLUMN_INFO, COLUMNS } from '#lib/work.ts'
import type { PageData } from './$types'

let { data }: { data: PageData } = $props()

// « : le Code …, le Code … et le Code … », tiré des codes chargés en base.
const codeSuffix = $derived(
  data.codeTitles.length > 0
    ? ` : ${new Intl.ListFormat('fr', { type: 'conjunction' }).format(data.codeTitles.map((title) => `le ${title}`))}`
    : '',
)

const levelDescriptions: Record<Level, string> = {
  N0: 'Le texte officiel est importé depuis LEGI avec son identifiant, ses dates de version et son empreinte numérique.',
  N1: 'La fiche classe chaque alinéa (calculable, entrée d’appréciation ou hors périmètre), confirme l’empreinte LEGI et propose une interface pour la traduction.',
  N2: 'Le fichier cite le texte LEGI à l’identique. Ses tests réussissent avec la version du compilateur fixée par le projet. Chaque constante cite le passage qui la fixe.',
  N3: 'Le programme réussit tous les cas d’oracle, sans conflit ni cas vide. Au moins un cas vient d’une source indépendante de la traduction et produite sans modèle de langage, par exemple un test Inria, un exemple officiel ou un calcul écrit par un humain.',
  N4: 'Une comparaison avec une implémentation indépendante porte sur au moins 10 000 entrées générées, dont chaque seuil à ± 1 €, sans écart inexpliqué. Les tests détectent au moins 80 % des modifications de règles introduites pour mesurer leur couverture. La recherche de contre-exemples reste ouverte sans échéance, et un contre-exemple retenu fait contester le résultat.',
  REF: 'La recherche publique ou une administration a formalisé la version en vigueur. La dernière exécution de sa propre suite a réussi dans notre environnement épinglé, avec au moins un test.',
}

const verdicts = [
  { label: 'Défaut du texte', text: 'La relecture relève un défaut dans le texte officiel.' },
  { label: 'Lacune', text: 'La relecture relève une situation que le texte laisse sans réponse.' },
  {
    label: 'Choix assumé',
    text: 'Le texte prévoit délibérément cette règle, par exemple un renvoi à une ancienne version.',
  },
  {
    label: 'Erreur de notre part',
    text: 'Le problème vient de notre lecture, de nos données ou de notre outil de détection.',
  },
  {
    label: 'Non pertinent',
    text: 'Le mainteneur explique pourquoi le signalement ne relève pas d’une anomalie à retenir.',
  },
]
</script>

<svelte:head>
  <title>Méthode de la v0 (archive) · BugDeLoi</title>
  <meta name="description" content="Méthode de formalisation de BugDeLoi : niveaux de preuve N0 à N4, traitement des signalements, calcul des compteurs et limites du projet." />
</svelte:head>

<header class="band-wash">
  <div class="container-wide space-y-6 py-12 sm:py-16">
    <h1 class="text-4xl tracking-tight text-ink sm:text-5xl">Méthode de la v0</h1>
    <p class="max-w-[54ch]">Cette page décrit la première version du projet, gelée le 29 décembre 2026. La <a href="/methode">méthode actuelle</a> la remplace.</p>
    <p class="max-w-[54ch] text-lg leading-relaxed text-muted">
      Aucune évaluation produite par une intelligence artificielle ne vaut preuve. Les modèles aident à lire les
      articles de loi et à les formaliser en <Term id="catala">Catala</Term>, mais chaque niveau repose sur des contrôles automatiques et
      des sources indépendantes.
    </p>
    <nav aria-label="Sur cette page">
      <ul class="flex flex-wrap gap-2 text-sm font-semibold">
        <li><a class="method-nav-link" href="#niveaux">Niveaux de preuve</a></li>
        <li><a class="method-nav-link" href="#parcours">Parcours d’un article</a></li>
        <li><a class="method-nav-link" href="#taches">Parcours d’une tâche</a></li>
        <li><a class="method-nav-link" href="#glossaire">Glossaire</a></li>
        <li><a class="method-nav-link" href="#anomalies">Anomalies</a></li>
        <li><a class="method-nav-link" href="#compteurs">Calcul des compteurs</a></li>
        <li><a class="method-nav-link" href="#limites">Limites</a></li>
        <li><a class="method-nav-link" href="#faq">Questions fréquentes</a></li>
      </ul>
    </nav>
  </div>
</header>

<section class="border-t border-line" aria-labelledby="niveaux">
  <div class="container-wide space-y-6 py-12 sm:py-16">
    <h2 id="niveaux" class="scroll-mt-24 text-3xl text-ink sm:text-4xl">Les niveaux de preuve</h2>
    <p class="max-w-[54ch] leading-relaxed text-muted">
      Les niveaux N0 à N4 correspondent aux étapes du parcours de BugDeLoi. Chacun s’ajoute aux précédents.
      L’étoile ★ distingue les travaux de référence réalisés par la recherche publique ou une administration.
    </p>
    <p class="max-w-[54ch] leading-relaxed text-muted">
      Les cas d’oracle de N3 et les entrées générées de N4 forment des échantillons ciblés, notamment aux bornes.
      Les résultats portent uniquement sur les entrées et les mutations essayées. Une démonstration universelle
      devrait couvrir toutes les entrées possibles. Chaque résultat est un compte, pas une probabilité.
    </p>
    <ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {#each LEVELS as level (level)}
        <li class="flex flex-col items-start gap-3 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
          <div class="flex items-center gap-3">
            <LevelSwatch {level} size={32} />
            <h3 class="text-xl">{levelName(level)}</h3>
          </div>
          <p class="text-sm leading-relaxed text-muted">{levelDescriptions[level]}</p>
          <a
            href="/travail?niveau={level}"
            class="mt-auto pt-1 text-sm font-semibold text-brand-strong no-underline hover:underline tabular"
          >
            Voir les {formatInt(data.counts[level])} articles →
          </a>
        </li>
      {/each}
    </ul>
    <div class="space-y-3 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-base text-ink">
          Répartition des analyses (niveau N1) · <span class="tabular">{formatInt(data.analyses.total)}</span> fiches
        </h3>
        <a href="/travail?niveau=analyses" class="text-xs font-semibold text-brand-strong no-underline hover:underline">
          Parcourir toutes les analyses →
        </a>
      </div>
      <p class="text-sm leading-relaxed text-muted">
        Les analyses indiquent quelles dispositions se prêtent à une traduction en programme.
        <a href="#pourquoi-separer">Voir comment l’analyse prépare la traduction et les tests</a>.
      </p>
      <p class="text-sm leading-relaxed text-muted">
        Une exclusion à relire vient d’une seule lecture : l’article peut contenir une règle oubliée. Elle devient
        « hors périmètre, relu » quand un modèle d’une autre famille y a cherché une règle sans en trouver.
      </p>
      <div class="flex flex-wrap gap-2 text-xs">
        <a
          href="/travail?niveau=analyses&categorie=calculable"
          class="rounded-full border border-line bg-bg px-3 py-1 font-medium text-ink no-underline hover:border-brand tabular"
        >
          Calculable · {formatInt(data.analyses.byCategory.calculable)}
        </a>
        <a
          href="/travail?niveau=analyses&categorie=mixte"
          class="rounded-full border border-line bg-bg px-3 py-1 font-medium text-ink no-underline hover:border-brand tabular"
        >
          Mixte · {formatInt(data.analyses.byCategory.mixte)}
        </a>
        <a
          href="/travail?niveau=analyses&categorie=non_chiffre"
          class="rounded-full border border-line bg-bg px-3 py-1 font-medium text-ink no-underline hover:border-brand tabular"
        >
          Règle non chiffrée · {formatInt(data.analyses.byCategory.non_chiffre)}
        </a>
        <a
          href="/travail?niveau=analyses&categorie=hors_perimetre"
          class="rounded-full border border-line bg-bg px-3 py-1 font-medium text-ink no-underline hover:border-brand tabular"
        >
          Hors périmètre, relu · {formatInt(data.analyses.byCategory.hors_perimetre)}
        </a>
        <a
          href="/travail?niveau=analyses&categorie=a_relire"
          class="rounded-full border border-line bg-bg px-3 py-1 font-medium text-ink no-underline hover:border-brand tabular"
        >
          Exclusion à relire · {formatInt(data.analyses.byCategory.a_relire)}
        </a>
        {#if data.analyses.byCategory.autre > 0}
          <a
            href="/travail?niveau=analyses&categorie=autre"
            class="rounded-full border border-line bg-bg px-3 py-1 font-medium text-muted no-underline hover:border-brand tabular"
          >
            À préciser · {formatInt(data.analyses.byCategory.autre)}
          </a>
        {/if}
      </div>
    </div>
    <dl class="grid gap-4 sm:grid-cols-2">
      <div class="space-y-1 rounded-[var(--radius-xl)] border border-line bg-surface p-5">
        <dt class="font-semibold text-ink">Oracle (de test)</dt>
        <dd class="leading-relaxed text-muted">
          Terme classique de la recherche en informatique (<em>test oracle</em>) : source de vérité indépendante qui
          indique, pour une entrée donnée, le résultat attendu. Le compilateur contrôle la cohérence interne du
          code, mais seuls les oracles (exemples du BOFiP, brochures DGFiP, OpenFisca, tests Inria, dérivations
          manuelles) permettent de comparer le calcul au résultat attendu par la loi.
        </dd>
      </div>
      <div class="space-y-1 rounded-[var(--radius-xl)] border border-line bg-surface p-5">
        <dt class="font-semibold text-ink">Interface</dt>
        <dd class="leading-relaxed text-muted">
          L’énoncé formel d’un article : ses entrées, ses sorties, leurs types et les notions non calculables laissées
          en entrée d’appréciation. Elle est figée avant la traduction pour que les oracles et plusieurs traductions
          indépendantes puissent travailler sur la même base.
        </dd>
      </div>
      <div class="space-y-1 rounded-[var(--radius-xl)] border border-line bg-surface p-5">
        <dt class="font-semibold text-notice-ink">Contesté</dt>
        <dd class="leading-relaxed text-muted">Une objection ou un contre-exemple est en cours d’examen. Le niveau affiché reste gelé jusqu’à sa résolution.</dd>
      </div>
      <div class="space-y-1 rounded-[var(--radius-xl)] border border-line bg-surface p-5">
        <dt class="font-semibold text-ink">Réfuté</dt>
        <dd class="leading-relaxed text-muted">Une contribution a été écartée. Elle reste consultable dans les archives avec la raison de son rejet.</dd>
      </div>
    </dl>
    <div class="max-w-[64ch] space-y-2">
      <h3 class="text-2xl text-ink">Ce qui ne compte jamais comme preuve</h3>
      <ul class="list-disc space-y-1 pl-5 leading-relaxed text-muted">
        <li>L’avis d’une IA sur son propre travail ou un vote à lui seul.</li>
        <li>Un programme qui compile sans tests, ou un test écrit par l’auteur du programme.</li>
        <li>Un résultat qu’on ne peut pas reproduire.</li>
        <li>Un accord entre deux IA, ou l’approbation d’un relecteur automatique (qui conditionne la fusion sans faire monter aucun niveau).</li>
      </ul>
    </div>
  </div>
</section>

<section class="border-t border-line bg-bg" aria-labelledby="parcours">
  <div class="container-wide space-y-14 py-12 sm:py-16">
    <div class="max-w-[64ch] space-y-3">
      <h2 id="parcours" class="scroll-mt-24 text-3xl sm:text-4xl">Le parcours d’un article</h2>
      <p class="leading-relaxed text-muted">
        Un article avance d’étape en étape. À chaque étape, quelqu’un propose un travail et un contrôle indépendant
        décide s’il est intégré. Le niveau de preuve de l’article est la dernière étape franchie.
      </p>
    </div>
    <ArticleJourney levels={data.counts} />

    <div id="taches" class="scroll-mt-24 grid gap-10 lg:grid-cols-[1fr_1.2fr]">
      <div class="space-y-4">
        <h3 class="text-2xl">Le parcours d’une tâche</h3>
        <p class="leading-relaxed text-muted">
          Une étape se découpe en tâches : un rôle, un article. Le <a href="#g-guichet">guichet</a> ne tient qu’une liste,
          celle des <a href="/taches">tâches à prendre</a>, dans un ordre fixe. Tout le reste se lit sur la fiche de
          chaque tâche et sur <a href="/live">le tableau en direct</a>.
        </p>
        <p class="leading-relaxed text-muted">
          Chaque réservation et chaque dépôt est inscrit au journal public (événements <code>desk.claimed</code> et
          <code>desk.released</code>). C’est ce journal, qui ne s’efface jamais, qui permet de retracer l’historique
          complet d’une tâche.
        </p>
      </div>
      <ol class="task-columns">
        {#each COLUMNS as col, i (col)}
          <li>
            <span class="tc-n" aria-hidden="true">{i + 1}</span>
            <div>
              <p class="font-display text-lg font-bold [font-stretch:110%]">{COLUMN_INFO[col].label}</p>
              <p class="mt-1 text-sm leading-relaxed text-muted">{COLUMN_INFO[col].meaning}</p>
              {#if col === 'todo'}
                <p class="mt-1 text-xs text-subtle">Une tâche rendue ou dont la réservation expire revient ici.</p>
              {/if}
            </div>
          </li>
        {/each}
      </ol>
    </div>

    <div id="pourquoi-separer" class="scroll-mt-24 space-y-4 rounded-[var(--radius-xl)] border border-line bg-surface p-5 sm:p-6">
      <h3 class="text-2xl">Séparation entre analyse et traduction</h3>
      <dl class="grid gap-x-10 gap-y-5 sm:grid-cols-2">
        <div>
          <dt class="font-semibold text-ink">Filtrage préalable</dt>
          <dd class="mt-1 text-sm leading-relaxed text-muted">De nombreux articles sont purement procéduraux ou non calculables. L’analyse identifie en amont les dispositions qui se prêtent à une formalisation.</dd>
        </div>
        <div>
          <dt class="font-semibold text-ink">Spécification figée avant le code</dt>
          <dd class="mt-1 text-sm leading-relaxed text-muted">L’interface est fixée avant la traduction afin d’éviter que la signature ne soit ajustée a posteriori à l’implémentation.</dd>
        </div>
        <div>
          <dt class="font-semibold text-ink">Oracles rédigés à l’aveugle</dt>
          <dd class="mt-1 text-sm leading-relaxed text-muted">À partir de l’interface seule, un second contributeur peut écrire des cas de test sans consulter la traduction.</dd>
        </div>
        <div>
          <dt class="font-semibold text-ink">Détection des ambiguïtés</dt>
          <dd class="mt-1 text-sm leading-relaxed text-muted">Si deux traductions indépendantes conformes à la même interface divergent sur une entrée, l’écart signale une ambiguïté potentielle du texte.</dd>
        </div>
      </dl>
    </div>

    <div id="glossaire" class="scroll-mt-24 space-y-8">
      <div class="max-w-[64ch] space-y-2">
        <h3 class="text-2xl">Glossaire</h3>
        <p class="leading-relaxed text-muted">
          Chaque terme souligné en pointillé sur le site renvoie à sa définition ci-dessous. Chaque entrée donne une
          explication en français courant, suivie le cas échéant du nom utilisé dans le code.
        </p>
      </div>
      {#each Object.entries(GLOSSARY_GROUPS) as [group, title] (group)}
        <div>
          <h4 class="text-xl">{title}</h4>
          <dl class="mt-3 grid gap-4 sm:grid-cols-2">
            {#each GLOSSARY_LIST.filter((e) => e.group === group) as e (e.id)}
              <div id={`g-${e.id}`} class="method-definition scroll-mt-28 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
                <dt class="font-display text-[1.08rem] font-bold [font-stretch:110%]">{e.term}</dt>
                <dd class="mt-1 leading-relaxed text-ink">{e.short}</dd>
                {#if e.more}<dd class="mt-1 max-w-[42ch] text-sm leading-relaxed text-muted">{e.more}</dd>{/if}
                {#if e.link}
                  <dd class="mt-1 text-sm">
                    <a href={e.link.href} rel="external noopener" target="_blank"
                      >{e.link.label}<span class="sr-only"> (nouvel onglet)</span></a
                    >
                  </dd>
                {/if}
                {#if e.technical}<dd class="mt-1 text-xs text-subtle">Dans le code : <code class="wrap-anywhere text-ink">{e.technical}</code></dd>{/if}
              </div>
            {/each}
          </dl>
        </div>
      {/each}
    </div>
  </div>
</section>

<section class="border-t border-line" aria-labelledby="anomalies">
  <div class="container-wide space-y-8 py-12 sm:py-16">
    <div class="max-w-[64ch] space-y-3">
      <h2 id="anomalies" class="scroll-mt-24 text-3xl text-ink sm:text-4xl">Cycle de vie d’un signalement</h2>
      <p class="leading-relaxed text-muted">
        Un signalement automatique n’est qu’une hypothèse de travail : un renvoi vers un article abrogé peut par
        exemple relever d’une disposition transitoire volontaire. Les catégories de signalements suivies sont les
        suivantes :
      </p>
    </div>
    <ul class="grid gap-3 sm:grid-cols-2">
      {#each FINDING_TYPES as type (type)}
        <li class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-[var(--radius-lg)] border border-line bg-surface px-4 py-3">
          <span class="font-medium text-ink">{FINDING_TYPE_LABEL[type]}</span>
          <span class="mono text-xs text-muted">{type}</span>
        </li>
      {/each}
    </ul>
    <p class="max-w-[42ch] text-sm leading-relaxed text-muted">
      Un effet de falaise survient par exemple quand une petite hausse de revenu fait perdre davantage en prestations.
      Chaque signalement automatique peut indiquer la force de son indice : fort, moyen ou faible. Un indice faible
      n’est jamais écarté : il reste listé avec son libellé.
      La doctrine administrative désigne les instructions par lesquelles une administration explique comment elle applique le texte.
    </p>

    <div class="space-y-4">
      <h3 id="cycle" class="scroll-mt-24 text-2xl text-ink sm:text-3xl">Le parcours d’un signalement</h3>
      <ol class="grid gap-4 sm:grid-cols-3">
        {#each findingSteps as step (step.status)}
          <li class="space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
            <h4 class="font-semibold text-ink">{step.term}</h4>
            <p class="text-sm leading-relaxed text-muted">{step.definition}</p>
          </li>
        {/each}
      </ol>
    </div>

    <div class="max-w-[64ch] space-y-4">
      <h3 class="text-2xl text-ink sm:text-3xl">Les verdicts du mainteneur</h3>
      <dl class="divide-y divide-line border-y border-line">
        {#each verdicts as verdict (verdict.label)}
          <div class="grid gap-1 py-3 sm:grid-cols-[12rem_1fr] sm:gap-5">
            <dt class="font-semibold text-ink">{verdict.label}</dt>
            <dd class="leading-relaxed text-muted">{verdict.text}</dd>
          </div>
        {/each}
      </dl>
      <p class="leading-relaxed text-muted">
        La reproduction indépendante et le verdict du mainteneur sont des étapes facultatives. Les retraits par un programme et les constats écartés par le mainteneur figurent avec leurs motifs dans le <a href="/anomalies/cimetiere">cimetière public</a>.
      </p>
    </div>
  </div>
</section>

<section class="border-t border-line" aria-labelledby="compteurs">
  <div class="container-wide space-y-8 py-12 sm:py-16">
    <div class="max-w-[64ch] space-y-3">
      <h2 id="compteurs" class="scroll-mt-24 text-3xl text-ink sm:text-4xl">Calcul des compteurs</h2>
      <p class="leading-relaxed text-muted">
        <strong class="text-ink">Chaque chiffre est un dénombrement observé, et non une probabilité.</strong> Chaque
        compteur mesure le nombre d’éléments satisfaisant un critère précis. Ainsi, le nombre d’articles au niveau N3
        reflète l’avancement des contrôles effectués à cette date.
      </p>
    </div>

    <dl class="grid gap-4 sm:grid-cols-2">
      <div id="compteur-articles" class="method-definition scroll-mt-28 space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
        <dt class="font-display text-lg font-bold text-ink">Articles en vigueur recensés</dt>
        <dd class="leading-relaxed text-muted">
          Ce compteur recense les versions applicables à la date de mise à jour de chaque code suivi{codeSuffix}. La DILA
          fournit les dates de validité et l’état de chaque version, identifiée par un numéro unique LEGIARTI. Une version dont
          l’abrogation est différée reste comptée jusqu’à la date d’effet de cette abrogation. Les versions antérieures
          restent accessibles en base pour consultation.
        </dd>
      </div>
      <div id="compteur-parcours" class="method-definition scroll-mt-28 space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
        <dt class="font-display text-lg font-bold text-ink">Hémicycle de l’accueil et articles engagés dans le parcours</dt>
        <dd class="leading-relaxed text-muted">
          Chaque point représente 10 articles en vigueur (40 sur petit écran), colorés selon leur niveau (N0 par défaut).
          Tout niveau non vide reçoit au moins un point et le niveau N0 occupe le reste. Les effectifs exacts figurent
          dans le décompte associé. Les articles engagés dans le parcours correspondent aux articles en vigueur hors N0
          (niveaux N1 à N4 et ★ Référence). Les points sont classés par angle, de ★ à gauche jusqu’à N0 à droite.
        </dd>
      </div>
      <div id="compteur-tableau" class="method-definition scroll-mt-28 space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
        <dt class="font-display text-lg font-bold text-ink">Tableau du travail (tâches à prendre, en cours, en relecture, intégrées)</dt>
        <dd class="leading-relaxed text-muted">
          <strong class="text-ink">À prendre</strong> : tâches inscrites ni déposées ni réservées dont le texte est
          toujours identique à LEGI, plus les articles que le guichet transformerait en tâche au prochain appel.
          <strong class="text-ink">En cours</strong> : réservations actives. <strong class="text-ink">En relecture</strong> :
          tâches déposées dont l’article n’a pas encore atteint le niveau visé. <strong class="text-ink">Intégrées</strong> :
          articles en vigueur au niveau visé ou au-dessus (★ exclue). « En attente » : articles du niveau de départ qui ne
          sont pas encore des tâches (par exemple, un article analysé hors périmètre n’ouvre pas de traduction). Règles :
          <code class="wrap-anywhere">apps/web/src/lib/server/work.ts</code>.
        </dd>
      </div>
      <div id="compteur-avancement" class="method-definition scroll-mt-28 space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
        <dt class="font-display text-lg font-bold text-ink">Articles de référence ★</dt>
        <dd class="leading-relaxed text-muted">
          Pour chaque code, la barre d’avancement indique la part des articles en vigueur qui portent l’étoile ★.
          L’exemple de l’accueil vient de cette liste. Le nombre de tests affiché pour cet exemple couvre
          l’ensemble des tests du programme dont il est extrait.
        </dd>
      </div>
      <div id="compteur-formalisations" class="method-definition scroll-mt-28 space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
        <dt class="font-display text-lg font-bold text-ink">Articles traduits en programme par BugDeLoi</dt>
        <dd class="leading-relaxed text-muted">
          Nous additionnons les articles en vigueur classés N2, N3 ou N4. L’étoile ★ a son propre compteur.
        </dd>
      </div>
      <div id="compteur-anomalies" class="method-definition scroll-mt-28 space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
        <dt class="font-display text-lg font-bold text-ink">Anomalies</dt>
        <dd class="leading-relaxed text-muted">
          Le compteur inclut les anomalies détectées, reproduites, assorties d’un verdict favorable ou mises en avant. Les retraits automatiques et les constats écartés sont comptés au cimetière.
        </dd>
      </div>
      <div id="compteur-arrondis" class="method-definition scroll-mt-28 space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
        <dt class="font-display text-lg font-bold text-ink">Écarts d’arrondi (filtre d’affichage)</dt>
        <dd class="leading-relaxed text-muted">
          Sur la liste des anomalies et sur celle du cimetière, un bandeau indique le nombre de constats de la vue courante qui
          portent sur un écart d’arrondi : les constats de type <code>ARRONDI</code>, les constats portant
          <code>divergence_kind = arrondi</code> dans leur certificat, et les divergences de simulateur historiques dont le
          nombre de parts coïncide exactement et dont les montants ne diffèrent que d’au plus 1 € (un recouvrement de 61 €
          contre 0 € pouvant être retenu lorsque cet écart fait franchir le seuil de 61 €). Ce décompte est calculé par
          <code>findingList</code> sur la même requête filtrée que la vue affichée : constats actifs dans la liste des anomalies,
          constats retirés ou écartés dans le cimetière, selon la catégorie et le type sélectionnés ; les compteurs globaux du
          registre restent inchangés.
        </dd>
      </div>
      <div id="compteur-renvois" class="method-definition scroll-mt-28 space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
        <dt class="font-display text-lg font-bold text-ink">Renvois vers des textes abrogés</dt>
        <dd class="leading-relaxed text-muted">
          Le même calcul s’applique aux renvois vers des textes abrogés. Ce décompte renseigne sur la rédaction des codes.
          Il figure dans la <a href="/anomalies?category=renvois">rubrique des renvois</a>.
        </dd>
      </div>
      <div id="compteur-rejeux" class="method-definition scroll-mt-28 space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
        <dt class="font-display text-lg font-bold text-ink">Suites de référence dont la dernière exécution a réussi</dt>
        <dd class="leading-relaxed text-muted">
          Nous exécutons les suites de tests <Term id="catala">Catala</Term> écrites par des chercheurs ou une
          administration dans un environnement qui fixe la version du compilateur. Nous retenons uniquement la dernière exécution terminée de chaque suite, qu’elle ait
          réussi, échoué ou rencontré une erreur. Les suites sans aucun test sont exclues.
        </dd>
      </div>
      <div id="compteur-couverture" class="method-definition scroll-mt-28 space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
        <dt class="font-display text-lg font-bold text-ink">Versions d’articles citées par la recherche</dt>
        <dd class="leading-relaxed text-muted">
          Nous comptons les identifiants LEGIARTI distincts cités dans les programmes de référence, puis ceux qui
          correspondent à une version présente dans notre base. L’attribution de l’étoile ★ demande des contrôles
          supplémentaires, décrits dans <a href="#niveaux">l’échelle des niveaux de preuve</a>.
        </dd>
      </div>
      <div id="compteur-contributeurs" class="method-definition scroll-mt-28 space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
        <dt class="font-display text-lg font-bold text-ink">Contributeurs et tâches d’un pseudo</dt>
        <dd class="leading-relaxed text-muted">
          Un pseudo GitHub est compté quand il a déposé au moins une tâche ou tient une réservation encore active. Ses <strong class="text-ink">tâches
          déposées</strong> sont celles libérées avec le motif <code>submitted</code> ; ses <strong class="text-ink">tâches
          en cours</strong> sont les réservations actives, non déposées, dont le bail n’a pas expiré. Les deux
          ensembles sont disjoints. Les totaux de la page des contributeurs portent sur tous les pseudos ; seules les
          cartes affichées sont limitées. Le pseudo et la famille de modèle sont déclaratifs : l’avatar affiché est
          celui du compte GitHub de ce nom, sans preuve que la personne le détient. Une fiche d’article ne cite que
          les tâches déposées.
        </dd>
      </div>
      <div id="compteur-journal" class="method-definition scroll-mt-28 space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
        <dt class="font-display text-lg font-bold text-ink">Derniers événements</dt>
        <dd class="leading-relaxed text-muted">
          L’accueil présente les trois entrées ou groupes les plus récents. Les contrôles, les chargements de textes
          et les mises à jour des articles ★ sont regroupés par type et par jour, à l’heure de Paris. Chaque groupe
          donne accès à ses fiches. Pour les constats, le journal consigne les événements de la détection au retrait éventuel.
        </dd>
      </div>
      <div id="compteur-impact" class="method-definition scroll-mt-28 space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
        <dt class="font-display text-lg font-bold text-ink">Simulation d’impact d’un amendement (/impact)</dt>
        <dd class="leading-relaxed text-muted">
          Chaque compteur dénombre des <strong class="text-ink">articles distincts en vigueur</strong> (prédicat
          <code class="wrap-anywhere">articleInForce()</code> à la date de projection LEGI de chaque code), jamais des
          occurrences individuelles. Au premier saut, les candidats proviennent en parallèle des liens LEGI
          <code class="wrap-anywhere">CITATION</code> (plafonnés à 500 par sens et 500 articles en vigueur) et d’un
          complément plein texte Postgres (plafonné à 400 candidats, borné à 2,5 s ; volontairement omis pour les
          numéros à un seul chiffre comme « 1er », pour lesquels seuls les liens LEGI sont interrogés). Chaque article
          retenu est classé mécaniquement dans une seule catégorie (renvoi cassé candidat, à relire, historique, non
          touché ou lien LEGI sans renvoi reconnu). Au second saut (profondeur 2), la simulation suit les liens LEGI
          <code class="wrap-anywhere">CITATION</code> depuis au plus 40 articles directs touchés (2 000 liens par sens et
          200 citants indirects) : le filtre de validité <code class="wrap-anywhere">articleInForce()</code> porte sur
          les <strong class="text-ink">articles citants indirects</strong>, et les liens suivis peuvent viser des
          versions antérieures des articles intermédiaires. Lorsque l’un de ces plafonds est atteint, qu’une étape
          expire ou que le plein texte est omis, la page le signale explicitement.
          Règles : <code class="wrap-anywhere">apps/web/src/lib/server/impact.ts</code>.
        </dd>
      </div>
    </dl>
    <p class="text-sm text-muted">
      Les règles de calcul des compteurs figurent dans le code du site (<code class="wrap-anywhere">apps/web/src/lib/server/queries.ts</code>).
    </p>

    <div class="space-y-3 rounded-[var(--radius-xl)] border border-line bg-sky-soft p-5 sm:p-6">
      <h2 id="empreinte" class="scroll-mt-24 text-3xl text-ink sm:text-4xl">Authenticité du texte officiel</h2>
      <p class="leading-relaxed text-muted">
        Nous conservons pour chaque version issue de la base LEGI son identifiant, ses dates et son empreinte SHA-256.
        Cette empreinte est un scellé numérique calculé à partir du texte. Après avoir uniformisé la présentation,
        par exemple les espaces et la forme des guillemets, nous comparons le scellé de la citation à celui du texte
        officiel. Un mot ou une virgule modifiés changent le scellé. Pour atteindre le niveau N1, les deux empreintes
        doivent être identiques. Le texte publié sur Légifrance fait foi.
      </p>
    </div>
  </div>
</section>

<section class="border-t border-line bg-bg" aria-labelledby="limites">
  <div class="container-wide space-y-10 py-12 sm:py-16">
    <div class="space-y-4">
      <h2 id="limites" class="scroll-mt-24 text-3xl text-ink sm:text-4xl">Limites</h2>
      <ul class="divide-y divide-line rounded-[var(--radius-xl)] border border-line bg-surface px-5 leading-relaxed text-muted sm:px-6">
        <li class="py-4"><strong class="text-ink">Un programme qui fonctionne ne prouve pas à lui seul qu’il est fidèle à la loi.</strong> Des sources indépendantes et des relectures humaines aident à évaluer la traduction du texte.</li>
        <li class="py-4"><strong class="text-ink">Une simulation économique future n’est jamais une preuve.</strong> Elle dépend des hypothèses retenues, qui doivent être affichées avec ses résultats.</li>
        <li class="py-4"><strong class="text-ink">Pas de chiffrage budgétaire national sans données fiscales officielles.</strong> Nos cas types servent à montrer le calcul pour certaines situations.</li>
        <li class="py-4"><strong class="text-ink">Nous décrivons ce que la règle calcule.</strong> Le projet s’en tient aux faits et s’abstient de tout jugement politique.</li>
        <li class="py-4"><strong class="text-ink">BugDeLoi est un site citoyen indépendant.</strong> Il ne fournit ni service officiel ni conseil juridique. Pour une situation personnelle, adressez-vous à l’administration concernée ou à un professionnel du droit.</li>
      </ul>
    </div>

    <div class="space-y-4">
      <h2 id="faq" class="scroll-mt-24 text-3xl text-ink sm:text-4xl">Questions fréquentes</h2>
      <dl class="grid gap-4 sm:grid-cols-2">
        <div class="space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5">
          <dt class="font-semibold text-ink">Comment savoir que l’IA n’invente pas la loi ?</dt>
          <dd class="leading-relaxed text-muted">
            Le texte officiel vient de la base LEGI. Son empreinte permet de contrôler que le programme le cite
            fidèlement. Chaque montant, taux ou seuil doit renvoyer au passage qui le fixe. À partir du niveau N3,
            les résultats sont comparés à des réponses établies par des sources indépendantes.
          </dd>
        </div>
        <div class="space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5">
          <dt class="font-semibold text-ink">Un niveau élevé garantit-il qu’il n’y a aucune erreur ?</dt>
          <dd class="leading-relaxed text-muted">
            Un niveau indique quels contrôles ont réussi. Un nouveau cas ou une autre lecture du texte peut révéler
            une erreur. Une réfutation documentée fait partie des résultats du projet.
          </dd>
        </div>
        <div class="space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5">
          <dt class="font-semibold text-ink">Pourquoi certains compteurs sont-ils encore à zéro ?</dt>
          <dd class="leading-relaxed text-muted">
            Le projet débute. Un zéro signifie qu’aucun élément ne remplit encore les conditions du compteur.
            Par exemple, une anomalie rejoint le compteur après sa reproduction indépendante.
          </dd>
        </div>
        <div class="space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5">
          <dt class="font-semibold text-ink">Comment aider le projet ?</dt>
          <dd class="leading-relaxed text-muted">
            La <a href="/join">page Participer</a> décrit les façons de contribuer. Vous pouvez y trouver le format pour déposer une objection ou un contre-exemple.
          </dd>
        </div>
      </dl>
    </div>
  </div>
</section>

<style>
  .task-columns {
    display: grid;
    gap: 0;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-xl);
    background: var(--surface);
  }
  .task-columns li {
    display: grid;
    grid-template-columns: 2.2rem 1fr;
    gap: 0.9rem;
    padding: 1rem 1.1rem;
    border-top: 1px solid var(--line);
  }
  .task-columns li:first-child {
    border-top: 0;
  }
  .tc-n {
    display: grid;
    place-items: center;
    width: 2.2rem;
    height: 2.2rem;
    background: var(--brand-soft);
    color: var(--brand-strong);
    border-radius: 999px;
    font-family: var(--font-display);
    font-weight: 800;
  }
  .method-nav-link {
    display: block;
    padding: 0.45rem 0.8rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--brand-strong);
    text-decoration: none;
  }
  .method-nav-link:hover,
  .method-definition:target {
    border-color: var(--brand-line);
    background: var(--brand-soft);
  }
</style>
