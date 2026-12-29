<script lang="ts">
import {
  comparerTransition,
  HYPOTHESES,
  type SituationFoyer,
  SOURCES_PARAMETRES,
} from '@bugdeloi/sociofiscal'
import { chasserFalaises, type RapportFalaises } from '@bugdeloi/sociofiscal/chasseur'
import { untrack } from 'svelte'
import { CopyButton } from '#lib/components/ui/index.ts'
import {
  effet,
  euros,
  eurosSignes,
  eurosTable,
  lienSimulateur,
  nombre,
  POSTES,
  posteNonCalcule,
  pourcent,
  REVENU_MAX,
  regleDecisive,
  versReponses,
  versSituation,
} from '#lib/foyer.ts'
import FoyerForm from './FoyerForm.svelte'
import LawPassage from './LawPassage.svelte'
import RevenueCurve from './RevenueCurve.svelte'

let {
  depart,
  rapportInitial,
  presets,
  origine,
}: {
  depart: SituationFoyer
  rapportInitial: RapportFalaises | null
  presets: { libelle: string; situation: SituationFoyer }[]
  origine: string
} = $props()

let reponses = $state(untrack(() => versReponses(depart)))
let choixEtape = $state<string | null>(null)
let rapport = $state.raw(untrack(() => rapportInitial))
let enCalcul = $state(false)

const situation = $derived(versSituation(reponses))
const revenu = $derived(situation.revenuNetImposableEuros)
const t = $derived(comparerTransition(situation, 1))
const r = $derived(t.avant)
const selection = $derived(
  r.trace.find((e) => e.id === choixEtape) ??
    r.trace.find((e) => e.id === regleDecisive(t).etape.id) ??
    r.trace[0],
)
const lien = $derived(`${origine}${lienSimulateur(situation)}`)
const forme = (s: SituationFoyer) => JSON.stringify(s)
const presetActif = $derived(
  presets.findIndex((p) => forme(versSituation(versReponses(p.situation))) === forme(situation)),
)

// La courbe ne dépend pas du revenu saisi : elle n'est recalculée que si le reste du foyer change.
const foyer = $derived(JSON.stringify({ ...situation, revenuNetImposableEuros: 0 }))
let dernierFoyer = untrack(() => (rapportInitial ? foyer : ''))
$effect(() => {
  const demande = foyer
  if (demande === dernierFoyer) {
    // Foyer revenu à sa valeur calculée avant la fin de l'attente : la minuterie est annulée, rien n'est en cours.
    enCalcul = false
    return
  }
  enCalcul = true
  const minuterie = setTimeout(() => {
    rapport = chasserFalaises(JSON.parse(demande) as SituationFoyer)
    dernierFoyer = demande
    enCalcul = false
  }, 250)
  return () => clearTimeout(minuterie)
})

const fortes = $derived(rapport ? rapport.falaises.toSorted((a, b) => a.delta - b.delta).slice(0, 8) : [])

function aller(valeur: number) {
  reponses.revenu = valeur
  choixEtape = null
}
function ajouter(delta: number) {
  aller(Math.min(REVENU_MAX, Math.max(0, Math.round((revenu + delta) * 100) / 100)))
}
function charger(s: SituationFoyer) {
  reponses = versReponses(s)
  choixEtape = null
}
</script>

