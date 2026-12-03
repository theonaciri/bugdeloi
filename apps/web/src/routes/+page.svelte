<script lang="ts">
import {
  ArrowDown,
  ArrowRight,
  BadgeCheck,
  ExternalLink,
  Laptop,
  Plus,
  Terminal,
  Wallet,
} from '@lucide/svelte'
import { C03_BREAKDOWNS } from '#lib/c03-breakdowns.ts'
import {
  AgentReplay,
  ArticleVoyage,
  CatalaIntro,
  CommandBlock,
  Disclosure,
  DuotonePhoto,
  FactCard,
  HeroTriptych,
  LawMosaic,
  LevelProgressBar,
  ShareButton,
} from '#lib/components/editorial/index.ts'
import { CopyButton } from '#lib/components/ui/index.ts'
import AllowanceGap from '#lib/components/viz/AllowanceGap.svelte'
import { formatInt } from '#lib/format.ts'
import { addCounts, emptyLevelCounts } from '#lib/levels.ts'
import { countUp } from '#lib/motion.ts'
import { codePhoto } from '#lib/photos.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

const snap = $derived(data.snapshot)
const sp = $derived(data.specimen)
const c06 = $derived(data.c06)
const c03 = $derived(data.c03)
const levels = $derived.by(() => {
  const counts = emptyLevelCounts()
  for (const code of snap?.codes ?? []) addCounts(counts, code.byLevel)
  return counts
})
const totalArticles = $derived((snap?.codes ?? []).reduce((sum, c) => sum + c.inForce, 0))

const reproducedCount = $derived(snap?.pipeline.reproducedCount ?? 0)
const qualifiedCount = $derived((snap?.pipeline.qualifiedCount ?? 0) + (snap?.pipeline.publishedCount ?? 0))

const joinUrl = $derived(`${data.origin}/join.txt`)
const mcpCommand = $derived(`claude mcp add --transport http bugdeloi ${data.origin}/api/mcp`)

let feedFilter = $state<'all' | 'impots' | 'social'>('all')

const CODE_TAGLINES: Record<string, string> = {
  CGI: 'Impôt sur le revenu, TVA, décote et crédits d’impôt.',
  CSS: 'Allocations familiales, assurance maladie, cotisations et retraite.',
  CCH: 'Aides au logement (APL), bail et plafonds de ressources.',
}

