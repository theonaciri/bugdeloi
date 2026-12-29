<script lang="ts">
import { ArrowLeft, ArrowRight, ExternalLink } from '@lucide/svelte'
import {
  AuthorChip,
  Disclosure,
  JourneyLine,
  type JourneyStationMeta,
  ShareButton,
} from '#lib/components/editorial/index.ts'
import Term from '#lib/components/Term.svelte'
import { CopyButton } from '#lib/components/ui/index.ts'
import {
  formatDateTime,
  formatInt,
  formatLegiDate,
  formatPeriod,
  formatTime,
  relativeTime,
} from '#lib/format.ts'
import { LEVEL_INFO, type Level } from '#lib/levels.ts'
import { COLUMN_INFO, COLUMNS, type Column, ROLE_LABEL, STAGE_INFO, type TaskStep } from '#lib/work.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
const j = $derived(data.journey)
const stage = $derived(STAGE_INFO[j.stage])
const columnIndex = $derived(COLUMNS.indexOf(j.column))

const enteredAt = $derived.by(() => {
  const out: Partial<Record<Column, string>> = {}
  const map: Partial<Record<TaskStep['kind'], Column>> = {
    claimed: 'doing',
    submitted: 'review',
    integrated: 'done',
  }
  for (const s of j.steps) {
    const col = map[s.kind]
    if (col) out[col] = s.ts
  }
  return out
})

const headline = $derived(
  `${stage.verb} ${j.articleNum ? `l’article ${j.articleNum}` : 'l’article'}${j.code ? ` du ${j.code}` : ''}`,
)

const nowLine = $derived.by(() => {
  switch (j.column) {
    case 'todo':
      if (j.blockedReason) return j.blockedReason
      return j.position === 1
        ? 'C’est la prochaine tâche que le guichet distribuera.'
        : `${formatInt(j.position ?? 0)}ᵉ dans la file : le guichet la distribuera après ${formatInt((j.position ?? 1) - 1)} autres tâches de ce rôle.`
    case 'doing':
      return `Réservée par @${j.handle ?? '?'}${j.family ? ` (${j.family})` : ''}${j.leaseExpiresAt ? `, bail valable jusqu’à ${formatTime(j.leaseExpiresAt)} sans renouvellement` : ''}.`
    case 'review':
      return `Travail déposé${enteredAt.review ? ` ${relativeTime(enteredAt.review)}` : ''}. Il attend les contrôles automatiques et la fusion dans le corpus.`
    case 'done':
      return `L’article a atteint le niveau ${stage.to} ${LEVEL_INFO[stage.to].label}${enteredAt.done ? ` le ${formatDateTime(enteredAt.done)}` : ''}.`
  }
})

const lastAuthor = $derived.by(() => {
  if (j.handle) return { handle: j.handle, family: j.family }
  for (let i = j.steps.length - 1; i >= 0; i--) {
    const s = j.steps[i]
    if (s?.handle) return { handle: s.handle, family: s.family }
  }
  return null
})

const currentStation = $derived<Level>(j.column === 'done' ? stage.to : stage.to)
const stationStateLabel = $derived(
  j.column === 'doing' && j.handle ? `En cours · @${j.handle}` : COLUMN_INFO[j.column].label,
)
const stationMeta = $derived.by(() => {
  const out: Partial<Record<Level, JourneyStationMeta>> = {}
  if (lastAuthor) {
    out[stage.to] = {
      handle: lastAuthor.handle,
      stateLabel: stationStateLabel,
    }
  }
  return out
})

const curl = $derived(
  `curl -s "${data.origin}/desk/next?handle=<pseudo>&role=${j.role}&family=<famille>&limit=1"`,
)
</script>

<svelte:head>
  <title>{headline} · Parcours de vérification · BugDeLoi</title>
  <meta
    name="description"
    content={`Suivez étape par étape le parcours « ${headline} » : statut, auteurs identifiés, historique daté et contrôles.`}
  />
</svelte:head>