<div class="container-wide">
  <div class="filters presets" role="group" aria-label="Foyers remarquables">
    {#each presets as p, i (p.libelle)}
      <button type="button" class="filter-btn" aria-pressed={i === presetActif} onclick={() => charger(p.situation)}>
        {p.libelle}
      </button>
    {/each}
  </div>

  <div class="plan">
    <section class="saisie" aria-labelledby="t-foyer">
      <h2 id="t-foyer">Votre foyer</h2>
      <div class="revenu">
        <label class="field-label" for="revenu">Revenu net imposable, € par an</label>
        <div class="pas">
          <button
            type="button"
            class="filter-btn mono"
            aria-label="Diminuer le revenu annuel"
            onclick={() => ajouter(-1)}
            disabled={revenu <= 0}>−</button
          >
          <input
            class="field"
            id="revenu"
            type="number"
            inputmode="decimal"
            min="0"
            max={REVENU_MAX}
            step="any"
            bind:value={reponses.revenu}
          />
          <button type="button" class="filter-btn mono" aria-label="Augmenter le revenu annuel" onclick={() => ajouter(1)}
            >+</button
          >
        </div>
        <input
          type="range"
          aria-label="Revenu net imposable, curseur"
          min="0"
          max={Math.max(60_000, revenu)}
          step="1"
          value={revenu}
          oninput={(e) => aller(e.currentTarget.valueAsNumber)}
        />
      </div>
      <FoyerForm bind:reponses />
      <p class="prive">Le calcul se fait dans votre navigateur. Rien n’est envoyé tant que vous ne partagez pas le lien.</p>
      <CopyButton text={lien} label="Copier le lien de ce foyer" copiedLabel="Lien copié" size="md" />
    </section>

    <section class="verre" aria-labelledby="t-resultat">
      <h2 id="t-resultat">Revenu disponible</h2>
      <p class="total" aria-live="polite">
        {eurosTable(r.revenuDisponible)} <span>par an</span>
      </p>
      <p class="prochain" class:falaise={t.estFalaise}>
        À {euros(revenu + 1)} : variation de <strong class="mono">{eurosSignes(t.ecarts.revenuDisponible)}</strong> sur
        le revenu disponible.
        {#if t.estFalaise}
          Effet de seuil.
          <button type="button" class="filter-btn" onclick={() => ajouter(1)}>Passer à {euros(revenu + 1)}</button>
        {/if}
      </p>
      {#if r.revenuDisponiblePartiel}
        <p class="prochain">Ce total est partiel. Il ne compte aucune aide : outre-mer, elles ne sont pas modélisées.</p>
      {/if}
      {#if r.rsaAplIndetermine}
        <p class="prochain">
          Le RSA et l’aide au logement dépendent ici l’un de l’autre, sans solution cohérente. Le RSA est mis à zéro.
        </p>
      {/if}

      <dl class="mesures">
        <div><dt>Parts</dt><dd>{nombre(r.nombreDeParts)}</dd></div>
        <div><dt>Taux moyen de l’impôt</dt><dd>{pourcent(r.tauxMoyenPct)}</dd></div>
        <div><dt>Taux marginal de l’impôt</dt><dd>{pourcent(r.tauxMarginalPct)}</dd></div>
      </dl>

      <div class="boite">
        <div class="etapes">
          <p class="ligne revenu-percu"><span>Revenu perçu</span><span class="mono">{eurosTable(revenu)}</span></p>
          {#each POSTES as p (p.cle)}
            {@const absent = posteNonCalcule(p, situation)}
            {@const etapes = r.trace.filter((e) => e.domaine === p.domaine)}
            <div class="poste">
              <h3 class="ligne">
                <span>{p.libelle}</span>
                {#if absent}<span class="absent">{absent}</span>{:else}<span class="mono">{eurosTable(effet(p, r))}</span>{/if}
              </h3>
              <ul>
                {#each etapes as e (e.id)}
                  <li>
                    <button
                      type="button"
                      class="etape"
                      class:inactive={!e.actif}
                      aria-pressed={e.id === selection?.id}
                      onclick={() => {
                        choixEtape = e.id
                      }}
                    >
                      <span class="nom">
                        {e.titre}
                        <span class="ref">{e.code} {e.article}{e.actif ? '' : ' · sans effet ici'}</span>
                      </span>
                      {#if e.montantEuros !== 0}<span class="mono">{eurosTable(e.montantEuros)}</span>{/if}
                    </button>
                    {#if e.id === selection?.id}
                      <div class="source-mobile"><LawPassage passage={e} formule={e.formule} /></div>
                    {/if}
                  </li>
                {/each}
              </ul>
            </div>
          {/each}
          <p class="ligne somme"><span>Revenu disponible</span><span class="mono">{eurosTable(r.revenuDisponible)}</span></p>
        </div>

        {#if selection}
          <aside class="source" aria-label="Source de l’étape choisie">
            <h3>{selection.titre}</h3>
            {#key selection.id}<LawPassage passage={selection} formule={selection.formule} />{/key}
          </aside>
        {/if}
      </div>
    </section>
  </div>
</div>

<section class="atelier" aria-labelledby="t-courbe" aria-busy={enCalcul}>
  <div class="container-wide courbe">
    <div>
      <h2 id="t-courbe">Effets de seuil pour ce foyer</h2>
      <p>
        {#if enCalcul || !rapport}
          Balayage des revenus entre 0 et 60 000 €…
        {:else}
          {nombre(rapport.revenusCompares)} niveaux de revenu comparés.
          {#if rapport.falaises.length === 0}
            Aucun effet de seuil de plus de 10 €.
          {:else}
            {nombre(rapport.falaises.length)}
            {rapport.falaises.length > 1 ? 'effets de seuil' : 'effet de seuil'} de plus de 10 €.
          {/if}
        {/if}
      </p>
    </div>
    {#if rapport}
      <RevenueCurve
        courbe={rapport.courbe}
        falaises={rapport.falaises}
        {revenu}
        disponible={r.revenuDisponible}
        hauteur={360}
        reperes={8}
        onchoisir={aller}
      />
      <div class="listes">
        <div>
          <h3>Principaux effets de seuil</h3>
          {#if fortes.length > 0}
            <ol>
              {#each fortes as f (f.revenuApres)}
                <li>
                  <button type="button" class="saut" onclick={() => aller(f.revenuAvant)}>
                    <span class="mono">{euros(f.revenuAvant)}</span>
                    <span>{f.libelleCause}</span>
                    <strong class="mono">{eurosSignes(f.delta)}</strong>
                  </button>
                </li>
              {/each}
            </ol>
          {:else}
            <p>Aucune dans cette plage.</p>
          {/if}
        </div>
        <div>
          <h3>Zones où plus de 60 % de chaque euro est repris</h3>
          {#if rapport.picsMarginaux.length > 0}
            <ol>
              {#each rapport.picsMarginaux as p (p.debut)}
                <li>
                  <button type="button" class="saut" onclick={() => aller(p.debut)}>
                    <span class="mono">{euros(p.debut)}</span>
                    <span>jusqu’à {euros(p.fin)}</span>
                    <strong class="mono">{pourcent(p.tauxMoyenPct)} en moyenne</strong>
                  </button>
                </li>
              {/each}
            </ol>
          {:else}
            <p>Aucune dans cette plage.</p>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</section>

<section class="container-wide hypotheses">
  <details>
    <summary>Hypothèses et limites du modèle</summary>
    <ul>
      {#each HYPOTHESES as h (h)}<li>{h}</li>{/each}
    </ul>
    <h3>Sources des montants fixés hors des codes</h3>
    <ul>
      {#each SOURCES_PARAMETRES as s (s.sujet)}
        <li>{s.sujet} : <a href={s.url} rel="external noopener" target="_blank">{s.reference}</a></li>
      {/each}
    </ul>
  </details>
</section>

<style>
  h2 {
    font-size: var(--fs-title);
  }
  .presets {
    padding-bottom: 1.5rem;
  }
  .plan {
    display: grid;
    gap: 2.5rem;
    border-top: 1px solid var(--ink);
    padding-block: 1.5rem 4rem;
  }
  .saisie {
    display: grid;
    gap: 1.25rem;
    align-content: start;
  }
  .pas {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 0.5rem;
    margin-top: 0.3rem;
  }
  .pas .field {
    font-size: 1.25rem;
    font-weight: 700;
    text-align: right;
  }
  input[type='range'] {
    width: 100%;
    height: 1.75rem;
    margin-top: 0.5rem;
  }
  .prive {
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
  .verre {
    min-width: 0;
  }
  .total {
    font-family: var(--font-mono);
    font-size: clamp(2rem, 5vw, 3.5rem);
    font-weight: 700;
    letter-spacing: -0.05em;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
    margin-top: 0.4rem;
    max-width: none;
  }
  .total span {
    font-family: var(--font-sans);
    font-size: 1rem;
    font-weight: 500;
    letter-spacing: 0;
  }
  .prochain {
    margin-top: 0.6rem;
    max-width: none;
  }
  .falaise strong {
    text-decoration: underline;
    text-decoration-color: var(--vermillion);
    text-decoration-thickness: 3px;
    text-underline-offset: 0.25em;
  }
  .falaise .filter-btn {
    margin-left: 0.5rem;
  }
  .mesures {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 2.5rem;
    margin-top: 1.25rem;
    font-size: var(--fs-small);
  }
  .mesures div {
    display: flex;
    gap: 0.6rem;
    align-items: baseline;
  }
  .mesures dd {
    font-family: var(--font-mono);
    font-weight: 700;
  }
  .boite {
    display: grid;
    gap: 2rem;
    margin-top: 1.5rem;
  }
  .ligne {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
    max-width: none;
    font-family: var(--font-sans);
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: 0;
    line-height: 1.5;
    padding-block: 0.6rem;
  }
  .ligne .mono,
  .etape .mono {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .revenu-percu,
  .somme,
  .poste {
    border-top: 1px solid var(--ink);
  }
  .somme {
    border-bottom: 1px solid var(--ink);
  }
  .absent {
    font-weight: 500;
    color: var(--ink-muted);
  }
  .etape {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
    width: 100%;
    padding: 0.5rem 0.6rem;
    border-top: 1px solid var(--line);
    font-size: var(--fs-small);
    text-align: left;
    cursor: pointer;
  }
  .etape:hover {
    background: var(--surface-2);
  }
  .etape[aria-pressed='true'] {
    background: var(--mark);
    color: var(--mark-ink);
  }
  .etape.inactive .nom {
    font-weight: 400;
  }
  .nom {
    font-weight: 600;
  }
  .ref {
    display: block;
    font-weight: 400;
    font-size: 0.8125rem;
    color: var(--ink-muted);
  }
  .etape[aria-pressed='true'] .ref {
    color: var(--mark-ink);
  }
  .source {
    display: none;
  }
  .source-mobile {
    padding: 1rem 0.6rem 1.5rem;
  }
  .source h3 {
    font-size: var(--fs-title);
    margin-bottom: 1rem;
  }
  .courbe {
    display: grid;
    gap: 1.5rem;
    padding-block: clamp(2.5rem, 6vw, 4rem);
  }
  .courbe h2 {
    font-size: var(--fs-display);
    margin-bottom: 0.5rem;
  }
  .courbe h3 {
    font-family: var(--font-sans);
    font-size: 1rem;
    letter-spacing: 0;
    margin-bottom: 0.6rem;
  }
  .listes {
    display: grid;
    gap: 2rem 3rem;
  }
  .listes li {
    border-top: 1px solid var(--obs-line);
  }
  .saut {
    display: grid;
    grid-template-columns: 6.5rem minmax(0, 1fr) auto;
    gap: 1rem;
    align-items: baseline;
    width: 100%;
    padding-block: 0.6rem;
    font-size: var(--fs-small);
    text-align: left;
    cursor: pointer;
  }
  .saut:hover {
    background: var(--obs-surface-2);
  }
  .hypotheses {
    padding-block: 2.5rem 4rem;
  }
  .hypotheses summary {
    font-weight: 700;
    cursor: pointer;
    padding-block: 0.5rem;
  }
  .hypotheses ul {
    list-style: disc;
    padding-left: 1.25rem;
    margin-top: 0.75rem;
    max-width: 65ch;
  }
  .hypotheses li {
    margin-top: 0.4rem;
  }
  .hypotheses h3 {
    margin-top: 1.5rem;
    font-size: 1.125rem;
  }
  @media (max-width: 40rem) {
    .saut {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 0.15rem 1rem;
    }
    .saut span:nth-child(2) {
      grid-column: 1 / -1;
      order: 3;
      color: var(--obs-muted);
    }
  }
  @media (min-width: 60rem) {
    .plan {
      grid-template-columns: 19rem minmax(0, 1fr);
      gap: 3rem;
    }
    .listes {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (min-width: 75rem) {
    .boite {
      grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    }
    .source {
      display: block;
      position: sticky;
      top: 6rem;
      align-self: start;
      border: 1px solid var(--ink);
      padding: 1.5rem;
    }
    .source-mobile {
      display: none;
    }
  }
</style>
