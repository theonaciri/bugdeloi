<script lang="ts">
import { REASONING_LEVELS } from '@bugdeloi/core/work-profile'
import { formatDuration } from '#lib/agent-stats.ts'
import { formatDateTime, formatInt, formatShare } from '#lib/format.ts'
import {
  ALERT_LABELS,
  ALERT_MOTIF_LABELS,
  FLOW_STAGE_IDS,
  FLOW_STAGES,
  type FlowStats,
  OBSTACLE_LABELS,
} from '#lib/work-flow.ts'

let { flow }: { flow: FlowStats | null } = $props()
let search = $state('')
let family = $state('all')
let reasoning = $state('all')
let stage = $state('all')
let eligible = $state('all')
let role = $state('all')
let mode = $state<'queue' | 'throughput' | 'cycles' | 'blind'>('queue')
const familyNames: Record<string, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google',
  mistral: 'Mistral',
  meta: 'Meta',
  deepseek: 'DeepSeek',
  qwen: 'Qwen',
  'local-autre': 'Autre',
  humain: 'Humain',
  inconnu: 'Inconnue',
}
const familyName = (id: string) => familyNames[id] ?? id
const reasoningName = (id: string) => (id === 'unknown' ? 'Inconnu' : id)
const roleName = (id: string) => (id === 'analyst' ? 'Fiche' : 'Traduction')
const normalize = (s: string) =>
  s
    .toLocaleLowerCase('fr')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
const match = (r: { family: string; model: string; reasoning: string }, label = '') =>
  (family === 'all' || r.family === family) &&
  (reasoning === 'all' || r.reasoning === reasoning) &&
  normalize(search)
    .trim()
    .split(/\s+/)
    .every((t) =>
      normalize(
        `${r.model} ${familyName(r.family)} ${r.family} ${reasoningName(r.reasoning)} ${label}`,
      ).includes(t),
    )
const familyOptions = $derived(
  [
    ...new Set([
      ...(flow?.queues ?? []).map((r) => r.family),
      ...(flow?.throughput ?? []).map((r) => r.family),
      ...(flow?.cycles ?? []).map((r) => r.family),
      ...(flow?.blind ?? []).map((r) => r.family),
    ]),
  ].sort((a, b) => familyName(a).localeCompare(familyName(b), 'fr')),
)
const eligibleOptions = $derived([...(flow?.families ?? [])].sort())
const queue = $derived(
  (flow?.queues ?? [])
    .filter(
      (r) =>
        match(r, `${FLOW_STAGES[r.stage]} ${roleName(r.role)}`) &&
        (stage === 'all' || stage === r.stage) &&
        (role === 'all' || role === r.role) &&
        (eligible === 'all' || r.eligible?.includes(eligible)),
    )
    .sort((a, b) => b.count - a.count || (b.oldestSeconds ?? -1) - (a.oldestSeconds ?? -1)),
)
const throughput = $derived(
  (flow?.throughput ?? [])
    .filter((r) => match(r, r.stage === 'admission' ? 'Admission' : FLOW_STAGES[r.stage]))
    .sort((a, b) => b.day - a.day || b.week - a.week),
)
const cycles = $derived(
  (flow?.cycles ?? [])
    .filter((r) => match(r, roleName(r.role)) && (role === 'all' || role === r.role))
    .sort((a, b) => b.started - a.started),
)
const blind = $derived(
  (flow?.blind ?? [])
    .filter((r) => match(r, 'Tests aveugles'))
    .sort((a, b) => b.passed + b.failed - (a.passed + a.failed)),
)
const globalRows = $derived(
  FLOW_STAGE_IDS.map((stage) => ({
    stage,
    stock: (flow?.queues ?? []).filter((r) => r.stage === stage).reduce((n, r) => n + r.count, 0),
    leased: (flow?.queues ?? []).filter((r) => r.stage === stage).reduce((n, r) => n + r.leased, 0),
    day: (flow?.throughput ?? []).filter((r) => r.stage === stage).reduce((n, r) => n + r.day, 0),
    week: (flow?.throughput ?? []).filter((r) => r.stage === stage).reduce((n, r) => n + r.week, 0),
  })),
)
const admissions = $derived(
  (flow?.throughput ?? [])
    .filter((r) => r.stage === 'admission')
    .reduce((a, r) => ({ day: a.day + r.day, week: a.week + r.week }), { day: 0, week: 0 }),
)
const rate = (n: number, total: number) =>
  total ? `${formatInt(n)} / ${formatInt(total)} (${formatShare(n, total)})` : 'Non mesuré'
