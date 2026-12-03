<script lang="ts">
import { ArrowRight, Bot, Check, FileCheck2, Fingerprint, Scale, UserRoundPen, Users } from '@lucide/svelte'
import { formatInt } from '#lib/format.ts'
import { LEVEL_RANK, type Level, type LevelCounts } from '#lib/levels.ts'
import { countUp, prefersReducedMotion } from '#lib/motion.ts'

/**
 * Le parcours d'une vérification, raconté au défilement.
 * À gauche (collant), une seule fiche d'article qui s'enrichit d'un calque par niveau : empreinte LEGI,
 * découpage, code, tests, épreuve, signature. Les calques pas encore atteints restent en « fantôme »
 * pointillé pour montrer ce qui manque. À droite, une étape par niveau, en une phrase, avec qui la fait
 * et combien d'articles y sont aujourd'hui (comptes réels).
 * La fiche est un exemple réel (article du corpus) ; la légende dit honnêtement où il en est vraiment.
 */
export interface VoyageSpecimen {
  num: string
  legiarti: string
  lawText: string
  highlightToken: string | null
  constantLine: string
  testAssertion: string
  level: Level | null
}

let { counts, specimen }: { counts: LevelCounts; specimen: VoyageSpecimen } = $props()

type Who = 'machine' | 'vous' | 'tous' | 'juriste'
const STEPS: { level: Level; verb: string; line: string; who: Who[] }[] = [
  {
    level: 'N0',
    verb: 'Importer',
    line: 'Chaque nuit, le texte officiel arrive de la base LEGI. On lui prend une empreinte : si un mot change, on le voit.',
    who: ['machine'],
  },
  {
    level: 'N1',
    verb: 'Analyser',
    line: 'On découpe l’article : ce qui se calcule, ce qui demande un jugement humain, ce qui sort du sujet.',
    who: ['vous'],
  },
  {
    level: 'N2',
    verb: 'Traduire',
    line: 'La règle est réécrite en programme, dans un langage fait pour la loi. Chaque chiffre pointe vers sa phrase.',
    who: ['vous', 'machine'],
  },
  {
    level: 'N3',
    verb: 'Tester',
    line: 'Le code doit retrouver, à l’euro près, des exemples venus d’ailleurs : administration, chercheurs, calcul écrit à la main.',
    who: ['vous', 'machine'],
  },
  {
    level: 'N4',
    verb: 'Éprouver',
    line: '10 000 foyers fictifs comparés à un autre calculateur, puis 7 jours ouverts à qui veut trouver une faille.',
    who: ['machine', 'tous'],
  },
  {
    level: 'N5',
    verb: 'Relire',
    line: 'Un juriste identifié relit les choix d’interprétation et signe. Aucune IA ne valide son propre travail.',
    who: ['juriste'],
  },
]

const WHO_LABEL: Record<Who, string> = {
  machine: 'Un programme',
  vous: 'Vous + votre IA',
  tous: 'Tout le monde',
  juriste: 'Un juriste',
}

let active = $state(0)
let list = $state<HTMLOListElement>()
let stage = $state<HTMLDivElement>()
const items: HTMLLIElement[] = []

// ★ Référence est hors échelle : il n'établit aucune étape BugDeLoi au-delà de N0.
const reachedByArticle = $derived(specimen.level && specimen.level !== 'REF' ? LEVEL_RANK[specimen.level] : 0)
const stepRank = $derived(LEVEL_RANK[STEPS[active]?.level ?? 'N0'])

const lawParts = $derived.by(() => {
  const t = specimen.highlightToken
  const idx = t ? specimen.lawText.indexOf(t) : -1
  if (!t || idx === -1) return { before: specimen.lawText, token: '', after: '' }
  return { before: specimen.lawText.slice(0, idx), token: t, after: specimen.lawText.slice(idx + t.length) }
})

