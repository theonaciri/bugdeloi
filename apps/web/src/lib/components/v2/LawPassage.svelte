<script lang="ts">
import type { Passage } from '@bugdeloi/sociofiscal'
import { ExternalLink } from '@lucide/svelte'

let {
  passage,
  surligne,
  actif = true,
  formule,
}: {
  passage: Passage
  /** Mots à surligner ; aucun par défaut si non précisé. */
  surligne?: string
  /** Allume le surligneur quand un extrait ciblé est fourni. */
  actif?: boolean
  formule?: string
} = $props()

const dateVersion = $derived(
  new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' })
    .format(new Date(passage.version))
    .replace(/^1 /, '1er '),
)
const morceaux = $derived.by(() => {
  const { extrait } = passage
  if (!actif || !surligne) return { avant: extrait, marque: '', apres: '' }
  const i = extrait.indexOf(surligne)
  if (i < 0) return { avant: extrait, marque: '', apres: '' }
  return { avant: extrait.slice(0, i), marque: surligne, apres: extrait.slice(i + surligne.length) }
})
</script>

<figure class="passage">
  <figcaption>
    <span class="article">{passage.code} · {passage.article}</span>
    <span class="date">En vigueur depuis le <time datetime={passage.version}>{dateVersion}</time></span>
  </figcaption>
  <blockquote cite={passage.legifranceUrl}>
    « {morceaux.avant}{#if morceaux.marque}<mark>{morceaux.marque}</mark>{/if}{morceaux.apres} »
  </blockquote>
  {#if formule}
    <div class="formule">
      <p class="legende">Calcul appliqué</p>
      <p class="mono">{formule}</p>
    </div>
  {/if}
  <div class="pied">
    <a href={passage.legifranceUrl} rel="external noopener" target="_blank" class="source">
      Lire sur Légifrance <ExternalLink class="size-3.5" aria-hidden="true" />
      <span class="sr-only">(nouvel onglet)</span>
    </a>
    <details class="empreinte">
      <summary>Référence LEGI et empreinte</summary>
      <dl>
        <div>
          <dt>Identifiant</dt>
          <dd class="mono">{passage.legiarti}</dd>
        </div>
        <div>
          <dt>Empreinte SHA-256</dt>
          <dd class="mono">{passage.empreinte}</dd>
        </div>
      </dl>
    </details>
  </div>
</figure>

<style>
  .passage {
    display: grid;
    gap: 1rem;
    align-content: start;
    min-width: 0;
  }
  figcaption {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.25rem 1rem;
    align-items: baseline;
    border-bottom: 1px solid var(--filet);
    padding-bottom: 0.6rem;
  }
  .article {
    font-weight: 700;
    color: var(--ink);
  }
  .date {
    font-size: 0.8125rem;
    color: var(--texte-second);
  }
  blockquote {
    font-family: var(--font-law);
    font-size: clamp(1.0625rem, 1.4vw, 1.2rem);
    line-height: 1.65;
    max-width: 38rem;
  }
  .formule {
    background: var(--surface-2);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 0.85rem 1rem;
    font-size: var(--fs-small);
    line-height: 1.6;
  }
  .formule .mono {
    overflow-wrap: anywhere;
  }
  .legende {
    font-weight: 600;
    margin-bottom: 0.25rem;
  }
  .pied {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.6rem 1.25rem;
    font-size: var(--fs-small);
  }
  .source {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-weight: 600;
  }
  .empreinte {
    font-size: 0.8125rem;
    color: var(--texte-second);
  }
  .empreinte summary {
    cursor: pointer;
    font-weight: 500;
  }
  .empreinte[open] {
    flex-basis: 100%;
    border-top: 1px solid var(--filet);
    padding-top: 0.6rem;
  }
  .empreinte dl {
    display: grid;
    gap: 0.35rem;
    margin-top: 0.4rem;
  }
  .empreinte dt {
    font-weight: 600;
  }
  .empreinte dd {
    overflow-wrap: anywhere;
    max-width: none;
  }
</style>
