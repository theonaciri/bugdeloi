<script lang="ts">
import { ArrowLeft, CircleCheck, CircleDot, ExternalLink, Hourglass, Inbox } from '@lucide/svelte'
import { AuthorChip, Disclosure, ShareBar, StageIllustration } from '#lib/components/editorial/index.ts'
import Term from '#lib/components/Term.svelte'
import { CopyButton } from '#lib/components/ui/index.ts'
import ArticleJourney from '#lib/components/work/ArticleJourney.svelte'
import { formatDateTime, formatInt, formatLegiDate, formatTime, relativeTime } from '#lib/format.ts'
import { emptyLevelCounts, LEVEL_INFO } from '#lib/levels.ts'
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

const StatusIcon = $derived({ todo: Inbox, doing: CircleDot, review: Hourglass, done: CircleCheck }[j.column])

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

const stepTone: Record<TaskStep['kind'], string> = {
  in_force: 'neutral',
  claimed: 'sky',
  released: 'amber',
  expired: 'amber',
  submitted: 'amber',
  integrated: 'emerald',
}

const curl = $derived(
  `curl -s "${data.origin}/desk/next?handle=<pseudo>&role=${j.role}&family=<famille>&limit=1"`,
)
</script>

<svelte:head>
  <title>{headline} · Parcours de vérification · BugDeLoi</title>
  <meta
    name="description"
    content={`Suivez étape par étape le parcours de vérification « ${headline} » : statut, auteurs identifiés, historique daté et contrôles.`}
  />
</svelte:head>

