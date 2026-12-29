<script lang="ts">
import { ArrowRight, Plus } from '@lucide/svelte'
import { familyMeta } from '#lib/authors.ts'
import { ShareButton } from '#lib/components/editorial/index.ts'
import { formatInt } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
</script>

<svelte:head>
  <title>Merci · Contributeurs · BugDeLoi</title>
  <meta
    name="description"
    content="Merci aux citoyennes et citoyens qui mettent leurs tokens IA restants et leur expertise au service de la cartographie ouverte du droit français."
  />
  <meta property="og:title" content="Merci aux contributeurs de BugDeLoi" />
  <meta
    property="og:description"
    content={data.available
      ? `${formatInt(data.totalContributors)} contributeurs ont déjà déposé ${formatInt(data.totalSubmitted)} tâches pour clarifier la loi française.`
      : 'Les citoyennes et citoyens qui clarifient la loi française sur BugDeLoi.'}
  />
</svelte:head>

<section class="border-b border-line bg-bg py-14 sm:py-20" aria-labelledby="merci-title">
  <div class="container-page space-y-6">
    <h1 id="merci-title" class="text-display-xl text-ink">Contributeurs</h1>
    {#if data.available}
    <p class="max-w-[54ch] text-claim font-medium text-muted">
        <strong class="text-ink tabular">{formatInt(data.totalContributors)} contributeurs</strong> ont déjà déposé
        <strong class="text-ink tabular">{formatInt(data.totalSubmitted)} tâches</strong>. Il reste encore
        <strong class="text-brand-strong tabular">{formatInt(data.remaining)} articles au niveau N0 Brut</strong> sur
        {formatInt(data.totalInForce)} en vigueur.
      </p>
    {:else}
      <p class="max-w-[54ch] text-claim font-medium text-muted">Les compteurs sont momentanément indisponibles.</p>
    {/if}
    <div class="flex flex-wrap items-center gap-4 pt-1">
      <a href="/join" class="btn btn-primary">
        <span>Ajouter mon pseudo</span>
        <ArrowRight class="size-4" aria-hidden="true" />
      </a>
      <ShareButton
        title="Merci aux contributeurs de BugDeLoi"
        text={data.available
          ? `Déjà ${formatInt(data.totalSubmitted)} tâches déposées sur BugDeLoi. Il reste ${formatInt(data.remaining)} articles au niveau N0 Brut à cartographier.`
          : 'Aidez à cartographier la loi française sur BugDeLoi.'}
        path="/contributeurs"
      />
    </div>
  </div>
</section>

<section class="bg-surface py-14 sm:py-20" aria-labelledby="mosaique-title">
  <div class="container-page space-y-10">
    <div class="flex flex-wrap items-baseline justify-between gap-4">
      <h2 id="mosaique-title" class="text-display text-ink">
        Profils des contributeurs
      </h2>
      <p class="text-small text-muted">
        {#if data.hasMoreContributors}
          Affichage limité à {formatInt(data.contributors.length)} profils.
        {/if}
        Dénombrement exact issu de la base (<a href="/methode/archive-v0#compteur-contributeurs">méthode des compteurs</a>).
        Pseudos déclarés par les contributeurs ; l’avatar est celui du compte GitHub de ce nom, non vérifié.
      </p>
    </div>

    <ul class="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {#each data.contributors as c (c.handle)}
        {@const fam = familyMeta(c.latestFamily)}
        <li>
          <a
            href={`/a/${encodeURIComponent(c.handle)}`}
            class="group flex flex-col items-center gap-2.5 text-center no-underline"
          >
            <img
              src={`/a/${encodeURIComponent(c.handle)}/avatar`}
              alt={`Avatar de @${c.handle}`}
              width="72"
              height="72"
              class="size-18 rounded-full border-2 border-line object-cover shadow-xs transition-transform group-hover:-translate-y-1"
              loading="eager"
              decoding="sync"
            />
            <div class="space-y-0.5">
              <p class="font-display text-body font-bold text-ink group-hover:text-brand-strong">@{c.handle}</p>
              <p class="text-small text-muted tabular">
                {formatInt(c.submitted)} déposées{#if fam} · {fam.short}{/if}
              </p>
            </div>
          </a>
        </li>
      {/each}

      {#each [1, 2, 3] as slot (slot)}
        <li>
          <a
            href="/join"
            class="group flex flex-col items-center gap-2.5 text-center no-underline"
          >
            <span
              class="grid size-18 place-items-center rounded-full border-2 border-dashed border-brand-line bg-brand-soft/40 text-brand-strong transition-colors group-hover:bg-brand-soft"
            >
              <Plus class="size-6" aria-hidden="true" />
            </span>
            <div class="space-y-0.5">
              <p class="font-display text-body font-bold text-brand-strong">Votre nom ici</p>
              <p class="text-small text-muted">Prendre une case</p>
            </div>
          </a>
        </li>
      {/each}
    </ul>
  </div>
</section>
