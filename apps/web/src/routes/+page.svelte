<script lang="ts">
import {
  ArrowRight,
  BookOpen,
  Calculator,
  ExternalLink,
  MessagesSquare,
  Plus,
  Scale,
  Terminal,
} from '@lucide/svelte'
import { TIER_LABELS } from '#lib/agent-stats.ts'
import { C03_BREAKDOWNS } from '#lib/c03-breakdowns.ts'
import ApproachComparison from '#lib/components/ApproachComparison.svelte'
import {
  ArticleVoyage,
  CatalaIntro,
  Disclosure,
  DuotonePhoto,
  FactCard,
  HeroTriptych,
  LawMosaic,
  LevelProgressBar,
  ShareButton,
} from '#lib/components/editorial/index.ts'
import FindingCounts from '#lib/components/FindingCounts.svelte'
import { CopyButton } from '#lib/components/ui/index.ts'
import EvidenceBadge from '#lib/components/v2/EvidenceBadge.svelte'
import RevenueCurve from '#lib/components/v2/RevenueCurve.svelte'
import AllowanceGap from '#lib/components/viz/AllowanceGap.svelte'
import AnomalyDiagram from '#lib/components/viz/AnomalyDiagram.svelte'
import GoalAtlas, { type AnomalyKind } from '#lib/components/viz/GoalAtlas.svelte'
import VisionFigure, { type VisionKind } from '#lib/components/viz/VisionFigure.svelte'
import { findingListHref } from '#lib/finding-links.ts'
import { formatInt } from '#lib/format.ts'
import { eurosSignes } from '#lib/foyer.ts'
import { addCounts, emptyLevelCounts } from '#lib/levels.ts'
import { countUp } from '#lib/motion.ts'
import { type CodeTone, codePhoto, isCodeTone } from '#lib/photos.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

const exemple = $derived(data.exemple)
const snap = $derived(data.snapshot)
const sp = $derived(data.specimen)
const c03 = $derived(data.c03)
const levels = $derived.by(() => {
  const counts = emptyLevelCounts()
  for (const code of snap?.codes ?? []) addCounts(counts, code.byLevel)
  return counts
})
const totalArticles = $derived((snap?.codes ?? []).reduce((sum, c) => sum + c.inForce, 0))
const followedCodes = $derived(snap?.codes ?? [])
// Même somme que /methode#compteur-formalisations : N2 à N4, sans ★.
const translated = $derived(levels.N2 + levels.N3 + levels.N4)
const spotlight = $derived(data.spotlight)

const TOOLS = [
  {
    href: '/experiences',
    title: 'Expériences et simulateurs',
    line: 'Retrouvez les études comparatives, la courbe de l’impôt et le calcul du revenu disponible.',
    action: 'Voir les expériences',
  },
  {
    href: '/enquetes',
    title: 'Enquêtes',
    line: 'Rejouez un effet de seuil et consultez les hypothèses du calcul.',
    action: 'Lire les enquêtes',
  },
  {
    href: '/reformes',
    title: 'Comparateur de réformes',
    line: 'Comparez les effets d’une modification des règles sur plusieurs foyers.',
    action: 'Tester une réforme',
  },
  {
    href: '/atelier',
    title: 'API de calcul et MCP',
    line: 'Retrouvez les calculs du simulateur et leurs sources dans une application ou un assistant.',
    action: 'Consulter l’API',
  },
  {
    href: '/editeur',
    title: 'Bac à sable Catala',
    line: 'Modifiez un taux, un seuil ou une règle d’une traduction, puis comparez votre version à la version officielle.',
    action: 'Modifier un article',
  },
  {
    href: '/controle',
    title: 'Contrôle d’un brouillon législatif',
    line: 'Collez un projet de loi, de décret ou un amendement pour relever des indices à examiner.',
    action: 'Contrôler un texte',
  },
  {
    href: '/impact',
    title: 'Impact d’un amendement',
    line: 'Choisissez un article et une opération pour recenser les articles en vigueur qui le citent.',
    action: 'Simuler un amendement',
  },
  {
    href: '/api/v1/reference',
    title: 'API de référence',
    line: 'Montants, taux, seuils et dates des articles traduits (niveaux N2 à N4), en JSON.',
    action: 'Ouvrir la réponse JSON',
  },
]

const mcpCommand = $derived(`claude mcp add --transport http bugdeloi ${data.origin}/api/mcp`)

let feedFilter = $state<'all' | 'impots' | 'social'>('all')

// Ce qu'une carte complète permettrait : chaque ligne mène à sa section de /perspectives.
const VISION_USES: { kind: VisionKind; anchor: string; title: string; line: string }[] = [
  {
    kind: 'detect-mini',
    anchor: 'defauts',
    title: 'Repérer les défauts en continu',
    line: 'Renvois cassés, cas sans règle, sauts de revenu : relevés à chaque mise à jour, avec un certificat rejouable.',
  },
  {
    kind: 'impact-mini',
    anchor: 'impact',
    title: 'Mesurer un changement avant le vote',
    line: 'Voir les articles qu’un amendement touche et les foyers qu’il fait gagner ou perdre.',
  },
  {
    kind: 'reference-mini',
    anchor: 'reference',
    title: 'Partager une référence commune',
    line: 'Comparer simulateurs et logiciels à une même lecture du texte, écrite et rejouable.',
  },
  {
    kind: 'redaction-mini',
    anchor: 'redaction',
    title: 'Écrire la loi avec des contrôles',
    line: 'Signaler dès la rédaction un renvoi cassé ou un seuil sans règle d’arrondi.',
  },
]

