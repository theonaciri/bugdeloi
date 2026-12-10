<script lang="ts">
import { onDestroy } from 'svelte'
import Term from '#lib/components/Term.svelte'
import {
  applyQuickEdit,
  changedHunk,
  DIAGNOSTIC_LABELS,
  type EditorApiResponse,
  type EditorDiagnostic,
  type EditorPendingResponse,
  type EditorResponse,
  type QuickEdit,
  type TestChange,
  type TestComparison,
} from '#lib/editor-presets.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

// L'état d'édition repart de la version officielle à chaque changement de fichier : un `$derived`
// réassignable garde la saisie jusqu'à la navigation suivante.
let code = $derived(data.official)
let values = $derived.by(() => {
  const initial = $state<Record<string, string>>(
    Object.fromEntries(data.scenario.fields.map((field) => [field.name, field.value])),
  )
  return initial
})
let running = $state(false)
let notice = $derived.by(() => {
  void data.file.path
  return ''
})
let result = $derived.by((): EditorResponse | null => {
  void data.file.path
  return null
})
let resultKey = $derived.by((): string | null => {
  void data.file.path
  return null
})
let editor = $state<HTMLTextAreaElement | null>(null)

const draftKey = $derived(JSON.stringify([data.file.path, code, values]))
const activeResult = $derived(result && resultKey === draftKey ? result : null)
const statusNotice = $derived(
  running
    ? 'Exécution de la version officielle et de votre version dans la sandbox Catala…'
    : activeResult
      ? activeResult.ok
        ? 'Résultats prêts.'
        : 'L’essai n’a pas abouti.'
      : notice,
)
const hunk = $derived(changedHunk(data.official, code))
const modifiedLines = $derived(hunk ? Math.max(hunk.removed.length, hunk.added.length) : 0)

const POLL_INTERVAL_MS = 300
const MAX_POLL_ATTEMPTS = 200
let activeRun: { key: string; controller: AbortController } | null = null

$effect(() => {
  const currentKey = draftKey
  if (activeRun && activeRun.key !== currentKey) {
    activeRun.controller.abort()
  }
})

onDestroy(() => {
  activeRun?.controller.abort()
})

function isPendingResponse(body: EditorApiResponse | null): body is EditorPendingResponse {
  return Boolean(body?.ok && 'status' in body && body.status === 'pending')
}

