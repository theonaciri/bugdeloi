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
  /** Mots à surligner ; tout l'extrait par défaut. */
  surligne?: string
  /** Allume le surligneur : la règle vient de s'exécuter. */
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
  if (!actif) return { avant: extrait, marque: '', apres: '' }
  const i = surligne ? extrait.indexOf(surligne) : -1
  if (!surligne || i < 0) return { avant: '', marque: extrait, apres: '' }
  return { avant: extrait.slice(0, i), marque: surligne, apres: extrait.slice(i + surligne.length) }
})
</script>

<figure class="passage">
  <figcaption>
    <span class="article">{passage.code} {passage.article}</span>
    <span class="mono version">{passage.legiarti}</span>
    <span class="version">Version du <time datetime={passage.version}>{dateVersion}</time></span>
    <details class="version empreinte">
      <summary title={passage.empreinte}>SHA-256 <code>{passage.empreinte.slice(0, 12)}…</code></summary>
      <code>{passage.empreinte}</code>
    </details>
  </figcaption>
  <blockquote cite={passage.legifranceUrl}>
    « {morceaux.avant}{#if morceaux.marque}<mark>{morceaux.marque}</mark>{/if}{morceaux.apres} »
  </blockquote>
  {#if formule}
    <div class="formule">
      <p class="legende">Formule exécutée</p>
      <p class="mono">{formule}</p>
    </div>
  {/if}
  <a href={passage.legifranceUrl} rel="external noopener" target="_blank" class="source">
    Lire l’article sur Légifrance <ExternalLink class="size-3.5" aria-hidden="true" />
    <span class="sr-only">(nouvel onglet)</span>
  </a>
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
  }
  .version {
    font-size: 0.8125rem;
    color: var(--texte-second);
    overflow-wrap: anywhere;
  }
  .empreinte summary {
    cursor: pointer;
    min-height: 1.5rem;
  }
  .empreinte[open] {
    flex-basis: 100%;
  }
  blockquote {
    font-family: var(--font-law);
    font-size: clamp(1.125rem, 1.5vw, 1.3125rem);
    line-height: 1.6;
    max-width: 38rem;
  }
  .formule {
    border-top: 1px solid var(--filet);
    padding-top: 0.75rem;
    font-size: var(--fs-small);
    line-height: 1.6;
  }
  .formule .mono {
    overflow-wrap: anywhere;
  }
  .legende {
    font-weight: 600;
    margin-bottom: 0.2rem;
  }
  .source {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    justify-self: start;
    font-size: var(--fs-small);
    font-weight: 600;
    min-height: 1.5rem;
  }
</style>