// Les cinq sortes d'anomalies que la carte doit faire apparaître (définitions : /methode, AGENTS.md §4.4).
const GOAL_KINDS: { kind: AnomalyKind; title: string; line: string }[] = [
  { kind: 'VIDE', title: 'Cas sans règle', line: 'Une situation réelle qu’aucun alinéa ne règle.' },
  {
    kind: 'CONFLIT',
    title: 'Règles contradictoires',
    line: 'Deux alinéas donnent deux résultats pour le même cas.',
  },
  {
    kind: 'FALAISE',
    title: 'Effet de seuil',
    line: 'Une petite variation de revenu entraîne une hausse ou une baisse brutale.',
  },
  {
    kind: 'CADUC',
    title: 'Période échue',
    line: 'Un article en vigueur dont la période est close, ou chiffré en francs.',
  },
  {
    kind: 'REF_MORTE',
    title: 'Renvoi vers un texte abrogé',
    line: 'Un article en vigueur cite un article qui n’existe plus.',
  },
]
let goalActive = $state<AnomalyKind | null>(null)

const CODE_TAGLINES: Record<string, string> = {
  CGI: 'Impôt sur le revenu, TVA, décote et crédits d’impôt.',
  CSS: 'Allocations familiales, assurance maladie, cotisations et retraite.',
  CCH: 'Aides au logement (APL), bail et plafonds de ressources.',
  CT: 'Contrat de travail, durée du travail, salaire et chômage.',
  CASF: 'RSA, aide sociale, handicap et protection de l’enfance.',
  CR: 'Permis à points, vitesses, alcoolémie, amendes et contrôle technique.',
  CCONS: 'Crédit à la consommation, information du consommateur, surendettement.',
  CMF: 'Épargne réglementée, moyens de paiement, marchés financiers.',
}

const CR_MAP_URL =
  'https://github.com/theonaciri/bugdeloi/blob/main/docs/notes/cartographie-code-de-la-route.md'

const CODE_TONE = (short: string): CodeTone => {
  const up = short.toUpperCase()
  return isCodeTone(up) ? up : 'INK'
}

const c03Deltas = $derived(
  c03.spotlights.map((s) => {
    const diff = (s.actualCents - s.expectedCents) / 100
    const sign = diff >= 0 ? '+' : '−'
    return {
      ...s,
      expectedEur: (s.expectedCents / 100).toFixed(2).replace('.', ','),
      actualEur: (s.actualCents / 100).toFixed(2).replace('.', ','),
      deltaLabel: `${sign}${Math.abs(diff).toFixed(2).replace('.', ',')} €`,
    }
  }),
)
</script>

<svelte:head>
  <title>BugDeLoi · Examiner une règle ou simuler son effet</title>
  <meta name="description" content="Comparez les articles de loi, simulez l’impôt d’un foyer ou confrontez une affirmation publique aux textes cités." />
  <meta property="og:title" content="BugDeLoi · Que vérifier dans la loi ?" />
  <meta property="og:description" content="Retrouvez les textes, les calculs et leurs limites pour chaque cas étudié." />
</svelte:head>

<section class="band-wash py-8 sm:py-16" aria-labelledby="hero-title">
  <div class="container-wide grid items-center gap-6 lg:grid-cols-[5fr_7fr] lg:gap-16">
    <div class="space-y-4">
      <h1 id="hero-title" class="text-display-xl text-ink">Que vérifier dans la loi ?</h1>
      <p class="max-w-[40ch] text-body text-muted">
        BugDeLoi relie les articles de loi aux calculs de l’impôt et des aides. On peut y examiner un renvoi, comprendre une baisse d’allocation ou tester une réforme.
      </p>
    </div>
    <nav aria-label="Choisir une question" class="divide-y divide-line border-y border-line">
      {#each [
        { href: '/anomalies/selection', icon: BookOpen, title: 'Examiner un constat', line: 'Suivez un renvoi et voyez si l’article cité traite encore du même sujet.' },
        { href: '/simuler', icon: Calculator, title: 'Calculer l’impôt et les aides', line: 'Faites varier le salaire, le loyer ou la composition du foyer.' },
        { href: '/reformes', icon: Scale, title: 'Comparer des réformes', line: 'Mesurez ce que change un barème pour différents foyers.' },
        { href: '/experiences/lisnard-2027#enquetes', icon: MessagesSquare, title: 'Vérifier une affirmation', line: 'Examinez les contradictions entre règles signalées dans le Livre noir de David Lisnard.' },
      ] as action (action.href)}
        {@const Icon = action.icon}
        <a href={action.href} class="group flex items-center gap-3 py-4 no-underline sm:gap-6">
          <Icon class="hidden size-8 shrink-0 text-brand-strong sm:block" aria-hidden="true" />
          <span class="space-y-1">
            <span class="block font-display font-bold text-title text-brand-strong group-hover:underline">{action.title}</span>
            <span class="block max-w-[48ch] text-small text-muted">{action.line}</span>
          </span>
          <ArrowRight class="ml-auto size-5 shrink-0 text-brand-strong" aria-hidden="true" />
        </a>
      {/each}
    </nav>
  </div>
</section>

<section class="border-t border-line bg-surface py-10 sm:py-14" aria-labelledby="enquete-title">
  <div class="container-wide grid items-center gap-8 lg:grid-cols-[5fr_7fr] lg:gap-16">
    <div class="space-y-4">
      <h2 id="enquete-title" class="text-display text-ink">Pourquoi l’aide au logement baisse-t-elle à la sortie du RSA ?</h2>
      <p class="max-w-[48ch] text-muted">{exemple.foyer}. Dans cette simulation à revenu stable, le salaire entre de nouveau dans le calcul de l’aide au logement. Sa variation annuelle est de <strong class="text-ink">{eurosSignes(exemple.variationApl)}</strong>.</p>
      <div class="flex flex-wrap gap-x-6 gap-y-3 font-semibold">
        <a href="/enquetes/{exemple.slug}">Lire l’enquête</a>
        <a href={exemple.lien}>Simuler ce foyer</a>
      </div>
    </div>
    <figure class="min-w-0">
      <RevenueCurve courbe={exemple.courbe} falaises={exemple.falaises} revenu={exemple.revenu} disponible={exemple.disponible} hauteur={210} />
      <figcaption class="mt-4 flex flex-wrap items-baseline justify-between gap-2 text-small text-muted">
        <span>Revenu annuel du foyer sur l’axe horizontal. À ce seuil, le revenu disponible varie de <strong class="text-ko">{eurosSignes(exemple.variation)}</strong> par an.</span>
        <EvidenceBadge statut={exemple.statut} />
        <span>Estimation du modèle, sans comparaison avec la CAF.</span>
      </figcaption>
    </figure>
  </div>