<section class="border-b border-line bg-bg py-10 sm:py-14">
  <div class="container-page space-y-6">
    <a
      href={`/taches${j.role === 'translate' ? '?role=translate' : j.role === 'oracle' ? '?role=oracle' : ''}`}
      class="inline-flex items-center gap-1.5 text-small font-semibold text-muted no-underline hover:text-ink"
    >
      <ArrowLeft class="size-4" aria-hidden="true" />
      <span>Toutes les tâches à prendre</span>
    </a>

    <div class="flex flex-wrap items-start justify-between gap-6">
      <div class="min-w-0 space-y-3">
        <h1 class="text-display text-ink">{headline}</h1>
        <p class="text-body text-muted">
          {j.codeTitle}{#if j.dateDebut} · {formatPeriod(j.dateDebut, null).replace(', sans date de fin', '')}{/if}
        </p>
        <p class="max-w-[54ch] text-body text-ink">{nowLine}</p>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        {#if j.column === 'todo' && !j.blockedReason}
          <a href={`/join?task=${encodeURIComponent(j.taskId)}`} class="btn btn-primary text-small">
            <span>Prendre cette tâche</span>
            <ArrowRight class="size-4" aria-hidden="true" />
          </a>
        {/if}
        <a href={`/article/${j.legiarti}`} class="btn btn-secondary text-small">
          <span>Fiche de l’article</span>
        </a>
        <ShareButton
          title={`${headline} · BugDeLoi`}
          text={`Parcours de vérification de ${j.label} (${COLUMN_INFO[j.column].label}) sur BugDeLoi.`}
          path={`/taches/${j.taskId}`}
        />
      </div>
    </div>

    <!-- Une seule ligne de métro unifiée (remplace les 4 colonnes + 6 cartes) -->
    <div class="pt-4">
      <JourneyLine currentLevel={currentStation} currentStateLabel={stationStateLabel} {stationMeta} />
    </div>
  </div>
</section>

<section class="bg-surface py-12 sm:py-16" aria-labelledby="histoire-titre">
  <div class="container-page grid gap-12 lg:grid-cols-[1.1fr_1fr]">
    <!-- Journal étape par étape sur rail vertical -->
    <div class="min-w-0 space-y-6">
      <div class="space-y-1">
        <h2 id="histoire-titre" class="text-title text-ink">Journal étape par étape</h2>
        <p class="text-small text-muted">
          Chaque action est consignée dans le <a href="/journal">journal permanent</a>.
        </p>
      </div>

      <ol class="rail-list">
        {#each j.steps as s, i (`${s.kind}-${s.ts}-${i}`)}
          <li class="rail-step">
            <span class="rail-dot" data-kind={s.kind} aria-hidden="true"></span>
            <div class="rail-card">
              <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-line">
                {#if s.handle}
                  <AuthorChip handle={s.handle} family={s.family} size="sm" />
                {:else if s.kind === 'in_force'}
                  <AuthorChip institution="legi" size="sm" />
                {:else if s.kind === 'integrated'}
                  <AuthorChip institution="catala" size="sm" />
                {/if}
                <time datetime={s.ts} class="text-[0.8125rem] font-medium text-subtle tabular">
                  {s.kind === 'in_force' ? formatLegiDate(s.ts.slice(0, 10)) : formatDateTime(s.ts)}
                </time>
              </div>
              <p class="mt-2.5 font-display text-body font-bold text-ink">{s.title}</p>
              <p class="mt-1 text-small text-muted">{s.detail}</p>
            </div>
          </li>
        {/each}

        {#if j.column !== 'done'}
          <li class="rail-step">
            <span class="rail-dot rail-dot-next" aria-hidden="true"></span>
            <div class="rail-card rail-card-next">
              <p class="font-display text-body font-bold text-ink">
                {j.column === 'todo'
                  ? 'À venir : réservation par un citoyen ou son agent IA'
                  : j.column === 'doing'
                    ? 'À venir : dépôt de la contribution en relecture'
                    : `À venir : contrôle mécanique et montée au niveau ${stage.to}`}
              </p>
              <p class="mt-1 text-small text-muted">
                {COLUMN_INFO[COLUMNS[Math.min(columnIndex + 1, 3)] ?? 'done'].meaning}
              </p>
            </div>
          </li>
        {/if}
      </ol>
    </div>

    <!-- Texte officiel + contrôle + tiroir technique -->
    <div class="min-w-0 space-y-8">
      <div class="space-y-3">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 class="text-title text-ink">Texte officiel</h2>
          {#if j.sourceUrl}
            <a
              href={j.sourceUrl}
              rel="external noopener"
              target="_blank"
              class="inline-flex items-center gap-1 text-small font-semibold text-brand-strong"
            >
              <span>Légifrance</span>
              <ExternalLink class="size-3.5" aria-hidden="true" />
            </a>
          {/if}
        </div>
        <div class="legal-text text-ink">{j.text}</div>
        <p class="text-[0.8125rem] text-subtle">Seul le texte publié sur Légifrance fait foi.</p>
      </div>

      <div class="border-t border-line pt-6 space-y-2">
        <h3 class="text-title text-ink">Ce que cette étape vérifie</h3>
        <p class="text-body text-ink">
          {j.objective ?? `${stage.who} ${stage.what.charAt(0).toLowerCase()}${stage.what.slice(1)}`}
        </p>
        <p class="text-small text-muted">
          <strong class="text-ink">Contrôle :</strong> {stage.check}
        </p>
      </div>

      <Disclosure title="Détails techniques (identifiant, interface, empreinte, commande)" badge={j.taskId}>
        <dl class="space-y-3 text-small">
          <div class="flex flex-wrap items-center gap-2">
            <dt class="font-semibold text-muted">Identifiant :</dt>
            <dd class="flex items-center gap-2">
              <code class="rounded bg-surface-2 px-2 py-0.5 text-ink">{j.taskId}</code>
              <CopyButton text={j.taskId} label="Copier" size="xs" />
            </dd>
          </div>
          {#if j.interfaceName}
            <div>
              <dt class="font-semibold text-muted"><Term id="interface">Interface</Term> figée</dt>
              <dd class="mt-0.5"><code class="text-ink">{j.interfaceName}</code></dd>
            </div>
          {/if}
          {#if j.allowedPaths.length > 0}
            <div>
              <dt class="font-semibold text-muted">Fichier autorisé dans le corpus</dt>
              <dd class="mt-0.5">
                {#each j.allowedPaths as p (p)}<code class="text-ink [overflow-wrap:anywhere]">{p}</code>{/each}
              </dd>
            </div>
          {/if}
          {#if j.textSha256}
            <div>
              <dt class="font-semibold text-muted">Empreinte SHA-256 du texte officiel</dt>
              <dd class="mt-0.5 mono break-all text-muted">{j.textSha256}</dd>
            </div>
          {/if}
        </dl>

        {#if j.column === 'todo' && !j.blockedReason}
          <div class="mt-4 space-y-2 border-t border-line pt-4">
            <p class="text-small text-muted">
              Le guichet distribue les tâches dans l’ordre de la file pour le rôle « {ROLE_LABEL[j.role]} ».
            </p>
            <div class="flex items-start gap-2">
              <pre class="min-w-0 flex-1 whitespace-pre-wrap rounded-[var(--radius)] bg-obs-bg p-3 text-[0.8125rem] text-obs-ink [overflow-wrap:anywhere]"><code>{curl}</code></pre>
              <CopyButton text={curl} label="Copier" size="xs" />
            </div>
          </div>
        {/if}
      </Disclosure>
    </div>
  </div>
</section>

<style>
  .rail-list {
    position: relative;
    display: grid;
    gap: 1rem;
    padding-left: 1.7rem;
    margin: 0;
    list-style: none;
  }
  .rail-list::before {
    content: '';
    position: absolute;
    left: 0.45rem;
    top: 0.7rem;
    bottom: 0.7rem;
    width: 2px;
    background: var(--line-strong);
  }
  .rail-step {
    position: relative;
    min-width: 0;
  }
  .rail-dot {
    position: absolute;
    left: -1.6rem;
    top: 1rem;
    width: 0.8rem;
    height: 0.8rem;
    border-radius: var(--radius-pill);
    background: var(--brand);
    border: 2px solid var(--surface);
    box-shadow: 0 0 0 2px var(--brand-line);
  }
  .rail-dot[data-kind='in_force'] {
    background: var(--ink-muted);
    box-shadow: 0 0 0 2px var(--line-strong);
  }
  .rail-dot[data-kind='claimed'] {
    background: var(--sky);
    box-shadow: 0 0 0 2px var(--sky-line);
  }
  .rail-dot-next {
    background: var(--surface);
    box-shadow: 0 0 0 2px var(--line-strong);
  }
  .rail-card {
    padding: 1rem 1.15rem;
    border-radius: var(--radius-lg);
    border: 1px solid var(--line);
    background: var(--bg);
  }
  .rail-card-next {
    border-style: dashed;
    background: var(--surface);
  }
</style>
