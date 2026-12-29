<script lang="ts">
// Les citations de loi sont des extraits LEGI et les signalements viennent de fichiers publics épinglés :
// un extrait n'est modifié qu'après relecture de sa source. Les comptes BugDeLoi viennent de la base.
import { ArrowRight } from '@lucide/svelte'
import Term from '#lib/components/Term.svelte'
import { findingListHref } from '#lib/finding-links.ts'
import { formatInt } from '#lib/format.ts'

let {
  renvois,
  codes,
  testedArticles,
  specimen,
}: {
  /** Constats de renvoi vers un texte abrogé comptés au registre. */
  renvois: number | null
  codes: { id: string; title: string; inForce: number }[]
  /** Articles aux niveaux N3 et N4, sans les ★ Référence. */
  testedArticles: number | null
  specimen: { num: string; legiarti: string; scope: string } | null
} = $props()

const EXAMPLES = [
  { id: 'renvois', label: 'Renvois entre articles' },
  { id: 'calcul', label: 'Mots ou calcul' },
  { id: 'sources', label: 'Couverture et sources' },
] as const
type ExampleId = (typeof EXAMPLES)[number]['id']

let active = $state<ExampleId>('renvois')

function onKey(event: KeyboardEvent, index: number) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const last = EXAMPLES.length - 1
  const next =
    event.key === 'ArrowRight'
      ? index === last
        ? 0
        : index + 1
      : event.key === 'ArrowLeft'
        ? index === 0
          ? last
          : index - 1
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? last
            : null
  if (next === null) return
  event.preventDefault()
  active = EXAMPLES[next]?.id ?? active
  document.getElementById(`cmp-tab-${active}`)?.focus()
}

const LEXIFINA = 'https://github.com/lexifina/france-law/blob'
const FLAGS = `${LEXIFINA}/d979336310911304f429c0d5c6d65f3dd2cef138/vulnerabilities/data/flags.csv`
const FLAGGED = `${LEXIFINA}/1c0156f6d6657b89d8e2d33ea2450ac90d33f3c0/codes/code-general-des-impots-cgi`
const CHILEAN = 'https://github.com/maria-rcks/chiLEAN/blob/5199d14b962422229d26ba665be090b2738b2b94'
</script>

