<script lang="ts">
import { ArrowLeft } from '@lucide/svelte'
import { AuthorChip, ShareBar } from '#lib/components/editorial/index.ts'
import { formatDateTime, formatInt } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

const roleLabels: Record<(typeof data.tasks)[number]['role'], string> = {
  analyst: 'Analyse et découpage',
  translate: 'Traduction en Catala',
  oracle: 'Cas de test (oracles)',
  redteam: 'Recherche de contre-exemples',
  backtranslate: 'Rétro-traduction',
  judge: 'Comparaison de sens',
  doctrine: 'Doctrine fiscale ou sociale',
  reduce: 'Découpage en sous-tâches',
}
</script>

<svelte:head>
  <title>@{data.handle} · Contributeur · BugDeLoi</title>
  <meta name="description" content="Merci à @{data.handle} pour ses contributions à la cartographie ouverte du droit français sur BugDeLoi." />
</svelte:head>

<section class="band-wash border-b border-line">
  <div class="container-wide space-y-6 py-10 sm:py-14">
    <a href="/contributeurs" class="inline-flex items-center gap-1.5 text-sm font-semibold text-muted no-underline hover:text-ink">
      <ArrowLeft class="size-4" aria-hidden="true" /> Tous les contributeurs
    </a>

    <div class="flex flex-wrap items-start justify-between gap-6">
      <div class="space-y-3">
        <AuthorChip
          handle={data.handle}
          family={data.families[0] ?? null}
          roleLabel="Contributeur citoyen BugDeLoi"
          size="lg"
          linked={false}
        />
        <h1 class="wrap-anywhere text-3xl tracking-tight text-ink sm:text-5xl">
          Merci, @{data.handle}
        </h1>
        {#if data.families.length > 0}
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="font-semibold text-muted">Familles déclarées :</span>
            {#each data.families as fam (fam)}
              <span class="pill pill-neutral">{fam}</span>
            {/each}
          </div>
        {/if}
      </div>

      <ShareBar
        title={`@${data.handle} sur BugDeLoi`}
        text={`@${data.handle} a déjà déposé ${formatInt(data.counts.completed)} tâches pour clarifier la loi française sur BugDeLoi !`}
        path={`/a/${encodeURIComponent(data.handle)}`}
      />
    </div>

    {#if data.tasks.length > 0}
      <dl class="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div class="rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
          <dt class="text-xs font-bold uppercase tracking-wide text-muted">Tâches déposées</dt>
          <dd class="mt-1 font-display text-3xl font-extrabold text-brand-strong tabular">{formatInt(data.counts.completed)}</dd>
        </div>
        <div class="rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
          <dt class="text-xs font-bold uppercase tracking-wide text-muted">En cours maintenant</dt>
          <dd class="mt-1 font-display text-3xl font-extrabold text-sky tabular">{formatInt(data.counts.active)}</dd>
        </div>
        <div class="rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
          <dt class="text-xs font-bold uppercase tracking-wide text-muted">Tâches réservées au total</dt>
          <dd class="mt-1 font-display text-3xl font-extrabold text-ink tabular">{formatInt(data.counts.total)}</dd>
        </div>
      </dl>
    {/if}
  </div>
</section>

<section class="bg-surface py-10 sm:py-14" aria-labelledby="taches-recentes">
  <div class="container-wide space-y-5">
    <h2 id="taches-recentes" class="text-2xl font-bold text-ink sm:text-3xl">Contributions récentes</h2>
    {#if data.tasks.length > 0}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (Défilement horizontal du tableau au clavier.) -->
      <div class="overflow-x-auto rounded-[var(--radius-xl)] border border-line bg-bg" role="region" aria-labelledby="taches-recentes" tabindex="0">
        <table class="w-full min-w-[36rem] border-collapse text-left text-sm">
          <thead class="border-b border-line bg-surface text-xs uppercase text-muted">
            <tr>
              <th scope="col" class="px-4 py-3 font-semibold">Statut</th>
              <th scope="col" class="px-4 py-3 font-semibold">Rôle</th>
              <th scope="col" class="px-4 py-3 font-semibold">Article ciblé</th>
              <th scope="col" class="px-4 py-3 font-semibold">Date</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line">
            {#each data.tasks as task (task.id)}
              <tr class="hover:bg-surface/70">
                <td class="whitespace-nowrap px-4 py-3 font-semibold">
                  <a href="/taches/{task.id}" class="pill {task.status === 'En cours' ? 'pill-sky' : task.status === 'Déposée' ? 'pill-emerald' : 'pill-neutral'} no-underline">
                    {task.status}
                  </a>
                </td>
                <td class="px-4 py-3 text-ink">{roleLabels[task.role] ?? task.role}</td>
                <td class="px-4 py-3">
                  {#if task.legiarti}
                    <a href="/article/{task.legiarti}" class="font-semibold text-brand-strong">
                      {task.node || task.legiarti}
                    </a>
                  {:else}
                    <span class="text-muted">{task.node || 'Article non renseigné'}</span>
                  {/if}
                </td>
                <td class="whitespace-nowrap px-4 py-3 text-xs text-muted tabular">
                  {#if task.startedAt}
                    <time datetime={task.startedAt}>{formatDateTime(task.startedAt)}</time>
                  {:else}
                    Date inconnue
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p id="calcul-des-compteurs" class="max-w-[72ch] text-xs leading-relaxed text-muted">
        Les compteurs incluent toutes les tâches associées à @{data.handle} dans le guichet ; le tableau affiche les 50
        plus récentes. Chaque chiffre est un dénombrement observé.
      </p>
    {:else}
      <div class="rounded-[var(--radius-xl)] border border-dashed border-line-strong bg-bg p-8 space-y-3">
        <p class="font-display text-lg font-bold text-ink">Aucune tâche n’est encore enregistrée pour @{data.handle}.</p>
        <p class="text-sm text-muted">Lancez une première contribution avec vos tokens restants pour apparaître ici.</p>
        <a href="/join" class="btn btn-primary text-sm">Participer maintenant →</a>
      </div>
    {/if}
  </div>
</section>