function waitMs(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

const CHANGE_LABELS: Record<TestChange, string> = {
  cassé: 'Cassé',
  nouveau: 'Nouveau',
  réparé: 'Réparé',
  retiré: 'Retiré',
  échec_inchangé: 'Échec inchangé',
  inchangé: 'Inchangé',
}

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const seconds = (ms: number) => `${nf.format(ms / 1000)} s`

function plural(count: number, one: string, many: string) {
  return `${count} ${count > 1 ? many : one}`
}

function applyEdit(edit: QuickEdit) {
  const next = applyQuickEdit(code, edit)
  if (next === null) {
    notice = `« ${edit.label} » ne s’applique pas : l’extrait visé a déjà été modifié. Rétablissez la version officielle puis réessayez.`
    return
  }
  activeRun?.controller.abort()
  code = next
  if (edit.scenario) Object.assign(values, edit.scenario)
  notice = `Modification appliquée : ${edit.description} À observer : ${edit.watch}`
  result = null
  resultKey = null
}

function reset() {
  activeRun?.controller.abort()
  code = data.official
  for (const field of data.scenario.fields) values[field.name] = field.value
  notice = 'Version officielle rétablie.'
  result = null
  resultKey = null
}

function goToLine(line: number) {
  const area = editor
  if (!area) return
  const lines = area.value.split('\n')
  const start = lines.slice(0, line - 1).reduce((sum, text) => sum + text.length + 1, 0)
  const end = start + (lines[line - 1]?.length ?? 0)
  area.focus()
  area.setSelectionRange(start, end)
  const lineHeight = Number.parseFloat(getComputedStyle(area).lineHeight) || 20
  area.scrollTop = Math.max(0, (line - 4) * lineHeight)
}

async function submit(event: SubmitEvent) {
  event.preventDefault()
  if (running) return
  const sentKey = draftKey
  const sentFile = data.file.path
  const sentCode = code
  const sentScenario = data.scenario.unsupported ? null : { ...values }
  const controller = new AbortController()
  activeRun = { key: sentKey, controller }
  running = true
  result = null
  resultKey = null
  notice = ''
  try {
    const response = await fetch('/editeur/api', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        file: sentFile,
        code: sentCode,
        scenario: sentScenario,
      }),
    })
    const initialBody = (await response.json().catch(() => null)) as EditorApiResponse | null
    let finalStatus = response.status
    let finalBody: EditorResponse | null = null

    if (isPendingResponse(initialBody) && initialBody.jobId) {
      const jobId = initialBody.jobId
      let stillPending = true
      for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
        await waitMs(POLL_INTERVAL_MS, controller.signal)
        const pollResponse = await fetch(`/editeur/api?job=${encodeURIComponent(jobId)}`, {
          signal: controller.signal,
        })
        finalStatus = pollResponse.status
        const pollBody = (await pollResponse.json().catch(() => null)) as EditorApiResponse | null
        if (isPendingResponse(pollBody)) continue
        stillPending = false
        finalBody = pollBody
        break
      }
      if (stillPending) {
        finalBody = {
          ok: false,
          error: 'timeout',
          messages: ['Le suivi de l’essai a expiré. Relancez l’essai.'],
        }
      }
    } else if (!isPendingResponse(initialBody)) {
      finalBody = initialBody
    }

    if (controller.signal.aborted || draftKey !== sentKey) {
      if (!notice && draftKey !== sentKey) {
        notice = 'Le brouillon a changé pendant l’essai : relancez un essai pour voir des résultats à jour.'
      }
      return
    }
    result = finalBody ?? {
      ok: false,
      error: 'failed',
      messages: [`Réponse inattendue du serveur (${finalStatus}).`],
    }
    resultKey = sentKey
    notice = ''
  } catch {
    if (controller.signal.aborted || draftKey !== sentKey) {
      if (!notice && draftKey !== sentKey) {
        notice = 'Le brouillon a changé pendant l’essai : relancez un essai pour voir des résultats à jour.'
      }
      return
    }
    result = { ok: false, error: 'failed', messages: ['Le serveur est injoignable.'] }
    resultKey = sentKey
    notice = ''
  } finally {
    if (activeRun?.controller === controller) {
      activeRun = null
      running = false
    }
  }
}

function fieldId(name: string) {
  return `scenario-${name}`
}

function isDefect(diagnostic: EditorDiagnostic) {
  return diagnostic.kind === 'conflit' || diagnostic.kind === 'vide'
}

const modifiedRun = $derived(activeResult?.ok ? activeResult.modified : null)
const defects = $derived(
  modifiedRun
    ? modifiedRun.tests.flatMap((test) =>
        test.diagnostics.filter(isDefect).map((diagnostic) => ({ test: test.name, diagnostic })),
      )
    : [],
)
const scenarioDefects = $derived(modifiedRun?.scenario?.diagnostics ?? [])
const changedTests = $derived(
  activeResult?.ok ? activeResult.comparison.tests.filter((t) => t.change !== 'inchangé') : [],
)
const stableTests = $derived(
  activeResult?.ok ? activeResult.comparison.tests.filter((t) => t.change === 'inchangé') : [],
)
</script>

<svelte:head>
  <title>Éditeur de loi en ligne · BugDeLoi</title>
  <meta
    name="description"
    content="Modifiez une traduction Catala du corpus BugDeLoi (taux, seuil, règle, exception, test) et comparez les tests, les cas d’oracle et un scénario avant et après, dans une sandbox."
  />
</svelte:head>