/** Étape active = celle qui croise la bande centrale de l'écran (ou du carrousel sur mobile). */
$effect(() => {
  if (!list || typeof window === 'undefined') return
  const mq = window.matchMedia('(max-width: 56rem)')
  let stop = () => {}
  const bind = () => {
    stop()
    const mobile = mq.matches
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue
          const i = items.indexOf(e.target as HTMLLIElement)
          if (i >= 0) active = i
        }
      },
      mobile
        ? { root: list, rootMargin: '0px -45% 0px -45%', threshold: 0 }
        : { root: null, rootMargin: '-45% 0px -45% 0px', threshold: 0 },
    )
    for (const el of items) if (el) io.observe(el)
    stop = () => io.disconnect()
  }
  bind()
  mq.addEventListener('change', bind)
  return () => {
    mq.removeEventListener('change', bind)
    stop()
  }
})

/** Fil de progression : la part du parcours déjà lue. */
$effect(() => {
  if (!stage) return
  stage.style.setProperty('--voy-progress', `${(active + 1) / STEPS.length}`)
})

/** Décalage des 60 points du champ « 10 000 foyers » (vague diagonale), via le CSSOM. */
function stagger(node: SVGGElement) {
  const dots = Array.from(node.children) as SVGElement[]
  dots.forEach((d, i) => {
    const col = i % 15
    const row = Math.floor(i / 15)
    d.style.transitionDelay = `${(col + row) * 28}ms`
  })
  return {}
}

function jump(i: number) {
  const el = items[i]
  if (!el) return
  active = i
  el.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'center',
    inline: 'center',
  })
}
</script>

