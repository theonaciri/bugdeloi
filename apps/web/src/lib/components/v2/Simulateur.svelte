<script lang="ts">
import {
  comparerTransition,
  HYPOTHESES,
  type SituationFoyer,
  SOURCES_PARAMETRES,
} from '@bugdeloi/sociofiscal'
import { chasserFalaises, type RapportFalaises } from '@bugdeloi/sociofiscal/chasseur'
import { ChevronDown } from '@lucide/svelte'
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
let posteOuvert = $state<string | null>('impot')
let rapport = $state.raw(untrack(() => rapportInitial))
let enCalcul = $state(false)

const situation = $derived(versSituation(reponses))
const revenu = $derived(situation.revenuNetImposableEuros)
const t = $derived(comparerTransition(situation, 1))
const r = $derived(t.avant)
const mensuel = $derived(Math.round(r.revenuDisponible / 12))
const totalAides = $derived(
  Math.round((r.allocationsFamiliales + r.aideLogement + r.rsa + r.primeActivite) * 100) / 100,
)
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

const fortes = $derived(rapport ? rapport.falaises.toSorted((a, b) => a.delta - b.delta).slice(0, 6) : [])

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
function basculerPoste(cle: string, premiereEtapeId?: string) {
  if (posteOuvert === cle) {
    posteOuvert = null
    return
  }
  posteOuvert = cle
  if (premiereEtapeId) choixEtape = premiereEtapeId
}
</script>

