<script lang="ts">
import { DATE_DE_CALCUL } from '@bugdeloi/sociofiscal'
import Simulateur from '#lib/components/v2/Simulateur.svelte'
import { formatLegiDate } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
</script>

<svelte:head>
  <title>Simulateur Boîte de Verre : impôt et aides · BugDeLoi</title>
  <meta
    name="description"
    content="Calculez impôt, allocations familiales, aide au logement, RSA et prime d’activité, et ouvrez chaque étape sur l’article de loi appliqué."
  />
</svelte:head>

<header class="container-wide">
  <h1>Votre calcul, étape par étape</h1>
  <p>
    Cliquez sur une ligne pour lire la règle qui l’a produite. Droit au {formatLegiDate(DATE_DE_CALCUL)}, calcul
    indicatif.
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
    gap: 0.75rem;
    padding-block: clamp(2rem, 5vw, 3.5rem) 1.5rem;
  }
  h1 {
    font-size: clamp(2.25rem, 5vw, 3.75rem);
  }
</style>
