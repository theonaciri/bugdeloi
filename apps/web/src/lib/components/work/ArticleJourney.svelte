<script lang="ts">
import { Bot, Check, Cpu, UserRound } from '@lucide/svelte'
import { Disclosure, StageIllustration } from '#lib/components/editorial/index.ts'
import Term from '#lib/components/Term.svelte'
import { formatInt } from '#lib/format.ts'
import { LEVEL_INFO, LEVEL_RANK, type Level, type LevelCounts, levelSlug } from '#lib/levels.ts'
import { type Actor, type BoardLane, STAGE_INFO, STAGES, type Stage } from '#lib/work.ts'

/**
 * Le parcours d'un article, de son texte officiel à la relecture signée : six étapes illustrées,
 * claires et interactives. En mode complet, chaque étape résume l'essentiel en une phrase ;
 * cliquer sur une étape ouvre le détail (qui agit, contrôle mécanique, tâches disponibles).
 */
let {
  levels,
  lanes = [],
  articleLevel = null,
  activeStage = null,
  showCounts = true,
  compact = false,
}: {
  levels: LevelCounts
  lanes?: BoardLane[]
  articleLevel?: Level | null
  activeStage?: Stage | null
  showCounts?: boolean
  compact?: boolean
} = $props()

const STATE_LABEL = {
  passed: 'Franchie',
  current: 'Étape de cette tâche',
  next: 'Suivante',
  future: 'À venir',
} as const

type Station = {
  key: Stage | 'texte'
  verb: string
  plainSummary: string
  level: Level
  actor: Actor
  who: string
  what: string
  check: string
  termId: string | null
}

const PLAIN_SUMMARY: Record<Stage | 'texte', string> = {
  texte: 'Texte officiel importé chaque nuit depuis Légifrance.',
  analyse: 'On trie ce qui est calculable et on fixe les entrées.',
  traduction: 'La règle devient un programme Catala exécutable.',
  oracles: 'Testé à l’aveugle contre des sources officielles.',
  epreuve: 'Comparaison massive à un autre calculateur et chasse aux contre-exemples.',
  relecture: 'Un juriste identifié relit et signe l’interprétation.',
}

const stations: Station[] = [
  {
    key: 'texte',
    verb: 'Importer',
    plainSummary: PLAIN_SUMMARY.texte,
    level: 'N0',
    actor: 'machine',
    who: 'Un programme automatique, chaque nuit',
    what: 'Importe le texte officiel de chaque article depuis la base publique LEGI (DILA).',
    check:
      'L’identifiant officiel et l’empreinte numérique du texte sont enregistrés afin de détecter toute modification.',
    termId: 'legi',
  },
  ...STAGES.map((s) => {
    const i = STAGE_INFO[s]
    return {
      key: s,
      verb: i.verb,
      plainSummary: PLAIN_SUMMARY[s],
      level: i.to,
      actor: i.actor,
      who: i.who,
      what: i.what,
      check: i.check,
      termId:
        s === 'analyse' ? 'analyse' : s === 'traduction' ? 'traduction' : s === 'oracles' ? 'oracle' : null,
    }
  }),
]

const actorIcon = { machine: Cpu, agent: Bot, humain: UserRound } as const

let selectedKey = $state<Station['key']>('traduction')

const selectedStation = $derived(stations.find((s) => s.key === selectedKey) ?? stations[0])
const selectedLane = $derived(
  selectedStation && selectedStation.key !== 'texte'
    ? lanes.find((l) => l.stage === selectedStation.key)
    : undefined,
)

function lane(stage: Station['key']): BoardLane | undefined {
  return lanes.find((l) => l.stage === stage)
}

function stateOf(st: Station): 'passed' | 'current' | 'next' | 'future' | null {
  if (!articleLevel) return null
  const rank = LEVEL_RANK[articleLevel === 'REF' ? 'N0' : articleLevel]
  if (st.key === activeStage) return 'current'
  if (LEVEL_RANK[st.level] <= rank) return 'passed'
  if (LEVEL_RANK[st.level] === rank + 1) return 'next'
  return 'future'
}
</script>