<div class="container-wide">
  <div class="presets-bloc">
    <p class="presets-label">Exemples rapides :</p>
    <div class="filters" role="group" aria-label="Exemples de foyers">
      {#each presets as p, i (p.libelle)}
        <button type="button" class="filter-btn" aria-pressed={i === presetActif} onclick={() => charger(p.situation)}>
          {p.libelle}
        </button>
      {/each}
    </div>
  </div>

  <div class="plan">
    <section class="saisie" aria-labelledby="t-foyer">
      <h2 id="t-foyer">Votre situation</h2>
      <div class="revenu">
        <label class="field-label" for="revenu">Revenu net imposable (€ / an)</label>
        <div class="pas">
          <button
            type="button"
            class="filter-btn mono"
            aria-label="Diminuer le revenu annuel"
            onclick={() => ajouter(-100)}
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
          <button
            type="button"
            class="filter-btn mono"
            aria-label="Augmenter le revenu annuel"
            onclick={() => ajouter(100)}>+</button
          >
        </div>
        <input
          type="range"
          aria-label="Revenu net imposable, curseur"
          min="0"
          max={Math.max(60_000, revenu)}
          step="100"
          value={revenu}
          oninput={(e) => aller(e.currentTarget.valueAsNumber)}
        />
      </div>
      <FoyerForm bind:reponses />
      <p class="prive">Calcul local dans votre navigateur : aucune donnée n’est envoyée au serveur.</p>
      <CopyButton text={lien} label="Copier le lien de cette simulation" copiedLabel="Lien copié" size="md" />
    </section>

    <section class="verre" aria-labelledby="t-resultat">
      <div class="resume">
        <div>
          <h2 id="t-resultat">Revenu disponible estimé</h2>
          <p class="total" aria-live="polite">
            {euros(mensuel)} <span>par mois</span>
          </p>
          <p class="annuel mono">soit {eurosTable(r.revenuDisponible)} par an</p>
        </div>
        <dl class="synthese">
          <div>
            <dt>Revenu perçu</dt>
            <dd class="mono">{eurosTable(revenu)}</dd>
          </div>
          <div>
            <dt>Impôt sur le revenu</dt>
            <dd class="mono">{r.impot > 0 ? `−${eurosTable(r.impot)}` : '0,00 €'}</dd>
          </div>
          <div>
            <dt>Total des aides</dt>
            <dd class="mono">{totalAides > 0 ? `+${eurosTable(totalAides)}` : '0,00 €'}</dd>
          </div>
          <div>
            <dt>Parts · taux marginal</dt>
            <dd class="mono">{nombre(r.nombreDeParts)} · {pourcent(r.tauxMarginalPct)}</dd>
          </div>
        </dl>
      </div>

      {#if t.estFalaise}
        <p class="alerte" role="status">
          <strong>Effet de seuil détecté :</strong> entre {euros(revenu)} et {euros(revenu + 1)}, le revenu disponible
          varie de <span class="mono">{eurosSignes(t.ecarts.revenuDisponible)}</span> par an.
        </p>
      {/if}
      {#if r.revenuDisponiblePartiel}
        <p class="note-calcul">
          Ce total est partiel : outre-mer, seul l’impôt sur le revenu est modélisé aujourd’hui.
        </p>
      {/if}
      {#if r.rsaAplIndetermine}
        <p class="note-calcul">
          À ce niveau de revenu, le RSA et l’aide au logement dépendent l’un de l’autre sans solution unique. Le RSA est
          affiché à zéro.
        </p>
      {/if}

      <div class="boite">
        <div class="etapes">
          <h3 class="sous-section">Détail par impôt et aide</h3>
          <p class="aide-clic">Ouvrez une ligne pour inspecter ses règles et lire l’article de loi correspondant.</p>
          {#each POSTES as p (p.cle)}
            {@const absent = posteNonCalcule(p, situation)}
            {@const etapes = r.trace.filter((e) => e.domaine === p.domaine)}
            {@const ouvert = posteOuvert === p.cle}
            <div class="poste">
              <button
                type="button"
                class="ligne-btn"
                aria-expanded={ouvert}
                onclick={() => basculerPoste(p.cle, etapes.find((e) => e.actif)?.id ?? etapes[0]?.id)}
              >
                <span class="ligne-titre">
                  <ChevronDown class="chevron size-4" aria-hidden="true" />
                  <span>{p.libelle}</span>
                </span>
                {#if absent}
                  <span class="absent">{absent}</span>
                {:else}
                  <span class="mono montant">{eurosTable(effet(p, r))}</span>
                {/if}
              </button>
              {#if ouvert && etapes.length > 0}
                <ul class="sous-etapes">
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
              {/if}
            </div>
          {/each}
        </div>

        {#if selection}
          <aside class="source" aria-label="Texte officiel de la règle sélectionnée">
            <h3>{selection.titre}</h3>
            {#key selection.id}<LawPassage passage={selection} formule={selection.formule} />{/key}
          </aside>
        {/if}
      </div>
    </section>
  </div>
</div>

<section class="bande-courbe" aria-labelledby="t-courbe" aria-busy={enCalcul}>
  <div class="container-wide courbe">
    <div>
      <h2 id="t-courbe">Évolution selon le niveau de revenu</h2>
      <p class="courbe-desc">
        {#if enCalcul || !rapport}
          Calcul de la courbe entre 0 et 60 000 €…
        {:else if rapport.falaises.length === 0}
          Sur {nombre(rapport.revenusCompares)} niveaux de revenu testés pour ce foyer, aucun effet de seuil supérieur à
          10 € n’a été relevé.
        {:else}
          Sur {nombre(rapport.revenusCompares)} niveaux de revenu testés, {nombre(rapport.falaises.length)}
          {rapport.falaises.length > 1 ? 'effets de seuil supérieurs' : 'effet de seuil supérieur'} à 10 € apparaissent
          (en rouge sur la courbe). Cliquez sur un repère pour sauter à ce revenu.
        {/if}
      </p>
    </div>
    {#if rapport}
      <div class="cadre-courbe">
        <RevenueCurve
          courbe={rapport.courbe}
          falaises={rapport.falaises}
          {revenu}
          disponible={r.revenuDisponible}
          hauteur={320}
          reperes={6}
          onchoisir={aller}
        />
      </div>
      {#if fortes.length > 0 || rapport.picsMarginaux.length > 0}
        <details class="details-seuils">
          <summary>Voir la liste des seuils et des pics de taux marginal</summary>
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
                <p>Aucun dans cette plage.</p>
              {/if}
            </div>
            <div>
              <h3>Zones où le taux marginal dépasse 60 %</h3>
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
        </details>
      {/if}
    {/if}
  </div>
</section>

<section class="container-wide hypotheses">
  <details>
    <summary>Hypothèses et limites du modèle</summary>
    <ul>
      {#each HYPOTHESES as h (h)}<li>{h}</li>{/each}
    </ul>
    <h3>Sources des barèmes fixés hors des codes</h3>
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
  .presets-bloc {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.65rem 1rem;
    padding-bottom: 1.5rem;
  }
  .presets-label {
    font-size: var(--fs-small);
    font-weight: 600;
    color: var(--ink-muted);
  }
  .plan {
    display: grid;
    gap: 2.5rem;
    border-top: 1px solid var(--line);
    padding-block: 1.75rem 4rem;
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
    font-size: 1.15rem;
    font-weight: 700;
    text-align: right;
  }
  input[type='range'] {
    width: 100%;
    height: 1.75rem;
    margin-top: 0.4rem;
  }
  .prive {
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
  .verre {
    min-width: 0;
  }
  .resume {
    display: grid;
    gap: 1.25rem 2rem;
    background: var(--surface-2);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    padding: clamp(1.25rem, 3vw, 1.75rem);
  }
  .total {
    font-family: var(--font-mono);
    font-size: clamp(2rem, 4.5vw, 3rem);
    font-weight: 700;
    letter-spacing: -0.04em;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
    margin-top: 0.35rem;
    max-width: none;
  }
  .total span {
    font-family: var(--font-sans);
    font-size: 1rem;
    font-weight: 500;
    letter-spacing: 0;
    color: var(--ink-muted);
  }
  .annuel {
    margin-top: 0.3rem;
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
  .synthese {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.9rem 1.5rem;
    align-content: center;
    border-top: 1px solid var(--line);
    padding-top: 1rem;
  }
  .synthese dt {
    font-size: 0.8125rem;
    color: var(--ink-muted);
  }
  .synthese dd {
    font-size: 1rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    margin-top: 0.15rem;
  }
  .alerte {
    margin-top: 1rem;
    background: var(--ko-soft);
    border: 1px solid var(--coral-line);
    border-radius: var(--radius);
    padding: 0.85rem 1rem;
    font-size: var(--fs-small);
    color: var(--ink);
    max-width: none;
  }
  .alerte strong {
    color: var(--ko);
  }
  .note-calcul {
    margin-top: 0.9rem;
    font-size: var(--fs-small);
    color: var(--ink-muted);
    max-width: none;
  }
  .boite {
    display: grid;
    gap: 2rem;
    margin-top: 1.75rem;
  }
  .sous-section {
    font-size: 1.125rem;
  }
  .aide-clic {
    margin-top: 0.3rem;
    margin-bottom: 1rem;
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
  .poste {
    border-top: 1px solid var(--line);
  }
  .poste:last-child {
    border-bottom: 1px solid var(--line);
  }
  .ligne-btn {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    width: 100%;
    padding: 0.85rem 0.25rem;
    font-size: 1rem;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
  }
  .ligne-btn:hover {
    color: var(--brand);
  }
  .ligne-titre {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
  }
  .ligne-btn :global(.chevron) {
    color: var(--ink-muted);
    transition: transform 150ms ease;
  }
  .ligne-btn[aria-expanded='true'] :global(.chevron) {
    transform: rotate(180deg);
  }
  .montant,
  .etape .mono {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .absent {
    font-size: var(--fs-small);
    font-weight: 500;
    color: var(--ink-muted);
  }
  .sous-etapes {
    padding: 0 0 0.75rem 1.5rem;
    display: grid;
    gap: 0.35rem;
  }
  .etape {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
    width: 100%;
    padding: 0.55rem 0.75rem;
    border: 1px solid transparent;
    border-radius: var(--radius);
    font-size: var(--fs-small);
    text-align: left;
    cursor: pointer;
  }
  .etape:hover {
    background: var(--surface-2);
  }
  .etape[aria-pressed='true'] {
    background: var(--brand-soft);
    border-color: var(--brand-line);
    color: var(--ink);
  }
  .etape.inactive .nom {
    font-weight: 400;
    color: var(--ink-muted);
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
  .source {
    display: none;
  }
  .source-mobile {
    padding: 0.85rem 0.5rem 1rem;
  }
  .source h3 {
    font-size: var(--fs-title);
    margin-bottom: 1rem;
  }
  .bande-courbe {
    background: var(--surface-2);
    border-block: 1px solid var(--line);
  }
  .courbe {
    display: grid;
    gap: 1.25rem;
    padding-block: clamp(2.5rem, 5vw, 4rem);
  }
  .courbe h2 {
    font-size: var(--fs-display);
    margin-bottom: 0.4rem;
  }
  .courbe-desc {
    color: var(--ink-muted);
    max-width: 65ch;
  }
  .cadre-courbe {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    padding: 1.25rem;
  }
  .details-seuils summary {
    cursor: pointer;
    font-weight: 600;
    font-size: var(--fs-small);
    color: var(--brand-strong);
    padding-block: 0.4rem;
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
    margin-top: 1rem;
  }
  .listes li {
    border-top: 1px solid var(--line);
  }
  .saut {
    display: grid;
    grid-template-columns: 6.5rem minmax(0, 1fr) auto;
    gap: 1rem;
    align-items: baseline;
    width: 100%;
    padding: 0.6rem 0.4rem;
    font-size: var(--fs-small);
    text-align: left;
    cursor: pointer;
  }
  .saut:hover {
    background: var(--surface);
  }
  .hypotheses {
    padding-block: 2.25rem 4rem;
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
      color: var(--ink-muted);
    }
  }
  @media (min-width: 56rem) {
    .resume {
      grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
      align-items: center;
    }
    .synthese {
      border-top: 0;
      border-left: 1px solid var(--line);
      padding-top: 0;
      padding-left: 1.75rem;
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
      grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
    }
    .source {
      display: block;
      position: sticky;
      top: 5.5rem;
      align-self: start;
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      padding: 1.5rem;
    }
    .source-mobile {
      display: none;
    }
  }
</style>