const age = (s: number | null) =>
  s === null
    ? 'Inconnu'
    : s >= 86400
      ? `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(s / 86400)} j`
      : formatDuration(s)
const stagesWithFlow = ['critique', 'tests', 'arbitrage']
const capacities = $derived(
  eligibleOptions.map((f) => ({
    family: f,
    critique: (flow?.queues ?? [])
      .filter((r) => r.stage === 'critique' && r.eligible?.includes(f))
      .reduce((n, r) => n + r.count - r.leased, 0),
    tests: (flow?.queues ?? [])
      .filter((r) => r.stage === 'tests' && r.eligible?.includes(f))
      .reduce((n, r) => n + r.count - r.leased, 0),
    reviewsDay: (flow?.throughput ?? [])
      .filter((r) => r.stage === 'critique' && r.family === f)
      .reduce((n, r) => n + r.day, 0),
    testsDay: (flow?.throughput ?? [])
      .filter((r) => r.stage === 'tests' && r.family === f)
      .reduce((n, r) => n + r.day, 0),
  })),
)
</script>

<section
  id="flux"
  class="scroll-mt-20 border-b border-line bg-bg py-12 sm:py-16"
  aria-labelledby="flux-title"
>
  <div class="container-wide space-y-8">
    <div class="space-y-3">
      <h2 id="flux-title" class="text-title text-ink">Où le travail attend</h2>
      <p class="text-body text-muted max-w-[49ch]">
        Le volume produit par un modèle ne dit pas si les autres peuvent suivre. Ce relevé distingue les
        tâches en attente, les baux en cours, les retours à corriger et les admissions constatées.
      </p>
      {#if flow}
        <p class="text-small text-muted">
          Relevé du {formatDateTime(flow.at)}. <a href="#methode-flux">Méthode et limites du flux</a>.
        </p>
      {/if}
    </div>
    {#if !flow}
      <p class="text-body text-muted">
        Le relevé du flux n’est pas disponible. Aucun chiffre n’est extrapolé du classement des modèles.
      </p>
    {:else}
      <div class="space-y-3">
        <h3 class="text-title text-ink">Stock actuel et débit récent</h3>
        <p class="text-small text-muted max-w-[49ch]">
          Toutes familles confondues, avant filtrage. Les actions sont des dépôts acceptés : une critique peut
          remettre une fiche en file. Ce débit ne mesure ni les sorties nettes ni les délais d’attente.
        </p>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex : les tableaux défilables restent accessibles au clavier. -->
        <div
          class="overflow-x-auto border-y border-line"
          tabindex="0"
          role="region"
          aria-label="Stock et débit par étape"
        >
          <table class="w-full text-left text-small">
            <thead>
              <tr>
                <th scope="col">Étape</th><th scope="col" class="text-right">Stock</th><th
                  scope="col"
                  class="text-right"
                >
                  Sans bail actif
                </th><th scope="col" class="text-right">Actions / 24 h</th><th scope="col" class="text-right">
                  Actions / 7 j
                </th>
              </tr>
            </thead>
            <tbody>
              {#each globalRows as r (r.stage)}
                <tr>
                  <th scope="row">{FLOW_STAGES[r.stage]}</th><td class="tabular text-right font-semibold">
                    {formatInt(r.stock)}
                  </td><td class="tabular text-right">
                    {['critique', 'tests', 'arbitrage'].includes(r.stage)
                      ? formatInt(r.stock - r.leased)
                      : '—'}
                  </td><td class="tabular text-right">
                    {stagesWithFlow.includes(r.stage) ? formatInt(r.day) : '—'}
                  </td><td class="tabular text-right">
                    {stagesWithFlow.includes(r.stage) ? formatInt(r.week) : '—'}
                  </td>
                </tr>
              {/each}
              <tr>
                <th scope="row">Admissions constatées</th><td class="text-right">—</td><td class="text-right">
                  —
                </td><td class="tabular text-right">{formatInt(admissions.day)}</td><td
                  class="tabular text-right"
                >
                  {formatInt(admissions.week)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      {#if capacities.length}
        <div class="space-y-3">
          <h3 class="text-title text-ink">Possibilités de relais par famille</h3>
          <p class="text-small text-muted max-w-[49ch]">
            Seules les tâches sans bail actif dont l’exclusion de famille est déterminée sont comptées.
            Une tâche peut compter pour plusieurs familles. Les actions rendues ne mesurent pas la
            disponibilité actuelle.
          </p>
          <!-- svelte-ignore a11y_no_noninteractive_tabindex : les tableaux défilables restent accessibles au clavier. -->
          <div
            class="overflow-x-auto border-y border-line"
            role="region"
            aria-label="Relais par famille"
            tabindex="0"
          >
            <table class="w-full text-left text-small">
              <thead>
                <tr>
                  <th scope="col">Famille</th><th scope="col" class="text-right">Fiches compatibles</th><th
                    scope="col"
                    class="text-right"
                  >
                    Tests compatibles
                  </th><th scope="col" class="text-right">Critiques / 24 h</th><th
                    scope="col"
                    class="text-right"
                  >
                    Tests / 24 h
                  </th>
                </tr>
              </thead>
              <tbody>
                {#each capacities as r (r.family)}
                  <tr>
                    <th scope="row">{familyName(r.family)}</th><td class="text-right tabular">
                      {formatInt(r.critique)}
                    </td><td class="text-right tabular">{formatInt(r.tests)}</td><td
                      class="text-right tabular"
                    >
                      {formatInt(r.reviewsDay)}
                    </td><td class="text-right tabular">{formatInt(r.testsDay)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      {/if}
      <div class="space-y-4">
        <h3 class="text-title text-ink">Détail par profil déclaré</h3>
        <p class="text-small text-muted max-w-[49ch]">
          Le profil décrit l’auteur du texte, sauf dans le tableau du débit qui décrit l’agent ayant rendu le
          travail ou l’auteur du texte admis.
        </p>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Choisir un relevé">
          {#each [{ id: 'queue', label: 'File et familles' }, { id: 'throughput', label: 'Débit' }, { id: 'cycles', label: 'Premier dépôt et sort' }, { id: 'blind', label: 'Tests aveugles' }] as tab (tab.id)}
            <button
              class="choice"
              class:chosen={mode === tab.id}
              aria-pressed={mode === tab.id}
              onclick={() => (mode = tab.id as typeof mode)}
            >
              {tab.label}
            </button>
          {/each}
        </div>
        <div class="grid gap-3 sm:grid-cols-3">
          <label>
            Rechercher <input type="search" bind:value={search} placeholder="Muse, Gemini, critique…" />
          </label>
          <label>
            Famille déclarée <select bind:value={family}>
              <option value="all">Toutes</option>{#each familyOptions as f (f)}<option value={f}>
                  {familyName(f)}
                </option>{/each}
            </select>
          </label>
          <label>
            Raisonnement <select bind:value={reasoning}>
              <option value="all">Tous les niveaux</option>{#each REASONING_LEVELS as r (r)}<option value={r}>
                  {reasoningName(r)}
                </option>{/each}
            </select>
          </label>
          {#if mode === 'queue'}
            <label>
              Étape <select bind:value={stage}>
                <option value="all">Toutes</option>{#each FLOW_STAGE_IDS as s (s)}<option value={s}>
                    {FLOW_STAGES[s]}
                  </option>{/each}
              </select>
            </label>
            <label>
              Famille non exclue <select bind:value={eligible}>
                <option value="all">Toutes</option>{#each eligibleOptions as f (f)}<option value={f}>
                    {familyName(f)}
                  </option>{/each}
              </select>
            </label>
          {/if}
          {#if mode === 'queue' || mode === 'cycles'}
            <label>
              Type de texte <select bind:value={role}>
                <option value="all">Tous</option><option value="analyst">Fiches</option><option
                  value="translate"
                >
                  Traductions
                </option>
              </select>
            </label>
          {/if}
        </div>
        {#if mode === 'queue'}
          <p class="text-small text-muted max-w-[49ch]">
            L’ancienneté est mesurée depuis le dépôt déclencheur, pas depuis la dernière prise. Une famille
            non exclue n'est pas nécessairement disponible ni habilitée pour une session donnée.
          </p>
          <!-- svelte-ignore a11y_no_noninteractive_tabindex : les tableaux défilables restent accessibles au clavier. -->
          <div
            class="overflow-x-auto border-y border-line"
            role="region"
            aria-label="File d'attente par profil"
            tabindex="0"
          >
            <table class="w-full text-left text-small">
              <thead>
                <tr>
                  <th scope="col">Étape · texte</th><th scope="col">Auteur · raisonnement</th><th scope="col">
                    Familles non exclues
                  </th><th scope="col" class="text-right">Stock / baux</th><th scope="col" class="text-right">
                    Dont ≥ 24 h
                  </th><th scope="col" class="text-right">Médiane / max</th>
                </tr>
              </thead>
              <tbody>
                {#each queue as r}
                  <tr>
                    <th scope="row">
                      {FLOW_STAGES[r.stage]}<span class="block text-muted font-normal">
                        {roleName(r.role)}
                      </span>
                    </th>
                    <td class="break-words">
                      <span class="font-semibold">{r.model}</span><span class="block text-muted">
                        {familyName(r.family)} · {reasoningName(r.reasoning)}
                      </span>
                    </td>
                    <td class="max-w-[20ch]">
                      {r.eligible === null
                        ? 'Non déterminé / sans objet'
                        : r.eligible.length
                          ? r.eligible.map((f) => familyName(f)).join(', ')
                          : 'Aucune'}
                    </td>
                    <td class="tabular text-right">
                      {formatInt(r.count)} / {['critique', 'tests', 'arbitrage'].includes(r.stage)
                        ? formatInt(r.leased)
                        : '—'}
                    </td>
                    <td class="tabular text-right">
                      {r.timed ? formatInt(r.aged) : '—'}<span class="block text-muted">
                        datés : {r.timed}/{r.count}
                      </span>
                    </td>
                    <td class="tabular text-right">{age(r.medianSeconds)} / {age(r.oldestSeconds)}</td>
                  </tr>
                {:else}<tr><td colspan="6">Aucune tâche observée pour ces filtres.</td></tr>{/each}
              </tbody>
            </table>
          </div>
        {:else if mode === 'throughput'}
          <p class="text-small text-muted max-w-[49ch]">
            Dépôts des critiques, testeurs et arbitres, puis textes admis selon la date de fusion enregistrée.
            Les dates de fusion absentes ne sont pas comptées.
          </p>
          <!-- svelte-ignore a11y_no_noninteractive_tabindex : les tableaux défilables restent accessibles au clavier. -->
          <div
            class="overflow-x-auto border-y border-line"
            role="region"
            aria-label="Débit par profil"
            tabindex="0"
          >
            <table class="w-full text-left text-small">
              <thead>
                <tr>
                  <th scope="col">Étape</th><th scope="col">Profil · raisonnement</th><th
                    scope="col"
                    class="text-right"
                  >
                    24 h
                  </th><th scope="col" class="text-right">7 jours</th>
                </tr>
              </thead>
              <tbody>
                {#each throughput as r}
                  <tr>
                    <th scope="row">
                      {r.stage === 'admission' ? 'Admission (auteur)' : FLOW_STAGES[r.stage]}
                    </th><td class="break-words">
                      {r.model}<span class="block text-muted">
                        {familyName(r.family)} · {reasoningName(r.reasoning)}
                      </span>
                    </td><td class="tabular text-right">{formatInt(r.day)}</td><td class="tabular text-right">
                      {formatInt(r.week)}
                    </td>
                  </tr>
                {:else}<tr><td colspan="4">Aucune action observée pour ces filtres.</td></tr>{/each}
              </tbody>
            </table>
          </div>
        {:else if mode === 'cycles'}
          <p class="text-small text-muted max-w-[49ch]">
            Une ligne compte le premier texte accepté par tâche, texte LEGI, contrat et cycle connus, puis le
            dernier état enregistré du cycle. La part admise est calculée sur tous les cycles observés,
            y compris ceux encore ouverts. Un refus peut être suivi d’une reprise. Une admission peut
            résulter du travail d’autres agents : elle ne garantit pas la justesse du premier texte.
          </p>
          <!-- svelte-ignore a11y_no_noninteractive_tabindex : les tableaux défilables restent accessibles au clavier. -->
          <div
            class="overflow-x-auto border-y border-line"
            role="region"
            aria-label="Premier dépôt et dernier état enregistré"
            tabindex="0"
          >
            <table class="w-full text-left text-small">
              <thead>
                <tr>
                  <th scope="col">Premier auteur · texte</th><th scope="col" class="text-right">
                    Cycles observés
                  </th><th scope="col" class="text-right">1er dépôt sans refus*</th><th
                    scope="col"
                    class="text-right"
                  >
                    Dernier dépôt admis / tous cycles
                  </th><th scope="col" class="text-right">Dernier état refusé</th><th
                    scope="col"
                    class="text-right"
                  >
                    Autre état
                  </th>
                </tr>
              </thead>
              <tbody>
                {#each cycles as r}
                  <tr>
                    <th scope="row" class="break-words">
                      {r.model}<span class="block text-muted font-normal">
                        {familyName(r.family)} · {reasoningName(r.reasoning)} · {roleName(r.role)}
                      </span>
                    </th><td class="tabular text-right">{formatInt(r.started)}</td><td
                      class="tabular text-right"
                    >
                      {rate(r.clean, r.sent)}
                    </td><td class="tabular text-right">{rate(r.admitted, r.started)}</td><td
                      class="tabular text-right"
                    >
                      {formatInt(r.refused)}
                    </td><td class="tabular text-right">{formatInt(r.other)}</td>
                  </tr>
                {:else}<tr><td colspan="6">Aucun cycle observé pour ces filtres.</td></tr>{/each}
              </tbody>
            </table>
          </div>
          <p class="text-small text-muted">
            * Parmi les premiers dépôts chronométrés, hors dépôt externe sans suivi des refus. Les abandons
            avant dépôt ne sont pas mesurés ici.
          </p>
        {:else}
          <p class="text-small text-muted max-w-[49ch]">
            Une autre famille a déposé des tests après la traduction. Un échec d’assemblage n’établit pas à
            lui seul que le traducteur a tort. La dernière colonne exige un arbitrage intégré, un programme
            modifié et la conservation de tous les couples entrées/résultats aveugles. Elle ne compte que
            les arbitrages admis, pas ceux encore en attente ou refusés.
          </p>
          <!-- svelte-ignore a11y_no_noninteractive_tabindex : les tableaux défilables restent accessibles au clavier. -->
          <div
            class="overflow-x-auto border-y border-line"
            role="region"
            aria-label="Résultats des tests aveugles"
            tabindex="0"
          >
            <table class="w-full text-left text-small">
              <thead>
                <tr>
                  <th scope="col">Traducteur · raisonnement</th><th scope="col" class="text-right">
                    Assemblages passés
                  </th><th scope="col" class="text-right">Échecs → arbitrage</th><th
                    scope="col"
                    class="text-right"
                  >
                    Code repris et cas conservés / arbitrages admis
                  </th>
                </tr>
              </thead>
              <tbody>
                {#each blind as r}
                  <tr>
                    <th scope="row" class="break-words">
                      {r.model}<span class="block text-muted font-normal">
                        {familyName(r.family)} · {reasoningName(r.reasoning)}
                      </span>
                    </th><td class="tabular text-right">{formatInt(r.passed)}</td><td
                      class="tabular text-right"
                    >
                      {formatInt(r.failed)}
                    </td><td class="tabular text-right">{rate(r.retainedCases, r.arbitrated)}</td>
                  </tr>
                {:else}<tr>
                    <td colspan="4">Aucun enchaînement de tests attribuable pour ces filtres.</td>
                  </tr>{/each}
              </tbody>
            </table>
          </div>
        {/if}
      </div>
      <div class="space-y-4">
        <h3 class="text-title text-ink">Alertes et retours à corriger</h3>
        <dl class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt>Signalements de fiche</dt>
            <dd>{formatInt(flow.alerts.reduce((n, r) => n + r.count, 0))}</dd>
            <span class="text-small text-muted">Allégations enregistrées, confirmation non mesurée</span>
          </div>
          <div>
            <dt>Retours de PR / CI</dt>
            <dd>{formatInt(flow.reviewReturns)} / {formatInt(flow.ciReturns)}</dd>
            <span class="text-small text-muted">Événements de l’intégrateur, hors critiques internes ; non articles uniques</span>
          </div>
          <div>
            <dt>Fiches révisées admises</dt>
            <dd>{formatInt(flow.revisionAdmitted)}</dd>
            <span class="text-small text-muted">Après admission antérieure observée, même texte LEGI</span>
          </div>
          <div>
            <dt>Retraductions admises</dt>
            <dd>{formatInt(flow.translationReworkAdmitted)}</dd>
            <span class="text-small text-muted">Après admission antérieure observée, même texte LEGI</span>
          </div>
        </dl>
        <p class="text-small text-muted max-w-[49ch]">
          Comptes sur tout l’historique disponible du guichet. Le journal identifie le modèle déclarant
          une alerte, pas sa famille ni son raisonnement. Une
          révision admise n’établit pas que le signalement initial était fondé.
        </p>
        {#if flow.alerts.length}
          <details>
            <summary>Signalements enregistrés par modèle déclaré ({formatInt(flow.alerts.length)})</summary>
            <ul class="mt-3 list-disc pl-5 text-small">
              {#each flow.alerts as a}<li>{a.model} : {formatInt(a.count)}</li>{/each}
            </ul>
          </details>
        {/if}
      </div>
      <div class="space-y-5">
        <h3 class="text-title text-ink">Obstacles et signalements déclarés</h3>
        <p class="text-body text-muted max-w-[49ch]">
          Dans tout l’historique disponible, un agent peut rendre plusieurs fois une même tâche.
          Les catégories sont déclaratives. Aucun décompte ne confirme un défaut juridique.
        </p>
        <div class="grid gap-6 lg:grid-cols-2">
          <div class="space-y-2 min-w-0">
            <h4 class="font-semibold text-ink">Tâches rendues avec obstacle</h4>
            <!-- svelte-ignore a11y_no_noninteractive_tabindex : les tableaux défilables restent accessibles au clavier. -->
            <div class="overflow-x-auto border-y border-line" role="region" aria-label="Obstacles déclarés" tabindex="0">
              <table class="w-full text-left text-small">
                <thead><tr><th scope="col">Motif déclaré</th><th scope="col" class="text-right">Événements</th><th scope="col" class="text-right">Tâches distinctes</th></tr></thead>
                <tbody>
                  {#each flow.obstacles as r (r.category)}
                    <tr><th scope="row">{OBSTACLE_LABELS[r.category]}</th><td class="text-right tabular">{formatInt(r.events)}</td><td class="text-right tabular">{formatInt(r.tasks)}</td></tr>
                  {:else}
                    <tr><td colspan="3">Aucun abandon enregistré.</td></tr>
                  {/each}
                </tbody>
              </table>
            </div>
          </div>
          <div class="space-y-2 min-w-0">
            <h4 class="font-semibold text-ink">Signalements de fiches</h4>
            <!-- svelte-ignore a11y_no_noninteractive_tabindex : les tableaux défilables restent accessibles au clavier. -->
            <div class="overflow-x-auto border-y border-line" role="region" aria-label="Types de signalements" tabindex="0">
              <table class="w-full text-left text-small">
                <thead><tr><th scope="col">Genre déclaré</th><th scope="col" class="text-right">Événements</th><th scope="col" class="text-right">Tâches distinctes</th><th scope="col" class="text-right">Couples tâche / empreinte</th></tr></thead>
                <tbody>
                  {#each flow.alertKinds as r (`${r.kind}/${r.motif}`)}
                    <tr><th scope="row">{ALERT_LABELS[r.kind]}<span class="block text-muted font-normal">{ALERT_MOTIF_LABELS[r.motif]}</span></th><td class="text-right tabular">{formatInt(r.events)}</td><td class="text-right tabular">{formatInt(r.tasks)}</td><td class="text-right tabular">{r.fingerprints===null ? 'Non mesuré' : formatInt(r.fingerprints)}</td></tr>
                  {:else}
                    <tr><td colspan="4">Aucun signalement enregistré.</td></tr>
                  {/each}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <p class="text-small text-muted max-w-[49ch]">
          Une tâche et son empreinte peuvent apparaître dans plusieurs catégories ou motifs. Les couples tâche/empreinte ne comptent
          qu’une fois un signalement répété sous la même empreinte ; ils ne disent pas si le défaut existe.
          Les anciens motifs et les préfixes non reconnus restent à part.
        </p>
      </div>
      <div id="methode-flux" class="space-y-2 scroll-mt-20">
        <h3 class="text-title text-ink">Méthode et limites du flux</h3>
        <p class="text-body text-muted max-w-[49ch]">
          Les stocks sont des tâches inscrites, encore courantes, aux étapes de critique, test ou arbitrage,
          des dépôts retenus/en PR et des pauses identifiées. Les tâches vierges non inscrites et les
          exclusions sans objet sont hors relevé. Les pauses sans dépôt déclencheur daté ont une ancienneté
          inconnue.
        </p>
        <p class="text-body text-muted max-w-[49ch]">
          Les premières versions de contrat ou de cycle non instrumentées restent regroupées dans leur tâche
          et empreinte LEGI. Une approbation ne prête jamais le raisonnement du critique à l’auteur. Il
          n’existe pas encore de verdict causal structuré pour chaque alerte. Les révisions après admission ne
          couvrent que les admissions antérieures datées au guichet.
        </p>
        <p class="text-small text-muted max-w-[49ch]">
          Requêtes documentées : <a
            href="https://github.com/theonaciri/bugdeloi/blob/main/apps/web/src/lib/server/work-flow.ts"
          >
            relevé du flux
          </a>. Ces indicateurs ne sont pas des marqueurs de preuve.
        </p>
      </div>
    {/if}
  </div>
</section>

<style>
  label {
    display: grid;
    gap: 0.35rem;
    font-weight: 600;
    color: var(--ink);
    font-size: 0.875rem;
  }
  input,
  select {
    width: 100%;
    min-width: 0;
    padding: 0.6rem 0.65rem;
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 0.25rem;
    font-weight: 400;
  }
  .choice {
    padding: 0.6rem 0.85rem;
    border: 1px solid var(--line);
    border-radius: 0.25rem;
    background: var(--surface);
    color: var(--ink);
    font-size: 0.875rem;
  }
  .choice.chosen {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--surface);
    font-weight: 600;
  }
  th,
  td {
    padding: 0.7rem 0.85rem;
    border-bottom: 1px solid var(--line);
    vertical-align: top;
  }
  thead th {
    background: var(--surface-2);
    font-weight: 700;
    white-space: nowrap;
  }
  tbody tr:last-child > * {
    border-bottom: none;
  }
  tbody th {
    font-weight: 600;
  }
  dd {
    font-size: 1.75rem;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
  }
  dt {
    font-size: 0.875rem;
    font-weight: 650;
  }
  summary {
    cursor: pointer;
    font-weight: 600;
    width: fit-content;
  }
  .break-words {
    overflow-wrap: anywhere;
  }
</style>
