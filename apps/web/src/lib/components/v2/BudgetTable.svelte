<script lang="ts">
import type { Montants, SituationFoyer } from '@bugdeloi/sociofiscal'
import { effet, eurosTable, eurosTableSignes, POSTES, posteNonCalcule } from '#lib/foyer.ts'

interface Colonne {
  titre: string
  revenu: number
  montants: Montants
}

/** Revenu, cinq postes, revenu disponible. Avec deux colonnes, la troisième donne l'écart. */
let {
  legende,
  situation,
  avant,
  apres,
}: { legende: string; situation: SituationFoyer; avant: Colonne; apres?: Colonne } = $props()

const lignes = $derived([
  { cle: 'revenu', libelle: 'Revenu perçu', absent: null, a: avant.revenu, b: apres?.revenu ?? 0 },
  ...POSTES.map((p) => ({
    cle: p.cle as string,
    libelle: p.libelle as string,
    absent: posteNonCalcule(p, situation),
    a: effet(p, avant.montants),
    b: apres ? effet(p, apres.montants) : 0,
  })),
])
const total = $derived({
  a: avant.montants.revenuDisponible,
  b: apres?.montants.revenuDisponible ?? 0,
})
const ecart = (a: number, b: number) => Math.round((b - a) * 100) / 100
</script>

{#snippet cellules(a: number, b: number)}
  <td>{eurosTable(a)}</td>
  {#if apres}
    {@const d = ecart(a, b)}
    <td class="apres">{eurosTable(b)}</td>
    <td class:perte={d < -10}>{d === 0 ? '=' : eurosTableSignes(d)}</td>
  {/if}
{/snippet}

<table>
  <caption class="sr-only">{legende}</caption>
  <thead>
    <tr>
      <th scope="col">Par an</th>
      <th scope="col">{avant.titre}</th>
      {#if apres}
        <th scope="col" class="apres">{apres.titre}</th>
        <th scope="col">Écart</th>
      {/if}
    </tr>
  </thead>
  <tbody>
    {#each lignes as l (l.cle)}
      <tr>
        <th scope="row">{l.libelle}</th>
        {#if l.absent}
          <td colspan={apres ? 3 : 1} class="absent">{l.absent}</td>
        {:else}
          {@render cellules(l.a, l.b)}
        {/if}
      </tr>
    {/each}
  </tbody>
  <tfoot>
    <tr>
      <th scope="row">Revenu disponible</th>
      {@render cellules(total.a, total.b)}
    </tr>
  </tfoot>
</table>

<style>
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--fs-small);
  }
  th,
  td {
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--filet);
    vertical-align: baseline;
  }
  th {
    text-align: left;
    font-weight: 500;
  }
  thead th {
    color: var(--texte-second);
    font-weight: 600;
  }
  thead th:not(:first-child),
  td {
    text-align: right;
    padding-left: 0.75rem;
  }
  td {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  td.absent {
    font-family: var(--font-sans);
    color: var(--texte-second);
  }
  tfoot th,
  tfoot td {
    font-weight: 700;
    border-bottom: 0;
    border-top: 1px solid currentColor;
    padding-top: 0.7rem;
  }
  /* Une perte se lit au signe et au soulignement vermillon ; le chiffre garde la couleur du texte. */
  .perte {
    font-weight: 700;
    text-decoration: underline;
    text-decoration-color: var(--vermillion);
    text-decoration-thickness: 3px;
    text-underline-offset: 0.3em;
  }
  @media (max-width: 30rem) {
    table {
      font-size: 0.8125rem;
    }
    thead .apres,
    td.apres {
      display: none;
    }
  }
</style>
