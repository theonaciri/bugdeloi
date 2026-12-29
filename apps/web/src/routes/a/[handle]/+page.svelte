<script lang="ts">
import { ArrowLeft, ArrowRight } from '@lucide/svelte'
import { familyMeta } from '#lib/authors.ts'
import { ShareButton } from '#lib/components/editorial/index.ts'
import { formatDateTime, formatInt } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

const roleLabels: Record<(typeof data.tasks)[number]['role'], string> = {
  analyst: 'Analyse et découpage',
  translate: 'Traduction en code',
  oracle: 'Cas de test (oracles)',
  redteam: 'Recherche de contre-exemples',
  backtranslate: 'Rétro-traduction',
  judge: 'Comparaison de sens',
  doctrine: 'Doctrine fiscale ou sociale',
  reduce: 'Découpage en sous-tâches',
}

const familyNames = $derived(
  data.families.map((f) => familyMeta(f)?.short ?? f).filter((v, i, arr) => arr.indexOf(v) === i),
)

const myCellCount = $derived(Math.min(24, Math.max(1, data.counts.completed || data.counts.total)))
const firstNode = $derived(data.tasks[0]?.node ?? 'des articles du droit français')
</script>

<svelte:head>
  <title>@{data.handle} · Contributeur · BugDeLoi</title>
  <meta
    name="description"
    content={`Merci à @${data.handle} pour ses contributions à la cartographie ouverte du droit français sur BugDeLoi.`}
  />
  <meta property="og:title" content={`Merci, @${data.handle} · BugDeLoi`} />
  <meta
    property="og:description"
    content={`@${data.handle} a déjà déposé ${formatInt(data.counts.completed)} tâches pour clarifier la loi française sur BugDeLoi.`}
  />
</svelte:head>

<section class="border-b border-line bg-bg py-10 sm:py-16">
  <div class="container-page space-y-8">
    <a
      href="/contributeurs"
      class="inline-flex items-center gap-1.5 text-small font-semibold text-muted no-underline hover:text-ink"
    >
      <ArrowLeft class="size-4" aria-hidden="true" />
      <span>Tous les contributeurs</span>
    </a>

    <!-- Carte de remerciement « Ma case » partageable -->
    <div class="rounded-[var(--radius-xl)] border border-line-strong bg-surface p-6 sm:p-8 shadow-md space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-6">
        <div class="flex items-center gap-4">
          <img
            src={`/a/${encodeURIComponent(data.handle)}/avatar`}
            alt={`Avatar public du compte GitHub @${data.handle} (pseudo déclaré, non vérifié)`}
            width="72"
            height="72"
            class="size-18 rounded-full border-2 border-line object-cover shadow-xs"
            loading="eager"
            decoding="sync"
          />
          <div class="space-y-1">
            <h1 class="wrap-anywhere text-display text-ink">Merci, @{data.handle}</h1>
            <p class="text-small text-muted">
              Contributeur citoyen BugDeLoi{#if familyNames.length > 0} · {familyNames.join(', ')}{/if}
            </p>
          </div>
        </div>

        <ShareButton
          title={`@${data.handle} sur BugDeLoi`}
          text={`J’ai contribué à clarifier ${firstNode} sur BugDeLoi (${formatInt(data.counts.completed)} tâches déposées).`}
          path={`/a/${encodeURIComponent(data.handle)}`}
          label="Partager ma carte"
        />
      </div>

      <p class="text-claim font-medium text-ink">
        <strong class="tabular">{formatInt(data.counts.completed)}</strong>
        tâche{data.counts.completed > 1 ? 's' : ''} déposée{data.counts.completed > 1 ? 's' : ''} et
        <strong class="text-brand-strong tabular">{formatInt(data.counts.active)}</strong>
        en cours.
        <a href="/methode/archive-v0#compteur-contributeurs" class="text-small font-semibold">Comment c’est compté</a>
      </p>

      <div class="grid grid-cols-12 sm:grid-cols-24 gap-1" aria-hidden="true">
        {#each Array(24) as _, i (i)}
          <span
            class="h-3.5 rounded-[3px] {i < myCellCount ? 'bg-brand' : 'bg-[var(--level-n0)]'}"
          ></span>
        {/each}
      </div>

      {#if data.tasks.length > 0}
        <dl class="grid grid-cols-1 gap-4 border-t border-line pt-5 sm:grid-cols-3">
          <div>
            <dt class="text-small font-medium text-muted">Tâches déposées</dt>
            <dd class="mt-1 font-display text-display font-extrabold text-brand-strong tabular">
              {formatInt(data.counts.completed)}
            </dd>
          </div>
          <div>
            <dt class="text-small font-medium text-muted">En cours maintenant</dt>
            <dd class="mt-1 font-display text-display font-extrabold text-sky tabular">
              {formatInt(data.counts.active)}
            </dd>
          </div>
          <div>
            <dt class="text-small font-medium text-muted">Tâches réservées au total</dt>
            <dd class="mt-1 font-display text-display font-extrabold text-ink tabular">
              {formatInt(data.counts.total)}
            </dd>
          </div>
        </dl>
      {/if}
    </div>
  </div>
</section>

<section class="bg-surface py-12 sm:py-16" aria-labelledby="taches-recentes">
  <div class="container-page space-y-6">
    <h2 id="taches-recentes" class="text-display text-ink">Contributions récentes</h2>
    {#if data.tasks.length > 0}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (Défilement horizontal du tableau au clavier.) -->
      <div
        class="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-bg"
        role="region"
        aria-labelledby="taches-recentes"
        tabindex="0"
      >
        <table class="w-full min-w-[36rem] border-collapse text-left text-small">
          <thead class="border-b border-line bg-surface text-[0.8125rem] text-muted">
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
                  <a
                    href="/taches/{task.id}"
                    class="pill {task.status === 'En cours' ? 'pill-sky' : task.status === 'Déposée' ? 'pill-emerald' : 'pill-neutral'} no-underline"
                  >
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
                <td class="whitespace-nowrap px-4 py-3 text-muted tabular">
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
    {:else}
      <div class="rounded-[var(--radius-lg)] border border-line bg-bg p-8 space-y-4">
        <p class="text-body text-muted">
          Aucune tâche publique n’est encore enregistrée pour @{data.handle}.
        </p>
        <a href="/join" class="btn btn-primary text-small">
          <span>Prendre ma première tâche</span>
          <ArrowRight class="size-4" aria-hidden="true" />
        </a>
      </div>
    {/if}
  </div>
</section>
