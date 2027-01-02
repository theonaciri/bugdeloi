<script lang="ts">
import { DATE_DE_CALCUL, SITUATIONS, type SituationFoyer } from '@bugdeloi/sociofiscal'
import type { CategorieReforme } from '@bugdeloi/sociofiscal/reforms'
import { untrack } from 'svelte'
import BudgetTable from '#lib/components/v2/BudgetTable.svelte'
import { formatLegiDate } from '#lib/format.ts'
import {
  ENFANTS_MAX,
  euros,
  eurosSignes,
  eurosTable,
  eurosTableSignes,
  LIBELLES_SITUATION,
  LOYER_MAX,
  REVENU_MAX,
  versReponses,
  versSituation,
} from '#lib/foyer.ts'
import { CATEGORIES_REFORME, resumerReforme } from '#lib/reformes.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

const dateReference = formatLegiDate(DATE_DE_CALCUL)

let filtre = $state<CategorieReforme | 'tout'>('tout')
let id = $state(untrack(() => data.id))
let reponses = $state(untrack(() => versReponses(data.depart)))
let resume = $state.raw(untrack(() => data.resume))
let enCalcul = $state(false)

const visibles = $derived(data.reformes.filter((r) => filtre === 'tout' || r.categorie === filtre))
const reforme = $derived(data.reformes.find((r) => r.id === id) ?? data.reformes[0])
const situation = $derived(versSituation(reponses))
const filtres = [{ id: 'tout' as const, libelle: 'Tout' }, ...CATEGORIES_REFORME]

const demande = $derived(JSON.stringify([situation, id]))
let derniere = untrack(() => demande)
$effect(() => {
  const voulue = demande
  if (voulue === derniere) return
  enCalcul = true
  const minuterie = setTimeout(() => {
    const [s, i] = JSON.parse(voulue) as [SituationFoyer, string]
    resume = resumerReforme(s, i)
    derniere = voulue
    enCalcul = false
  }, 200)
  return () => clearTimeout(minuterie)
})

function filtrer(categorie: CategorieReforme | 'tout') {
  filtre = categorie
  const premiere = data.reformes.find((r) => categorie === 'tout' || r.categorie === categorie)
  if (premiere && categorie !== 'tout' && reforme?.categorie !== categorie) id = premiere.id
}

const dossiers = [
  {
    href: '/experiences/parlement',
    titre: 'Amendements chiffrés',
    texte:
      'Des amendements réels, issus des données parlementaires de Tricoteuses, avec leur effet en euros.',
  },
  {
    href: '/impact',
    titre: 'Graphe d’impact d’un amendement',
    texte:
      'Choisissez un article : la page recense les textes en vigueur qui le citent et les renvois à relire.',
  },
  {
    href: '/experiences/lisnard-2027',
    titre: 'Propositions de David Lisnard pour 2027',
    texte:
      'Premier dossier civique de la série. La même méthode est ouverte à tout autre programme, avec les mêmes critères.',
  },
]
</script>

<svelte:head>
  <title>Comparateur de réformes · BugDeLoi</title>
  <meta
    name="description"
    content="Comparez, en euros, le droit de référence et un scénario de réforme sur les mêmes foyers, avec les articles modifiés et les hypothèses."
  />
</svelte:head>

