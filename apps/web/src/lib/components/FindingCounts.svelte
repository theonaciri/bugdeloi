<script lang="ts">
import {
  FINDING_CATEGORIES,
  FINDING_STATUS_LABEL,
  type FindingCategory,
  type FindingStage,
  PUBLIC_FINDING_STATUSES,
  REMOVED_FINDING_STATUSES,
} from '@bugdeloi/core/findings'
import { FINDING_CATEGORY_LABEL, findingListHref } from '#lib/finding-links.ts'
import { formatInt } from '#lib/format.ts'
import type { FindingCounts } from '#lib/snapshot.ts'

let {
  counts,
  activeCategory,
  activeStage,
  activeType,
}: {
  counts: FindingCounts
  activeCategory?: FindingCategory
  activeStage?: FindingStage
  activeType?: string
} = $props()

function isCurrent(category: FindingCategory, stage?: FindingStage) {
  return activeCategory === category && activeStage === stage && !activeType ? 'page' : undefined
}
</script>

<div class="grid gap-4 sm:grid-cols-2" role="group" aria-label="Compteurs des constats">
  {#each FINDING_CATEGORIES as category (category)}
    <div class="space-y-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4" role="group" aria-label={FINDING_CATEGORY_LABEL[category]}>
      <a class="flex flex-wrap items-baseline gap-x-3 font-semibold" href={findingListHref(category)} aria-current={isCurrent(category)}>
        <span class="font-display text-title font-extrabold tabular">{formatInt(counts[category])}</span>
        <span>{FINDING_CATEGORY_LABEL[category]}</span>
      </a>
      <ul class="space-y-1 text-small">
        {#each PUBLIC_FINDING_STATUSES as stage (stage)}
          <li>
            <a href={findingListHref(category, stage)} aria-current={isCurrent(category, stage)}>
              <span class="tabular">{formatInt(counts.byStage[category][stage])}</span> · {FINDING_STATUS_LABEL[stage]}
            </a>
          </li>
        {/each}
      </ul>
      <div class="space-y-1 border-t border-line pt-3 text-small">
        <a class="font-semibold" href={findingListHref(category, 'removed')} aria-current={isCurrent(category, 'removed')}>
          <span class="tabular">{formatInt(counts.removed[category])}</span> · Retirés ou écartés
        </a>
        <ul class="flex flex-wrap gap-x-4 gap-y-1">
          {#each REMOVED_FINDING_STATUSES as stage (stage)}
            <li>
              <a href={findingListHref(category, stage)} aria-current={isCurrent(category, stage)}>
                <span class="tabular">{formatInt(counts.byStage[category][stage])}</span> · {FINDING_STATUS_LABEL[stage]}
              </a>
            </li>
          {/each}
        </ul>
      </div>
      <p class="text-small">
        <a href={category === 'renvois' ? '/methode/archive-v0#compteur-renvois' : '/methode/archive-v0#compteur-anomalies'}>Méthode de comptage</a>
      </p>
    </div>
  {/each}
</div>

<style>
  a {
    color: var(--brand-strong);
    text-decoration-color: color-mix(in oklab, var(--brand) 42%, transparent);
  }
</style>
