<script lang="ts">
import { Braces, ExternalLink } from '@lucide/svelte'

/**
 * Présentation de Catala, placée sur l'accueil juste avant sa première mention (le fil de la loi).
 * Faits tirés du site officiel catala-lang.org (2026) : conçu par des chercheuses et chercheurs en
 * informatique et en droit autour d'Inria ; choisi en 2026 par la CNAF pour toutes les prestations
 * sociales ; démonstrateurs pour la DGFiP (impôt sur le revenu) et l'ASP (subventions de la PAC).
 * Aucun logo d'administration : le site ne doit rien imiter d'un site de l'État (AGENTS.md §9.5).
 */
const PARTNERS = [
  { name: 'Inria', role: 'invente le langage' },
  { name: 'CNAF', role: 'l’a choisi pour toutes les prestations sociales (2026)' },
  { name: 'DGFiP', role: 'l’a expérimenté pour l’impôt sur le revenu' },
  { name: 'ASP', role: 'l’a expérimenté pour les aides de la PAC' },
] as const
</script>

<aside class="catala" aria-labelledby="catala-title">
  <span class="catala-icon" aria-hidden="true"><Braces class="size-5" /></span>
  <div class="catala-body">
    <p id="catala-title" class="catala-title">Catala, la loi écrite en code</p>
    <p class="catala-text">
      Un langage de programmation inventé par des chercheuses et chercheurs d’<strong>Inria</strong>, avec des
      juristes, spécialement conçu pour traduire fidèlement les textes de loi : chaque règle s’écrit sous
      l’alinéa qui la fixe.
    </p>
    <ul class="catala-partners" aria-label="Qui conçoit et utilise Catala">
      {#each PARTNERS as p (p.name)}
        <li><strong>{p.name}</strong> · {p.role}</li>
      {/each}
    </ul>
    <a class="catala-link" href="https://catala-lang.org/" rel="external noopener" target="_blank">
      <span>Découvrir le projet Catala</span>
      <ExternalLink class="size-3.5" aria-hidden="true" />
      <span class="sr-only">(nouvel onglet)</span>
    </a>
  </div>
</aside>

<style>
  .catala {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.85rem;
    align-items: start;
    padding: 0.9rem 1rem;
    border-radius: var(--radius-lg);
    border: 1px solid var(--line);
    background: var(--surface);
    box-shadow: var(--shadow-xs);
  }
  .catala-icon {
    display: grid;
    place-items: center;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: var(--radius);
    background: var(--obs-bg);
    color: var(--obs-amber);
  }
  .catala-body {
    display: grid;
    gap: 0.45rem;
    min-width: 0;
  }
  .catala-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1rem;
    font-weight: 750;
    color: var(--ink);
  }
  .catala-text {
    margin: 0;
    font-size: 0.9375rem;
    line-height: 1.5;
    color: var(--ink-muted);
  }
  .catala-text strong {
    color: var(--ink);
    font-weight: 700;
  }
  .catala-partners {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .catala-partners li {
    padding: 0.12rem 0.55rem;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    font-size: 0.8125rem;
    color: var(--ink-muted);
  }
  .catala-partners strong {
    color: var(--ink);
  }
  .catala-link {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    width: fit-content;
    font-size: 0.875rem;
    font-weight: 700;
    color: var(--brand-strong);
  }
</style>