<div class="container-wide page">
  <header>
    <h1>Comparateur de réformes</h1>
    <p>
      Choisissez une proposition de réforme pour voir ce qu’elle change, en euros par an, pour cinq foyers types — puis
      testez-la sur votre propre situation en bas de page.
    </p>
    <p class="note">Droit de référence au <time datetime={DATE_DE_CALCUL}>{dateReference}</time>. Les scénarios,
      y compris ceux pour 2027, sont appliqués à cette référence : il ne s’agit pas d’une prévision du droit en 2027.</p>
  </header>

  <div class="filters" role="group" aria-label="Filtrer les réformes">
    {#each filtres as f (f.id)}
      <button type="button" class="filter-btn" aria-pressed={filtre === f.id} onclick={() => filtrer(f.id)}>
        {f.libelle}
      </button>
    {/each}
  </div>

  <div class="plan">
    <ul class="choix" aria-label="Réformes">
      {#each visibles as r (r.id)}
        <li>
          <button
            type="button"
            aria-pressed={r.id === id}
            onclick={() => {
              id = r.id
            }}>{r.titre}</button
          >
        </li>
      {/each}
    </ul>

    {#if reforme}
      <section class="fiche" aria-labelledby="reforme" aria-busy={enCalcul}>
        <h2 id="reforme">{reforme.titre}</h2>
        <p>{reforme.description}</p>
        <div class="details">
          <div>
            <h3>Articles modifiés</h3>
            <ul>
              {#each reforme.articlesModifies as a (a.legiarti + a.article)}
                <li>
                  <a
                    href={`https://www.legifrance.gouv.fr/codes/article_lc/${a.legiarti}`}
                    rel="external noopener"
                    target="_blank">{a.code}, {a.article}</a
                  >
                  <span class="mono version">{a.legiarti}</span>
                </li>
              {/each}
            </ul>
          </div>
          <div>
            <h3>Hypothèses</h3>
            <ul class="puces">
              {#each reforme.hypotheses as h (h)}<li>{h}</li>{/each}
            </ul>
          </div>
        </div>

        <h3 class="sous-titre" id="types">Effet sur cinq foyers types</h3>
        <div class="defile" role="region" aria-labelledby="types">
          <table>
            <thead>
              <tr>
                <th scope="col">Foyer, revenu annuel</th>
                <th scope="col">Référence</th>
                <th scope="col">Après réforme</th>
                <th scope="col">Écart net</th>
              </tr>
            </thead>
            <tbody>
              {#each resume.foyersTypes as f (f.id)}
                <tr>
                  <th scope="row">{f.libelle}</th>
                  <td data-titre="Référence">{eurosTable(f.avant)}</td>
                  <td data-titre="Après">{eurosTable(f.apres)}</td>
                  <td data-titre="Écart" class:gain={f.ecart > 0} class:perte={f.ecart < 0}>
                    {f.ecart === 0 ? 'inchangé' : eurosTableSignes(f.ecart)}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <p class="note">Référence au <time datetime={DATE_DE_CALCUL}>{dateReference}</time>. Revenu disponible par an,
          après impôt et aides. Un écart positif est un gain pour le foyer.</p>
      </section>
    {/if}
  </div>
</div>

<section class="bande-essai" aria-labelledby="essai" aria-busy={enCalcul}>
  <div class="container-wide essai">
    <div class="saisie">
      <h2 id="essai">Tester sur votre foyer</h2>
      <div>
        <label class="field-label" for="r-revenu">Revenu net imposable, € par an</label>
        <input
          class="field"
          id="r-revenu"
          type="number"
          inputmode="decimal"
          min="0"
          max={REVENU_MAX}
          step="any"
          bind:value={reponses.revenu}
        />
      </div>
      <div>
        <label class="field-label" for="r-situation">Situation</label>
        <select class="field" id="r-situation" bind:value={reponses.situation}>
          {#each SITUATIONS as s (s)}<option value={s}>{LIBELLES_SITUATION[s]}</option>{/each}
        </select>
      </div>
      <div class="paire">
        <div>
          <label class="field-label" for="r-enfants">Enfants à charge</label>
          <input
            class="field"
            id="r-enfants"
            type="number"
            inputmode="numeric"
            min="0"
            max={ENFANTS_MAX}
            step="1"
            bind:value={reponses.enfants}
          />
        </div>
        <div>
          <label class="field-label" for="r-loyer">Loyer, € par mois</label>
          <input
            class="field"
            id="r-loyer"
            type="number"
            inputmode="decimal"
            min="0"
            max={LOYER_MAX}
            step="any"
            bind:value={reponses.loyer}
          />
        </div>
      </div>
      <p class="contexte">
        Locataire en zone 2, en métropole, dont le revenu vient d’une activité. Le
        <a href="/simuler">simulateur</a> accepte d’autres foyers.
      </p>
    </div>

    <div class="effet">
      <p class="bilan" aria-live="polite">
        {#if enCalcul}
          Calcul en cours…
        {:else}
          <strong class="mono">{resume.ecart === 0 ? 'Inchangé' : eurosSignes(resume.ecart)}</strong>
          {resume.ecart === 0 ? 'pour ce foyer, à ce revenu.' : 'par an pour ce foyer.'}
        {/if}
      </p>
      <p class="note">Comparaison au droit de référence du <time datetime={DATE_DE_CALCUL}>{dateReference}</time>,
        calcul indicatif.</p>
      <BudgetTable
        legende="Budget du foyer avant et après la réforme"
        {situation}
        avant={{ titre: 'Référence', revenu: situation.revenuNetImposableEuros, montants: resume.avant }}
        apres={{ titre: 'Après réforme', revenu: situation.revenuNetImposableEuros, montants: resume.apres }}
      />
      <details class="details-falaises">
        <summary>Effets de seuil entre {euros(resume.falaises.min)} et {euros(resume.falaises.max)}</summary>
        <table>
          <thead>
            <tr>
              <th scope="col"><span class="sr-only">Mesure</span></th>
              <th scope="col">Référence</th>
              <th scope="col">Après</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Effets de seuil de plus de 10 €</th>
              <td>{resume.falaises.avant.nombre}</td>
              <td>{resume.falaises.apres.nombre}</td>
            </tr>
            <tr>
              <th scope="row">La plus forte baisse</th>
              {#each [resume.falaises.avant.plusForte, resume.falaises.apres.plusForte] as f, i (i)}
                <td>{f ? eurosSignes(f.delta) : 'aucune'}</td>
              {/each}
            </tr>
            <tr>
              <th scope="row">À quel revenu</th>
              {#each [resume.falaises.avant.plusForte, resume.falaises.apres.plusForte] as f, i (i)}
                <td>{f ? euros(f.revenuAvant) : 'sans objet'}</td>
              {/each}
            </tr>
          </tbody>
        </table>
      </details>
    </div>
  </div>
</section>

<section class="container-wide dossiers" aria-labelledby="dossiers">
  <h2 id="dossiers">Dossiers parlementaires et civiques</h2>
  <ul>
    {#each dossiers as d (d.href)}
      <li>
        <h3><a href={d.href}>{d.titre}</a></h3>
        <p>{d.texte}</p>
      </li>
    {/each}
  </ul>
</section>

<style>
  .page {
    padding-block: clamp(2rem, 5vw, 3.5rem) 4rem;
  }
  header {
    display: grid;
    gap: 0.75rem;
    margin-bottom: 2rem;
  }
  h1 {
    font-size: clamp(2.25rem, 5.4vw, 4.25rem);
  }
  h2 {
    font-size: var(--fs-display);
  }
  h3 {
    font-size: 1.125rem;
  }
  .plan {
    display: grid;
    gap: 2rem 3rem;
    margin-top: 1.5rem;
    border-top: 1px solid var(--line);
    padding-top: 1.5rem;
  }
  .choix {
    align-self: start;
    border-bottom: 1px solid var(--line);
  }
  .choix button {
    width: 100%;
    border-top: 1px solid var(--line);
    padding: 0.85rem 0.9rem;
    border-radius: var(--radius-sm);
    text-align: left;
    font-weight: 600;
    line-height: 1.35;
    cursor: pointer;
  }
  .choix button:hover {
    background: var(--surface-2);
  }
  .choix button[aria-pressed='true'] {
    background: var(--brand);
    color: var(--brand-ink);
  }
  .fiche {
    min-width: 0;
  }
  .fiche > p {
    margin-top: 0.75rem;
  }
  .details {
    display: grid;
    gap: 1.5rem 2.5rem;
    margin-top: 1.5rem;
    font-size: var(--fs-small);
  }
  .details ul {
    margin-top: 0.5rem;
  }
  .puces {
    list-style: disc;
    padding-left: 1.1rem;
  }
  .puces li + li {
    margin-top: 0.4rem;
  }
  .version {
    display: block;
    font-size: 0.8125rem;
    color: var(--ink-muted);
  }
  .sous-titre {
    margin-top: 2.25rem;
  }
  .defile {
    position: relative;
    overflow-x: clip;
    margin-top: 0.75rem;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--fs-small);
  }
  th,
  td {
    border-bottom: 1px solid var(--filet);
    padding: 0.65rem 0;
    text-align: left;
    vertical-align: baseline;
  }
  th {
    font-weight: 500;
  }
  thead th {
    font-weight: 600;
    color: var(--texte-second);
  }
  td,
  thead th:not(:first-child) {
    text-align: right;
    padding-left: 1rem;
  }
  td {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .gain,
  .perte {
    font-weight: 700;
    text-decoration: underline;
    text-decoration-thickness: 3px;
    text-underline-offset: 0.3em;
  }
  .gain {
    text-decoration-color: var(--brand);
  }
  .perte {
    text-decoration-color: var(--vermillion);
  }
  .note {
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
  .bande-essai {
    background: var(--surface-2);
    border-block: 1px solid var(--line);
  }
  .essai {
    display: grid;
    gap: 2.5rem 4rem;
    padding-block: clamp(2.5rem, 6vw, 4.5rem);
  }
  .saisie {
    display: grid;
    gap: 1.1rem;
    align-content: start;
  }
  .field-label {
    margin-bottom: 0.3rem;
  }
  .paire {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
    align-items: end;
  }
  .contexte {
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
  .effet {
    display: grid;
    gap: 1.25rem;
    min-width: 0;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    padding: clamp(1.25rem, 3vw, 1.85rem);
  }
  .bilan strong {
    display: block;
    font-size: clamp(1.85rem, 4.5vw, 2.85rem);
    line-height: 1.1;
    letter-spacing: -0.04em;
  }
  .details-falaises {
    border-top: 1px solid var(--line);
    padding-top: 0.85rem;
  }
  .details-falaises summary {
    cursor: pointer;
    font-size: var(--fs-small);
    font-weight: 600;
    color: var(--brand-strong);
  }
  .details-falaises table {
    margin-top: 0.75rem;
  }
  .dossiers {
    padding-block: clamp(3rem, 6vw, 4.5rem);
  }
  .dossiers ul {
    display: grid;
    gap: 1.5rem;
    margin-top: 1.75rem;
  }
  .dossiers li {
    display: grid;
    gap: 0.6rem;
    align-content: start;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    padding: 1.35rem 1.45rem;
  }
  .dossiers h3 {
    font-size: var(--fs-title);
  }
  @media (max-width: 40rem) {
    .defile thead {
      position: absolute;
      clip-path: inset(50%);
      width: 1px;
      height: 1px;
      overflow: hidden;
    }
    .defile tr {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      border-bottom: 1px solid var(--line);
      padding-block: 0.75rem;
    }
    .defile th,
    .defile td {
      border: 0;
      padding: 0.15rem 0;
      font-size: 0.8125rem;
    }
    .defile td {
      text-align: left;
      letter-spacing: -0.03em;
    }
    .defile td::before {
      content: attr(data-titre);
      display: inline-block;
      width: 100%;
      font-family: var(--font-sans);
      letter-spacing: 0;
      color: var(--ink-muted);
    }
    .defile tbody th {
      grid-column: 1 / -1;
      font-weight: 600;
    }
  }
  @media (min-width: 60rem) {
    .plan {
      grid-template-columns: 19rem minmax(0, 1fr);
    }
    .details {
      grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.4fr);
    }
    .essai {
      grid-template-columns: 19rem minmax(0, 1fr);
    }
    .dossiers ul {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
</style>