<div class="cmp">
  <div class="seg-control tabs" role="tablist" aria-label="Choisir un exemple">
    {#each EXAMPLES as example, i (example.id)}
      <button
        type="button"
        role="tab"
        id="cmp-tab-{example.id}"
        class="seg-btn"
        aria-selected={active === example.id}
        aria-controls="cmp-panel-{example.id}"
        tabindex={active === example.id ? 0 : -1}
        onclick={() => (active = example.id)}
        onkeydown={(e) => onKey(e, i)}
      >
        {example.label}
      </button>
    {/each}
  </div>

  <div id="cmp-panel-renvois" role="tabpanel" aria-labelledby="cmp-tab-renvois" hidden={active !== 'renvois'}>
    <div class="pair">
      <div class="side side-other">
        <h3>Ce qu’un balayage textuel signale</h3>
        <blockquote class="law">
          « Les partenaires liés par un pacte civil de solidarité défini à l’article <mark class="misread">515</mark>-1 du
          code civil font l’objet […] d’une imposition commune. »
        </blockquote>
        <p>
          Signalement : l’article 6 du CGI renvoie à l’article 515 du CGI, supprimé en 2001. Le numéro est coupé avant
          « -1 » et le code civil est ignoré.
        </p>
        <p>
          Même fichier : les « 422 € » d’un droit de procédure (CGI, art. 1018 A) sont rapprochés d’un montant
          revalorisé à l’article 158.
        </p>
        <p class="src">
          Lexifina, signalements bruts non relus par leur modèle :
          <a href="{FLAGGED}/6.md" rel="external noopener" target="_blank">article 6</a>,
          <a href="{FLAGGED}/158.md" rel="external noopener" target="_blank">article 158</a>,
          <a href={FLAGS} rel="external noopener" target="_blank">fichier complet</a>.
        </p>
      </div>
      <div class="side side-ours">
        <h3>Ce que contrôle BugDeLoi</h3>
        <blockquote class="law">
          « Les partenaires liés par un pacte civil de solidarité défini à l’<mark class="read">article 515-1 du code
            civil</mark> font l’objet […] d’une imposition commune. »
        </blockquote>
        <p>
          Le numéro est lu en entier, avec le code qu’il désigne. Un renvoi vers un code non suivi n’est pas jugé, et la
          note qui suit un article (NOTA) n’est pas lue comme du texte de loi.
        </p>
        <p>
          Nous nous trompons aussi : <a href="/anomalies/F-2026-0928">l’« article 77 » d’un règlement européen</a> a été lu
          comme un article du CGI. Un constat retiré reste lisible au
          <a href="/anomalies/cimetiere">cimetière</a>.
        </p>
      </div>
    </div>
  </div>

  <div id="cmp-panel-calcul" role="tabpanel" aria-labelledby="cmp-tab-calcul" hidden={active !== 'calcul'}>
    <div class="pair">
      <div class="side side-other">
        <h3>Ce qu’une preuve sur les mots établit</h3>
        <p lang="es" class="law">
          Art. 25 : « <mark class="misread">cuatro años</mark> ».<br />
          Disposition transitoire 12 : « El mandato del Presidente de la República en ejercicio será de
          <mark class="misread">seis años</mark> ».
        </p>
        <p>
          Dans chiLEAN, le <Term id="noyau-lean">noyau de Lean</Term> confirme que ces mots figurent dans le texte, et que 4 diffère de 6. Il ne dit
          pas que deux règles s’appliquent à la même personne.
        </p>
        <p>
          Notre lecture : la seconde vise le président « en ejercicio » lors de son adoption en 2005, une disposition
          échue.
        </p>
        <p class="src">
          <a href="{CHILEAN}/LeanCarta/Findings.lean" rel="external noopener" target="_blank">Le théorème</a> et
          <a href="{CHILEAN}/README.md" rel="external noopener" target="_blank">leur README</a>, qui précise ce que « Lean »
          désigne.
        </p>
      </div>
      <div class="side side-ours">
        <h3>Ce que contrôle BugDeLoi</h3>
        <p>
          La règle est écrite en Catala, un langage qui l’exécute. Elle rend un montant, que des tests comparent à une
          valeur attendue.
        </p>
        {#if specimen}
          <pre class="code"><code>{specimen.scope}</code></pre>
          <p class="src">
            <a href="/article/{specimen.legiarti}">Article {specimen.num} du CGI, son texte et son test</a>
          </p>
        {/if}
        <p>
          Pour l’impôt sur le revenu, les résultats sont aussi
          <a href="/experiences/impot-revenu">confrontés au code de la DGFiP et à OpenFisca</a>, écarts compris.
        </p>
      </div>
    </div>
  </div>

  <div id="cmp-panel-sources" role="tabpanel" aria-labelledby="cmp-tab-sources" hidden={active !== 'sources'}>
    <div class="pair">
      <div class="side side-other">
        <h3>Ce que le balayage de Lexifina couvre</h3>
        <p>
          Tout le droit français, avec des catégories que nous n’avons pas, comme les délais prorogés trop tard. Des
          détecteurs, puis la relecture d’une partie des signalements par un modèle de langage et à la main.
        </p>
        <p>
          Sur nos codes, leurs signalements de renvois ne portent que sur le CGI&nbsp;: aucun pour le code du travail, la
          sécurité sociale, l’action sociale ou la construction.
        </p>
        <p class="src">
          <a href={FLAGS} rel="external noopener" target="_blank">Leur fichier de signalements</a>, lu le 11 décembre 2026.
        </p>
      </div>
      <div class="side side-ours">
        <h3>Ce que contrôle BugDeLoi</h3>
        {#if renvois !== null}
          <p>
            <a class="figure" href={findingListHref('renvois')}>
              <span class="tabular">{formatInt(renvois)}</span> renvois vers des textes abrogés au registre
            </a>
          </p>
          <ul class="codes">
            {#each codes as code (code.id)}
              <li>
                {code.title} :
                <span class="tabular">{formatInt(code.inForce)}</span> articles en vigueur recensés
              </li>
            {/each}
          </ul>
          <p class="src"><a href="/methode/archive-v0#compteur-articles">Comment les articles en vigueur sont comptés</a></p>
        {:else}
          <p>Les comptes du registre sont momentanément indisponibles.</p>
        {/if}
        <p>
          Chaque constat a un certificat que l’on peut rejouer. Aux niveaux N3 et N4, un article passe des cas d’essai dont
          au moins un vient d’une source qui n’est pas un modèle de langage (BOFiP, OpenFisca, DGFiP ou Inria).
          {#if testedArticles !== null}
            <a href="/methode/archive-v0#compteurs"><span class="tabular">{formatInt(testedArticles)}</span> articles sont à ces niveaux</a>.
          {/if}
        </p>
        <p>
          Exemple de renvoi relevé hors du CGI :
          <a href="/anomalies/F-2026-1020">CSS, art. R251-11 vers l’article L. 381-17</a>, transféré en 2005.
        </p>
      </div>
    </div>
  </div>

  <p class="more">
    <a href="/methode/archive-v0">
      Lire notre méthode et ses limites <ArrowRight class="size-4" aria-hidden="true" />
    </a>
    <a href="/references">
      Voir les sources de référence <ArrowRight class="size-4" aria-hidden="true" />
    </a>
  </p>
</div>

<style>
  .cmp {
    display: grid;
    gap: 1.25rem;
    justify-items: start;
  }
  @media (max-width: 30rem) {
    .tabs {
      display: grid;
      justify-self: stretch;
      border-radius: var(--radius);
    }
    .tabs button {
      justify-content: center;
      border-radius: var(--radius);
    }
  }
  [role='tabpanel'] {
    width: 100%;
  }
  .pair {
    display: grid;
    gap: 1rem;
    grid-template-columns: minmax(0, 1fr);
  }
  @media (min-width: 60rem) {
    .pair {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  .side {
    display: grid;
    align-content: start;
    gap: 0.85rem;
    min-width: 0;
    padding: 1.25rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    overflow-wrap: anywhere;
  }
  @media (min-width: 40rem) {
    .side {
      padding: 1.75rem;
    }
  }
  .side-other {
    background: var(--surface-2);
  }
  .side-ours {
    background: var(--surface);
    border-color: var(--brand-line);
  }
  h3 {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--fs-title);
    font-weight: 700;
    line-height: 1.15;
    color: var(--ink);
  }
  p,
  ul,
  blockquote {
    margin: 0;
    max-width: 62ch;
  }
  .law {
    font-family: var(--font-law);
    font-size: var(--fs-claim);
    line-height: 1.55;
    color: var(--ink);
  }
  mark {
    padding: 0;
    border-radius: 3px;
  }
  .misread {
    background: var(--amber-soft);
    color: var(--ink);
    text-decoration: underline wavy var(--amber);
    text-underline-offset: 0.25em;
  }
  .read {
    background: var(--brand-soft);
    color: var(--ink);
  }
  .src {
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
  .code {
    margin: 0;
    max-width: 100%;
    overflow-x: auto;
    padding: 0.9rem 1rem;
    border-radius: var(--radius);
    background: var(--obs-bg);
    color: var(--obs-ink);
    font-size: 0.875rem;
    line-height: 1.55;
    white-space: pre-wrap;
  }
  .figure {
    font-weight: 700;
  }
  .codes {
    padding: 0;
    list-style: none;
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
  .codes li + li {
    margin-top: 0.25rem;
  }
  .more {
    display: flex;
    flex-wrap: wrap;
    gap: 1.25rem;
    max-width: none;
    font-weight: 600;
  }
  .more a {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
</style>