</section>

<section class="border-t border-line bg-bg py-10 sm:py-14" aria-labelledby="registre-title">
  <div class="container-wide grid gap-6 lg:grid-cols-[5fr_7fr] lg:gap-16">
    <div class="max-w-[48ch] space-y-4">
      <h2 id="registre-title" class="text-display text-ink">Où en sont les contrôles ?</h2>
      <p class="text-body text-muted">Un signalement peut être écarté ou retiré. Même reproduit, il ne dit pas à lui seul si vos droits changent.</p>
      {#if snap}
        <p class="text-small">
          Sur <a href="/methode/archive-v0#compteur-articles">{formatInt(totalArticles)} articles en vigueur</a> dans les codes suivis,
          <a href="/methode/archive-v0#compteur-formalisations">{formatInt(translated)} ont une traduction en programme (N2 à N4)</a>.
          Ces niveaux décrivent le corpus historique. Le simulateur utilise les <a href="/methode#badges">contrôles propres au calcul socio-fiscal</a>.
        </p>
      {/if}
      {#if data.refuted}
        <details class="text-small">
          <summary class="cursor-pointer font-semibold text-brand-strong">
            Cas réfutés par un contrôle indépendant ({formatInt(data.refuted.length)})
          </summary>
          <p class="my-2">Ce compte retient les constats retirés dont la fiche indique « infirmé », quel que soit le motif du retrait. Le résultat du contrôle sur les fichiers XML de la DILA prime quand il est renseigné. <a href="/anomalies/cimetiere">Voir tous les retraits et leurs motifs</a></p>
          <ul class="flex flex-wrap gap-x-4 gap-y-2">
            {#each data.refuted as row (row.id)}<li><a href="/anomalies/{row.id}">{row.id}</a></li>{/each}
          </ul>
        </details>
      {:else}
        <p class="text-small text-muted">Compte des cas réfutés indisponible.</p>
      {/if}
    </div>
    {#if snap}
      <FindingCounts counts={snap.findings} />
    {:else}
      <p class="text-muted">Compteurs momentanément indisponibles. <a href="/carte">Carte des codes</a> · <a href="/anomalies">Registre des constats</a></p>
    {/if}
  </div>
</section>

<section class="border-t border-line bg-bg py-12" aria-labelledby="exemple-title">
  <div class="container-wide grid items-center gap-8 lg:grid-cols-[5fr_7fr]">
    <h2 id="exemple-title" class="text-display text-ink">Comment passe-t-on du texte au calcul ?</h2>
    <div class="min-w-0 space-y-5">
      <!-- Catala est présenté avant sa première mention (le fil Texte → Code → Test, juste en dessous). -->
      <CatalaIntro />
      {#if sp}
        <HeroTriptych
          articleNum={sp.num}
          legiarti={sp.legiarti}
          lawText={sp.lawText}
          highlightToken={sp.highlightToken}
          constantLine={sp.constantLine}
          testAssertion={sp.testAssertion}
          level={sp.level}
          authorHandle={sp.authorHandle}
          authorFamily={sp.authorFamily}
          authorLinked={sp.authorLinked}
          authorSource={sp.authorSource}
          authorModel={sp.authorModel}
        />
        <details class="text-small text-muted">
          <summary class="cursor-pointer">Source LEGI de l’exemple historique</summary>
          <a href={sp.legifranceUrl}>{sp.legiarti}</a> · version du {sp.version}{sp.fin ? `, fin exclue le ${sp.fin}` : ''}
          <p class="break-all">SHA-256 <code>{sp.empreinte}</code></p>
        </details>
      {:else}
        <p>Exemple du corpus indisponible. <a href="/atelier">Consulter les programmes du simulateur</a></p>
      {/if}
    </div>
  </div>
</section>

<!-- OUTILS PUBLICS : ce que chacun peut essayer sans contribuer -->
<section id="outils" class="scroll-mt-20 border-t border-line bg-surface py-14 sm:py-20" aria-labelledby="outils-title">
  <div class="container-wide space-y-8">
    <div class="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end">
      <h2 id="outils-title" class="text-display text-ink max-w-[20ch]">Essayer les outils publics</h2>
      <p class="max-w-[44ch] text-body text-muted">
        Ces outils s’utilisent sans compte. Leurs résultats sont des indices et des calculs à relire, pas un conseil
        juridique.
      </p>
    </div>

    <ul class="tool-list">
      {#each TOOLS as t (t.href)}
        <li>
          <h3 class="text-title font-display font-bold text-ink">{t.title}</h3>
          <p class="text-small text-muted">{t.line}</p>
          <a
            class="inline-flex items-center gap-1 text-small font-bold"
            href={t.href}
            data-sveltekit-reload={t.href.startsWith('/api/') ? '' : undefined}
          >
            {t.action} <ArrowRight class="size-4" aria-hidden="true" />
          </a>
        </li>
      {/each}
    </ul>

  </div>
</section>

<!-- 1 bis. LE BUT : la carte du droit calculable et les cinq sortes d'anomalies qu'elle fait apparaître -->
<section id="but" class="border-t border-line bg-bg py-14 sm:py-20" aria-labelledby="but-title">
  <div class="container-wide space-y-8">
    <div class="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end">
      <h2 id="but-title" class="text-display text-ink max-w-[20ch]">La carte des articles et de leurs renvois</h2>
      <p class="max-w-[44ch] text-body text-muted">
        La carte recense les articles des codes suivis. Le registre rassemble les constats candidats, reproduits ou qualifiés.
      </p>
    </div>

    <GoalAtlas active={goalActive} />

    <ul class="goal-kinds" aria-label="Ce que la carte doit faire apparaître">
      {#each GOAL_KINDS as g (g.kind)}
        {@const n = snap?.findings.byType[g.kind] ?? 0}
        <li>
          <a
            class="goal-kind"
            href={findingListHref(undefined, undefined, g.kind)}
            onmouseenter={() => (goalActive = g.kind)}
            onmouseleave={() => (goalActive = null)}
            onfocus={() => (goalActive = g.kind)}
            onblur={() => (goalActive = null)}
          >
            <span class="goal-art"><AnomalyDiagram kind={g.kind} /></span>
            <span class="goal-text">
              <span class="block font-display text-title font-bold text-ink">{g.title}</span>
              <span class="block text-small text-muted">{g.line}</span>
              <span class="goal-count">
                {#if !snap}
                  Compte indisponible
                {:else if n > 0}
                  <span class="tabular">{formatInt(n)}</span> {n > 1 ? 'constats' : 'constat'}
                  <ArrowRight class="size-3.5" aria-hidden="true" />
                {:else}
                  Aucun constat à ce jour
                {/if}
              </span>
            </span>
          </a>
        </li>
      {/each}
    </ul>
    <p class="text-small"><a href="/methode/archive-v0#compteur-anomalies">Consulter la méthode de comptage</a></p>
  </div>
</section>

<!-- 1 bis. CE QUE LA CARTE PERMETTRAIT : quatre usages, chacun mène à sa section de /perspectives -->
<section id="perspectives" class="border-t border-line bg-surface py-14 sm:py-20" aria-labelledby="perspectives-title">
  <div class="container-wide space-y-8">
    <div class="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end">
      <h2 id="perspectives-title" class="text-display text-ink max-w-[22ch]">Ce qu’une carte complète de la loi permettrait</h2>
      <p class="max-w-[44ch] text-body text-muted">
        Une fois chaque article relié et chaque calcul rejouable, la loi devient un objet que chacun peut contrôler,
        avant comme après son vote.
      </p>
    </div>

    <ul class="vision-uses">
      {#each VISION_USES as u (u.anchor)}
        <li>
          <a class="vision-use" href="/perspectives#{u.anchor}">
            <span class="vision-art"><VisionFigure kind={u.kind} /></span>
            <span class="goal-text">
              <span class="block font-display text-title font-bold text-ink">{u.title}</span>
              <span class="block text-small text-muted">{u.line}</span>
            </span>
          </a>
        </li>
      {/each}
    </ul>
    <p>
      <a class="inline-flex items-center gap-1 font-semibold" href="/perspectives">
        Voir en détail ce que la carte rendrait possible, et ses limites <ArrowRight class="size-4" aria-hidden="true" />
      </a>
    </p>
  </div>
</section>

<!-- 2. LE MUR DES CASES : un article = une case, colorée par niveau (comptes réels) -->
{#if snap && totalArticles > 0}
  <section class="border-y border-line bg-surface py-12 sm:py-16" aria-labelledby="mur-title">
    <div class="container-wide space-y-6">
      <h2 id="mur-title" class="text-display text-ink max-w-[24ch]">
        Où en est chaque article
      </h2>
      <LawMosaic codes={snap.codes} />
    </div>
  </section>
{/if}

<!-- 3. LE FIL DES VÉRIFICATIONS : seul passage sombre (.band-ink), colonne unique 46rem façon faqt.fr -->
<section id="fil" class="band-ink py-16 sm:py-24" aria-labelledby="fil-title">
  <div class="mx-auto w-full max-w-[52rem] px-5 sm:px-8 space-y-10">
    <div class="flex flex-col items-center gap-6 text-center">
      <h2 id="fil-title" class="text-display text-[var(--band-ink-fg)]">
        Le fil des contrôles du corpus
      </h2>

      <div class="seg-control" role="group" aria-label="Filtrer le fil par domaine">
        <button type="button" class="seg-btn" aria-pressed={feedFilter === 'all'} onclick={() => (feedFilter = 'all')}>
          Tout
        </button>
        <button
          type="button"
          class="seg-btn"
          aria-pressed={feedFilter === 'impots'}
          onclick={() => (feedFilter = 'impots')}
        >
          Impôts
        </button>
        <button
          type="button"
          class="seg-btn"
          aria-pressed={feedFilter === 'social'}
          onclick={() => (feedFilter = 'social')}
        >
          Social
        </button>
      </div>
    </div>

    <div class="space-y-10">
      {#if spotlight && feedFilter !== 'social'}
        {#snippet spotlightSummary()}
          <p>
            Constat relevé par un programme sur une chaîne de calcul qui va de la paie à l’impôt. La fiche donne les
            entrées comparées, les articles utilisés et les limites du calcul.
          </p>
        {/snippet}

        <FactCard
          id="fil-constat"
          railLabel={spotlight.id}
          claim={spotlight.claim}
          code="CORPUS"
          codeLabel="Paie et impôt"
          verdict={spotlight.signalLabel ? `${spotlight.statusLabel} · ${spotlight.signalLabel}` : spotlight.statusLabel}
          verdictTone="watch"
          authorInstitution="sweep"
          shareTitle={`BugDeLoi · Constat ${spotlight.id}`}
          shareText={spotlight.claim}
          sharePath={`/anomalies/${spotlight.id}`}
          contextLinks={[{ label: `Fiche du constat ${spotlight.id}`, href: `/anomalies/${spotlight.id}` }]}
          summary={spotlightSummary}
        />
      {/if}

      {#if feedFilter === 'all' || feedFilter === 'social'}
        {#snippet allocSummary()}
          <p>
            Réplication aveugle des allocations familiales : {c03.scores.completed.passed} cas officiels Inria sur
            {c03.scores.completed.total} concordent à l’euro près, et {c03Deltas.length} divergences de lecture restent
            non tranchées.
          </p>
        {/snippet}

        {#snippet allocEvidence()}
          <div class="space-y-4">
            {#if C03_BREAKDOWNS[0]}
              <AllowanceGap item={C03_BREAKDOWNS[0]} compact />
            {/if}
            <div class="grid gap-3 md:grid-cols-2">
              {#each c03Deltas as s (s.name)}
                <div class="rounded-[var(--radius)] border border-line bg-surface p-4 space-y-1.5 text-small">
                  <p class="font-display font-bold text-ink">{s.territory}</p>
                  <p class="font-semibold text-amber tabular">
                    Inria {s.expectedEur} € · Modèle {s.actualEur} € ({s.deltaLabel})
                  </p>
                  <p class="text-muted">{s.summary}</p>
                  <a href={s.articleUrl} rel="external noopener" target="_blank" class="inline-flex items-center gap-1 font-semibold">
                    <span>{s.articleLabel}</span>
                    <ExternalLink class="size-3.5" aria-hidden="true" />
                  </a>
                </div>
              {/each}
            </div>
          </div>
        {/snippet}

        {#snippet allocSim()}
          <div class="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius)] border border-line bg-surface p-4">
            <p class="text-small text-muted">
              Comparez les {c03.cases.length} cas d’allocations familiales dans le détail.
            </p>
            <a href="/experiences/allocations-familiales" class="btn btn-primary text-small">
              <span>Voir l’étude complète</span>
              <ArrowRight class="size-4" aria-hidden="true" />
            </a>
          </div>
        {/snippet}

        <FactCard
          id="fil-allocations"
          railLabel="C0.3"
          claim={`Allocations familiales outre-mer : ${c03.scores.completed.passed} cas sur ${c03.scores.completed.total} concordent avec le programme de référence Inria, et ${c03Deltas.length} lectures opposées apparaissent en Guyane (${c03Deltas[0]?.deltaLabel ?? ''}) et à Mayotte (${c03Deltas[1]?.deltaLabel ?? ''}).`}
          code="CSS"
          codeLabel="Allocations familiales · CSS"
          verdict={`${c03Deltas.length} écarts non tranchés`}
          verdictTone="watch"
          authorInstitution="inria"
          shareTitle={`BugDeLoi · ${c03Deltas.length} écarts non tranchés sur les allocations familiales outre-mer`}
          shareText={`Réplication aveugle C0.3 : ${c03.scores.completed.passed}/${c03.scores.completed.total} cas Inria alignés et ${c03Deltas.length} lectures opposées en Guyane et à Mayotte, encore non tranchées.`}
          sharePath="/experiences/allocations-familiales"
          contextLinks={[
            { label: 'Étude C0.3 · Guyane et Mayotte', href: '/experiences/allocations-familiales', meta: `${c03.scores.completed.passed}/${c03.scores.completed.total}` },
            { label: 'Programmes de référence Inria', href: '/references' },
          ]}
          summary={allocSummary}
          tabs={[
            { id: 'preuves', label: 'Preuves', content: allocEvidence },
            { id: 'etude', label: 'Étude', content: allocSim },
          ]}
        />
      {/if}

      {#if sp && (feedFilter === 'all' || feedFilter === 'impots')}
        {#snippet tvaSummary()}
          <p>
            Le texte officiel de l’article {sp.num} du CGI est recopié depuis LEGI dans le fichier du corpus, puis
            traduit en programme accompagné de son test rejouable.
          </p>
        {/snippet}

        {#snippet tvaCode()}
          <div class="space-y-3">
            <pre class="code-box"><code>{sp.scope}</code></pre>
            <pre class="code-box"><code>{sp.test}</code></pre>
          </div>
        {/snippet}

        {#snippet tvaLinks()}
          <div class="flex flex-wrap items-center gap-3 text-small">
            <a href={`/article/${sp.legiarti}`} class="btn btn-primary text-small">
              <span>Fiche de l’article {sp.num}</span>
              <ArrowRight class="size-4" aria-hidden="true" />
            </a>
            <a href={sp.legifranceUrl} rel="external noopener" target="_blank" class="btn btn-secondary text-small">
              <span>Texte sur Légifrance</span>
              <ExternalLink class="size-3.5" aria-hidden="true" />
            </a>
          </div>
        {/snippet}

        <FactCard
          id="fil-tva"
          railLabel={`CGI ${sp.num}`}
          claim={`Article ${sp.num} du CGI · Le taux normal de TVA dans le corpus historique`}
          code="CGI"
          codeLabel="TVA · CGI"
          verdict={sp.level ? `Niveau ${sp.level}` : 'Niveau non enregistré'}
          verdictTone="ok"
          level={sp.level}
          authorHandle={sp.authorHandle}
          authorFamily={sp.authorFamily}
          authorLinked={sp.authorLinked}
          authorInstitution={sp.authorHandle ? null : 'catala'}
          provenanceLabel={sp.authorHandle ? sp.authorSource === 'externe' ? 'Pseudo externe déclaré' : sp.authorModel ? `Modèle déclaré : ${sp.authorModel}` : 'Auteur déclaré' : 'Outil de rejeu · attribution non documentée'}
          shareTitle={`BugDeLoi · Article ${sp.num} du CGI traduit en code`}
          shareText={`L’article ${sp.num} du CGI (taux normal de TVA) est traduit en code rejouable sur BugDeLoi.`}
          sharePath={`/article/${sp.legiarti}`}
          contextLinks={[
            { label: `Fiche article ${sp.num} (${sp.legiarti})`, href: `/article/${sp.legiarti}` },
            { label: 'Texte officiel sur Légifrance', href: sp.legifranceUrl },
          ]}
          summary={tvaSummary}
          tabs={[
            { id: 'code', label: 'Code & test', content: tvaCode },
            { id: 'sources', label: 'Sources', content: tvaLinks },
          ]}
        />
      {/if}

      {#if snap && feedFilter === 'all'}
        {#snippet sweepSummary()}
          <p>Les programmes examinent les textes et leurs renvois. Les constats figurent au registre dès leur détection.</p>
        {/snippet}

        <FactCard
          id="fil-balayage"
          railLabel="C0.2"
          claim="Les résultats des contrôles automatiques"
          code="CORPUS"
          codeLabel="Codes suivis"
          verdict="Détection automatique"
          verdictTone="live"
          authorInstitution="sweep"
          shareTitle="BugDeLoi · Balayage des renvois entre articles de loi"
          shareText="Les anomalies et les renvois vers des textes abrogés détectés par BugDeLoi."
          sharePath="/anomalies"
          summary={sweepSummary}
        />
        <a href="/anomalies">Consulter le registre des constats</a>
        <p class="text-small"><a href="/methode/archive-v0#compteur-anomalies">Consulter la méthode de comptage</a></p>
      {/if}
    </div>
  </div>
</section>

<!-- 3 bis. AUTRES APPROCHES : le même cas lu par un balayage textuel ou une preuve sur les mots, et par BugDeLoi -->
<section id="comparaison" class="border-b border-line bg-bg py-16 sm:py-24" aria-labelledby="comparaison-title">
  <div class="container-wide space-y-8">
    <div class="max-w-[60ch] space-y-3">
      <h2 id="comparaison-title" class="text-display text-ink">Trois approches du contrôle des textes</h2>
      <p class="text-body text-muted">
        D’autres projets publics balaient ou formalisent la loi : Lexifina et chiLEAN. Voici, sur des extraits réels, où
        notre contrôle diffère.
      </p>
    </div>
    <ApproachComparison
      renvois={snap?.findings.renvois ?? null}
      codes={snap?.codes ?? []}
      testedArticles={snap ? levels.N3 + levels.N4 : null}
      specimen={sp}
    />
  </div>
</section>

<!-- 4. LE PARCOURS D'UNE VÉRIFICATION : récit au défilement, une fiche qui gagne un calque par niveau -->
<section id="parcours" class="border-b border-line bg-bg py-16 sm:py-24" aria-labelledby="parcours-title">
  <div class="container-wide space-y-10">
    <div class="max-w-[50ch] space-y-3">
      <h2 id="parcours-title" class="text-display text-ink">Les cinq niveaux du corpus historique</h2>
      <p class="text-body text-muted">
        Le corpus de la première version reste consultable. Ces niveaux décrivent les contrôles réalisés sur une traduction individuelle.
      </p>
    </div>

    <!-- Sans instantané, pas de parcours : des niveaux à zéro se liraient comme une absence d'articles. -->
    {#if sp && snap}
      <ArticleVoyage counts={levels} specimen={sp} />
    {:else if sp}
      <p class="text-body text-muted">Les comptes par étape sont momentanément indisponibles.</p>
    {/if}

    <Disclosure title="Comment chaque étape est contrôlée mécaniquement" badge="Méthode">
      <div class="grid gap-4 text-small text-muted sm:grid-cols-2">
        <p>
          Une compilation réussie indique qu’un programme peut être exécuté. Pour contrôler le sens de la traduction, il faut aussi comparer ses résultats à une référence indépendante et examiner les écarts.
        </p>
        <p>
          Un constat peut être mis en avant dès sa détection. Consultez
          <a href="/methode/archive-v0">la méthode du corpus</a> et le <a href="/registre">registre public des comptes</a>.
        </p>
      </div>
    </Disclosure>
  </div>
</section>

<!-- 5. LES CODES SUIVIS : photographies publiques en duotone, une teinte par code chargé -->
{#if snap}
  <section class="border-b border-line bg-surface py-16 sm:py-20" aria-labelledby="codes-title">
    <div class="container-wide space-y-10">
      <div class="flex flex-wrap items-end justify-between gap-6">
        <div class="max-w-[52ch] space-y-2">
          <h2 id="codes-title" class="text-display text-ink">
            {formatInt(followedCodes.length)} codes suivis
          </h2>
          <p class="text-body text-muted">
            Chaque code chargé depuis la base officielle LEGI a sa couleur dans tout le site.
          </p>
        </div>
        <a href="/carte" class="btn btn-secondary text-small">
          <span>Ouvrir la carte complète</span>
          <ArrowRight class="size-4" aria-hidden="true" />
        </a>
      </div>

      <div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-x-8 gap-y-10">
        {#each snap.codes as c (c.id)}
          {@const photo = codePhoto(c.short)}
          <article class="flex min-w-0 flex-col gap-4">
            <DuotonePhoto {photo} tone={CODE_TONE(c.short)} height="md" />
            <div class="flex flex-1 flex-col justify-between gap-4">
              <div class="space-y-2">
                <div class="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 class="text-title text-ink">{c.title}</h3>
                  <a href="/methode/archive-v0#compteur-articles" class="text-small font-bold text-muted tabular no-underline hover:underline">
                    {formatInt(c.inForce)} articles en vigueur
                  </a>
                </div>
                <p class="text-small text-muted">
                  {CODE_TAGLINES[c.short] ?? 'Articles en vigueur suivis depuis la base officielle LEGI.'}
                </p>
              </div>

              <div class="space-y-3">
                <LevelProgressBar counts={c.byLevel} showLegend={false} />
                <a
                  href={`/carte?code=${encodeURIComponent(c.short)}`}
                  class="inline-flex items-center gap-1.5 text-small font-bold text-brand-strong no-underline hover:underline"
                >
                  <span>Explorer {c.short}</span>
                  <ArrowRight class="size-4" aria-hidden="true" />
                </a>
                {#if c.short === 'CR'}
                  <a
                    href={CR_MAP_URL}
                    rel="external noopener"
                    target="_blank"
                    class="block text-small font-bold text-brand-strong no-underline hover:underline"
                  >
                    Lire la cartographie du Code de la route
                  </a>
                {/if}
              </div>
            </div>
          </article>
        {/each}
      </div>
    </div>
  </section>
{/if}

<!-- MODÈLES D’IA : les trois meilleurs rapports qualité/prix du relevé, détail sur /modeles -->
{#if data.topModels.length > 0}
  <section class="border-b border-line bg-bg py-12 sm:py-16" aria-labelledby="modeles-title">
    <div class="container-wide grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
      <div class="space-y-3">
        <h2 id="modeles-title" class="text-display text-ink max-w-[18ch]">Les modèles au meilleur rapport qualité/prix</h2>
        <p class="text-small text-muted">
          Calculé sur les PR fusionnées, tous rôles confondus. Ce n’est pas une preuve de justesse juridique.
        </p>
        <p>
          <a class="inline-flex items-center gap-1 font-semibold" href="/modeles">
            Comparer tous les modèles <ArrowRight class="size-4" aria-hidden="true" />
          </a>
        </p>
      </div>
      <ol class="top-models">
        {#each data.topModels as m (`${m.family}/${m.model}`)}
          <li>
            <span class="mono text-small font-semibold text-ink break-all">{m.model}</span>
            <span class="text-small text-muted tabular">
              {TIER_LABELS[m.tier]} · {formatInt(m.firstPassPulls)} PR sur {formatInt(m.pulls)} sans correction ·
              {formatInt(m.articles)} articles
            </span>
          </li>
        {/each}
      </ol>
    </div>
  </section>
{/if}

<!-- Participation et attributions historiques -->
<section class="band-community py-16 sm:py-24" aria-labelledby="participer-title">
  <div class="container-wide space-y-12">
    <div class="grid gap-10 lg:grid-cols-[1fr_1fr] lg:items-start">
      <div class="min-w-0 space-y-6">
        <h2 id="participer-title" class="text-display text-ink">
          Participer aux contrôles
        </h2>

        <p class="max-w-[50ch] text-body text-muted">
          Un résultat vous surprend ? Rejouez le cas avec des données fictives et repérez la règle qui change.
          Un exemple reproductible permet de discuter le calcul sans publier de données personnelles.
        </p>

        <div class="flex flex-wrap items-center gap-4 pt-1">
          <a href="/join" class="btn btn-primary">
            <span>Comment participer</span>
            <ArrowRight class="size-4" aria-hidden="true" />
          </a>
          <ShareButton
            title="BugDeLoi · Calculer et examiner les effets de la loi"
            text="Les textes, les calculs et les dossiers de BugDeLoi."
            path="/"
          />
        </div>
      </div>

      <div class="space-y-4">
        <h3 class="text-title text-ink">Les moyens de contrôle</h3>
        <ul class="space-y-3">
          <li><a href="/methode">Périmètre et comparaisons du moteur actuel</a></li>
          <li><a href="/anomalies/cimetiere">Cas retirés et motifs de réfutation</a></li>
          <li><a href="/methode/archive-v0">Méthode du corpus historique</a></li>
        </ul>
      </div>
    </div>

    <!-- Mosaïque de visages citoyens -->
    <div class="space-y-5">
      <div class="flex flex-wrap items-baseline justify-between gap-3">
        <h3 class="text-title text-ink">
          {#if data.contributorTotal !== null}
            Merci à
            <span class="tabular" use:countUp={data.contributorTotal}>{formatInt(data.contributorTotal)}</span>
            {data.contributorTotal > 1 ? 'contributeurs déjà cités' : 'contributeur déjà cité'}
          {:else}
            Merci aux contributeurs déjà cités
          {/if}
        </h3>
        <a href="/contributeurs" class="text-small font-bold text-brand-strong no-underline hover:underline">
          Liste des contributeurs
        </a>
      </div>

      {#if !data.contributorsAvailable}
        <p class="text-small text-muted">La liste des contributeurs est momentanément indisponible.</p>
      {/if}
      <div class="faces">
        {#each data.contributors as c (c.handle)}
          <a
            href={`/a/${encodeURIComponent(c.handle)}`}
            class="face group"
            title={`@${c.handle} · ${formatInt(c.submitted)} tâches déposées`}
          >
            <img
              src={`/a/${encodeURIComponent(c.handle)}/avatar`}
              alt=""
              width="64"
              height="64"
              class="face-img"
              loading="lazy"
              decoding="async"
            />
            <span class="text-[0.8125rem] font-bold text-ink group-hover:text-brand-strong">@{c.handle}</span>
            <span class="text-[0.8125rem] text-muted tabular">{formatInt(c.submitted)} déposées</span>
          </a>
        {/each}

        <a href="/join" class="face face-you group" title="Ajouter votre pseudo">
          <span class="face-slot">
            <Plus class="size-6" aria-hidden="true" />
          </span>
          <span class="text-[0.8125rem] font-bold text-brand-strong">Votre pseudo</span>
          <span class="text-[0.8125rem] text-muted">ici, bientôt</span>
        </a>
      </div>
    </div>

    <!-- Tiroir discret développeurs / MCP -->
    <Disclosure title="Accès avancé : serveur MCP, /join.txt, API ouverte et sources officielles" badge="Développeurs">
      <div class="grid gap-6 lg:grid-cols-2">
        <div class="min-w-0 space-y-3">
          <p class="text-small text-muted">
            Connectez votre assistant compatible MCP pour interroger les articles en vigueur, les niveaux de preuve et
            les constats reproduits. <a href="/atelier">Exemples de calcul avec le serveur MCP</a>.
          </p>
          <div class="rounded-[var(--radius)] bg-obs-bg p-4 text-obs-ink">
            <div class="flex items-center justify-between gap-2 pb-2">
              <span class="inline-flex items-center gap-1.5 mono text-[0.8125rem] text-obs-muted">
                <Terminal class="size-3.5" aria-hidden="true" /> Commande MCP
              </span>
              <CopyButton text={mcpCommand} label="Copier" tone="observatory" size="xs" />
            </div>
            <pre class="overflow-x-auto text-[0.8125rem]"><code>{mcpCommand}</code></pre>
          </div>
        </div>

        <div class="min-w-0 space-y-2.5 text-small text-muted">
          <ul class="space-y-2 font-semibold">
            <li><a href="/join.txt">Mode d’emploi texte brut pour agents</a></li>
            <li><a href="/api/snapshot.json">Instantané JSON des compteurs</a></li>
            <li><a href="/live">Tableau d’activité en direct</a></li>
            <li><a href="/taches">Tâches du corpus</a></li>
          </ul>
          <p class="pt-1 text-[0.8125rem] leading-relaxed">
            Textes officiels LEGI (DILA), Licence Ouverte. Seul
            <a href="https://www.legifrance.gouv.fr" rel="external noopener" target="_blank">Légifrance</a>
            fait foi.
          </p>
        </div>
      </div>
    </Disclosure>
  </div>
</section>

<style>
  .tool-list {
    display: grid;
    border-top: 1px solid var(--line-strong);
  }
  .tool-list li {
    display: grid;
    gap: 0.5rem 2rem;
    align-items: baseline;
    padding: 1.1rem 0;
    border-bottom: 1px solid var(--line);
  }
  @media (min-width: 64rem) {
    .tool-list li {
      grid-template-columns: minmax(0, 5fr) minmax(0, 5fr) minmax(0, 3fr);
    }
  }
  .goal-kinds {
    display: grid;
    border-top: 1px solid var(--line-strong);
  }
  @media (min-width: 64rem) {
    .goal-kinds {
      grid-template-columns: repeat(5, minmax(0, 1fr));
    }
    .goal-kinds li + li {
      border-left: 1px solid var(--line);
    }
  }
  .goal-kinds li {
    border-bottom: 1px solid var(--line);
  }
  .goal-kind {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    align-items: start;
    align-content: start;
    height: 100%;
    padding: 1.25rem 0.75rem;
    color: inherit;
    text-decoration: none;
    transition: background-color 200ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  /* Sur un écran étroit, le dessin passe au-dessus du texte ; à côté, dès que la largeur le permet. */
  .goal-art {
    display: block;
    max-width: 9.5rem;
  }
  @media (min-width: 30rem) {
    .goal-kind {
      grid-template-columns: 9.5rem minmax(0, 1fr);
    }
  }
  @media (min-width: 64rem) {
    .goal-art {
      max-width: none;
    }
    .goal-kind {
      grid-template-columns: minmax(0, 1fr);
      padding: 1.25rem 1rem 1.5rem;
    }
  }
  .goal-kind:hover,
  .goal-kind:focus-visible {
    background: var(--surface);
  }
  .goal-text {
    display: grid;
    gap: 0.4rem;
  }
  .goal-count {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    margin-top: 0.35rem;
    font-size: var(--fs-small);
    font-weight: 700;
    color: var(--brand-strong);
  }
  .top-models {
    display: grid;
    border-top: 1px solid var(--line-strong);
  }
  .top-models li {
    display: grid;
    gap: 0.2rem;
    padding: 0.9rem 0;
    border-bottom: 1px solid var(--line);
  }
  .vision-uses {
    display: grid;
    border-top: 1px solid var(--line-strong);
  }
  .vision-uses li {
    border-bottom: 1px solid var(--line);
  }
  @media (min-width: 48rem) {
    .vision-uses {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .vision-uses li:nth-child(even) {
      border-left: 1px solid var(--line);
    }
  }
  .vision-use {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    align-items: center;
    height: 100%;
    padding: 1.25rem 1rem;
    color: inherit;
    text-decoration: none;
    transition: background-color 200ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .vision-art {
    display: block;
    max-width: 9.5rem;
  }
  @media (min-width: 30rem) {
    .vision-use {
      grid-template-columns: 9.5rem minmax(0, 1fr);
    }
  }
  .vision-use:hover,
  .vision-use:focus-visible {
    background: var(--bg);
  }
  .vision-use:hover .font-display {
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }
  .goal-kind:hover .goal-count {
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }
  .faces {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 1.25rem;
  }
  .face {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
    min-width: 5.5rem;
    text-align: center;
    text-decoration: none;
  }
  .face-img,
  .face-slot {
    width: 4rem;
    height: 4rem;
    border-radius: 999px;
    transition: transform 220ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .face-img {
    object-fit: cover;
    border: 3px solid var(--surface);
    box-shadow: var(--shadow);
  }
  .face-slot {
    display: grid;
    place-items: center;
    border: 2px dashed var(--brand-line);
    background: var(--brand-soft);
    color: var(--brand-strong);
  }
  .face:hover .face-img,
  .face:hover .face-slot {
    transform: translateY(-3px);
  }
  .face-you .face-slot {
    animation: slot-breathe 2.8s ease-in-out 3;
  }
  @keyframes slot-breathe {
    0%,
    100% {
      transform: scale(1);
    }
    50% {
      transform: scale(1.06);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .face-you .face-slot {
      animation: none;
    }
  }

  .code-box {
    margin: 0;
    overflow-x: auto;
    border-radius: var(--radius);
    background: var(--obs-bg);
    color: var(--obs-ink);
    padding: 0.9rem 1rem;
    font-size: 0.875rem;
    line-height: 1.55;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

</style>