const CODE_TONE = (short: string): 'CGI' | 'CSS' | 'CCH' | 'INK' => {
  const up = short.toUpperCase()
  if (up === 'CGI' || up === 'CSS' || up === 'CCH') return up
  return 'INK'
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
  <title>BugDeLoi · La loi française traduite en code rejouable</title>
  <meta
    name="description"
    content="Projet citoyen ouvert : transformer les articles du droit fiscal et social en code rejouable, testé à l’euro près, avec les contributeurs identifiés."
  />
  <meta property="og:title" content="BugDeLoi · La loi, traduite en code que chacun peut rejouer" />
  <meta
    property="og:description"
    content="Des citoyens et leurs agents IA traduisent la loi française en code ouvert et testent chaque calcul à l’euro près."
  />
</svelte:head>

<!-- 1. EN-TÊTE : démonstration vivante Texte → Code → Test, zéro brochure -->
<section class="band-wash py-12 sm:py-16 lg:py-20" aria-labelledby="hero-title">
  <div class="container-wide grid gap-10 lg:grid-cols-[5fr_7fr] lg:items-center">
    <div class="min-w-0 space-y-6">
      <h1 id="hero-title" class="text-display-xl text-ink">
        La loi, traduite en code que chacun peut rejouer.
      </h1>

      <p class="max-w-[44ch] text-body text-muted">
        Des citoyens et leurs agents IA transforment les articles du droit fiscal et social en programmes ouverts,
        testés à l’euro près.
      </p>

      <div class="flex flex-wrap items-center gap-5 pt-1">
        <a href="/join" class="btn btn-primary">
          <span>Contribuer avec mes crédits IA</span>
          <ArrowRight class="size-4" aria-hidden="true" />
        </a>
        <a
          href="#fil"
          class="inline-flex items-center gap-1.5 text-small font-bold text-ink no-underline hover:text-brand-strong hover:underline"
        >
          <span>Voir le fil des tests</span>
          <ArrowDown class="size-4" aria-hidden="true" />
        </a>
      </div>

      <ul class="hero-promises" aria-label="Ce que coûte une contribution">
        <li><Wallet class="size-4" aria-hidden="true" /> Gratuit, avec l’abonnement IA que vous avez déjà</li>
        <li><Laptop class="size-4" aria-hidden="true" /> Tout tourne sur votre machine, aucune clé partagée</li>
        <li><BadgeCheck class="size-4" aria-hidden="true" /> Votre pseudo cité sur chaque article clarifié</li>
      </ul>
    </div>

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
        />
      {/if}
    </div>
  </div>
</section>

<!-- 2. LE MUR DES CASES : un article = une case, colorée par niveau (comptes réels) -->
{#if snap && totalArticles > 0}
  <section class="border-y border-line bg-surface py-12 sm:py-16" aria-labelledby="mur-title">
    <div class="container-wide space-y-6">
      <h2 id="mur-title" class="text-display text-ink max-w-[24ch]">
        Le droit fiscal et social, case par case.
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
        Ce que le code montre déjà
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
      {#if c06.cliff && (feedFilter === 'all' || feedFilter === 'impots')}
        {@const cliff = c06.cliff}
        {#snippet cliffSummary()}
          <p>
            Le barème d’impôt sur le revenu est continu, mais l’article 1657 1 bis du CGI prévoit un seuil de mise en
            recouvrement : en dessous, l’impôt n’est pas recouvré ; au-delà, il est dû en totalité. Pour ce foyer, le
            balayage mesure {formatInt(cliff.impotAvantEuros)} € d’impôt à {formatInt(cliff.revenuAvantEuros)} €
            de revenu, puis {formatInt(cliff.impotApresEuros)} € à {formatInt(cliff.revenuApresEuros)} €.
          </p>
        {/snippet}

        {#snippet cliffEvidence()}
          <div class="space-y-4">
            <svg viewBox="0 0 560 140" class="w-full rounded-[var(--radius)] border border-line bg-surface p-2" role="img" aria-label={`Courbe de l’impôt : 0 € à ${formatInt(cliff.revenuAvantEuros)} €, puis saut brutal à ${formatInt(cliff.impotApresEuros)} € dès ${formatInt(cliff.revenuApresEuros)} €`}>
              <line x1="48" y1="112" x2="520" y2="112" stroke="var(--line-strong)" stroke-width="1.5" />
              <line x1="48" y1="22" x2="48" y2="112" stroke="var(--line-strong)" stroke-width="1.5" />
              <path d="M56 108 H274 V42 L512 24" fill="none" stroke="var(--amber-vivid)" stroke-width="3.5" stroke-linejoin="round" />
              <circle cx="274" cy="108" r="5" fill="var(--brand)" />
              <circle cx="274" cy="42" r="5.5" fill="var(--coral)" />
              <text x="150" y="96" text-anchor="middle" font-size="12" font-weight="700" fill="var(--brand-strong)">{formatInt(cliff.revenuAvantEuros)} € → {formatInt(cliff.impotAvantEuros)} €</text>
              <text x="392" y="54" text-anchor="middle" font-size="12" font-weight="700" fill="var(--coral)">{formatInt(cliff.revenuApresEuros)} € → +{formatInt(cliff.impotApresEuros)} € d’impôt</text>
            </svg>
            <dl class="grid gap-3 rounded-[var(--radius)] bg-surface p-4 text-small sm:grid-cols-3 border border-line">
              <div>
                <dt class="text-subtle">Avant (+0 €)</dt>
                <dd class="mt-1 font-display text-title font-extrabold text-ink tabular">
                  {formatInt(cliff.revenuAvantEuros)} € → {formatInt(cliff.impotAvantEuros)} €
                </dd>
              </div>
              <div>
                <dt class="text-subtle">Après (+1 €)</dt>
                <dd class="mt-1 font-display text-title font-extrabold text-amber tabular">
                  {formatInt(cliff.revenuApresEuros)} € → {formatInt(cliff.impotApresEuros)} €
                </dd>
              </div>
              <div>
                <dt class="text-subtle">Balayage C0.6</dt>
                <dd class="mt-1 font-semibold text-ink tabular">
                  {c06.householdCount} foyers · pas de {c06.stepEuros} € jusqu’à {formatInt(c06.sweepRangeEuros[1] ?? 200000)} €
                </dd>
              </div>
            </dl>
          </div>
        {/snippet}

        {#snippet cliffSim()}
          <div class="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius)] border border-line bg-surface p-4">
            <p class="text-small text-muted">
              Testez votre propre revenu imposable sur le barème {c06.millesime} avec le simulateur ouvert.
            </p>
            <a href="/experiences/ir" class="btn btn-primary text-small">
              <span>Ouvrir le simulateur</span>
              <ArrowRight class="size-4" aria-hidden="true" />
            </a>
          </div>
        {/snippet}

        <FactCard
          id="fil-falaise"
          railLabel={`C0.6 · ${c06.millesime}`}
          claim={`+${c06.stepEuros} € de revenu, +${formatInt(cliff.impotApresEuros)} € d’impôt : pour un foyer ${c06.sampleHousehold.toLowerCase()}, passer de ${formatInt(cliff.revenuAvantEuros)} € à ${formatInt(cliff.revenuApresEuros)} € réduit le revenu disponible de ${formatInt(cliff.perteRevenuDisponibleEuros)} €.`}
          code="CGI"
          codeLabel="Impôt sur le revenu · CGI"
          verdict="Effet de seuil · candidat"
          verdictTone="watch"
          authorInstitution="openfisca"
          shareTitle={`BugDeLoi · +${c06.stepEuros} € de revenu, +${formatInt(cliff.impotApresEuros)} € d’impôt (candidat C0.6)`}
          shareText={`Sur le barème ${c06.millesime} (CGI art. 1657 1 bis), +1 € de revenu imposable déclenche +${cliff.impotApresEuros} € d’impôt d’un coup. Effet de seuil candidat reproduit sur BugDeLoi.`}
          sharePath="/experiences/ir"
          contextLinks={[
            { label: 'Simulateur impôt sur le revenu 2026', href: '/experiences/ir', meta: `${c06.totalCliffs1657} effets de seuil` },
            { label: 'Méthode du balayage C0.6', href: '/methode', meta: 'un compte, pas une probabilité' },
          ]}
          summary={cliffSummary}
          tabs={[
            { id: 'preuves', label: 'Preuves', content: cliffEvidence },
            { id: 'sim', label: 'Simulateur', content: cliffSim },
          ]}
        />
      {/if}

      {#if feedFilter === 'all' || feedFilter === 'social'}
        {#snippet allocSummary()}
          <p>
            Réplication aveugle des allocations familiales : {c03.scores.completed.passed} cas officiels Inria sur
            {c03.scores.completed.total} concordent à l’euro près, et {c03Deltas.length} divergences de lecture restent
            en attente d’arbitrage par un juriste.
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
                    Inria {s.expectedEur} € · Loi {s.actualEur} € ({s.deltaLabel})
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
            <a href="/experiences/allocations" class="btn btn-primary text-small">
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
          verdict={`${c03Deltas.length} écarts · à qualifier`}
          verdictTone="watch"
          authorInstitution="inria"
          shareTitle={`BugDeLoi · ${c03Deltas.length} écarts à qualifier sur les allocations familiales outre-mer`}
          shareText={`Réplication aveugle C0.3 : ${c03.scores.completed.passed}/${c03.scores.completed.total} cas Inria alignés et ${c03Deltas.length} lectures opposées en Guyane et à Mayotte, en attente de juriste.`}
          sharePath="/experiences/allocations"
          contextLinks={[
            { label: 'Étude C0.3 · Guyane et Mayotte', href: '/experiences/allocations', meta: `${c03.scores.completed.passed}/${c03.scores.completed.total}` },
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
          claim={`Article ${sp.num} du CGI (« ${sp.lawText} ») : texte officiel traduit en code et accompagné de son test rejouable.`}
          code="CGI"
          codeLabel="TVA · CGI"
          verdict={sp.level ? `Niveau ${sp.level}` : 'Niveau non enregistré'}
          verdictTone="ok"
          level={sp.level}
          authorHandle={sp.authorHandle}
          authorFamily={sp.authorFamily}
          authorInstitution={sp.authorHandle ? null : 'catala'}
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
          <p>
            Deux détecteurs indépendants ont balayé les trois grands codes pour repérer les renvois vers des articles
            abrogés. Aucun constat n’est compté comme anomalie publique avant qualification signée par un humain.
          </p>
        {/snippet}

        {#snippet sweepAction()}
          <div class="flex flex-wrap items-center gap-3">
            <a href="/anomalies" class="btn btn-primary text-small">
              <span>Parcourir les constats reproduits</span>
              <ArrowRight class="size-4" aria-hidden="true" />
            </a>
            <a href="/anomalies/cimetiere" class="btn btn-secondary text-small">
              <span>Voir le cimetière</span>
            </a>
          </div>
        {/snippet}

        <FactCard
          id="fil-balayage"
          railLabel="C0.2"
          claim={`${formatInt(reproducedCount)} renvois vers des textes abrogés, reproduits par deux chaînes indépendantes, attendent une qualification humaine ; ${formatInt(qualifiedCount)} ont déjà été qualifiés.`}
          code="CORPUS"
          codeLabel="Trois grands codes"
          verdict={`${formatInt(reproducedCount)} en attente · ${formatInt(qualifiedCount)} qualifiés`}
          verdictTone="live"
          authorInstitution="sweep"
          shareTitle="BugDeLoi · Balayage des renvois entre articles de loi"
          shareText={`${formatInt(reproducedCount)} renvois reproduits par deux chaînes indépendantes sur BugDeLoi, en attente de qualification humaine.`}
          sharePath="/anomalies"
          contextLinks={[
            { label: 'Liste des constats reproduits', href: '/anomalies', meta: `${formatInt(reproducedCount)} en attente` },
            { label: 'Cimetière des constats écartés', href: '/anomalies/cimetiere' },
          ]}
          summary={sweepSummary}
          tabs={[{ id: 'explorer', label: 'Explorer', content: sweepAction }]}
        />
      {/if}
    </div>
  </div>
</section>

<!-- 4. LE PARCOURS D'UNE VÉRIFICATION : récit au défilement, une fiche qui gagne un calque par niveau -->
<section id="parcours" class="border-b border-line bg-bg py-16 sm:py-24" aria-labelledby="parcours-title">
  <div class="container-wide space-y-10">
    <div class="max-w-[50ch] space-y-3">
      <h2 id="parcours-title" class="text-display text-ink">Suivez un article, du texte officiel à la signature.</h2>
      <p class="text-body text-muted">
        Six étapes, toujours dans le même ordre. Chacune est contrôlée par un programme ou par un humain, jamais par
        l’IA qui a fait le travail.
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
          Un modèle de langage ne valide jamais son propre travail : chaque PR est contrôlée par la CI, le texte cité
          est comparé au hash LEGI (DILA) et les tests d’oracle proviennent de sources indépendantes (Inria, BOFiP,
          OpenFisca ou dérivation écrite).
        </p>
        <p>
          Le niveau N5 et la qualification d’une anomalie exigent un commit humain signé. Consultez
          <a href="/methode">la méthode complète</a> et le <a href="/registre">registre public des comptes</a>.
        </p>
      </div>
    </Disclosure>
  </div>
</section>

<!-- 5. LES TROIS GRANDS CODES : photographies publiques en duotone par code -->
{#if snap}
  <section class="border-b border-line bg-surface py-16 sm:py-20" aria-labelledby="codes-title">
    <div class="container-wide space-y-10">
      <div class="flex flex-wrap items-end justify-between gap-6">
        <div class="max-w-[52ch] space-y-2">
          <h2 id="codes-title" class="text-display text-ink">
            Trois grands codes à cartographier
          </h2>
          <p class="text-body text-muted">
            Chaque couleur identifie un code dans tout le site : or pour les impôts, ciel pour le social, corail pour le
            logement.
          </p>
        </div>
        <a href="/carte" class="btn btn-secondary text-small">
          <span>Ouvrir la carte complète</span>
          <ArrowRight class="size-4" aria-hidden="true" />
        </a>
      </div>

      <div class="grid gap-8 md:grid-cols-3">
        {#each snap.codes as c (c.id)}
          {@const photo = codePhoto(c.short)}
          <article class="flex min-w-0 flex-col gap-4">
            <DuotonePhoto {photo} tone={CODE_TONE(c.short)} height="md" />
            <div class="flex flex-1 flex-col justify-between gap-4">
              <div class="space-y-2">
                <div class="flex items-baseline justify-between gap-2">
                  <h3 class="text-title text-ink">{c.title}</h3>
                  <a href="/methode#compteur-articles" class="text-small font-bold text-muted tabular no-underline hover:underline">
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
                  href={`/carte?code=${encodeURIComponent(c.id)}`}
                  class="inline-flex items-center gap-1.5 text-small font-bold text-brand-strong no-underline hover:underline"
                >
                  <span>Explorer {c.short}</span>
                  <ArrowRight class="size-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          </article>
        {/each}
      </div>
    </div>
  </section>
{/if}

<!-- 6. APPEL CITOYEN : don de tokens en 30 secondes, déroulé rejoué, visages des contributeurs -->
<section class="band-community py-16 sm:py-24" aria-labelledby="participer-title">
  <div class="container-wide space-y-12">
    <div class="grid gap-10 lg:grid-cols-[1fr_1fr] lg:items-start">
      <div class="min-w-0 space-y-6">
        <h2 id="participer-title" class="text-display text-ink">
          C’est le moment, avant que tout ne soit cartographié.
        </h2>

        <p class="max-w-[50ch] text-body text-muted">
          Il vous reste des crédits dans votre abonnement IA (les « tokens » qu’un modèle consomme pour lire et
          écrire) ? Utilisez-les pour la loi. Votre agent travaille sur votre machine, une autre personne relit, et
          votre pseudo reste sur l’article.
        </p>

        <CommandBlock {joinUrl} showAgents={true} />

        <div class="flex flex-wrap items-center gap-4 pt-1">
          <a href="/join" class="btn btn-primary">
            <span>Mode d’emploi complet</span>
            <ArrowRight class="size-4" aria-hidden="true" />
          </a>
          <ShareButton
            title="BugDeLoi · Cartographier la loi française ensemble"
            text="Utilisez vos crédits IA restants pour clarifier et tester la loi française sur BugDeLoi."
            path="/"
          />
        </div>
      </div>

      <AgentReplay {joinUrl} />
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
          Tous les mercis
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
            les constats reproduits.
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
            <li><a href="/taches">Liste des tâches à prendre</a></li>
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
  .hero-promises {
    display: grid;
    gap: 0.45rem;
    margin: 0;
    padding: 0.25rem 0 0;
    list-style: none;
    font-size: var(--fs-small);
    font-weight: 600;
    color: var(--ink-muted);
  }
  .hero-promises li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .hero-promises :global(svg) {
    color: var(--brand);
    flex-shrink: 0;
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