<!-- En-tête clair & coloré -->
<section class="band-wash border-b border-line">
  <div class="container-wide py-10 sm:py-12">
    <a
      href={`/taches${j.role === 'translate' ? '?role=translate' : j.role === 'oracle' ? '?role=oracle' : ''}`}
      class="inline-flex items-center gap-1.5 text-sm font-semibold text-muted no-underline hover:text-ink"
    >
      <ArrowLeft class="size-4" aria-hidden="true" /> Toutes les tâches à prendre
    </a>

    <div class="mt-6 grid gap-6 lg:grid-cols-[1fr_auto] lg:items-start">
      <div class="flex min-w-0 items-start gap-4 sm:gap-5">
        <StageIllustration kind={j.stage} size={64} />
        <div class="min-w-0 space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="status-pill status-{j.column}">
              <StatusIcon class="size-4" aria-hidden="true" />
              <span>{COLUMN_INFO[j.column].label}</span>
            </span>
            <span class="pill pill-neutral">
              {stage.from} → {stage.to} {LEVEL_INFO[stage.to].label}
            </span>
          </div>

          <h1 class="text-[2rem] leading-[1.06] text-ink sm:text-[2.9rem]">{headline}</h1>

          <p class="text-[0.96rem] text-muted">
            {j.codeTitle}
            {#if j.dateDebut}· version en vigueur depuis le {formatLegiDate(j.dateDebut)}{/if}
          </p>

          <div class="flex flex-wrap items-center gap-3 pt-1">
            {#if lastAuthor}
              <AuthorChip
                handle={lastAuthor.handle}
                family={lastAuthor.family}
                roleLabel={j.column === 'doing' ? 'En cours dessus' : 'Dernier contributeur'}
              />
            {/if}
            <ShareBar
              title={`${headline} · BugDeLoi`}
              text={`Suivez le parcours de vérification de ${j.label} (${COLUMN_INFO[j.column].label}) sur BugDeLoi.`}
              path={`/taches/${j.taskId}`}
              compact
            />
            <a href={`/article/${j.legiarti}`} class="text-sm font-bold text-brand-strong">
              Fiche de l’article →
            </a>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>

<!-- 1. Progression visuelle en 4 étapes + état en clair -->
<section class="bg-bg py-12" aria-labelledby="statut-titre">
  <div class="container-wide space-y-8">
    <div class="space-y-2">
      <h2 id="statut-titre" class="text-[1.6rem] sm:text-[2rem]">Où en est cette vérification</h2>
      <p class="max-w-[72ch] text-[1.02rem] leading-relaxed text-ink">
        {nowLine}
      </p>
    </div>

    <ol class="track">
      {#each COLUMNS as col, i (col)}
        {@const state = i < columnIndex ? 'past' : i === columnIndex ? 'current' : 'future'}
        <li class="track-col" data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
          <div class="flex items-center justify-between gap-2">
            <span class="track-label">{i + 1}. {COLUMN_INFO[col].label}</span>
            {#if state === 'past'}
              <span class="pill pill-emerald">Franchie</span>
            {:else if state === 'current'}
              <span class="pill pill-sky">Actuelle</span>
            {:else}
              <span class="pill pill-neutral">À venir</span>
            {/if}
          </div>

          {#if state === 'current'}
            <div class="track-card">
              <p class="font-display text-base font-bold text-ink">{j.label}</p>
              {#if j.column === 'doing' && j.handle}
                <div class="mt-2">
                  <AuthorChip handle={j.handle} family={j.family} size="sm" />
                </div>
              {/if}
            </div>
          {:else if state === 'past' && enteredAt[col]}
            <p class="text-xs font-semibold text-brand-strong tabular">{formatDateTime(enteredAt[col])}</p>
          {/if}

          <p class="track-meaning">{COLUMN_INFO[col].meaning}</p>
        </li>
      {/each}
    </ol>

    <!-- Place dans le parcours complet de l'article -->
    <div class="space-y-3 pt-4">
      <h2 class="text-[1.4rem] sm:text-[1.7rem]">Parcours complet de l’article ({stage.from} → N5)</h2>
      <ArticleJourney levels={emptyLevelCounts()} articleLevel={j.articleLevel} activeStage={j.stage} showCounts={false} compact />
    </div>
  </div>
</section>

<!-- 2. Frise chronologique façon faqt.fr + texte officiel -->
<section class="border-t border-line bg-surface py-12 sm:py-14" aria-labelledby="histoire-titre">
  <div class="container-wide grid gap-10 lg:grid-cols-[1.15fr_1fr]">
    <div class="min-w-0 space-y-6">
      <div class="space-y-1.5">
        <h2 id="histoire-titre" class="text-[1.6rem] sm:text-[2rem]">Journal étape par étape</h2>
        <p class="text-sm text-muted">
          Chaque action est enregistrée publiquement dans le <a href="/journal">journal permanent</a>.
        </p>
      </div>

      <ol class="faqt-timeline">
        {#each j.steps as s, i (`${s.kind}-${s.ts}-${i}`)}
          {@const tone = stepTone[s.kind]}
          <li class="tl-step">
            <span class="tl-node" data-tone={tone} aria-hidden="true"></span>
            <div class="tl-card">
              <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-line">
                {#if s.handle}
                  <AuthorChip handle={s.handle} family={s.family} size="sm" />
                {:else if s.kind === 'in_force'}
                  <AuthorChip institution="legi" size="sm" />
                {:else if s.kind === 'integrated'}
                  <AuthorChip institution="catala" size="sm" />
                {/if}
                <time datetime={s.ts} class="text-xs font-semibold text-subtle tabular">
                  {s.kind === 'in_force' ? formatLegiDate(s.ts.slice(0, 10)) : formatDateTime(s.ts)}
                </time>
              </div>
              <p class="mt-2.5 font-display text-base font-bold text-ink">{s.title}</p>
              <p class="mt-1 text-sm leading-relaxed text-muted">{s.detail}</p>
            </div>
          </li>
        {/each}

        {#if j.column !== 'done'}
          <li class="tl-step">
            <span class="tl-node" data-tone="next" aria-hidden="true"></span>
            <div class="tl-card tl-card-next">
              <p class="text-xs font-bold uppercase tracking-wide text-subtle">Prochaine étape attendue</p>
              <p class="mt-1 font-display text-base font-bold text-ink">
                {j.column === 'todo'
                  ? 'Réservation par un citoyen ou son agent IA'
                  : j.column === 'doing'
                    ? 'Dépôt de la contribution en relecture'
                    : `Contrôle mécanique et montée au niveau ${stage.to}`}
              </p>
              <p class="mt-1 text-sm text-muted">
                {COLUMN_INFO[COLUMNS[Math.min(columnIndex + 1, 3)] ?? 'done'].meaning}
              </p>
            </div>
          </li>
        {/if}
      </ol>
    </div>

    <div class="min-w-0 space-y-6">
      <div class="rounded-[var(--radius-xl)] border border-line bg-bg p-6">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-xl font-bold text-ink">Texte officiel de l’article</h2>
          {#if j.sourceUrl}
            <a
              href={j.sourceUrl}
              rel="external noopener"
              target="_blank"
              class="inline-flex items-center gap-1 text-xs font-bold text-brand-strong"
            >
              Légifrance <ExternalLink class="size-3.5" aria-hidden="true" />
            </a>
          {/if}
        </div>
        <blockquote class="legal mt-4">{j.text}</blockquote>
        <p class="mt-3 text-xs text-muted">Seul le texte publié sur Légifrance fait foi.</p>
      </div>

      <div class="rounded-[var(--radius-xl)] border border-line bg-bg p-6 space-y-3">
        <h3 class="font-display text-lg font-bold text-ink">Ce que cette étape vérifie</h3>
        <p class="text-sm leading-relaxed text-ink">
          {j.objective ?? `${stage.who} ${stage.what.charAt(0).toLowerCase()}${stage.what.slice(1)}`}
        </p>
        <p class="text-sm leading-relaxed text-muted">
          <strong class="text-ink">Contrôle :</strong> {stage.check}
        </p>
        {#if j.column === 'todo' && !j.blockedReason}
          <div class="pt-2">
            <a href="/join" class="btn btn-primary text-sm">
              Aider à traiter la file avec mes tokens →
            </a>
          </div>
        {/if}
      </div>

      <Disclosure title="Détails techniques (identifiant, interface, empreinte, commande)" badge={j.taskId}>
        <dl class="space-y-3 text-xs">
          <div class="flex flex-wrap items-center gap-2">
            <dt class="font-bold text-muted">Identifiant :</dt>
            <dd class="flex items-center gap-2">
              <code class="rounded bg-surface-2 px-2 py-0.5 text-ink">{j.taskId}</code>
              <CopyButton text={j.taskId} label="Copier" size="xs" />
            </dd>
          </div>
          {#if j.interfaceName}
            <div>
              <dt class="font-bold text-muted"><Term id="interface">Interface</Term> figée</dt>
              <dd class="mt-0.5"><code class="text-ink">{j.interfaceName}</code></dd>
            </div>
          {/if}
          {#if j.allowedPaths.length > 0}
            <div>
              <dt class="font-bold text-muted">Fichier autorisé dans le corpus</dt>
              <dd class="mt-0.5">
                {#each j.allowedPaths as p (p)}<code class="text-ink [overflow-wrap:anywhere]">{p}</code>{/each}
              </dd>
            </div>
          {/if}
          {#if j.textSha256}
            <div>
              <dt class="font-bold text-muted">Empreinte SHA-256 du texte officiel</dt>
              <dd class="mt-0.5 mono break-all text-muted">{j.textSha256}</dd>
            </div>
          {/if}
        </dl>

        {#if j.column === 'todo' && !j.blockedReason}
          <div class="mt-4 space-y-2 border-t border-line pt-4">
            <p class="text-xs text-muted">
              Le guichet distribue les tâches dans l’ordre de la file pour le rôle « {ROLE_LABEL[j.role]} ».
            </p>
            <div class="flex items-start gap-2">
              <pre class="min-w-0 flex-1 whitespace-pre-wrap rounded-[var(--radius)] bg-obs-bg p-3 text-xs text-obs-ink [overflow-wrap:anywhere]"><code>{curl}</code></pre>
              <CopyButton text={curl} label="Copier" size="xs" />
            </div>
          </div>
        {/if}
      </Disclosure>
    </div>
  </div>
</section>

<style>
  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.34rem 0.85rem;
    border-radius: var(--radius-pill);
    font-family: var(--font-display);
    font-weight: 800;
    font-size: 0.88rem;
  }
  .status-todo {
    background: var(--surface);
    color: var(--ink);
    border: 1.5px solid var(--line-strong);
  }
  .status-doing {
    background: var(--sky);
    color: #ffffff;
  }
  .status-review {
    background: var(--amber);
    color: #ffffff;
  }
  .status-done {
    background: var(--brand);
    color: var(--brand-ink);
  }

  .track {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.85rem;
  }
  .track-col {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    padding: 1rem 1.05rem;
    border-radius: var(--radius-lg);
    border: 1.5px solid var(--line);
    background: var(--surface);
    box-shadow: var(--shadow-xs);
    min-width: 0;
  }
  .track-col[data-state='past'] {
    border-color: var(--brand-line);
    background: color-mix(in oklab, var(--brand-soft) 35%, var(--surface));
  }
  .track-col[data-state='current'] {
    border-color: var(--sky);
    border-width: 2px;
    background: color-mix(in oklab, var(--sky-soft) 55%, var(--surface));
    box-shadow: var(--shadow);
  }
  .track-col[data-state='future'] {
    border-style: dashed;
    background: var(--bg);
  }
  .track-label {
    font-family: var(--font-display);
    font-size: 0.92rem;
    font-weight: 800;
    color: var(--ink);
  }
  .track-card {
    padding: 0.75rem 0.85rem;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-xs);
  }
  .track-meaning {
    margin-top: auto;
    font-size: 0.78rem;
    line-height: 1.48;
    color: var(--ink-muted);
  }

  .faqt-timeline {
    position: relative;
    display: grid;
    gap: 1.15rem;
    padding-left: 1.75rem;
  }
  .faqt-timeline::before {
    content: '';
    position: absolute;
    left: 0.45rem;
    top: 0.75rem;
    bottom: 0.75rem;
    width: 2px;
    background: var(--line-strong);
  }
  .tl-step {
    position: relative;
    min-width: 0;
  }
  .tl-node {
    position: absolute;
    left: -1.65rem;
    top: 1.15rem;
    width: 0.85rem;
    height: 0.85rem;
    border-radius: var(--radius-pill);
    border: 2.5px solid var(--surface);
    background: var(--ink);
    box-shadow: 0 0 0 2px var(--line-strong);
  }
  .tl-node[data-tone='sky'] {
    background: var(--sky-vivid);
  }
  .tl-node[data-tone='amber'] {
    background: var(--amber-vivid);
  }
  .tl-node[data-tone='emerald'] {
    background: var(--brand-vivid);
  }
  .tl-node[data-tone='next'] {
    background: var(--surface);
    border: 2px dashed var(--ink-muted);
    box-shadow: none;
  }
  .tl-card {
    padding: 1rem 1.15rem;
    border-radius: var(--radius-lg);
    border: 1px solid var(--line);
    background: var(--bg);
  }
  .tl-card-next {
    border-style: dashed;
    background: var(--surface);
  }

  .legal {
    max-height: 22rem;
    overflow-y: auto;
    padding: 1rem 1.15rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    font-family: var(--font-law);
    font-size: 1.02rem;
    line-height: 1.7;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  @media (max-width: 60rem) {
    .track {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 38rem) {
    .track {
      grid-template-columns: 1fr;
    }
  }
</style>
