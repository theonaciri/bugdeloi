<script lang="ts">
import { ArrowRight, CheckCircle2, Code2, Pause, Play, Scale } from '@lucide/svelte'
import Term from '#lib/components/Term.svelte'
import type { Level } from '#lib/levels.ts'
import { observeVisibility, prefersReducedMotion } from '#lib/motion.ts'
import AuthorChip from './AuthorChip.svelte'
import ProofGauge from './ProofGauge.svelte'

/**
 * Moment signature de l'accueil : « le fil de la loi ».
 * Un fil émeraude descend du texte officiel au code Catala puis au test, et suit la même constante
 * légale (« 20 % ») d'une étape à l'autre. Lecture automatique (≈ 3,6 s par étape) mise en pause au
 * survol, au focus, hors écran ou sur demande ; un clic sur une étape rend la main au visiteur.
 * Avec `prefers-reduced-motion`, rien ne défile : les trois cartes restent lisibles et le fil est plein.
 */
let {
  articleNum,
  legiarti,
  lawText,
  highlightToken = null,
  constantLine,
  testAssertion,
  level = null,
  authorHandle = null,
  authorFamily = null,
  authorModel = null,
  authorLinked = true,
  authorSource = null,
}: {
  articleNum: string
  legiarti: string
  lawText: string
  highlightToken?: string | null
  constantLine: string
  testAssertion: string
  level?: Level | null
  authorHandle?: string | null
  authorFamily?: string | null
  authorModel?: string | null
  authorLinked?: boolean
  authorSource?: 'guichet' | 'externe' | null
} = $props()

const STEPS = [
  { id: 'texte', label: 'Texte', hint: 'Ce que dit la loi' },
  { id: 'code', label: 'Code', hint: 'La même règle, en programme' },
  { id: 'test', label: 'Test', hint: 'La machine vérifie' },
] as const

let step = $state(0)
let auto = $state(false)
let userPaused = $state(false)
let visible = $state(true)
let reduced = $state(true)

let shell = $state<HTMLDivElement>()
let track = $state<HTMLDivElement>()
const cards: HTMLDivElement[] = []

const lawParts = $derived.by(() => {
  if (!highlightToken) return { before: lawText, token: '', after: '' }
  const idx = lawText.indexOf(highlightToken)
  if (idx === -1) return { before: lawText, token: '', after: '' }
  return {
    before: lawText.slice(0, idx),
    token: highlightToken,
    after: lawText.slice(idx + highlightToken.length),
  }
})

/** Sépare la ligne de code autour de la constante pour l'allumer au passage du fil. */
const codeParts = $derived.by(() => {
  const line = constantLine || 'taux_normal égal à 20 %'
  const m = /(\d+\s*%)/.exec(line)
  if (!m || m.index === undefined) return { before: line, token: '', after: '' }
  return {
    before: line.slice(0, m.index),
    token: m[1] ?? '',
    after: line.slice(m.index + (m[1]?.length ?? 0)),
  }
})

const playing = $derived(auto && !userPaused && visible)
/** « réussi » seulement si un niveau lu en base établit des tests verts (N2 ou au-delà, hors ★). */
const testPassed = $derived(level !== null && level !== 'REF' && level !== 'N0' && level !== 'N1')

$effect(() => {
  reduced = prefersReducedMotion()
  auto = !reduced
  if (!shell) return
  return observeVisibility(shell, (v) => (visible = v), { threshold: 0.35 })
})

/** Place le fil et la perle sur la carte active (mesure réelle, aucun style inline dans le HTML). */
function placeThread() {
  if (!track) return
  const card = cards[step]
  if (!card) return
  const y = card.offsetTop + Math.min(28, card.offsetHeight / 2)
  const h = track.offsetHeight || 1
  track.style.setProperty('--bead-y', `${y}px`)
  track.style.setProperty('--thread', `${Math.min(1, y / h)}`)
}

$effect(() => {
  void step
  placeThread()
})

$effect(() => {
  if (!track || typeof ResizeObserver === 'undefined') return
  const ro = new ResizeObserver(() => placeThread())
  ro.observe(track)
  return () => ro.disconnect()
})

function advance() {
  if (!playing) return
  step = (step + 1) % STEPS.length
}

function choose(i: number) {
  step = i
  auto = false
}

function togglePlay() {
  if (!auto) {
    auto = true
    userPaused = false
  } else {
    userPaused = !userPaused
  }
}
</script>

<div
  bind:this={shell}
  class="triptych-shell"
  data-playing={playing ? 'true' : undefined}
  data-reduced={reduced ? 'true' : undefined}
