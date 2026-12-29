<script lang="ts">
import { comparerTransition } from '@bugdeloi/sociofiscal'
import type { FoyerTemoin } from '@bugdeloi/sociofiscal/enquetes'
import { euros, eurosSignes, eurosTableSignes, lienSimulateur, pourcent } from '#lib/foyer.ts'
import BudgetTable from './BudgetTable.svelte'

let { temoin }: { temoin: FoyerTemoin } = $props()

let decalage = $state(0)
const base = $derived(temoin.situation.revenuNetImposableEuros)
const revenu = $derived(Math.max(0, base + decalage))
const situation = $derived({ ...temoin.situation, revenuNetImposableEuros: revenu })
const t = $derived(comparerTransition(situation, temoin.deltaEuros))
const libelles = { activation: 's’applique', extinction: 'cesse', montant: 'change' } as const
</script>

<div class="rejeu">
  <div>
    <h2 id="rejeu">Rejouer ce cas</h2>
    <p class="foyer">{temoin.libelle}</p>
  </div>
  <div class="pas">
    <button
      type="button"
      class="filter-btn mono"
      aria-label="Diminuer le revenu annuel"
      onclick={() => (decalage -= 1)}
      disabled={revenu <= 0}>−</button
    >
    <p class="mono depart"><span class="sr-only">Revenu de départ : </span>{euros(revenu)}</p>
    <button type="button" class="filter-btn mono" aria-label="Augmenter le revenu annuel" onclick={() => (decalage += 1)}
      >+</button
    >
    {#if decalage !== 0}
      <button type="button" class="filter-btn" onclick={() => (decalage = 0)}>Revenir au cas de l’enquête</button>
    {/if}
  </div>
  <p class="bilan" aria-live="polite">
    Passage de {euros(revenu)} à {euros(revenu + temoin.deltaEuros)} :
    <strong class="mono">{eurosSignes(t.ecarts.revenuDisponible)}</strong> sur le revenu disponible. Taux marginal de
    l’impôt au départ : <span class="mono">{pourcent(t.avant.tauxMarginalPct)}</span>.
  </p>
  <BudgetTable
    legende="Décomposition avant et après la hausse de revenu"
    {situation}
    avant={{ titre: euros(revenu), revenu, montants: t.avant }}
    apres={{
      titre: euros(revenu + temoin.deltaEuros),
      revenu: revenu + temoin.deltaEuros,
      montants: t.apres,
    }}
  />
  {#if t.etapesBasculees.length > 0}
    <div>
      <h3>Règles qui basculent</h3>
      <ul>
        {#each t.etapesBasculees as b (b.id)}
          {@const e = b.apres ?? b.avant}
          {#if e}
            <li>
              <span>{e.titre} <span class="ref">{e.code} {e.article}, {libelles[b.changement]}</span></span>
              {#if b.ecartEuros !== 0}<span class="mono">{eurosTableSignes(b.ecartEuros)}</span>{/if}
            </li>
          {/if}
        {/each}
      </ul>
    </div>
  {:else}
    <p>Aucune règle ne bascule à ce revenu.</p>
  {/if}
  <a href={lienSimulateur(situation)} class="ouvrir">Ouvrir ce foyer dans le simulateur</a>
</div>

<style>
  .rejeu {
    display: grid;
    gap: 1.25rem;
    background: var(--surface-2);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    padding: clamp(1.25rem, 3vw, 1.85rem);
    align-content: start;
  }
  h2 {
    font-size: var(--fs-title);
  }
  h3 {
    font-family: var(--font-sans);
    font-size: 1rem;
    letter-spacing: 0;
    margin-bottom: 0.5rem;
  }
  .foyer {
    margin-top: 0.35rem;
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
  .pas {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.65rem;
  }
  .depart {
    font-size: clamp(1.45rem, 3.5vw, 1.95rem);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.03em;
  }
  .bilan {
    max-width: none;
    font-size: var(--fs-small);
    line-height: 1.55;
  }
  li {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    border-top: 1px solid var(--line);
    padding-block: 0.5rem;
    font-size: var(--fs-small);
  }
  li .mono {
    white-space: nowrap;
  }
  .ref {
    color: var(--ink-muted);
  }
  .ouvrir {
    font-weight: 600;
    font-size: var(--fs-small);
    justify-self: start;
  }
</style>
