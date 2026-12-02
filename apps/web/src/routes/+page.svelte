<script lang="ts">
import {
  ArrowRight,
  CircleCheck,
  CornerDownLeft,
  ExternalLink,
  Hand,
  HeartHandshake,
  Send,
  Sparkles,
  Terminal,
  Users,
} from '@lucide/svelte'
import { C03_BREAKDOWNS } from '#lib/c03-breakdowns.ts'
import EmptyState from '#lib/components/EmptyState.svelte'
import {
  AuthorChip,
  Disclosure,
  LevelProgressBar,
  PhotoFrame,
  ShareBar,
  StageIllustration,
  VerificationCard,
} from '#lib/components/editorial/index.ts'
import Term from '#lib/components/Term.svelte'
import { CopyButton } from '#lib/components/ui/index.ts'
import AllowanceGap from '#lib/components/viz/AllowanceGap.svelte'
import ArticleJourney from '#lib/components/work/ArticleJourney.svelte'
import Hemicycle from '#lib/components/work/Hemicycle.svelte'
import LevelTally from '#lib/components/work/LevelTally.svelte'
import LiveNumber from '#lib/components/work/LiveNumber.svelte'
import { formatDateTime, formatInt, relativeTime } from '#lib/format.ts'
import { addCounts, emptyLevelCounts, LEVEL_INFO, type Level, levelName, levelSlug } from '#lib/levels.ts'
import { codePhoto, PUBLIC_PHOTOS } from '#lib/photos.ts'
import type { Snapshot } from '#lib/snapshot.ts'
import { RELEASE_REASON_LABEL, type WorkMove } from '#lib/work.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

let live = $state<Snapshot | null>(null)
let selected = $state<Level | null>(null)
let perSeat = $state(10)
let codeView = $state<'cards' | 'hemicycle'>('cards')
let feedFilter = $state<'all' | 'impots' | 'social' | 'loi'>('all')

const snap = $derived(live ?? data.snapshot)

const levels = $derived.by(() => {
  const counts = emptyLevelCounts()
  for (const code of snap?.codes ?? []) addCounts(counts, code.byLevel)
  return counts
})
const inForce = $derived((snap?.codes ?? []).reduce((sum, c) => sum + c.inForce, 0))
const started = $derived(inForce - levels.N0)
const remaining = $derived(levels.N0)
const startedPct = $derived(
  inForce > 0 ? ((started / inForce) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) : '0',
)
const inriaTests = $derived((snap?.suites ?? []).reduce((n, s) => n + s.passed, 0))
const inriaTotal = $derived((snap?.suites ?? []).reduce((n, s) => n + s.tests, 0))
const lanes = $derived(snap?.work.lanes ?? [])
const recentMoves = $derived((snap?.work.moves ?? []).slice(0, 6))

const agentPrompt = $derived(
  `Lis ${data.origin}/join.txt et suis ses instructions pour contribuer à BugDeLoi.`,
)
const mcpCommand = $derived(`claude mcp add --transport http bugdeloi ${data.origin}/api/mcp`)

const moveIcon = { claimed: Hand, submitted: Send, released: CornerDownLeft, promoted: CircleCheck } as const

function moveText(m: WorkMove): string {
  switch (m.kind) {
    case 'claimed':
      return `a réservé ${m.label}`
    case 'submitted':
      return `a déposé ${m.label} en relecture`
    case 'released':
      return `a rendu ${m.label} (${RELEASE_REASON_LABEL[m.reason ?? ''] ?? m.reason ?? 'motif non précisé'})`
    case 'promoted':
      return `${m.count} ${m.count > 1 ? 'articles ont atteint' : 'article a atteint'} le niveau ${m.level ?? ''}`
  }
}

const CODE_BLURB: Record<string, { pitch: string; tone: string }> = {
  CGI: { pitch: 'Impôt sur le revenu, TVA, décote, crédits et taxes.', tone: 'pill-emerald' },
  CSS: { pitch: 'Allocations familiales, assurance maladie, retraites.', tone: 'pill-sky' },
  CCH: { pitch: 'Aides au logement (APL), baux et construction.', tone: 'pill-amber' },
}

$effect(() => {
  let es: EventSource | null = null
  let poll: ReturnType<typeof setInterval> | null = null
  const refresh = async () => {
    try {
      const r = await fetch('/api/snapshot.json', { headers: { accept: 'application/json' } })
      if (r.ok) live = (await r.json()) as Snapshot
    } catch {
      // réseau indisponible : on garde le dernier instantané
    }
  }
  const startPolling = () => {
    poll ??= setInterval(refresh, 30_000)
  }
  if (typeof EventSource === 'undefined') {
    startPolling()
  } else {
    es = new EventSource('/api/stream')
    es.addEventListener('snapshot', (e) => {
      try {
        live = JSON.parse((e as MessageEvent<string>).data) as Snapshot
        if (poll) clearInterval(poll)
        poll = null
      } catch {
        // trame illisible
      }
    })
    es.onerror = () => startPolling()
  }
  return () => {
    es?.close()
    if (poll) clearInterval(poll)
  }
})
</script>

<svelte:head>
  <title>BugDeLoi · Rendre la loi française lisible, testable et ouverte à tous</title>
  <meta
    name="description"
    content="Observatoire citoyen ouvert : ensemble, nous formalisons les impôts, les aides sociales et le logement en programmes ouverts pour contrôler chaque règle à l’euro près."
  />
