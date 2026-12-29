<script lang="ts">
import { DATE_DE_CALCUL } from '@bugdeloi/sociofiscal'
import Simulateur from '#lib/components/v2/Simulateur.svelte'
import { formatLegiDate } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
</script>

<svelte:head>
  <title>Simulateur impôt et aides · BugDeLoi</title>
  <meta
    name="description"
    content="Estimez votre revenu disponible après impôt et aides sociales, et cliquez sur n’importe quelle ligne pour lire l’article de loi appliqué."
  />
</svelte:head>

<header class="container-wide">
  <h1>Simulateur impôt et aides</h1>
  <p>
    Renseignez votre situation à gauche pour voir votre impôt, vos aides et ce qu’il vous reste par mois. Cliquez sur
    une règle pour lire le texte officiel appliqué. Droit au {formatLegiDate(DATE_DE_CALCUL)}, calcul indicatif.
  </p>
</header>

{#key data.depart}
  <Simulateur
    depart={data.depart}
    rapportInitial={data.rapport}
    presets={data.presets}
    origine={data.origine}
  />
{/key}

<style>
  header {
    display: grid;
    gap: 0.5rem;
    padding-block: clamp(1.5rem, 3vw, 2.25rem) 1rem;
  }
  h1 {
    font-size: clamp(1.85rem, 3.8vw, 2.75rem);
  }
  header p {
    color: var(--ink-muted);
    max-width: 54ch;
  }
</style>