<div class="voyage" bind:this={stage} data-step={active}>
  <!-- Fiche collante : un article qui s'enrichit d'un calque par niveau -->
  <div class="voy-visual">
    <div class="voy-sticky">
      <div class="voy-ladder" role="group" aria-label="Aller à une étape du parcours">
        {#each STEPS as s, i (s.level)}
          <button
            type="button"
            class="ladder-step"
            data-on={i <= active ? 'true' : undefined}
            aria-current={i === active ? 'step' : undefined}
            onclick={() => jump(i)}
          >
            <span class="ladder-notch" aria-hidden="true"></span>
            <span class="ladder-label">{s.level}</span>
          </button>
        {/each}
      </div>

      <div class="voy-card">
        <div class="layer layer-paper" data-on="true">
          <div class="paper-head">
            <span class="paper-title">
              <Scale class="size-4" aria-hidden="true" />
              Article {specimen.num} · Code général des impôts
            </span>
            <span class="stamp stamp-legi" data-on={active >= 0 ? 'true' : undefined}>
              <Fingerprint class="size-3.5" aria-hidden="true" />
              Empreinte LEGI
            </span>
          </div>
          <p class="paper-law">
            « {lawParts.before}{#if lawParts.token}<mark class="paper-mark" data-on={active >= 1 ? 'true' : undefined}
                >{lawParts.token}</mark
              >{/if}{lawParts.after} »
          </p>
          <div class="paper-tags" data-on={active >= 1 ? 'true' : undefined}>
            <span class="tag tag-calc">Calculable</span>
            <span class="tag tag-ghost">Jugement humain</span>
            <span class="tag tag-ghost">Hors sujet</span>
          </div>
        </div>

        <div class="layer layer-code" data-on={active >= 2 ? 'true' : undefined}>
          <span class="layer-ghost">Programme · étape N2</span>
          <pre class="layer-body"><code>{specimen.constantLine || 'taux_normal égal à 20 %'}</code></pre>
        </div>

        <div class="layer layer-test" data-on={active >= 3 ? 'true' : undefined}>
          <span class="layer-ghost">Tests contre des exemples indépendants · étape N3</span>
          <div class="layer-body test-row">
            <code>{specimen.testAssertion || 'assertion …'}</code>
            <span class="ok-pill"><Check class="size-3.5" aria-hidden="true" /> réussi</span>
          </div>
        </div>

        <div class="layer layer-field" data-on={active >= 4 ? 'true' : undefined}>
          <span class="layer-ghost">10 000 foyers comparés · étape N4</span>
          <div class="layer-body field-row">
            <svg viewBox="0 0 150 40" class="field-svg" aria-hidden="true">
              <g use:stagger>
                {#each Array(60) as _, i (i)}
                  <circle cx={5 + (i % 15) * 10} cy={5 + Math.floor(i / 15) * 10} r="3.2" class="field-dot" />
                {/each}
              </g>
            </svg>
            <span class="field-label">Condition : 0 écart inexpliqué</span>
          </div>
        </div>

        <div class="layer layer-sign" data-on={active >= 5 ? 'true' : undefined}>
          <span class="layer-ghost">Signature d’un juriste · étape N5</span>
          <div class="layer-body sign-row">
            <svg viewBox="0 0 180 40" class="sign-svg" aria-hidden="true">
              <path
                class="sign-path"
                pathLength="1"
                d="M6 28 C 18 6, 30 6, 30 22 S 44 36, 52 18 S 66 4, 72 24 S 88 34, 96 16 C 104 2, 112 30, 122 22 S 146 10, 172 18"
              />
            </svg>
            <span class="sign-label"><UserRoundPen class="size-4" aria-hidden="true" /> Relu et signé</span>
          </div>
        </div>
      </div>

      <p class="voy-caption" aria-live="polite">
        {#if stepRank <= reachedByArticle}
          <Check class="size-4 text-brand" aria-hidden="true" />
          <span>L’article {specimen.num} a déjà franchi cette étape.</span>
        {:else}
          <span class="caption-dot" aria-hidden="true"></span>
          <span>
            Étape à venir pour l’article {specimen.num} (aujourd’hui {specimen.level ?? 'N0'}). Peut-être grâce à vous.
          </span>
        {/if}
        <a href={`/article/${specimen.legiarti}`}>Voir la fiche</a>
      </p>
    </div>
  </div>

  <!-- Étapes : une phrase, qui le fait, combien d'articles y sont -->
  <ol class="voy-steps" bind:this={list} aria-label="Les six étapes d’un article">
    {#each STEPS as s, i (s.level)}
      <li class="voy-step" bind:this={items[i]} data-active={i === active ? 'true' : undefined}>
        <p class="step-level">
          <span class="step-badge" data-level={s.level}>{s.level}</span>
          <span class="step-verb">{s.verb}</span>
        </p>
        <p class="step-line">{s.line}</p>
        <div class="step-meta">
          <span class="step-who">
            {#each s.who as w (w)}
              <span class="who" data-who={w}>
                {#if w === 'machine'}
                  <FileCheck2 class="size-3.5" aria-hidden="true" />
                {:else if w === 'vous'}
                  <Bot class="size-3.5" aria-hidden="true" />
                {:else if w === 'tous'}
                  <Users class="size-3.5" aria-hidden="true" />
                {:else}
                  <UserRoundPen class="size-3.5" aria-hidden="true" />
                {/if}
                {WHO_LABEL[w]}
              </span>
            {/each}
          </span>
          <span class="step-count">
            {#if counts[s.level] > 0}
              <strong class="tabular" use:countUp={counts[s.level]}>{formatInt(counts[s.level])}</strong>
              {counts[s.level] > 1 ? 'articles à ce niveau' : 'article à ce niveau'}
            {:else}
              Aucun article à ce niveau pour l’instant
            {/if}
          </span>
        </div>
        {#if s.who.includes('vous')}
          <a class="step-cta" href="/join">
            <span>Je peux aider ici</span>
            <ArrowRight class="size-3.5" aria-hidden="true" />
          </a>
        {/if}
      </li>
    {/each}
  </ol>
</div>

<style>
  .voyage {
    --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
    --voy-progress: 0.1667;
    display: grid;
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
    gap: clamp(2rem, 5vw, 5rem);
    align-items: start;
  }

  /* ---------- Visuel collant ---------- */
  .voy-visual {
    position: relative;
    min-width: 0;
    height: 100%;
  }
  .voy-sticky {
    position: sticky;
    top: 5.5rem;
    display: grid;
    gap: 0.9rem;
  }

  .voy-ladder {
    position: relative;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 0.35rem;
  }
  .ladder-step {
    display: grid;
    gap: 0.3rem;
    padding: 0.2rem 0 0.1rem;
    background: none;
    cursor: pointer;
    text-align: center;
    color: var(--ink-subtle);
    font-size: 0.8125rem;
    font-weight: 700;
  }
  .ladder-notch {
    display: block;
    height: 0.55rem;
    border-radius: 999px;
    background: var(--level-n0);
    transition: background-color 380ms var(--ease-out);
  }
  .ladder-step:nth-child(1)[data-on='true'] .ladder-notch {
    background: var(--level-n1);
  }
  .ladder-step:nth-child(2)[data-on='true'] .ladder-notch {
    background: var(--level-n1);
  }
  .ladder-step:nth-child(3)[data-on='true'] .ladder-notch {
    background: var(--level-n2);
  }
  .ladder-step:nth-child(4)[data-on='true'] .ladder-notch {
    background: var(--level-n3);
  }
  .ladder-step:nth-child(5)[data-on='true'] .ladder-notch {
    background: var(--level-n4);
  }
  .ladder-step:nth-child(6)[data-on='true'] .ladder-notch {
    background: var(--level-n5);
  }
  .ladder-step[aria-current='step'] {
    color: var(--ink);
  }
  .ladder-step[aria-current='step'] .ladder-notch {
    outline: 2px solid var(--ink);
    outline-offset: 2px;
  }

  /* Simple pile de calques (chacun est sa propre carte) : pas de carte englobante. */
  .voy-card {
    display: grid;
    gap: 0.6rem;
  }

  .layer {
    position: relative;
    border-radius: var(--radius-lg);
    min-width: 0;
    transition:
      background-color 420ms var(--ease-out),
      border-color 420ms var(--ease-out),
      box-shadow 420ms var(--ease-out);
  }
  /* Fantôme : ce qui manque encore est dessiné en pointillé, jamais caché. */
  .layer:not(.layer-paper) {
    min-height: 3.25rem;
    border: 1.5px dashed var(--line-strong);
    background: transparent;
  }
  .layer-ghost {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    padding-inline: 1rem;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--ink-subtle);
    transition: opacity 240ms ease;
  }
  .layer-body {
    clip-path: inset(0 100% 0 0);
    opacity: 0;
    transition:
      clip-path 650ms var(--ease-out),
      opacity 200ms ease;
  }
  .layer[data-on='true'] .layer-ghost {
    opacity: 0;
  }
  .layer[data-on='true'] .layer-body {
    clip-path: inset(0 0 0 0);
    opacity: 1;
  }
  .layer[data-on='true']:not(.layer-paper) {
    border-style: solid;
    border-color: transparent;
    box-shadow: var(--shadow);
  }

  .layer-paper {
    padding: 1rem 1.1rem;
    background: var(--surface);
    border: 1px solid var(--line);
    box-shadow: var(--shadow);
  }
  .paper-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
  }
  .paper-title {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.875rem;
    font-weight: 700;
    color: var(--ink);
  }
  .stamp {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.15rem 0.55rem;
    border-radius: var(--radius-pill);
    font-size: 0.8125rem;
    font-weight: 700;
  }
  .stamp-legi {
    background: var(--brand-soft);
    color: var(--brand-strong);
  }
  .paper-law {
    margin: 0;
    font-family: var(--font-law);
    font-size: 1.125rem;
    line-height: 1.45;
    color: var(--ink);
  }
  .paper-mark {
    background: transparent;
    color: inherit;
    border-radius: 0.2rem;
    padding: 0 0.15em;
    white-space: nowrap;
    background-image: linear-gradient(var(--mark), var(--mark));
    background-repeat: no-repeat;
    background-size: 0% 100%;
    transition: background-size 600ms var(--ease-out);
  }
  .paper-mark[data-on='true'] {
    background-size: 100% 100%;
  }
  .paper-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-top: 0.7rem;
  }
  .tag {
    padding: 0.12rem 0.55rem;
    border-radius: var(--radius-pill);
    font-size: 0.8125rem;
    font-weight: 700;
  }
  /* Avant l'étape N1, l'étiquette « Calculable » est un fantôme pointillé (contraste plein) ; elle se
     remplit quand l'article est analysé. */
  .tag-calc {
    border: 1px dashed var(--line-strong);
    color: var(--ink-subtle);
    transition:
      background-color 400ms var(--ease-out),
      color 400ms var(--ease-out),
      border-color 400ms var(--ease-out);
  }
  .paper-tags[data-on='true'] .tag-calc {
    border: 1px solid var(--brand);
    background: var(--brand);
    color: var(--brand-ink);
  }
  .tag-ghost {
    border: 1px dashed var(--line-strong);
    color: var(--ink-subtle);
  }

  .layer-code[data-on='true'] {
    background: var(--obs-bg);
  }
  .layer-code pre {
    margin: 0;
    padding: 0.95rem 1rem;
    font-size: 0.875rem;
    color: var(--obs-amber);
    overflow-x: auto;
  }
  .layer-test[data-on='true'] {
    background: var(--brand-soft);
  }
  .test-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    padding: 0.8rem 1rem;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--brand-strong);
  }
  .test-row code {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .ok-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    flex-shrink: 0;
    padding: 0.12rem 0.55rem;
    border-radius: var(--radius-pill);
    background: var(--brand);
    color: var(--brand-ink);
    font-size: 0.8125rem;
    font-weight: 800;
  }

  .layer-field[data-on='true'] {
    background: var(--surface);
  }
  .field-row,
  .sign-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.55rem 1rem;
  }
  .field-svg {
    width: 9.5rem;
    height: auto;
    flex-shrink: 0;
  }
  .field-dot {
    fill: var(--level-n0);
    transition: fill 300ms ease;
  }
  .layer-field[data-on='true'] .field-dot {
    fill: var(--level-n3);
  }
  .field-label,
  .sign-label {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.875rem;
    font-weight: 700;
    color: var(--ink);
  }

  .layer-sign[data-on='true'] {
    background: var(--surface);
  }
  .sign-svg {
    width: 10rem;
    height: auto;
    flex-shrink: 0;
  }
  .sign-path {
    fill: none;
    stroke: var(--level-n5);
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 1;
    stroke-dashoffset: 1;
    transition: stroke-dashoffset 1100ms var(--ease-out) 200ms;
  }
  .layer-sign[data-on='true'] .sign-path {
    stroke-dashoffset: 0;
  }

  .voy-caption {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    margin: 0;
    font-size: 0.875rem;
    color: var(--ink-muted);
  }
  .voy-caption a {
    font-weight: 700;
  }
  .caption-dot {
    width: 0.6rem;
    height: 0.6rem;
    border-radius: 999px;
    border: 2px dashed var(--ink-subtle);
  }

  /* ---------- Étapes ---------- */
  .voy-steps {
    position: relative;
    display: grid;
    margin: 0;
    padding: 0 0 0 1.75rem;
    list-style: none;
  }
  .voy-steps::before,
  .voy-steps::after {
    content: '';
    position: absolute;
    left: 0.45rem;
    top: 0;
    bottom: 0;
    width: 3px;
    border-radius: 999px;
  }
  .voy-steps::before {
    background: var(--line);
  }
  .voy-steps::after {
    background: var(--brand-vivid);
    transform-origin: top;
    transform: scaleY(var(--voy-progress));
    transition: transform 500ms var(--ease-out);
  }
  .voy-step {
    position: relative;
    display: grid;
    align-content: center;
    gap: 0.75rem;
    min-height: 58vh;
    padding-block: 2rem;
  }
  .voy-step::before {
    content: '';
    position: absolute;
    left: calc(-1.75rem + 0.1rem);
    top: 50%;
    width: 1.05rem;
    height: 1.05rem;
    margin-top: -0.5rem;
    border-radius: 999px;
    background: var(--bg);
    border: 3px solid var(--line-strong);
    z-index: 1;
    transition:
      border-color 300ms ease,
      background-color 300ms ease;
  }
  .voy-step[data-active='true']::before {
    border-color: var(--brand-vivid);
    background: var(--brand-vivid);
  }
  .step-level {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    margin: 0;
  }
  .step-badge {
    display: inline-grid;
    place-items: center;
    min-width: 2.6rem;
    padding: 0.2rem 0.5rem;
    border-radius: var(--radius-sm);
    font-family: var(--font-display);
    font-weight: 800;
    font-size: 0.95rem;
  }
  .step-badge[data-level='N0'] {
    background: var(--level-n0);
    color: var(--level-n0-ink);
  }
  .step-badge[data-level='N1'] {
    background: var(--level-n1);
    color: var(--level-n1-ink);
  }
  .step-badge[data-level='N2'] {
    background: var(--level-n2);
    color: var(--level-n2-ink);
  }
  .step-badge[data-level='N3'] {
    background: var(--level-n3);
    color: var(--level-n3-ink);
  }
  .step-badge[data-level='N4'] {
    background: var(--level-n4);
    color: var(--level-n4-ink);
  }
  .step-badge[data-level='N5'] {
    background: var(--level-n5);
    color: var(--level-n5-ink);
  }
  .step-verb {
    font-family: var(--font-display);
    font-size: var(--fs-display);
    font-weight: 750;
    line-height: 1.04;
    letter-spacing: -0.02em;
    color: var(--ink);
  }
  .step-line {
    margin: 0;
    max-width: 36ch;
    font-size: 1.1875rem;
    line-height: 1.5;
    color: var(--ink);
  }
  .step-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem 1rem;
  }
  .step-who {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .who {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.2rem 0.6rem;
    border-radius: var(--radius-pill);
    font-size: 0.8125rem;
    font-weight: 700;
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--ink);
  }
  .who[data-who='vous'] {
    background: var(--brand-soft);
    border-color: var(--brand-line);
    color: var(--brand-strong);
  }
  .who[data-who='juriste'] {
    background: var(--gold-soft);
    border-color: var(--gold-line);
    color: var(--gold);
  }
  .who[data-who='tous'] {
    background: var(--sky-soft);
    border-color: var(--sky-line);
    color: var(--sky);
  }
  .step-count {
    font-size: 0.875rem;
    color: var(--ink-muted);
  }
  .step-count strong {
    font-family: var(--font-display);
    font-size: 1.05rem;
    color: var(--ink);
  }
  .step-cta {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    width: fit-content;
    font-size: 0.875rem;
    font-weight: 800;
    color: var(--brand-strong);
    text-decoration: none;
  }
  .step-cta:hover {
    text-decoration: underline;
  }

  /* ---------- Mobile : fiche en haut, étapes en carrousel horizontal ---------- */
  @media (max-width: 56rem) {
    .voyage {
      grid-template-columns: minmax(0, 1fr);
      gap: 1rem;
    }
    /* La fiche et le carrousel se suivent : ladder, étape glissable, fiche, légende. */
    .voy-visual,
    .voy-sticky {
      display: contents;
    }
    .voy-ladder {
      order: 1;
    }
    .voy-steps {
      order: 2;
    }
    .voy-card {
      order: 3;
    }
    .voy-caption {
      order: 4;
    }
    .layer:not(.layer-paper) {
      min-height: 2.75rem;
    }
    .paper-law {
      font-size: 1rem;
    }
    .voy-steps {
      grid-auto-flow: column;
      grid-auto-columns: 84%;
      gap: 0.75rem;
      padding: 0 8% 0.5rem;
      margin-inline: -1.25rem;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
    }
    .voy-steps::-webkit-scrollbar {
      display: none;
    }
    .voy-steps::before,
    .voy-steps::after,
    .voy-step::before {
      display: none;
    }
    .voy-step {
      min-height: 0;
      padding: 1rem 1.1rem;
      border-radius: var(--radius-lg);
      background: var(--surface);
      border: 1px solid var(--line);
      scroll-snap-align: center;
    }
    .voy-step[data-active='true'] {
      border-color: var(--brand);
      box-shadow: var(--shadow);
    }
    .step-verb {
      font-size: 1.6rem;
    }
    .step-line {
      font-size: 1rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .layer,
    .layer-body,
    .layer-ghost,
    .paper-mark,
    .paper-tags,
    .field-dot,
    .sign-path,
    .voy-steps::after,
    .voy-step,
    .ladder-notch {
      transition: none !important;
    }
    .layer-body {
      clip-path: none;
    }
  }
</style>