</svelte:head>

<!-- 1. HERO : clair, coloré, photo publique + carte de vérification vivante -->
<section class="band-wash border-b border-line" aria-labelledby="hero-title">
  <div class="container-wide grid gap-10 py-10 sm:py-14 lg:grid-cols-[1.15fr_1fr] lg:items-center">
    <div class="min-w-0 space-y-6">
      <div class="flex flex-wrap items-center gap-2.5">
        <span class="pill pill-emerald">
          <span class="live-dot" aria-hidden="true"></span>
          <span>Cartographie citoyenne en cours</span>
        </span>
        {#if snap}
          <span class="pill pill-amber tabular">
            Encore {formatInt(remaining)} articles à cartographier
          </span>
        {/if}
      </div>

      <h1 id="hero-title" class="text-[2.35rem] leading-[1.03] text-ink sm:text-[3.35rem]">
        Rendre la loi française lisible, testable et ouverte à tous
      </h1>

      <p class="max-w-[54ch] text-[1.08rem] leading-relaxed text-muted sm:text-[1.15rem]">
        Impôts, allocations familiales, aides au logement : des citoyens et leurs agents IA transforment les articles de
        loi en programmes ouverts pour <strong class="font-semibold text-ink">contrôler chaque calcul à l’euro près</strong>
        et repérer les effets de seuil ou renvois cassés.
      </p>

      <div class="flex flex-wrap items-center gap-3">
        <a href="/join" class="btn btn-primary">
          <HeartHandshake class="size-4.5" aria-hidden="true" />
          <span>Participer avec mes tokens</span>
          <ArrowRight class="size-4" aria-hidden="true" />
        </a>
        <a href="#verifications" class="btn btn-secondary">
          Suivre une vérification
        </a>
      </div>

      {#if snap}
        <div class="rounded-[var(--radius-lg)] border border-line bg-surface/90 p-4 shadow-xs backdrop-blur-xs">
          <div class="flex flex-wrap items-baseline justify-between gap-2 pb-2.5">
            <p class="text-sm font-semibold text-ink">
              <span class="font-display text-xl font-extrabold text-brand-strong tabular"><LiveNumber value={started} /></span>
              articles engagés sur <strong class="tabular">{formatInt(inForce)}</strong> en vigueur
              <span class="text-muted">({startedPct} %)</span>
            </p>
            <a href="/methode#compteurs" class="text-xs font-semibold text-muted hover:text-brand-strong">
              Un compte, pas une probabilité →
            </a>
          </div>
          <LevelProgressBar counts={levels} height={11} />
        </div>
      {:else}
        <EmptyState title="Les compteurs en direct sont temporairement indisponibles.">
          Consultez <a href="/status">l’état du service</a>.
        </EmptyState>
      {/if}
    </div>

    <!-- Droite : Photo publique Palais Bourbon + carte de vérification signature façon faqt.fr -->
    <div class="hero-visual">
      <PhotoFrame photo={PUBLIC_PHOTOS.palaisBourbon} aspect="hero" class="shadow-[var(--shadow-lg)]">
        {#snippet overlay()}
          <p class="text-xs font-semibold text-white/95">
            Palais Bourbon · 3 grands codes suivis chaque nuit depuis Légifrance (LEGI)
          </p>
        {/snippet}
      </PhotoFrame>

      {#if data.specimen}
        {@const sp = data.specimen}
        <div class="hero-card-float">
          <VerificationCard
            headline={`Article ${sp.num} du CGI · « ${sp.lawText} »`}
            tags={['Exemple réel', 'Impôts (CGI)', 'TVA 20 %']}
            verdictLabel={sp.level ? `Niveau ${levelName(sp.level)}` : 'Compilé en Catala'}
            verdictMeta="Rejouable · Catala 1.3.2"
            tone="emerald"
            icon="check"
            summary="Cet article fixe le taux normal de TVA à 20 %. Son texte officiel, son interface et ses tests ont été formalisés et contrôlés automatiquement dans le compilateur Catala 1.3.2."
            detailHref={`/article/${sp.legiarti}`}
            detailLabel="Ouvrir la fiche de l’article"
            legifranceUrl={sp.legifranceUrl}
            shareText={`BugDeLoi · Article ${sp.num} du CGI formalisé en code ouvert Catala (${sp.level ? levelName(sp.level) : 'N2'})`}
            sharePath={`/article/${sp.legiarti}`}
          >
            {#snippet children()}
              <pre class="code-box"><code>{sp.scope}</code></pre>
            {/snippet}
          </VerificationCard>
        </div>
      {/if}
    </div>
  </div>
</section>

<!-- 2. COMMENT ÇA MARCHE : 6 étapes illustrées et cliquables -->
<section id="parcours" class="bg-surface py-16 sm:py-20" aria-labelledby="parcours-title">
  <div class="container-wide space-y-8">
    <div class="flex flex-wrap items-end justify-between gap-6">
      <div class="max-w-[58ch] space-y-3">
        <h2 id="parcours-title" class="text-[2rem] leading-tight text-ink sm:text-[2.6rem]">
          Comment une loi est contrôlée, étape par étape
        </h2>
        <p class="text-[1.02rem] leading-relaxed text-muted">
          Les agents IA aident à lire et traduire les articles, mais <strong class="text-ink">l’avis d’une IA ne compte jamais comme preuve</strong>.
          Cliquez sur une étape pour comprendre ce qui fait progresser un article.
        </p>
      </div>
      <a href="/methode" class="btn btn-secondary text-sm">
        Tout comprendre sur la méthode
      </a>
    </div>

    <ArticleJourney {levels} {lanes} />
  </div>
</section>

<!-- 3. FIL DE VÉRIFICATIONS FAÇON FAQT.FR : ce que le code révèle déjà, en clair -->
<section id="verifications" class="border-t border-line bg-bg py-16 sm:py-20" aria-labelledby="verif-title">
  <div class="container-wide space-y-8">
    <div class="flex flex-wrap items-end justify-between gap-6">
      <div class="max-w-[60ch] space-y-3">
        <h2 id="verif-title" class="text-[2rem] leading-tight text-ink sm:text-[2.6rem]">
          Ce que le code révèle déjà
        </h2>
        <p class="text-[1.02rem] leading-relaxed text-muted">
          Cliquez sur un bandeau coloré pour déplier l’explication en français courant, comparer les montants en euros ou
          inspecter le code Catala et les sources officielles.
        </p>
      </div>

      <div class="filter-pills" role="group" aria-label="Filtrer les exemples par thème">
        <button type="button" class="filter-pill" aria-pressed={feedFilter === 'all'} onclick={() => (feedFilter = 'all')}>
          Tout voir (4)
        </button>
        <button type="button" class="filter-pill" aria-pressed={feedFilter === 'impots'} onclick={() => (feedFilter = 'impots')}>
          Impôts
        </button>
        <button type="button" class="filter-pill" aria-pressed={feedFilter === 'social'} onclick={() => (feedFilter = 'social')}>
          Allocations
        </button>
        <button type="button" class="filter-pill" aria-pressed={feedFilter === 'loi'} onclick={() => (feedFilter = 'loi')}>
          Renvois & textes
        </button>
      </div>
    </div>

    <!-- Frise verticale façon faqt.fr/b/... -->
    <ol class="v-timeline">
      {#if feedFilter === 'all' || feedFilter === 'impots'}
        <li class="v-timeline-item">
          <span class="v-rail-node bg-coral-vivid" aria-hidden="true"></span>
          <VerificationCard
            timestamp="Impôt sur le revenu 2026 · C0.5 / C0.6"
            authorInstitution="openfisca"
            authorRole="10 000 foyers comparés · 0 divergence"
            headline={`Gagner 1 € de plus peut coûter ${formatInt(data.c06.cliff.impotApresEuros)} € d’impôt d’un coup`}
            quote={`Pour un ${data.c06.sampleHousehold.toLowerCase()}, passer de ${formatInt(data.c06.cliff.revenuAvantEuros)} € à ${formatInt(data.c06.cliff.revenuApresEuros)} € de revenu imposable déclenche le recouvrement intégral : l’impôt passe de ${formatInt(data.c06.cliff.impotAvantEuros)} € à ${formatInt(data.c06.cliff.impotApresEuros)} € (article 1657 1 bis du CGI).`}
            tags={['Impôt sur le revenu 2026', 'Effet de seuil', 'Niveau N3 Testé', `${data.c06.totalCliffs1657} falaises 61 €`]}
            verdictLabel={`Falaise fiscale détectée · −${formatInt(data.c06.cliff.perteRevenuDisponibleEuros)} € de revenu disponible`}
            verdictMeta="Simulateur interactif"
            tone="coral"
            icon="zap"
            defaultOpen={true}
            summary="L’article 1657 1 bis du Code général des impôts dispense de paiement les impôts inférieurs à 61 €. Dès que le montant atteint 61 €, l’impôt entier est dû : un euro de revenu supplémentaire fait perdre 60 € de revenu disponible (taux marginal effectif de 6 100 %)."
            detailHref="/experiences/impot-revenu"
            detailLabel="Tester mon foyer dans le simulateur"
            shareText={`Sur l’impôt sur le revenu 2026, BugDeLoi montre comment +1 € de revenu déclenche +61 € d’impôt d’un coup (article 1657 1 bis du CGI).`}
            sharePath="/experiences/impot-revenu"
            tabs={[
              { id: 'clair', label: 'En clair' },
              { id: 'preuves', label: 'Preuves & chiffres' },
            ]}
          >
            {#snippet children(tab)}
              {#if tab === 'preuves'}
                <dl class="grid gap-3 rounded-[var(--radius)] bg-bg p-4 text-sm sm:grid-cols-3">
                  <div>
                    <dt class="text-xs font-semibold text-muted">Tests Catala 1.3.2</dt>
                    <dd class="mt-0.5 font-display text-lg font-extrabold text-ink">14 / 14 verts</dd>
                  </div>
                  <div>
                    <dt class="text-xs font-semibold text-muted">Différentiel OpenFisca</dt>
                    <dd class="mt-0.5 font-display text-lg font-extrabold text-ink">10 000 foyers · 0 écart</dd>
                  </div>
                  <div>
                    <dt class="text-xs font-semibold text-muted">Score de mutation</dt>
                    <dd class="mt-0.5 font-display text-lg font-extrabold text-ink">93,75 % (15 / 16)</dd>
                  </div>
                </dl>
              {:else}
                <div class="flex flex-wrap items-center gap-4 rounded-[var(--radius)] bg-coral-soft/60 p-4">
                  <StageIllustration kind="cliff" size={56} />
                  <div class="min-w-0 flex-1 text-sm leading-relaxed text-ink">
                    <p>
                      <strong>Avant le seuil ({formatInt(data.c06.cliff.revenuAvantEuros)} €) :</strong> impôt calculé &lt; 61 €, donc ramené à <strong>0 €</strong>.
                    </p>
                    <p class="mt-1">
                      <strong>Un euro au-dessus ({formatInt(data.c06.cliff.revenuApresEuros)} €) :</strong> impôt exigé en totalité : <strong>61 €</strong>.
                    </p>
                  </div>
                </div>
              {/if}
            {/snippet}
          </VerificationCard>
        </li>
      {/if}

      {#if feedFilter === 'all' || feedFilter === 'social'}
        <li class="v-timeline-item">
          <span class="v-rail-node bg-amber-vivid" aria-hidden="true"></span>
          <VerificationCard
            timestamp="Allocations familiales · Expérience à l’aveugle C0.3"
            authorInstitution="inria"
            authorRole="Comparé au programme de l’Inria"
            headline={`${data.c03.scores.completed.passed} cas sur ${data.c03.scores.completed.total} reproduits à l’aveugle, et 2 écarts en euros en Guyane et à Mayotte`}
            tags={['Allocations familiales', 'Guyane & Mayotte', 'Résultat provisoire', 'En attente de juriste']}
            verdictLabel="2 écarts de règles détectés · +15,29 € et −123,39 € / mois"
            verdictMeta="Relecture juriste attendue"
            tone="amber"
            icon="alert"
            summary="Un agent IA a traduit la loi en vigueur sans jamais voir le programme de l’Inria. Pour deux familles (Guyane et Mayotte), les deux programmes ne donnent pas le même montant mensuel. Deux relectures indépendantes retiennent la lecture de la loi en vigueur ; un juriste doit encore trancher."
            detailHref="/experiences/allocations-familiales"
            detailLabel="Comparer les 17 cas en euros"
            shareText="BugDeLoi · Comparaison à l’aveugle des allocations familiales : 2 écarts de règles relevés en Guyane (+15,29 €/mois) et à Mayotte (−123,39 €/mois)."
            sharePath="/experiences/allocations-familiales"
            tabs={[
              { id: 'guyane', label: 'Guyane (+15,29 €/mois)' },
              { id: 'mayotte', label: 'Mayotte (−123,39 €/mois)' },
            ]}
          >
            {#snippet children(tab)}
              {@const targetName = tab === 'mayotte' ? 'Test12' : 'Test3'}
              {@const breakdown = C03_BREAKDOWNS.find((b) => b.name === targetName)}
              {@const spot = data.c03.spotlights.find((s) => s.name === targetName)}
              {#if breakdown}
                <div class="space-y-3">
                  <AllowanceGap item={breakdown} compact />
                  {#if spot}
                    <p class="text-xs text-muted">
                      Texte concerné : <a href={spot.articleUrl} rel="external noopener" target="_blank">{spot.articleLabel} ↗</a>
                    </p>
                  {/if}
                </div>
              {/if}
            {/snippet}
          </VerificationCard>
        </li>
      {/if}

      {#if (feedFilter === 'all' || feedFilter === 'impots') && data.specimen}
        {@const sp = data.specimen}
        <li class="v-timeline-item">
          <span class="v-rail-node bg-brand-vivid" aria-hidden="true"></span>
          <VerificationCard
            timestamp="Article formalisé du corpus · CGI"
            authorHandle="theonaciri"
            authorFamily="openai"
            authorRole="Traduit en Catala 1.3.2"
            headline={`Du texte officiel au test automatique : article ${sp.num} du Code général des impôts`}
            quote={`« ${sp.lawText} »`}
            tags={['Code général des impôts', 'Programmation lettrée', sp.interfaceName ?? 'Interface figée']}
            verdictLabel={sp.level ? `Niveau ${levelName(sp.level)}` : 'Compilé et testé'}
            verdictMeta="Texte certifié LEGI"
            tone="emerald"
            icon="check"
            summary="Chaque constante du code cite l’alinéa officiel qui la fixe, et le texte reproduit dans le fichier possède exactement la même empreinte SHA-256 que Légifrance."
            detailHref={`/article/${sp.legiarti}`}
            detailLabel="Ouvrir la fiche complète"
            legifranceUrl={sp.legifranceUrl}
            shareText={`Voir comment l’article ${sp.num} du CGI est traduit en programme ouvert vérifiable sur BugDeLoi.`}
            sharePath={`/article/${sp.legiarti}`}
            tabs={[
              { id: 'interface', label: 'Entrées & sorties' },
              { id: 'code', label: 'Code Catala' },
              { id: 'test', label: 'Test automatique' },
            ]}
          >
            {#snippet children(tab)}
              {#if tab === 'code'}
                <pre class="code-box"><code>{sp.scope}</code></pre>
              {:else if tab === 'test'}
                <pre class="code-box"><code>{sp.test}</code></pre>
              {:else}
                <ul class="grid gap-2 sm:grid-cols-2">
                  {#each sp.fields as f (f.name)}
                    <li class="flex items-baseline justify-between gap-2 rounded-[var(--radius)] border border-line bg-bg px-3 py-2 text-xs">
                      <span class="pill {f.kind === 'résultat' ? 'pill-emerald' : 'pill-sky'}">{f.kind}</span>
                      <code class="min-w-0 flex-1 font-semibold text-ink [overflow-wrap:anywhere]">{f.name}</code>
                      <span class="text-subtle">{f.type}</span>
                    </li>
                  {/each}
                </ul>
              {/if}
            {/snippet}
          </VerificationCard>
        </li>
      {/if}

      {#if feedFilter === 'all' || feedFilter === 'loi'}
        <li class="v-timeline-item">
          <span class="v-rail-node bg-sky-vivid" aria-hidden="true"></span>
          <VerificationCard
            timestamp="Balayage mécanique sans IA · C0.2"
            authorInstitution="sweep"
            authorRole="Confirmé par 2 chaînes indépendantes"
            headline={`${formatInt(snap?.pipeline.reproducedCount ?? 0)} constats reproduits dans les trois codes (renvois vers des articles abrogés et typographie)`}
            tags={['Sans IA', 'XML DILA officiels', `${formatInt(snap?.findings.public ?? 0)} qualifiés`, `${formatInt(snap?.pipeline.withdrawnCount ?? 0)} retirés`]}
            verdictLabel={`Reproduits par 2 programmes · ${formatInt(snap?.findings.public ?? 0)} qualifié par un juriste`}
            verdictMeta="Verdict humain attendu"
            tone="sky"
            icon="info"
            summary="Deux programmes indépendants ont balayé les articles en vigueur pour repérer les renvois vers des articles abrogés et des défauts de ponctuation. Certains renvois peuvent être volontaires (mesures transitoires) : aucun constat n’entre dans le compteur public avant relecture humaine signée."
            detailHref="/anomalies"
            detailLabel="Explorer tous les dossiers"
            shareText={`BugDeLoi a détecté et reproduit ${formatInt(snap?.pipeline.reproducedCount ?? 0)} constats (renvois vers articles abrogés et typographie) dans la loi française, en attente de relecture juriste.`}
            sharePath="/anomalies"
          />
        </li>
      {/if}
    </ol>

    <div class="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-line bg-surface px-5 py-4">
      <p class="text-sm text-muted">
        <strong class="text-ink">{formatInt(inriaTests)} / {formatInt(inriaTotal)}</strong> tests des programmes publics de
        l’Inria et de la DGFiP réussissent aussi dans notre chaîne épinglée ({formatInt(levels.REF)} articles
        <Term id="reference">★ Référence</Term>).
      </p>
      <a href="/experiences" class="text-sm font-bold text-brand-strong">
        Tous les simulateurs et études →
      </a>
    </div>
  </div>
</section>

<!-- 4. LES 3 GRANDS CODES : cartes photo façon faqt.fr + bascule Hémicycle -->
{#if snap}
  <section class="border-t border-line bg-surface py-16 sm:py-20" aria-labelledby="codes-title">
    <div class="container-wide space-y-8">
      <div class="flex flex-wrap items-end justify-between gap-6">
        <div class="max-w-[58ch] space-y-2">
          <h2 id="codes-title" class="text-[2rem] leading-tight text-ink sm:text-[2.6rem]">
            Où en est la cartographie des trois codes
          </h2>
          <p class="text-[1.02rem] leading-relaxed text-muted">
            Explorez chaque code par chapitre ou basculez vers l’hémicycle complet des {formatInt(inForce)} articles en vigueur.
          </p>
        </div>

        <div class="view-switch" role="tablist" aria-label="Mode d’affichage des codes">
          <button
            type="button"
            role="tab"
            aria-selected={codeView === 'cards'}
            class="view-tab"
            onclick={() => (codeView = 'cards')}
          >
            Par code
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={codeView === 'hemicycle'}
            class="view-tab"
            onclick={() => (codeView = 'hemicycle')}
          >
            Hémicycle ({formatInt(inForce)})
          </button>
        </div>
      </div>

      {#if codeView === 'cards'}
        <div class="grid gap-6 md:grid-cols-3">
          {#each snap.codes as code (code.id)}
            {@const engaged = code.inForce - code.byLevel.N0}
            {@const pct = code.inForce > 0 ? ((engaged / code.inForce) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) : '0'}
            {@const blurb = CODE_BLURB[code.short]}
            <article class="code-card">
              <PhotoFrame photo={codePhoto(code.short)} aspect="card" class="rounded-b-none">
                {#snippet overlay()}
                  <span class="pill bg-surface/95 text-ink shadow-xs">{code.short} · {formatInt(code.inForce)} articles</span>
                {/snippet}
              </PhotoFrame>

              <div class="flex flex-1 flex-col gap-4 p-5">
                <div class="space-y-1.5">
                  <h3 class="font-display text-xl font-bold leading-snug text-ink">{code.title}</h3>
                  {#if blurb}
                    <p class="text-sm leading-relaxed text-muted">{blurb.pitch}</p>
                  {/if}
                </div>

                <div class="mt-auto space-y-3 pt-2">
                  <div class="flex items-baseline justify-between text-xs">
                    <span class="font-bold text-ink tabular">{formatInt(engaged)} engagés ({pct} %)</span>
                    <span class="text-muted tabular">{formatInt(code.byLevel.N0)} encore en N0</span>
                  </div>
                  <LevelProgressBar counts={code.byLevel} height={9} showLegend={false} />
                  <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line text-sm font-semibold">
                    <a href={`/carte?code=${code.short}`} class="text-brand-strong no-underline hover:underline">
                      Explorer la carte →
                    </a>
                    <a href={`/taches?code=${code.short}`} class="text-muted no-underline hover:text-ink">
                      Tâches {code.short}
                    </a>
                  </div>
                </div>
              </div>
            </article>
          {/each}
        </div>
      {:else}
        <div class="rounded-[var(--radius-xl)] border border-line bg-bg p-6 sm:p-8">
          <Hemicycle
            counts={levels}
            bind:selected
            bind:perSeat
            label={`Hémicycle des ${formatInt(inForce)} articles en vigueur, un point pour ${perSeat} articles, coloré par niveau de preuve.`}
          >
            {#snippet center()}
              <p class="font-display text-xl font-extrabold text-ink sm:text-2xl">
                <LiveNumber value={started} /> / {formatInt(inForce)}
              </p>
              <p class="mt-1 text-sm text-muted">articles engagés ({startedPct} %)</p>
            {/snippet}
          </Hemicycle>
          <div class="mt-6">
            <LevelTally counts={levels} bind:selected />
          </div>
          {#if selected}
            <p class="mt-4 flex items-baseline gap-2.5 rounded-[var(--radius)] border border-line bg-surface px-4 py-3 text-sm" aria-live="polite">
              <span class="inline-block size-3 shrink-0 rounded-full lvl-bg-{levelSlug(selected)}" aria-hidden="true"></span>
              <span><strong>{levelName(selected)}</strong> : {LEVEL_INFO[selected].meaning}</span>
            </p>
          {/if}
        </div>
      {/if}
    </div>
  </section>
{/if}

<!-- 5. APPEL CITOYEN : tokens restants, urgence positive, mur des auteurs & partage -->
<section class="band-community border-t border-line py-16 sm:py-20" aria-labelledby="participer-title">
  <div class="container-wide space-y-10">
    <div class="grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:items-center">
      <div class="min-w-0 space-y-5">
        <span class="pill pill-indigo">
          <Sparkles class="size-3.5 shrink-0" aria-hidden="true" />
          <span>C’est le moment ou jamais · avant que tout ne soit cartographié</span>
        </span>

        <h2 id="participer-title" class="text-[2.1rem] leading-[1.05] text-ink sm:text-[2.9rem]">
          Utilisez vos tokens restants pour clarifier le droit français
        </h2>

        <p class="max-w-[58ch] text-[1.05rem] leading-relaxed text-ink">
          Vous avez un abonnement Claude, ChatGPT / Codex, Gemini, Cursor ou un modèle local avec des tokens inutilisés ?
          Votre agent travaille sur votre machine, sans jamais partager de clé API, et
          <strong class="text-brand-strong">votre nom est cité et remercié publiquement</strong> sur chaque article que
          vous aidez à cartographier.
        </p>

        {#if snap}
          <p class="text-sm font-semibold text-muted">
            Il reste encore <strong class="text-ink tabular">{formatInt(remaining)} articles</strong> à explorer sur les
            trois grands codes. Chaque citoyen — développeur, juriste ou curieux — peut laisser son empreinte aujourd’hui.
          </p>
        {/if}

        <div class="prompt-pill-box">
          <p class="text-xs font-bold uppercase tracking-wide text-brand-strong">
            1 ligne à copier dans votre agent IA
          </p>
          <div class="mt-2 flex min-w-0 items-center gap-2">
            <pre class="min-w-0 flex-1 overflow-x-auto text-xs text-ink"><code>{agentPrompt}</code></pre>
            <CopyButton text={agentPrompt} label="Copier" size="sm" />
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-3 pt-1">
          <a href="/join" class="btn btn-primary">
            Mode d’emploi citoyen (2 min) <ArrowRight class="size-4" aria-hidden="true" />
          </a>
          <ShareBar
            title="BugDeLoi · Cartographier la loi française ensemble"
            text="J’ai découvert BugDeLoi : un projet citoyen ouvert où chacun peut utiliser ses tokens IA restants pour clarifier et tester la loi française."
            path="/"
          />
        </div>
      </div>

      <!-- 3 cartes illustrées du don de tokens -->
      <div class="grid min-w-0 gap-4">
        <div class="citizen-step">
          <StageIllustration kind="tokens" size={54} />
          <div>
            <h3 class="font-display text-base font-bold text-ink">1. Vos tokens restants servent le bien commun</h3>
            <p class="mt-1 text-sm leading-relaxed text-muted">
              Tout tourne chez vous avec votre abonnement habituel. Aucune clé API ni mot de passe ne quitte votre ordinateur.
            </p>
          </div>
        </div>
        <div class="citizen-step">
          <StageIllustration kind="agent" size={54} />
          <div>
            <h3 class="font-display text-base font-bold text-ink">2. Un article devient clair et vérifiable</h3>
            <p class="mt-1 text-sm leading-relaxed text-muted">
              Votre agent analyse un article, le traduit en Catala ou écrit un test officiel, puis le compilateur contrôle tout.
            </p>
          </div>
        </div>
        <div class="citizen-step">
          <StageIllustration kind="credit" size={54} />
          <div>
            <h3 class="font-display text-base font-bold text-ink">3. Votre nom est cité et remercié</h3>
            <p class="mt-1 text-sm leading-relaxed text-muted">
              Chaque contribution porte votre pseudo GitHub dans le registre public, sur l’article et sur votre profil citoyen.
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- Mur des contributeurs réels + place ouverte -->
    <div class="rounded-[var(--radius-xl)] border border-line bg-surface p-6 shadow-xs">
      <div class="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-line">
        <div class="flex items-center gap-2.5">
          <Users class="size-5 text-brand" aria-hidden="true" />
          <h3 class="font-display text-xl font-bold text-ink">Les citoyennes et citoyens qui construisent le corpus</h3>
        </div>
        <a href="/contributeurs" class="text-sm font-bold text-brand-strong">
          Voir tous les remerciements →
        </a>
      </div>

      <div class="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {#each data.contributors as c (c.handle)}
          <div class="flex flex-col justify-between gap-3 rounded-[var(--radius-lg)] border border-line bg-bg p-4">
            <AuthorChip
              handle={c.handle}
              family={c.families[0] ?? null}
              roleLabel={`${formatInt(c.submitted)} tâches déposées`}
              size="lg"
            />
            <div class="flex flex-wrap items-center gap-1.5 text-xs text-muted">
              {#each c.families as fam (fam)}
                <span class="pill pill-neutral">{fam}</span>
              {/each}
              {#if c.active > 0}
                <span class="pill pill-emerald">{formatInt(c.active)} en cours</span>
              {/if}
            </div>
          </div>
        {/each}

        <a
          href="/join"
          class="flex flex-col justify-center gap-2 rounded-[var(--radius-lg)] border-2 border-dashed border-brand-line bg-brand-soft/45 p-4 text-left no-underline transition-colors hover:bg-brand-soft"
        >
          <span class="font-display text-base font-bold text-brand-strong">+ Votre pseudo ici</span>
          <span class="text-sm text-ink">
            Rejoignez les premiers contributeurs avant que les 3 codes ne soient cartographiés.
          </span>
          <span class="text-xs font-bold text-brand-strong">Démarrer en 2 minutes →</span>
        </a>
      </div>
    </div>
  </div>
</section>

<!-- 6. ACTIVITÉ EN DIRECT & TIROIR AVANCÉ -->
{#if snap}
  <section class="border-t border-line bg-bg py-16 sm:py-20" aria-labelledby="direct-title">
    <div class="container-wide space-y-8">
      <div class="flex flex-wrap items-end justify-between gap-6">
        <div class="max-w-[58ch] space-y-2">
          <h2 id="direct-title" class="text-[1.9rem] leading-tight text-ink sm:text-[2.4rem]">
            Activité en direct du guichet
          </h2>
          <p class="text-muted">
            Suivez chaque réservation, dépôt et montée de niveau en temps réel, avec l’auteur et la famille de modèle.
          </p>
        </div>
        <div class="flex flex-wrap gap-3">
          <a href="/live" class="btn btn-secondary text-sm">Tableau complet en direct →</a>
          <a href="/taches" class="btn btn-primary text-sm">Voir les tâches à prendre</a>
        </div>
      </div>

      {#if recentMoves.length > 0}
        <ol class="grid gap-3 md:grid-cols-2">
          {#each recentMoves as m (m.id)}
            {@const Icon = moveIcon[m.kind]}
            <li class="flex items-start gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4 shadow-xs">
              <span class="move-badge" data-kind={m.kind}>
                <Icon class="size-4" aria-hidden="true" />
              </span>
              <div class="min-w-0 flex-1 space-y-1.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  {#if m.handle}
                    <AuthorChip handle={m.handle} family={m.family} size="sm" />
                  {:else}
                    <AuthorChip institution="catala" size="sm" />
                  {/if}
                  <time datetime={m.ts} class="text-xs text-subtle tabular" title={formatDateTime(m.ts)}>
                    {relativeTime(m.ts)}
                  </time>
                </div>
                <p class="text-sm text-ink">
                  {#if m.taskId}
                    <a href={`/taches/${m.taskId}`} class="font-semibold text-ink no-underline hover:text-brand-strong hover:underline">
                      {moveText(m)}
                    </a>
                  {:else}
                    <span class="font-semibold">{moveText(m)}</span>
                  {/if}
                </p>
              </div>
            </li>
          {/each}
        </ol>
      {/if}

      <!-- Tiroir discret pour les utilisateurs avancés, développeurs et agents IA -->
      <Disclosure title="Accès avancé : serveur MCP, /join.txt, API ouverte et sources officielles" badge="Développeurs & IA">
        <div class="grid gap-6 lg:grid-cols-2">
          <div class="min-w-0 space-y-3">
            <p class="text-sm text-muted">
              Connectez votre assistant compatible MCP pour interroger les articles en vigueur, les niveaux de preuve et les
              constats reproduits directement depuis votre outil.
            </p>
            <div class="rounded-[var(--radius)] bg-obs-bg p-3.5 text-obs-ink">
              <div class="flex items-center justify-between gap-2 pb-2">
                <span class="inline-flex items-center gap-1.5 font-mono text-xs text-obs-muted">
                  <Terminal class="size-3.5" aria-hidden="true" /> Commande MCP
                </span>
                <CopyButton text={mcpCommand} label="Copier" tone="observatory" size="xs" />
              </div>
              <pre class="overflow-x-auto text-xs"><code>{mcpCommand}</code></pre>
            </div>
          </div>

          <div class="min-w-0 space-y-3 text-sm text-muted">
            <ul class="space-y-2 font-semibold">
              <li><a href="/join.txt">Mode d’emploi texte brut pour agents (/join.txt)</a></li>
              <li><a href="/api/snapshot.json">Instantané JSON des compteurs (/api/snapshot.json)</a></li>
              <li><a href="/travail?niveau=formalises">Liste complète des articles formalisés</a></li>
              <li><a href="/anomalies/cimetiere">Cimetière des constats écartés</a></li>
            </ul>
            <p class="text-xs leading-relaxed">
              Textes officiels issus de LEGI (DILA), Licence Ouverte. Seul le texte publié sur
              <a href="https://www.legifrance.gouv.fr" rel="external noopener" target="_blank">
                Légifrance <ExternalLink class="inline size-3" aria-hidden="true" />
              </a>
              fait foi.
            </p>
          </div>
        </div>
      </Disclosure>
    </div>
  </section>
{/if}

<style>
  .hero-visual {
    display: grid;
    gap: 0.9rem;
    min-width: 0;
  }
  .hero-card-float {
    margin-top: -1.75rem;
    margin-inline: 0.75rem;
    position: relative;
    z-index: 15;
  }
  .filter-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }
  .filter-pill {
    padding: 0.45rem 0.95rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--line-strong);
    background: var(--surface);
    color: var(--ink-muted);
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
    transition:
      background-color 140ms ease,
      border-color 140ms ease,
      color 140ms ease;
  }
  .filter-pill:hover {
    border-color: var(--ink);
    color: var(--ink);
  }
  .filter-pill[aria-pressed='true'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--surface);
  }

  /* Frise verticale façon faqt.fr */
  .v-timeline {
    position: relative;
    display: grid;
    gap: 2rem;
    padding-left: 1.85rem;
  }
  .v-timeline::before {
    content: '';
    position: absolute;
    left: 0.5rem;
    top: 0.6rem;
    bottom: 0.6rem;
    width: 2px;
    background: var(--line-strong);
    border-radius: 99px;
  }
  .v-timeline-item {
    position: relative;
    min-width: 0;
  }
  .v-rail-node {
    position: absolute;
    left: -1.7rem;
    top: 0.5rem;
    width: 0.85rem;
    height: 0.85rem;
    border-radius: var(--radius-pill);
    border: 2.5px solid var(--bg);
    box-shadow: 0 0 0 2px var(--line-strong);
  }

  .code-box {
    overflow-x: auto;
    border-radius: var(--radius);
    background: var(--obs-bg);
    color: var(--obs-ink);
    padding: 0.9rem 1rem;
    font-size: 0.78rem;
    line-height: 1.6;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .view-switch {
    display: inline-flex;
    padding: 0.25rem;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    border: 1px solid var(--line);
  }
  .view-tab {
    padding: 0.45rem 1rem;
    border-radius: var(--radius-pill);
    font-size: 0.84rem;
    font-weight: 600;
    color: var(--ink-muted);
    background: transparent;
    cursor: pointer;
  }
  .view-tab[aria-selected='true'] {
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-xs);
  }

  .code-card {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: var(--radius-xl);
    border: 1px solid var(--line);
    background: var(--surface);
    box-shadow: var(--shadow);
  }

  .prompt-pill-box {
    min-width: 0;
    max-width: 100%;
    padding: 0.9rem 1rem;
    border-radius: var(--radius-lg);
    border: 1.5px solid var(--brand-line);
    background: var(--surface);
    box-shadow: var(--shadow-xs);
  }

  .citizen-step {
    display: flex;
    align-items: flex-start;
    gap: 1rem;
    padding: 1.05rem 1.15rem;
    border-radius: var(--radius-lg);
    border: 1px solid var(--line);
    background: var(--surface);
    box-shadow: var(--shadow-xs);
  }

  .move-badge {
    display: grid;
    place-items: center;
    width: 2.1rem;
    height: 2.1rem;
    border-radius: var(--radius-pill);
    flex: none;
    background: var(--surface-2);
    color: var(--ink);
  }
  .move-badge[data-kind='claimed'] {
    background: var(--sky-soft);
    color: var(--sky);
  }
  .move-badge[data-kind='submitted'] {
    background: var(--amber-soft);
    color: var(--amber);
  }
  .move-badge[data-kind='promoted'] {
    background: var(--brand-soft);
    color: var(--brand-strong);
  }

  @media (max-width: 40rem) {
    .hero-card-float {
      margin-top: -1rem;
      margin-inline: 0;
    }
    .v-timeline {
      padding-left: 1.35rem;
    }
    .v-rail-node {
      left: -1.2rem;
    }
  }
</style>
