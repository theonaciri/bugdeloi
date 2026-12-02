<script lang="ts">
import { ArrowRight, CheckCircle2, Code2, Scale } from '@lucide/svelte'
import type { Level } from '#lib/levels.ts'
import AuthorChip from './AuthorChip.svelte'
import ProofGauge from './ProofGauge.svelte'

/**
 * Démonstration vivante de l'en-tête d'accueil : trois panneaux en escalier reliés par un rail
 * (Texte officiel → Code Catala → Test mécanique). Toutes les valeurs viennent du serveur
 * (`data.specimen`). Seul moment d'animation écrite du site : balayage surligneur sur la constante.
 */
let {
  articleNum,
  legiarti,
  lawText,
  highlightToken = null,
  constantLine,
  testAssertion,
  level = 'N2',
  authorHandle = null,
  authorFamily = null,
}: {
  articleNum: string
  legiarti: string
  lawText: string
  highlightToken?: string | null
  constantLine: string
  testAssertion: string
  level?: Level
  authorHandle?: string | null
  authorFamily?: string | null
} = $props()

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
</script>

<div class="triptych" aria-label={`Exemple concret : article ${articleNum} du Code général des impôts`}>
  <!-- 1. Texte officiel (papier) -->
  <div class="tri-card tri-law">
    <div class="tri-head">
      <span class="tri-role">
        <Scale class="size-4 text-brand" aria-hidden="true" />
        <span>Texte officiel · CGI art. {articleNum}</span>
      </span>
      <a href={`/article/${legiarti}`} class="tri-link">
        Lire <ArrowRight class="size-3.5" aria-hidden="true" />
      </a>
    </div>
    <p class="tri-law-text">
      « {lawParts.before}{#if lawParts.token}<mark class="tri-mark">{lawParts.token}</mark>{/if}{lawParts.after} »
    </p>
  </div>

  <!-- 2. Code Catala (encre) -->
  <div class="tri-card tri-code">
    <div class="tri-head tri-head-dark">
      <span class="tri-role">
        <Code2 class="size-4 text-obs-amber" aria-hidden="true" />
        <span>Traduction Catala</span>
      </span>
      <span class="mono text-small text-obs-muted">{legiarti}</span>
    </div>
    <pre class="tri-pre"><code>{constantLine || 'taux_normal égal à 20 %'}</code></pre>
  </div>

  <!-- 3. Test mécanique (blanc) -->
  <div class="tri-card tri-test">
    <div class="tri-head">
      <span class="tri-role">
        <CheckCircle2 class="size-4 text-brand" aria-hidden="true" />
        <span>Contrôle mécanique</span>
      </span>
      <ProofGauge {level} size="sm" />
    </div>
    {#if testAssertion}
      <pre class="tri-test-line"><code>{testAssertion}</code></pre>
    {:else}
      <p class="text-small text-muted">Compilation et suite d’oracles exécutées dans la chaîne épinglée.</p>
    {/if}
    <div class="tri-foot">
      {#if authorHandle}
        <AuthorChip handle={authorHandle} family={authorFamily} size="sm" roleLabel="Traduction" />
      {:else}
        <AuthorChip institution="catala" size="sm" />
      {/if}
      <span class="text-small font-semibold text-brand-strong">Rejouable</span>
    </div>
  </div>
</div>

<style>
  .triptych {
    position: relative;
    display: grid;
    gap: 0.85rem;
    min-width: 0;
  }
  .triptych::before {
    content: '';
    position: absolute;
    left: 1.35rem;
    top: 1.5rem;
    bottom: 1.5rem;
    width: 2px;
    background: var(--line-strong);
    z-index: 0;
  }

  .tri-card {
    position: relative;
    z-index: 1;
    border-radius: var(--radius-lg);
    padding: 1rem 1.15rem;
    border: 1px solid var(--line);
    box-shadow: var(--shadow);
    min-width: 0;
    animation: tri-enter 560ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }

  .tri-law {
    background: var(--surface);
    animation-delay: 0ms;
  }
  .tri-code {
    background: var(--obs-bg);
    border-color: var(--obs-line-strong);
    color: var(--obs-ink);
    margin-left: 1.25rem;
    animation-delay: 320ms;
  }
  .tri-test {
    background: var(--surface);
    margin-left: 2.5rem;
    animation-delay: 640ms;
  }

  .tri-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.55rem;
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
    gap: 0.25rem;
    font-size: 0.875rem;
    font-weight: 600;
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
    animation: mark-sweep 650ms cubic-bezier(0.16, 1, 0.3, 1) 250ms both;
  }

  .tri-pre {
    margin: 0;
    overflow-x: auto;
    font-size: 0.875rem;
    line-height: 1.5;
    color: var(--obs-amber);
  }
  .tri-test-line {
    margin: 0;
    padding: 0.5rem 0.7rem;
    border-radius: var(--radius-sm);
    background: var(--brand-soft);
    color: var(--brand-strong);
    overflow-x: auto;
    font-size: 0.875rem;
    font-weight: 600;
  }
  .tri-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-top: 0.75rem;
    padding-top: 0.65rem;
    border-top: 1px solid var(--line);
  }

  @keyframes tri-enter {
    from {
      opacity: 0.88;
      transform: translateY(8px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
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

  @media (max-width: 40rem) {
    .tri-code {
      margin-left: 0.55rem;
    }
    .tri-test {
      margin-left: 1.1rem;
    }
  }
</style>
