<script lang="ts">
import { comparerTransition } from '@bugdeloi/sociofiscal'
import { untrack } from 'svelte'
import { euros, eurosSignes, lienSimulateur, pourcent, regleDecisive } from '#lib/foyer.ts'
import type { CasInstrument } from '#lib/server/instrument.ts'
import BudgetTable from './BudgetTable.svelte'
import LawPassage from './LawPassage.svelte'
import RevenueCurve from './RevenueCurve.svelte'

let { cas }: { cas: CasInstrument[] } = $props()

let choix = $state(0)
let revenu = $state(untrack(() => cas[0]?.situation.revenuNetImposableEuros ?? 0))
let franchi = $state(false)
let depuisBoutonCas = $state(false)

const actuel = $derived(cas[choix] as CasInstrument)
const situation = $derived({ ...actuel.situation, revenuNetImposableEuros: revenu })
const t = $derived(comparerTransition(situation, 1))
const montre = $derived(franchi ? t.apres : t.avant)
const affiche = $derived(revenu + (franchi ? 1 : 0))
const regle = $derived(regleDecisive(t))
const ecart = $derived(t.ecarts.revenuDisponible)

function choisir(i: number) {
  choix = i
  revenu = cas[i]?.situation.revenuNetImposableEuros ?? 0
  franchi = false
  depuisBoutonCas = true
}
</script>

<div class="instrument">
  <div class="atelier commande">
    <div class="filters" role="group" aria-label="Cas remarquables">
      {#each cas as c, i (c.slug)}
        <button type="button" class="filter-btn" aria-pressed={i === choix} onclick={() => choisir(i)}>
          {c.bouton}
        </button>
      {/each}
    </div>
    <p class="foyer">{actuel.foyer}</p>

    <div class="revenu">
      <label for="hero-revenu">Revenu du foyer, par an</label>
      <output for="hero-revenu" class="mono">{euros(affiche)}</output>
      {#if depuisBoutonCas}
        <button type="button" class="plus" onclick={() => (franchi = !franchi)}>
          {franchi ? `Revenir à ${euros(revenu)}` : `Passer à ${euros(revenu + 1)}`}
        </button>
      {/if}
    </div>
    <input
      id="hero-revenu"
      type="range"
      min={actuel.min}
      max={actuel.max - 1}
      step="1"
      bind:value={revenu}
      oninput={() => {
        depuisBoutonCas = false
        franchi = false
      }}
      aria-valuetext={euros(affiche)}
    />

    <RevenueCurve
      courbe={actuel.courbe}
      falaises={actuel.falaises}
      revenu={affiche}
      disponible={montre.revenuDisponible}
      hauteur={190}
    />

    <BudgetTable
      legende="Revenu disponible du foyer : comparaison entre deux niveaux de revenu"
      {situation}
      avant={{ titre: euros(revenu), revenu, montants: t.avant }}
      apres={franchi ? { titre: euros(revenu + 1), revenu: revenu + 1, montants: t.apres } : undefined}
    />
  </div>

  <div class="loi">
    <p class="etat" aria-live="polite">
      {#if franchi}
        <strong>De {euros(revenu)} à {euros(revenu + 1)}, le revenu disponible varie de <span class="mono">{eurosSignes(ecart)}</span>.</strong>
        {regle.etat}.
      {:else if regle.bascule && depuisBoutonCas}
        <strong>Un seuil fait basculer cette règle.</strong> Comparez avec {euros(revenu + 1)} pour observer son effet.
      {:else if regle.bascule}
        <strong>Un seuil fait basculer cette règle à {euros(revenu + 1)}</strong>
        (<span class="mono">{eurosSignes(ecart)}</span> sur le revenu disponible).
      {:else}
        <strong>{regle.etat}.</strong>
        Taux marginal de l’impôt : <span class="mono">{pourcent(montre.tauxMarginalPct)}</span>.
      {/if}
    </p>
    <h2 class="titre-regle">{regle.etape.titre}</h2>
    {#key `${regle.etape.id}-${franchi}`}
      <LawPassage
        passage={regle.etape}
        actif={franchi}
        formule={(franchi ? t.apres : t.avant).trace.find((e) => e.id === regle.etape.id)?.formule ??
          regle.etape.formule}
      />
    {/key}
    <p class="suite">
      <a href={`/enquetes/${actuel.slug}`}>Lire l’enquête et ses limites</a>
      <a href={lienSimulateur(situation)}>Ouvrir ce foyer dans le simulateur</a>
    </p>
  </div>
</div>

<style>
  .instrument {
    display: grid;
    border: 1px solid var(--ink);
  }
  .commande,
  .loi {
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
    padding: clamp(1rem, 2.5vw, 1.75rem);
    min-width: 0;
  }
  .loi {
    gap: 1.25rem;
    background: var(--bg);
  }
  .foyer {
    font-size: var(--fs-small);
    color: var(--obs-muted);
    max-width: none;
  }
  .revenu {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem 1rem;
  }
  .revenu label {
    flex-basis: 100%;
    font-size: var(--fs-small);
    font-weight: 600;
  }
  output {
    font-size: clamp(1.9rem, 4vw, 2.75rem);
    font-weight: 700;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.03em;
  }
  .plus {
    min-height: 3rem;
    padding: 0.6rem 1.1rem;
    border-radius: var(--radius);
    background: var(--mark);
    color: var(--mark-ink);
    font-family: var(--font-mono);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .plus:hover {
    background: var(--obs-ink);
  }
  input[type='range'] {
    width: 100%;
    height: 1.75rem;
    accent-color: var(--mark);
    cursor: pointer;
  }
  .etat {
    max-width: none;
    font-size: var(--fs-small);
    line-height: 1.55;
    min-height: 3.1em;
  }
  .titre-regle {
    font-size: var(--fs-display);
  }
  .suite {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.5rem;
    max-width: none;
    margin-top: auto;
    padding-top: 1rem;
    border-top: 1px solid var(--filet);
    font-size: var(--fs-small);
    font-weight: 600;
  }
  @media (min-width: 60rem) {
    .instrument {
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    }
  }
</style>