<div class="space-y-6">
  <ol class="journey" class:compact aria-label="Les six étapes de formalisation d’un article">
    {#each stations as st, i (st.key)}
      {@const l = st.key === 'texte' ? undefined : lane(st.key)}
      {@const state = stateOf(st)}
      {@const open = st.key === 'texte' || STAGE_INFO[st.key].open}
      {@const isSelected = !compact && selectedKey === st.key}
      <li
        class="station"
        data-state={state ?? undefined}
        data-selected={isSelected ? 'true' : undefined}
        aria-current={state === 'current' ? 'step' : undefined}
      >
        {#if !compact}
          <button
            type="button"
            class="station-card"
            aria-pressed={isSelected}
            onclick={() => (selectedKey = st.key)}
          >
            <div class="station-top">
              <StageIllustration kind={st.key} size={46} />
              <span class="step-badge lvl-bg-{levelSlug(st.level)}">{st.level}</span>
            </div>
            <h3 class="mt-3 font-display text-[1.08rem] font-bold leading-tight text-ink">
              {i + 1}. {st.verb}
            </h3>
            <p class="mt-1.5 text-[0.82rem] leading-snug text-muted">{st.plainSummary}</p>
            {#if showCounts}
              <p class="station-foot tabular">
                {#if st.key === 'texte'}
                  <strong>{formatInt(levels.N0)}</strong> à ce stade
                {:else if l && open}
                  <strong>{formatInt(l.counts.done)}</strong> franchis
                  {#if l.counts.todo > 0}
                    · <span class="text-brand-strong">{formatInt(l.counts.todo)} à prendre</span>
                  {/if}
                {:else if l}
                  <span class="text-subtle">Bientôt ouverte</span>
                {/if}
              </p>
            {/if}
          </button>
        {:else}
          <div class="compact-card">
            <div class="flex items-center justify-between gap-2">
              <StageIllustration kind={st.key} size={36} />
              <span class="step-badge lvl-bg-{levelSlug(st.level)}">{st.level}</span>
            </div>
            <p class="mt-2 font-display text-sm font-bold text-ink">{st.verb}</p>
            {#if state}
              <p class="state-chip" data-state={state}>
                {#if state === 'passed'}<Check class="size-3" aria-hidden="true" />{/if}
                <span>{STATE_LABEL[state]}</span>
              </p>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ol>

  {#if !compact && selectedStation}
    {@const SelectedIcon = actorIcon[selectedStation.actor]}
    {@const isOpen = selectedStation.key === 'texte' || STAGE_INFO[selectedStation.key].open}
    <div class="detail-panel" aria-live="polite">
      <div class="flex flex-wrap items-start gap-4 sm:gap-5">
        <StageIllustration kind={selectedStation.key} size={60} />
        <div class="min-w-0 flex-1 space-y-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="step-badge lvl-bg-{levelSlug(selectedStation.level)}">
              {selectedStation.level} · {LEVEL_INFO[selectedStation.level].label}
            </span>
            <span class="pill pill-neutral">
              <SelectedIcon class="size-3.5" aria-hidden="true" />
              <span>{selectedStation.who}</span>
            </span>
          </div>
          <h3 class="font-display text-xl font-bold text-ink sm:text-2xl">
            {#if selectedStation.termId}
              <Term id={selectedStation.termId}>{selectedStation.verb}</Term>
            {:else}
              {selectedStation.verb}
            {/if}
          </h3>
          <p class="max-w-[66ch] text-[0.96rem] leading-relaxed text-ink">{selectedStation.what}</p>
        </div>

        {#if showCounts}
          <div class="detail-kpi">
            {#if selectedStation.key === 'texte'}
              <span class="detail-num tabular">{formatInt(levels.N0)}</span>
              <span class="text-xs text-muted">articles au stade N0</span>
            {:else if selectedLane && isOpen}
              <span class="detail-num tabular">{formatInt(selectedLane.counts.done)}</span>
              <span class="text-xs text-muted">articles ont franchi cette étape</span>
              {#if selectedLane.counts.todo > 0}
                <a
                  href={`/taches?role=${STAGE_INFO[selectedStation.key].roles[0] ?? 'analyst'}`}
                  class="mt-2 inline-flex text-xs font-bold text-brand-strong"
                >
                  Voir les {formatInt(selectedLane.counts.todo)} tâches à prendre →
                </a>
              {/if}
            {:else if selectedLane}
              <span class="detail-num tabular">{formatInt(selectedLane.waiting)}</span>
              <span class="text-xs text-muted">articles en attente de cette étape</span>
            {/if}
          </div>
        {/if}
      </div>

      <Disclosure title="Comment le contrôle garantit ce niveau (détail technique)" badge={selectedStation.level} class="mt-4">
        <p class="text-sm leading-relaxed text-muted">
          <strong class="text-ink">Contrôle mécanique ou humain :</strong> {selectedStation.check}
        </p>
        {#if selectedStation.key !== 'texte' && STAGE_INFO[selectedStation.key].task}
          {@const task = STAGE_INFO[selectedStation.key].task}
          <dl class="mt-3 grid gap-3 text-xs sm:grid-cols-2">
            <div>
              <dt class="font-bold uppercase tracking-wide text-subtle">Fichier produit</dt>
              <dd class="mt-1"><code class="rounded bg-surface-2 px-1.5 py-0.5 text-ink">{task?.file}</code></dd>
            </div>
            <div>
              <dt class="font-bold uppercase tracking-wide text-subtle">Refusé automatiquement</dt>
              <dd class="mt-1 text-muted">{task?.refused}</dd>
            </div>
          </dl>
        {/if}
      </Disclosure>
    </div>
  {/if}
</div>

<style>
  .journey {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 0.75rem;
  }
  .station {
    min-width: 0;
  }
  .station-card {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    text-align: left;
    padding: 1rem;
    border-radius: var(--radius-lg);
    border: 1.5px solid var(--line);
    background: var(--surface);
    box-shadow: var(--shadow-xs);
    cursor: pointer;
    transition:
      border-color 150ms ease,
      transform 160ms cubic-bezier(0.16, 1, 0.3, 1),
      box-shadow 160ms ease;
  }
  .station-card:hover {
    border-color: var(--brand-line);
    transform: translateY(-2px);
    box-shadow: var(--shadow);
  }
  .station[data-selected='true'] .station-card {
    border-color: var(--brand);
    background: color-mix(in oklab, var(--brand-soft) 32%, var(--surface));
    box-shadow: 0 10px 24px -14px rgb(13 122 86 / 0.4);
  }
  .station-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .step-badge {
    display: inline-flex;
    align-items: center;
    padding: 0.2rem 0.55rem;
    border-radius: var(--radius-pill);
    font-size: 0.72rem;
    font-weight: 800;
    line-height: 1.1;
  }
  .station-foot {
    margin-top: auto;
    padding-top: 0.75rem;
    border-top: 1px dashed var(--line);
    font-size: 0.75rem;
    color: var(--ink-muted);
  }
  .station-foot strong {
    color: var(--ink);
  }
  .compact-card {
    height: 100%;
    padding: 0.85rem;
    border-radius: var(--radius-lg);
    border: 1.5px solid var(--line);
    background: var(--surface);
  }
  .station[data-state='passed'] .compact-card {
    border-color: var(--brand-line);
    background: color-mix(in oklab, var(--brand-soft) 40%, var(--surface));
  }
  .station[data-state='current'] .compact-card {
    border-color: var(--brand);
    border-width: 2px;
    background: var(--brand-soft);
    box-shadow: var(--shadow);
  }
  .station[data-state='future'] .compact-card {
    border-style: dashed;
    background: var(--bg);
  }
  .state-chip {
    margin-top: 0.45rem;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--ink-muted);
  }
  .state-chip[data-state='passed'] {
    color: var(--brand-strong);
  }
  .state-chip[data-state='current'] {
    color: var(--brand-strong);
  }
  .detail-panel {
    padding: 1.35rem 1.5rem;
    border-radius: var(--radius-xl);
    border: 1.5px solid var(--brand-line);
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .detail-kpi {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding: 0.9rem 1.1rem;
    border-radius: var(--radius-lg);
    background: var(--bg);
    border: 1px solid var(--line);
    min-width: 11.5rem;
  }
  .detail-num {
    font-family: var(--font-display);
    font-size: 1.85rem;
    font-weight: 800;
    line-height: 1;
    color: var(--ink);
  }

  @media (max-width: 68rem) {
    .journey {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
  @media (max-width: 40rem) {
    .journey {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
