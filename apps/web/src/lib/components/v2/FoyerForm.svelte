<script lang="ts">
import { DOMICILES, SITUATIONS } from '@bugdeloi/sociofiscal'
import {
  ENFANTS_MAX,
  erreurSoutien,
  LIBELLES_DOMICILE,
  LIBELLES_SITUATION,
  LOYER_MAX,
  type Reponses,
} from '#lib/foyer.ts'

let { reponses = $bindable() }: { reponses: Reponses } = $props()

const uid = $props.id()
const couple = $derived(reponses.situation === 'ImpositionCommune')
const metropole = $derived(reponses.domicile === 'Métropole')
const alternance = $derived(reponses.situation !== 'Veuf' && reponses.alternes > 0)
const designes = $derived((reponses.soutienUnParent ?? 0) + (reponses.soutienDeuxParents ?? 0))
const erreur = $derived(erreurSoutien(reponses))
/** Ce qui reste à désigner une fois l'autre catégorie comptée. */
const reste = (autre: number | null) => Math.max(0, reponses.enfants - (autre ?? 0))
</script>

{#snippet compteur(id: 'enfants' | 'alternes' | 'majores' | 'invalides' | 'soutienUnParent' | 'soutienDeuxParents', libelle: string, max: number, ferme = false)}
  <div>
    <label class="field-label" for={`${uid}-${id}`}>{libelle}</label>
    <input
      class="field"
      id={`${uid}-${id}`}
      type="number"
      inputmode="numeric"
      min="0"
      {max}
      step="1"
      disabled={ferme}
      bind:value={reponses[id]}
    />
  </div>
{/snippet}

<div class="formulaire">
  <fieldset>
    <legend>Famille</legend>
    <div>
      <label class="field-label" for={`${uid}-situation`}>Situation</label>
      <select class="field" id={`${uid}-situation`} bind:value={reponses.situation}>
        {#each SITUATIONS as s (s)}<option value={s}>{LIBELLES_SITUATION[s]}</option>{/each}
      </select>
    </div>
    {#if !couple}
      <label class="check">
        <input type="checkbox" bind:checked={reponses.vitSeul} />
        Vit seul, sans autre adulte au foyer
      </label>
    {/if}
    <div class="paire">
      {@render compteur('enfants', 'Enfants à charge', ENFANTS_MAX)}
      {@render compteur('alternes', 'En garde alternée', ENFANTS_MAX, reponses.situation === 'Veuf')}
    </div>
    {#if !alternance && reponses.enfants > 0}
      {@render compteur('majores', 'Dont enfants ouvrant la majoration pour âge', reponses.enfants)}
    {/if}
    {#if !couple && reponses.vitSeul && metropole && (reponses.enfants > 0 || designes > 0 || erreur)}
      <details open={designes > 0 || erreur !== null}>
        <summary>Soutien familial (orphelin, pension non versée)</summary>
        {@render compteur('soutienUnParent', 'Enfants privés du soutien d’un parent (à apprécier)', reste(reponses.soutienDeuxParents))}
        {@render compteur('soutienDeuxParents', 'Enfants privés du soutien des deux parents (à apprécier)', reste(reponses.soutienUnParent))}
        {#if erreur}
          <p class="note" role="alert">
            {erreur === 'somme'
              ? 'Ces deux nombres dépassent ensemble les enfants à charge.'
              : 'Saisissez des nombres entiers de 0 à 20.'}
            Corrigez la saisie : le soutien familial n’est pas compté.
          </p>
        {/if}
      </details>
    {/if}
    <details>
      <summary>Invalidité, ancien combattant</summary>
      {@render compteur('invalides', 'Adultes invalides (CGI, art. 195)', couple ? 2 : 1)}
      <label class="check">
        <input type="checkbox" bind:checked={reponses.combattant} />
        Un ancien combattant de plus de 74 ans
      </label>
    </details>
  </fieldset>

  <fieldset>
    <legend>Domicile fiscal</legend>
    <label class="sr-only" for={`${uid}-domicile`}>Domicile fiscal</label>
    <select class="field" id={`${uid}-domicile`} bind:value={reponses.domicile}>
      {#each DOMICILES as d (d)}<option value={d}>{LIBELLES_DOMICILE[d]}</option>{/each}
    </select>
    {#if !metropole}
      <p class="note">
        Outre-mer, seul l’impôt sur le revenu est calculé. Les règles propres aux aides ne sont pas encore modélisées :
        logement et activité sont donc désactivés.
      </p>
    {/if}
  </fieldset>

  <fieldset disabled={!metropole}>
    <legend>Logement</legend>
    <label class="check">
      <input type="checkbox" bind:checked={reponses.locataire} />
      Locataire, calculer l’aide au logement
    </label>
    {#if reponses.locataire}
      <div class="paire">
        <div>
          <label class="field-label" for={`${uid}-loyer`}>Loyer, € par mois</label>
          <input
            class="field"
            id={`${uid}-loyer`}
            type="number"
            inputmode="decimal"
            min="0"
            max={LOYER_MAX}
            step="any"
            bind:value={reponses.loyer}
          />
        </div>
        <div>
          <label class="field-label" for={`${uid}-zone`}>Zone</label>
          <select class="field" id={`${uid}-zone`} bind:value={reponses.zone}>
            <option value={1}>1 · Île-de-France</option>
            <option value={2}>2 · Grandes agglomérations, Corse</option>
            <option value={3}>3 · Autres communes</option>
          </select>
        </div>
      </div>
    {/if}
  </fieldset>

  <fieldset disabled={!metropole}>
    <legend>Activité</legend>
    <label class="check">
      <input type="checkbox" bind:checked={reponses.travaille} />
      Le revenu vient d’une activité, calculer RSA et prime d’activité
    </label>
    {#if reponses.travaille}
      {#if couple}
        <label class="check">
          <input type="checkbox" bind:checked={reponses.deuxRevenus} />
          Deux revenus, partagés à parts égales
        </label>
      {:else}
        <label class="check">
          <input type="checkbox" bind:checked={reponses.isoleMajore} />
          Parent isolé avec majoration temporaire (à apprécier)
        </label>
      {/if}
      {#if alternance}
        <label class="check">
          <input type="checkbox" bind:checked={reponses.compterAlternes} />
          Compter ici les enfants en alternance (à apprécier)
        </label>
      {/if}
    {/if}
  </fieldset>
</div>

<style>
  .formulaire {
    display: grid;
    gap: 1.5rem;
  }
  fieldset {
    display: grid;
    gap: 0.75rem;
    min-width: 0;
    border-top: 1px solid var(--line);
    padding-top: 0.85rem;
  }
  legend {
    float: left;
    font-weight: 700;
  }
  legend + :global(*) {
    clear: both;
  }
  fieldset:disabled {
    color: var(--ink-subtle);
  }
  .paire {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
    align-items: end;
  }
  .field-label {
    margin-bottom: 0.3rem;
  }
  .note {
    font-size: var(--fs-small);
    line-height: 1.5;
  }
  details {
    display: grid;
    font-size: var(--fs-small);
  }
  summary {
    cursor: pointer;
    font-weight: 600;
    padding-block: 0.25rem;
  }
  details > :global(* + *) {
    margin-top: 0.6rem;
  }
</style>