>
  <div class="tri-bar">
    <div class="tri-tabs" role="group" aria-label={`Suivre l’article ${articleNum} du CGI, du texte au test`}>
      {#each STEPS as s, i (s.id)}
        <button
          type="button"
          aria-current={step === i ? 'step' : undefined}
          class="tri-tab"
          data-done={i < step ? 'true' : undefined}
          onclick={() => choose(i)}
        >
          <span class="tri-tab-label">
            {#if s.id === 'texte'}
              <Scale class="size-3.5" aria-hidden="true" />
            {:else if s.id === 'code'}
              <Code2 class="size-3.5" aria-hidden="true" />
            {:else}
              <CheckCircle2 class="size-3.5" aria-hidden="true" />
            {/if}
            <span>{i + 1}. {s.label}</span>
          </span>
          <span class="tri-meter" aria-hidden="true">
            <span
              class="tri-meter-fill"
              data-active={step === i ? 'true' : undefined}
              onanimationend={advance}
            ></span>
          </span>
        </button>
      {/each}
    </div>

    {#if !reduced}
      <button type="button" class="tri-play" onclick={togglePlay} aria-pressed={auto && !userPaused}>
        {#if auto && !userPaused}
          <Pause class="size-3.5" aria-hidden="true" />
          <span>Pause</span>
        {:else}
          <Play class="size-3.5" aria-hidden="true" />
          <span>Lecture</span>
        {/if}
      </button>
    {/if}
  </div>

  <!-- Annonce seulement quand le visiteur change d'étape lui-même, jamais pendant la lecture automatique. -->
  <p class="tri-hint" aria-live={playing ? 'off' : 'polite'}>
    <strong>{STEPS[step]?.hint}</strong>
    {#if step === 0}
      · l’article {articleNum} du CGI, cité mot pour mot.
    {:else if step === 1}
      · la constante pointe vers l’alinéa qui la fixe.
    {:else}
      · le test se rejoue à l’identique chez n’importe qui.
    {/if}
  </p>

  <div class="triptych" bind:this={track}>
    <span class="tri-thread" aria-hidden="true"></span>
    <span class="tri-bead" aria-hidden="true"></span>

    <!-- 1. Texte officiel -->
    <div
      bind:this={cards[0]}
      class="tri-card tri-law"
      data-active={step === 0 ? 'true' : undefined}
      data-reached={step >= 0 ? 'true' : undefined}
    >
      <div class="tri-head">
        <span class="tri-role">
          <Scale class="size-4 text-brand" aria-hidden="true" />
          <span>Article {articleNum} du CGI · texte officiel</span>
        </span>
      </div>
      <p class="tri-law-text">
        « {lawParts.before}{#if lawParts.token}<mark class="tri-mark">{lawParts.token}</mark>{/if}{lawParts.after} »
      </p>
    </div>

    <!-- 2. Code Catala -->
    <div
      bind:this={cards[1]}
      class="tri-card tri-code"
      data-active={step === 1 ? 'true' : undefined}
      data-reached={step >= 1 ? 'true' : undefined}
    >
      <div class="tri-head tri-head-dark">
        <span class="tri-role">
          <Code2 class="size-4 text-obs-amber" aria-hidden="true" />
          <span>Traduction en <Term id="catala" tone="night">Catala</Term></span>
        </span>
      </div>
      <pre class="tri-pre"><code class="tri-type">{codeParts.before}{#if codeParts.token}<span class="tri-const">{codeParts.token}</span>{/if}{codeParts.after}</code></pre>
    </div>

    <!-- 3. Test mécanique -->
    <div
      bind:this={cards[2]}
      class="tri-card tri-test"
      data-active={step === 2 ? 'true' : undefined}
      data-reached={step >= 2 ? 'true' : undefined}
    >
      <div class="tri-head">
        <span class="tri-role">
          <CheckCircle2 class="size-4 text-brand" aria-hidden="true" />
          <span>Test rejouable</span>
        </span>
        {#if level}
          <ProofGauge {level} size="sm" />
        {/if}
      </div>
      {#if testAssertion}
        <div class="tri-test-line">
          <pre><code>{testAssertion}</code></pre>
          {#if testPassed}
          <span class="tri-stamp">
            <CheckCircle2 class="size-4" aria-hidden="true" />
            <span>réussi</span>
          </span>
          {/if}
        </div>
      {:else}
        <p class="text-small text-muted">Compilation et suite d’oracles exécutées dans la chaîne épinglée.</p>
      {/if}
      <div class="tri-foot">
        {#if authorHandle}
          <AuthorChip handle={authorHandle} family={authorFamily} linked={authorLinked} size="sm" roleLabel={authorSource === 'externe' ? 'Traduction · pseudo externe déclaré' : authorModel ? `Traduction · modèle déclaré : ${authorModel}` : 'Traduction · auteur déclaré'} />
        {:else}
          <AuthorChip institution="catala" size="sm" roleLabel="Compilation et tests · auteur non documenté" />
        {/if}
        <a href={`/article/${legiarti}`} class="tri-link">
          <span>Lire la fiche de l’article {articleNum}</span>
          <ArrowRight class="size-3.5" aria-hidden="true" />
        </a>
      </div>
    </div>
  </div>

  <div class="tri-mobile-foot">
    <a href={`/article/${legiarti}`} class="tri-link">
      <span>Lire la fiche de l’article {articleNum}</span>
      <ArrowRight class="size-3.5" aria-hidden="true" />
    </a>
  </div>
</div>

<style>
  .triptych-shell {
    --step-ms: 3600ms;
    --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
    display: grid;
    gap: 0.8rem;
    min-width: 0;
  }

  /* ---------- Onglets façon « stories » : chaque étape a sa jauge de temps ---------- */
  .tri-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }
  .tri-tabs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.4rem;
    flex: 1 1 18rem;
    min-width: 0;
  }
  .tri-tab {
    display: grid;
    gap: 0.4rem;
    padding: 0.45rem 0.6rem 0.5rem;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 700;
    text-align: left;
    cursor: pointer;
    transition:
      background-color 160ms ease,
      color 160ms ease;
  }
  .tri-tab:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
  .tri-tab[aria-current='step'] {
    color: var(--ink);
    background: var(--surface);
    box-shadow: var(--shadow-xs);
  }
  .tri-tab-label {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .tri-meter {
    position: relative;
    display: block;
    height: 4px;
    border-radius: 999px;
    background: var(--line);
    overflow: hidden;
  }
  .tri-meter-fill {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--brand);
    transform-origin: left center;
    transform: scaleX(0);
  }
  .tri-tab[data-done='true'] .tri-meter-fill,
  .tri-meter-fill[data-active='true'] {
    transform: scaleX(1);
  }
  .triptych-shell[data-playing='true'] .tri-meter-fill[data-active='true'] {
    animation: meter-run var(--step-ms) linear both;
  }
  /* Survol et focus : on laisse le temps de lire. */
  .triptych-shell[data-playing='true']:hover .tri-meter-fill[data-active='true'],
  .triptych-shell[data-playing='true']:focus-within .tri-meter-fill[data-active='true'] {
    animation-play-state: paused;
  }

  .tri-play {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.4rem 0.8rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--line-strong);
    background: var(--surface);
    color: var(--ink);
    font-size: 0.8125rem;
    font-weight: 700;
    cursor: pointer;
  }
  .tri-play:hover {
    border-color: var(--brand);
    color: var(--brand-strong);
  }

  .tri-hint {
    margin: 0;
    font-size: 0.9375rem;
    color: var(--ink-muted);
    min-height: 1.5em;
  }
  .tri-hint strong {
    color: var(--ink);
  }

  /* ---------- Le fil : rail gris, remplissage émeraude, perle qui voyage ---------- */
  .triptych {
    --thread: 0.12;
    --bead-y: 1.5rem;
    position: relative;
    display: grid;
    gap: 0.75rem;
    min-width: 0;
    padding-left: 1.6rem;
  }
  .triptych::before,
  .tri-thread {
    content: '';
    position: absolute;
    left: 0.45rem;
    top: 0;
    bottom: 0;
    width: 3px;
    border-radius: 999px;
    z-index: 0;
  }
  .triptych::before {
    background: var(--line-strong);
  }
  .tri-thread {
    background: var(--brand-vivid);
    transform-origin: top center;
    transform: scaleY(var(--thread));
    transition: transform 700ms var(--ease-out);
  }
  .tri-bead {
    position: absolute;
    left: calc(0.45rem - 6.5px);
    top: 0;
    width: 16px;
    height: 16px;
    border-radius: 999px;
    background: var(--brand-vivid);
    border: 3px solid var(--bg);
    box-shadow: 0 2px 8px rgb(13 122 86 / 0.45);
    z-index: 3;
    transform: translateY(calc(var(--bead-y) - 8px));
    transition: transform 700ms var(--ease-out);
  }
  .triptych-shell[data-playing='true'] .tri-bead::after {
    content: '';
    position: absolute;
    inset: -6px;
    border-radius: inherit;
    border: 2px solid var(--brand-vivid);
    animation: bead-ping 1.6s var(--ease-out) infinite;
  }

  .tri-card {
    position: relative;
    z-index: 1;
    border-radius: var(--radius-lg);
    padding: 1rem 1.15rem;
    border: 1.5px solid var(--line);
    box-shadow: var(--shadow-xs);
    min-width: 0;
    transition:
      border-color 220ms ease,
      box-shadow 320ms ease;
  }
  .tri-card:not([data-reached='true']) {
    box-shadow: none;
  }
  .tri-card[data-active='true'] {
    border-color: var(--brand);
    box-shadow: var(--shadow-lg);
  }

  .tri-law {
    background: var(--surface);
  }
  .tri-code {
    background: var(--obs-bg);
    border-color: var(--obs-line-strong);
    color: var(--obs-ink);
    margin-left: 1.15rem;
  }
  .tri-code[data-active='true'] {
    border-color: var(--code-cgi);
  }
  .tri-test {
    background: var(--surface);
    margin-left: 2.3rem;
  }

  .tri-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
  }
  .tri-role {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.875rem;
    font-weight: 700;
    color: var(--ink);
  }
  .tri-head-dark .tri-role {
    color: var(--obs-ink);
  }
  .tri-link {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.875rem;
    font-weight: 700;
    color: var(--brand-strong);
    text-decoration: none;
  }
  .tri-link:hover {
    text-decoration: underline;
  }

  .tri-law-text {
    font-family: var(--font-law);
    font-size: 1.2rem;
    line-height: 1.45;
    color: var(--ink);
    margin: 0;
  }
  .tri-mark {
    background-image: linear-gradient(var(--mark), var(--mark));
    background-color: transparent;
    background-repeat: no-repeat;
    background-size: 100% 100%;
    color: var(--ink);
    padding: 0.05em 0.22em;
    border-radius: 0.25rem;
    white-space: nowrap;
  }
  .tri-law[data-active='true'] .tri-mark {
    animation: mark-sweep 700ms var(--ease-out) 250ms both;
  }

  .tri-pre {
    margin: 0;
    overflow-x: auto;
    font-size: 0.875rem;
    line-height: 1.5;
    color: var(--obs-amber);
  }
  .tri-type {
    display: inline-block;
  }
  .tri-code[data-active='true'] .tri-type {
    animation: type-in 900ms steps(28, end) 150ms both;
  }
  .tri-const {
    border-radius: 0.2rem;
    padding: 0 0.15em;
    transition:
      background-color 300ms ease,
      color 300ms ease;
  }
  .tri-code[data-reached='true'] .tri-const {
    background: var(--mark);
    color: var(--ink);
  }
  .tri-code[data-active='true'] .tri-const {
    animation: const-flash 600ms var(--ease-out) 1000ms both;
  }

  .tri-test-line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    padding: 0.5rem 0.7rem;
    border-radius: var(--radius-sm);
    background: var(--brand-soft);
    color: var(--brand-strong);
    font-size: 0.875rem;
    font-weight: 600;
    min-width: 0;
  }
  .tri-test-line pre {
    margin: 0;
    overflow-x: auto;
    min-width: 0;
  }
  .tri-stamp {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    flex-shrink: 0;
    padding: 0.15rem 0.55rem;
    border-radius: var(--radius-pill);
    background: var(--brand);
    color: var(--brand-ink);
    font-size: 0.8125rem;
    font-weight: 800;
  }
  .tri-test[data-active='true'] .tri-stamp {
    animation: stamp-in 520ms var(--ease-out) 450ms both;
  }
  .tri-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    margin-top: 0.75rem;
    padding-top: 0.65rem;
    border-top: 1px solid var(--line);
  }

  .tri-mobile-foot {
    display: none;
  }

  @keyframes meter-run {
    from {
      transform: scaleX(0);
    }
    to {
      transform: scaleX(1);
    }
  }
  @keyframes bead-ping {
    from {
      transform: scale(0.6);
      opacity: 0.9;
    }
    to {
      transform: scale(1.8);
      opacity: 0;
    }
  }
  @keyframes mark-sweep {
    from {
      background-size: 0% 100%;
    }
    to {
      background-size: 100% 100%;
    }
  }
  @keyframes type-in {
    from {
      clip-path: inset(0 100% 0 0);
    }
    to {
      clip-path: inset(0 0 0 0);
    }
  }
  @keyframes const-flash {
    0% {
      box-shadow: 0 0 0 0 rgb(255 231 168 / 0.9);
    }
    100% {
      box-shadow: 0 0 0 8px rgb(255 231 168 / 0);
    }
  }
  @keyframes stamp-in {
    from {
      transform: scale(1.6) rotate(-8deg);
      opacity: 0;
    }
    to {
      transform: scale(1) rotate(0);
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tri-thread,
    .tri-bead,
    .tri-card {
      transition: none;
    }
    .tri-mark,
    .tri-type,
    .tri-const,
    .tri-stamp,
    .tri-meter-fill {
      animation: none !important;
    }
  }

  @media (max-width: 48rem) {
    .triptych {
      padding-left: 0;
    }
    .triptych::before,
    .tri-thread,
    .tri-bead {
      display: none;
    }
    .tri-code,
    .tri-test {
      margin-left: 0;
    }
    .tri-card:not([data-active='true']) {
      display: none;
    }
    .tri-mobile-foot {
      display: block;
    }
    .tri-foot .tri-link {
      display: none;
    }
  }
</style>