<section class="bg-bg">
  <div class="container-wide py-12 sm:py-16">
    <h1 class="max-w-4xl text-4xl tracking-tight text-ink sm:text-5xl">Modifier un article et mesurer l’effet</h1>
    <p class="mt-5 max-w-[54ch] text-lg leading-relaxed text-muted">
      Changez un taux, un seuil, une règle ou une exception dans une traduction <Term id="catala">Catala</Term> du corpus,
      puis comparez la version officielle et la vôtre : tests de l’article, cas d’oracle indépendants et un scénario chiffré.
    </p>
    <ul class="mt-6 max-w-[54ch] space-y-1.5 text-sm text-muted">
      <li>Rien n’est enregistré : votre version ne modifie ni le corpus ni les niveaux de preuve.</li>
      <li>
        Chaque essai s’exécute dans une sandbox sans réseau, en {data.limits.timeoutSeconds} s au plus, avec
        {data.limits.memoryMb} Mo de mémoire et {data.limits.perMinute} essais par minute.
      </li>
      <li>Un écart obtenu ici est une hypothèse de travail, pas un constat publié.</li>
    </ul>
  </div>
</section>

<section class="border-t border-line bg-surface" aria-labelledby="choix-titre">
  <div class="container-wide py-10">
    <h2 id="choix-titre" class="text-2xl text-ink">Choisir un article</h2>
    <div class="mt-6 grid gap-8 lg:grid-cols-12">
      <ul class="divide-y divide-line border-y border-line lg:col-span-7">
        {#each data.presets as preset (preset.id)}
          <li>
            <a
              href={`/editeur?fichier=${encodeURIComponent(preset.file)}`}
              aria-current={preset.file === data.file.path ? 'page' : undefined}
              class="block py-3.5 no-underline hover:bg-bg {preset.file === data.file.path ? 'text-brand-strong' : 'text-ink'}"
            >
              <span class="font-semibold">{preset.title}</span>
              {#if preset.file === data.file.path}<span class="ml-2 text-sm font-medium">(ouvert)</span>{/if}
              <span class="mt-0.5 block text-sm text-muted">{preset.summary}</span>
            </a>
          </li>
        {/each}
      </ul>
      <form method="get" action="/editeur" class="lg:col-span-5">
        <label for="fichier" class="block text-sm font-semibold text-ink">
          Ou une autre traduction du corpus ({data.fileCount} fichiers)
        </label>
        <div class="mt-2 flex flex-col gap-2 sm:flex-row">
          <select
            id="fichier"
            name="fichier"
            class="min-w-0 flex-1 rounded-[var(--radius)] border border-line bg-bg px-3 py-2 text-sm text-ink"
          >
            {#each data.groups as group (group.code)}
              <optgroup label={group.label}>
                {#each group.files as f (f.path)}
                  <option value={f.path} selected={f.path === data.file.path}>{f.label}</option>
                {/each}
              </optgroup>
            {/each}
          </select>
          <button
            type="submit"
            class="cursor-pointer rounded-[var(--radius)] border border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:border-brand hover:text-brand-strong"
          >
            Ouvrir
          </button>
        </div>
        <p class="mt-2 font-mono text-xs text-muted wrap-anywhere">corpus/{data.file.path}</p>
      </form>
    </div>
  </div>
</section>

<form class="border-t border-line bg-bg" aria-labelledby="atelier-titre" onsubmit={submit}>
  <div class="container-wide py-10">
    <h2 id="atelier-titre" class="text-2xl text-ink">{data.preset?.title ?? data.file.label}</h2>

    {#if data.preset}
      <div class="mt-5">
        <p class="text-sm font-semibold text-ink">Modifications rapides</p>
        <div class="mt-2 flex flex-wrap gap-2">
          {#each data.preset.edits as edit (edit.id)}
            <button
              type="button"
              onclick={() => applyEdit(edit)}
              title={edit.description}
              class="cursor-pointer rounded-[var(--radius)] border border-line bg-surface px-3.5 py-1.5 text-sm font-medium text-ink transition hover:border-brand hover:text-brand-strong"
            >
              {edit.label}
            </button>
          {/each}
        </div>
      </div>
    {/if}

    <div class="mt-8 grid gap-8 lg:grid-cols-12">
      <div class="lg:col-span-5">
        <h3 class="text-lg text-ink">Texte de l’article</h3>
        <p class="mt-1 text-sm text-muted">
          Texte cité dans la traduction, identique à la version LEGI visée.
        </p>
        <div class="mt-4 max-h-[44rem] space-y-6 overflow-y-auto rounded-[var(--radius-lg)] border border-line bg-surface p-5">
          {#each data.sections as section (section.legiarti + section.num)}
            <article>
              <h4 class="font-display text-base font-bold text-ink">
                {section.num}
                <a href={`/article/${section.legiarti}`} class="ml-1 font-mono text-xs font-normal">{section.legiarti}</a>
              </h4>
              {#each section.paragraphs as paragraph, i (i)}
                <p class="mt-2 font-law text-[1.0625rem] leading-relaxed text-ink">{paragraph}</p>
              {/each}
              {#if section.notes.length}
                <div class="mt-3 border-t border-line pt-3">
                  <p class="text-xs font-semibold text-muted">Notes d’interface et de traduction (hors texte LEGI)</p>
                  {#each section.notes as note, i (i)}
                    <p class="mt-1.5 text-sm leading-relaxed text-muted">{note}</p>
                  {/each}
                </div>
              {/if}
            </article>
          {:else}
            <p class="text-sm text-muted">Ce fichier ne contient pas de titre d’article reconnu.</p>
          {/each}
        </div>
      </div>

      <div class="lg:col-span-7">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <label for="code" class="text-lg font-semibold text-ink">Traduction Catala modifiable</label>
          <button
            type="button"
            onclick={reset}
            disabled={code === data.official}
            class="cursor-pointer text-sm font-medium text-brand-strong underline disabled:cursor-default disabled:text-muted disabled:no-underline"
          >
            Rétablir la version officielle
          </button>
        </div>
        <p id="code-aide" class="mt-1 text-sm text-muted">
          Fichier complet, texte et blocs ```catala. Taille maximale : {data.limits.maxKio} Kio. Les directives,
          blocs et mots-clés hors liste blanche sont refusés avant l’exécution.
        </p>
        <textarea
          id="code"
          bind:this={editor}
          bind:value={code}
          aria-describedby="code-aide"
          spellcheck="false"
          autocomplete="off"
          wrap="off"
          rows="30"
          class="mt-3 block h-[44rem] w-full resize-y rounded-[var(--radius-lg)] border border-line-strong bg-surface p-4 font-mono text-[0.8125rem] leading-[1.55] text-ink"
        ></textarea>
        <div class="mt-3 text-sm" aria-live="polite">
          {#if hunk}
            <p class="text-ink">
              {plural(modifiedLines, 'ligne modifiée', 'lignes modifiées')} à partir de la
              <button type="button" class="cursor-pointer font-medium text-brand-strong underline" onclick={() => goToLine(hunk.startLine)}>
                ligne {hunk.startLine}
              </button>.
            </p>
            <details class="mt-2">
              <summary class="cursor-pointer text-muted">Voir l’écart avec la version officielle</summary>
              <pre class="mt-2 max-h-64 overflow-auto rounded-[var(--radius)] border border-line bg-surface p-3 font-mono text-xs leading-relaxed">{#each hunk.removed as line, i (i)}<span class="diff-del">- {line}
</span>{/each}{#each hunk.added as line, i (i)}<span class="diff-add">+ {line}
</span>{/each}</pre>
            </details>
          {:else}
            <p class="text-muted">Aucune modification : la version testée est la version officielle.</p>
          {/if}
        </div>
      </div>
    </div>

    <fieldset class="mt-10 border-t border-line pt-8">
      <legend class="sr-only">Scénario</legend>
      <h3 class="text-lg text-ink">Scénario chiffré</h3>
      {#if data.scenario.unsupported}
        <p class="mt-2 max-w-[54ch] text-sm text-muted">{data.scenario.unsupported}</p>
      {:else}
        <p class="mt-1 max-w-[54ch] text-sm text-muted">
          Entrées du champ d’application <code class="font-mono">{data.scenario.scope}</code>, exécuté avec la version
          officielle puis avec la vôtre. Valeurs initiales reprises d’un test de l’article.
        </p>
        <div class="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {#each data.scenario.fields as field (field.name)}
            <div>
              <label for={fieldId(field.name)} class="block font-mono text-xs font-semibold text-ink wrap-anywhere">
                {field.name}
              </label>
              {#if field.kind === 'booléen' || field.kind === 'condition' || field.kind === 'énumération'}
                <select
                  id={fieldId(field.name)}
                  bind:value={values[field.name]}
                  class="mt-1.5 w-full rounded-[var(--radius)] border border-line bg-surface px-3 py-2 text-sm text-ink"
                >
                  {#if field.optional}<option value="">Absent (non fourni)</option>{/if}
                  {#each field.kind === 'énumération' ? field.options : ['vrai', 'faux'] as option (option)}
                    <option value={option}>{option}</option>
                  {/each}
                </select>
              {:else if field.kind === 'date'}
                <input
                  id={fieldId(field.name)}
                  type="date"
                  bind:value={values[field.name]}
                  required={!field.optional}
                  class="mt-1.5 w-full rounded-[var(--radius)] border border-line bg-surface px-3 py-2 text-sm text-ink"
                />
              {:else}
                <input
                  id={fieldId(field.name)}
                  type="text"
                  inputmode={field.kind === 'entier' ? 'numeric' : 'decimal'}
                  bind:value={values[field.name]}
                  required={!field.optional}
                  class="mt-1.5 w-full rounded-[var(--radius)] border border-line bg-surface px-3 py-2 font-mono text-sm text-ink tabular"
                />
              {/if}
              <p class="mt-1 text-xs text-muted">
                {field.type}{field.kind === 'argent' ? ', en euros' : ''}{field.optional ? ', vide si absent' : ''}
              </p>
            </div>
          {/each}
        </div>
      {/if}
    </fieldset>

    <div class="mt-8 flex flex-wrap items-center gap-4 border-t border-line pt-8">
      <button
        type="submit"
        disabled={running}
        class="inline-flex cursor-pointer items-center rounded-[var(--radius)] bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-strong disabled:cursor-wait disabled:opacity-70"
      >
        {running ? 'Exécution en cours…' : 'Tester les modifications'}
      </button>
      <p class="text-sm text-muted">
        {data.oracleCount > 0
          ? `${plural(data.oracleCount, 'cas d’oracle indépendant', 'cas d’oracle indépendants')} exécutés en plus des tests de l’article.`
          : 'Aucun cas d’oracle indépendant pour ce fichier : seuls ses tests sont exécutés.'}
      </p>
    </div>
    <p class="mt-3 max-w-[54ch] text-sm text-ink" role="status" aria-live="polite">{statusNotice}</p>
  </div>
</form>

{#if activeResult}
  <section class="border-t border-line bg-surface" aria-labelledby="resultats-titre">
    <div class="container-wide py-10">
      <h2 id="resultats-titre" class="text-2xl text-ink">Résultats de l’essai</h2>

      {#if !activeResult.ok}
        <div class="mt-5 max-w-[60ch] rounded-[var(--radius-lg)] border border-coral-line bg-coral-soft p-5 text-sm text-ink">
          <p class="font-semibold">
            {activeResult.error === 'rejected'
              ? 'Version refusée avant exécution'
              : activeResult.error === 'unavailable'
                ? 'Sandbox indisponible'
                : activeResult.error === 'timeout'
                  ? 'Délai dépassé'
                  : 'Essai interrompu'}
          </p>
          <ul class="mt-2 list-disc space-y-1 pl-5">
            {#each activeResult.messages as message, i (i)}<li>{message}</li>{/each}
          </ul>
        </div>
      {:else}
        {@const c = activeResult.comparison.counts}
        <p class="mt-3 max-w-[60ch] text-sm text-muted">
          Version officielle : {seconds(activeResult.official.durationMs)}{activeResult.official.cached ? ' (résultat déjà en mémoire)' : ''}.
          Votre version : {activeResult.identical ? 'identique à la version officielle' : seconds(activeResult.modified.durationMs)}.
          {#if activeResult.modified.appendedSkipped}
            Les cas d’oracle et le scénario ne compilent plus avec votre version : seuls les tests du fichier ont été exécutés.
          {/if}
        </p>

        <dl class="mt-6 grid max-w-3xl grid-cols-2 gap-x-6 gap-y-4 border-y border-line py-5 sm:grid-cols-4">
          <div>
            <dt class="text-xs font-medium text-muted">Cassés</dt>
            <dd class="mt-1 font-display text-3xl font-semibold tabular {c['cassé'] > 0 ? 'text-coral' : 'text-ink'}">{c['cassé']}</dd>
          </div>
          <div>
            <dt class="text-xs font-medium text-muted">Nouveaux</dt>
            <dd class="mt-1 font-display text-3xl font-semibold text-ink tabular">{c.nouveau}</dd>
          </div>
          <div>
            <dt class="text-xs font-medium text-muted">Réparés</dt>
            <dd class="mt-1 font-display text-3xl font-semibold text-ink tabular">{c['réparé']}</dd>
          </div>
          <div>
            <dt class="text-xs font-medium text-muted">Inchangés</dt>
            <dd class="mt-1 font-display text-3xl font-semibold text-ink tabular">{c['inchangé'] + c['échec_inchangé']}</dd>
          </div>
        </dl>

        {#if !activeResult.modified.compiled}
          <div class="mt-8">
            <h3 class="text-lg text-ink">Votre version ne compile pas</h3>
            <ul class="mt-3 space-y-3">
              {#each activeResult.modified.compileErrors as diagnostic, i (i)}
                <li class="rounded-[var(--radius)] border border-coral-line bg-surface p-4 text-sm">
                  <p class="font-semibold text-coral">{DIAGNOSTIC_LABELS[diagnostic.kind]}</p>
                  {#if diagnostic.line}
                    <button type="button" class="mt-1 cursor-pointer font-medium text-brand-strong underline" onclick={() => goToLine(diagnostic.line ?? 1)}>
                      Aller à la ligne {diagnostic.line}
                    </button>
                  {/if}
                  {#if diagnostic.excerpt}<pre class="mt-2 overflow-x-auto font-mono text-xs text-ink">{diagnostic.excerpt}</pre>{/if}
                  <p class="mt-2 font-mono text-xs text-muted wrap-anywhere">{diagnostic.message}</p>
                </li>
              {/each}
            </ul>
          </div>
        {/if}

        {#if defects.length || scenarioDefects.some(isDefect)}
          <div class="mt-8">
            <h3 class="text-lg text-ink">Conflits et cas sans règle</h3>
            <p class="mt-1 max-w-[54ch] text-sm text-muted">
              Catala s’arrête quand deux règles s’appliquent à la fois (CONFLIT) ou quand aucune ne s’applique (VIDE).
            </p>
            <ul class="mt-3 space-y-3">
              {#each [...defects, ...scenarioDefects.filter(isDefect).map((diagnostic) => ({ test: 'Scénario chiffré', diagnostic }))] as item, i (i)}
                <li class="rounded-[var(--radius)] border border-coral-line bg-coral-soft p-4 text-sm text-ink">
                  <p class="font-semibold">{DIAGNOSTIC_LABELS[item.diagnostic.kind]}</p>
                  <p class="mt-1">Dans <span class="font-mono">{item.test}</span>{#if item.diagnostic.line}, voir la
                    <button type="button" class="cursor-pointer font-medium text-brand-strong underline" onclick={() => goToLine(item.diagnostic.line ?? 1)}>ligne {item.diagnostic.line}</button>{/if}.</p>
                  {#if item.diagnostic.excerpt}<pre class="mt-2 overflow-x-auto font-mono text-xs">{item.diagnostic.excerpt}</pre>{/if}
                </li>
              {/each}
            </ul>
          </div>
        {/if}

        {#if activeResult.comparison.outputs.length || scenarioDefects.length}
          <div class="mt-8">
            <h3 class="text-lg text-ink">Scénario chiffré : avant et après</h3>
            {#if scenarioDefects.length && !scenarioDefects.some(isDefect)}
              <p class="mt-2 text-sm text-coral">{scenarioDefects[0]?.message}</p>
            {/if}
            {#if activeResult.comparison.outputs.length}
              <div class="mt-3 overflow-x-auto">
                <table class="w-full min-w-[32rem] text-left text-sm">
                  <caption class="sr-only">Sorties du scénario, version officielle et version modifiée</caption>
                  <thead class="border-b border-line text-xs text-muted">
                    <tr>
                      <th scope="col" class="py-2 pr-4 font-medium">Sortie</th>
                      <th scope="col" class="py-2 pr-4 text-right font-medium">Officielle</th>
                      <th scope="col" class="py-2 pr-4 text-right font-medium">Modifiée</th>
                      <th scope="col" class="py-2 font-medium">Écart</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-line">
                    {#each activeResult.comparison.outputs as output (output.name)}
                      <tr class={output.changed ? 'bg-amber-soft' : ''}>
                        <th scope="row" class="py-2 pr-4 font-mono text-xs font-normal text-ink wrap-anywhere">{output.name}</th>
                        <td class="py-2 pr-4 text-right font-mono tabular">{output.before ?? 'Sans valeur'}</td>
                        <td class="py-2 pr-4 text-right font-mono tabular">
                          {output.after ?? (output.status === 'non_calculée' ? 'Non calculée' : 'Sans valeur')}
                        </td>
                        <td class="py-2 font-medium">
                          {output.status === 'non_calculée' ? 'Non calculée' : output.changed ? 'Modifiée' : 'Identique'}
                        </td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            {/if}
          </div>
        {/if}

        {#if activeResult.comparison.tests.length}
          <div class="mt-8">
            <h3 class="text-lg text-ink">Tests et cas d’oracle</h3>
            {#if changedTests.length}
              {@render testTable(changedTests, 'Tests dont le résultat change ou reste en échec')}
            {:else}
              <p class="mt-2 text-sm text-muted">Aucun test ne change de résultat.</p>
            {/if}
            {#if stableTests.length}
              <details class="mt-4">
                <summary class="cursor-pointer text-sm font-medium text-ink">
                  Voir les {plural(stableTests.length, 'test réussi', 'tests réussis')} avant et après
                </summary>
                {@render testTable(stableTests, 'Tests réussis avec les deux versions')}
              </details>
            {/if}
          </div>
        {/if}
      {/if}
    </div>
  </section>
{/if}

{#snippet testTable(tests: TestComparison[], caption: string)}
  <div class="mt-3 overflow-x-auto">
    <table class="w-full min-w-[36rem] text-left text-sm">
      <caption class="sr-only">{caption}</caption>
      <thead class="border-b border-line text-xs text-muted">
        <tr>
          <th scope="col" class="py-2 pr-4 font-medium">Test</th>
          <th scope="col" class="py-2 pr-4 font-medium">Origine</th>
          <th scope="col" class="py-2 pr-4 font-medium">Avant</th>
          <th scope="col" class="py-2 pr-4 font-medium">Après</th>
          <th scope="col" class="py-2 font-medium">Évolution</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-line">
        {#each tests as test (test.origin + test.name)}
          <tr class="align-top">
            <th scope="row" class="py-2 pr-4 font-mono text-xs font-normal text-ink wrap-anywhere">
              {test.name}
              {#each test.diagnostics.filter((d) => d.kind === 'assertion' || d.kind === 'autre') as d, i (i)}
                <span class="mt-1 block font-sans text-xs text-muted">
                  {#if d.obtained}Calculé {d.obtained}, attendu {d.expected}{:else}{d.message}{/if}
                  {#if d.line}
                    {' · '}<button type="button" class="cursor-pointer font-medium text-brand-strong underline" onclick={() => goToLine(d.line ?? 1)}>ligne {d.line}</button>
                  {/if}
                </span>
              {/each}
            </th>
            <td class="py-2 pr-4">{test.origin === 'oracle' ? 'Oracle' : 'Article'}</td>
            <td class="py-2 pr-4">{test.before === null ? 'Non exécuté' : test.before ? 'Réussi' : 'Échoué'}</td>
            <td class="py-2 pr-4">{test.after === null ? 'Non exécuté' : test.after ? 'Réussi' : 'Échoué'}</td>
            <td class="py-2 font-medium {test.change === 'cassé' ? 'text-coral' : test.change === 'réparé' ? 'text-brand-strong' : 'text-ink'}">
              {CHANGE_LABELS[test.change]}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/snippet}

<style>
  .diff-del {
    color: var(--coral);
  }
  .diff-add {
    color: var(--brand-strong);
  }
</style>
