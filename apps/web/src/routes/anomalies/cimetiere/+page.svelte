<script lang="ts">
import { VERDICT_LABEL } from '@bugdeloi/core/findings'
import { AuthorChip } from '#lib/components/editorial/index.ts'
import { formatDateTime } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
</script>

<svelte:head>
  <title>Cimetière des signalements écartés · BugDeLoi</title>
  <meta name="description" content="Les signalements écartés par un juriste, avec le motif de chaque décision." />
</svelte:head>

<header class="band-wash">
  <div class="container-wide space-y-5 py-12 sm:py-16">
    <p class="text-sm"><a href="/anomalies">← Retour aux anomalies</a></p>
    <h1 class="text-4xl tracking-tight sm:text-5xl">Cimetière des signalements écartés</h1>
    <p class="max-w-[54ch] font-display text-xl leading-relaxed text-ink/90">
      Lorsqu’un relecteur écarte un signalement, par exemple parce qu’un renvoi vers un texte antérieur est volontaire
      ou parce qu’un détecteur a commis une erreur, le dossier reste archivé ici avec le motif signé de la décision.
    </p>
  </div>
</header>

<section class="border-t border-line bg-bg" aria-label="Signalements écartés et motifs">
  <div class="container-wide py-12 sm:py-16">
    {#if data.findings.length > 0}
      <ul class="grid max-w-4xl gap-4">
        {#each data.findings as item (item.id)}
          <li class="space-y-4 rounded-[var(--radius-xl)] border border-line bg-surface p-5 sm:p-6">
            <h2 class="text-xl"><a href="/anomalies/{item.id}">{item.typeLabel}</a></h2>
            <p class="mono text-xs text-muted">{item.id}</p>
            <p class="leading-relaxed">{item.claim}</p>
            <div class="space-y-3 border-t border-line pt-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <AuthorChip handle={item.qualification.reviewer} roleLabel="Relecture humaine" size="sm" />
                <time class="text-sm text-muted" datetime={item.qualification.qualified_at}>
                  {formatDateTime(item.qualification.qualified_at)}
                </time>
              </div>
              <p class="pill pill-coral">{VERDICT_LABEL[item.qualification.verdict]}</p>
              <p class="whitespace-pre-wrap leading-relaxed">{item.qualification.note}</p>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="max-w-[54ch] rounded-[var(--radius-xl)] border border-line bg-surface p-5 text-muted sm:p-6">
        Aucun signalement n’a encore été écarté par un juriste à ce jour.
      </p>
    {/if}
  </div>
</section>
