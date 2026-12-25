<script lang="ts">
import { onMount, tick } from 'svelte'
import { resolve } from '$app/paths'
import type { PageProps } from './$types'
import Rejeu from './Rejeu.svelte'
import ScenarioChart from './ScenarioChart.svelte'

type Source = {
  kind?: string
  label: string
  url: string
  articleId?: string
  level?: string
  githubUrl?: string
}
type Fact = {
  id: string
  title: string
  claim: string
  verdict: string
  summary: string
  reasoning: string[]
  missing: string[]
  origin?: string
  relecture?: { statut: string; note: string }
  coverage?: string
  scenario?: { label: string; inputs: Record<string, unknown>; reading: string }
  sources: Source[]
}
type Measure = {
  id: string
  title: string
  theme: string
  summary: string
  status?: string
  modelability?: string
  arguments?: string[]
  sources: Source[]
}

type Scenario = {
  id: string
  title: string
  description: string
  period: string
  cases: Array<{
    id: string
    label: string
    description: string
    inputs: Record<string, unknown>
    reference: number
    proposal: number
    difference: number
  }>
  series: Array<{ id: string; label: string }>
  sources: Source[]
  limitations: string[]
}

let { data }: PageProps = $props()
let scenarios = $derived(data.results.scenarios as Scenario[])
// Snapshot des données et modèles audités pour cette édition du dossier.
const archive =
  'https://github.com/theonaciri/bugdeloi/tree/16b4b6e4053fecd3415ea0eb2f7503eb2e0da4ca/replications/lisnard-2027'
const labels: Record<string, string> = {
  refute: 'Réfuté dans les textes cités',
  partiel: 'Partiellement étayé',
  indetermine: 'Éléments manquants',
  tension: 'Tension, pas incompatibilité',
  confirme: 'Constat étayé',
  a_completer: 'Relecture à compléter',
}
const themeLabels = new Intl.Collator('fr')
let facts = $derived(data.facts.items as Fact[])
let measures = $derived(data.programme.items as Measure[])
let theme = $state('')
let verdict = $state('')
let term = $state('')
let visible = $state(12)
let factLimit = $state(8)
let scenario = $state('')
let themes = $derived([...new Set(measures.map((item) => item.theme))].sort(themeLabels.compare))
let verdicts = $derived([...new Set(facts.map((item) => item.verdict))])
let factList = $derived(facts.filter((item) => !verdict || item.verdict === verdict))
let factCards = $derived(factList.slice(0, factLimit))
let selected = $derived(scenarios.find((item) => item.id === scenario) ?? scenarios[0])
let context = $derived(
  (
    data.contexte as Array<{
      scenarioId: string
      value: number
      unit: string
      year: number
      label: string
      source: string
      url: string
      limit: string
    }>
  ).find((item) => item.scenarioId === selected?.id),
)
const number = new Intl.NumberFormat('fr-FR')
onMount(() => {
  const reveal = async () => {
    const id = window.location.hash.slice(1)
    const index = facts.findIndex((item) => item.id === id)
    if (index < 0 || document.getElementById(id)) return
    verdict = ''
    factLimit = Math.max(factLimit, index + 1)
    await tick()
    document.getElementById(id)?.scrollIntoView()
  }
  void reveal()
  window.addEventListener('hashchange', reveal)
  return () => window.removeEventListener('hashchange', reveal)
})

const normalize = (text: string) =>
  text
    .toLocaleLowerCase('fr')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
let filtered = $derived(
  measures.filter(
    (item) =>
      (!theme || item.theme === theme) &&
      normalize([item.title, item.summary, ...(item.arguments ?? [])].join(' ')).includes(
        normalize(term.trim()),
      ),
  ),
)
const snapshotDate = (value: string) =>
  new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(value))
</script>

<svelte:head>
  <title>Les propositions de David Lisnard à l’épreuve des textes · BugDeLoi</title>
  <meta name="description" content="Sources officielles, cas du Livre noir de la bureaucratie et simulations Catala rejouables. Une étude indépendante de BugDeLoi." />
</svelte:head>

<header class="band-wash border-b border-line">
  <div class="container-wide py-10 sm:py-16">
    <a class="text-sm font-medium text-brand-strong underline" href={resolve('/experiences')}>← Expériences</a>
    <p class="mb-3 mt-7 text-xs font-semibold uppercase tracking-widest text-brand-strong">Dossier civique indépendant · Présidentielle 2027</p>
    <h1 class="max-w-4xl text-4xl tracking-tight text-ink sm:text-6xl">Les propositions de David Lisnard à l’épreuve des textes</h1>
    <p class="mt-5 max-w-[48ch] text-lg leading-relaxed text-muted">Deux questions différentes : les règles se contredisent-elles vraiment ? Et que changerait une mesure, si elle était appliquée comme annoncé ? Voici les textes, les cas et les calculs que chacun peut reprendre.</p>
    <p class="mt-4 text-sm text-muted">Inventaire du {snapshotDate(data.programme.snapshot)} · Relecture des cas du {snapshotDate(data.facts.relecture.date)} · Ni conseil juridique ni prévision de programme</p>
    <nav aria-label="Sommaire du dossier" class="mt-7 flex flex-wrap gap-3">
      <a class="btn btn-primary" href="#enquetes">Lire les enquêtes</a>
      <a class="btn btn-secondary" href="#simuler">Comparer les ménages</a>
      <a class="btn btn-secondary" href="#propositions">Parcourir les propositions</a>
    </nav>
  </div>
</header>

<div class="container-wide pb-16">
  <section class="grid gap-3 border-b border-line py-7 sm:grid-cols-3" aria-label="Périmètre du dossier">
    <div class="rounded-xl border border-line p-4"><strong class="block text-3xl text-ink">{facts.filter((fact) => fact.origin !== 'bugdeloi').length}</strong><span class="text-sm text-muted">cas du Livre noir recensés</span></div>
    <div class="rounded-xl border border-line p-4"><strong class="block text-3xl text-ink">{data.results.scenarios.length}</strong><span class="text-sm text-muted">scénarios Catala distincts</span></div>
    <div class="rounded-xl border border-line p-4"><strong class="block text-3xl text-ink">{measures.length}</strong><span class="text-sm text-muted">propositions, objectifs ou arguments recensés</span></div>
  </section>

  <section id="enquetes" class="scroll-mt-6 border-b border-line py-10 sm:py-14">
    <h2 class="mt-2 text-3xl text-ink sm:text-4xl">Les contradictions alléguées</h2>
    <p class="mt-3 max-w-[48ch] text-muted">Deux prescriptions ne se contredisent que si elles s’appliquent au même objet, au même endroit et à la même date, et qu’aucune solution ne respecte les deux. Un conflit local peut exister même si les textes nationaux sont compatibles.</p>
    <p class="mt-3 max-w-[48ch] text-sm text-muted">{facts.filter((fact) => fact.verdict !== 'a_completer').length}/{facts.length} cas : lecture limitée aux textes cités. Les autres conclusions restent en attente. Les sources ne prouvent pas les témoignages locaux.</p>
    <Rejeu />
    <label class="mt-5 flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm font-semibold text-ink">
      Filtrer par conclusion
      <select class="rounded border border-line bg-surface p-2" bind:value={verdict} onchange={() => { factLimit = 8 }}>
        <option value="">Toutes les conclusions</option>
        {#each verdicts as key (key)}<option value={key}>{labels[key] ?? key}</option>{/each}
      </select>
    </label>
    <div class="mt-5 grid items-start gap-4 lg:grid-cols-2">
      {#each factCards as fact (fact.id)}
        <article id={fact.id} class="scroll-mt-6 rounded-xl border border-line bg-surface p-5">
          <p class="mb-2 inline-flex rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-strong">{labels[fact.verdict] ?? fact.verdict}</p>
          <h3 class="text-xl text-ink"><a href={'#' + fact.id}>{fact.title}</a></h3>
          {#if fact.origin === 'bugdeloi'}<p class="mt-2 text-xs font-semibold uppercase tracking-wide text-muted">Cas BugDeLoi · hors Livre noir</p>{/if}
          <p class="mt-3 text-sm text-muted">{fact.claim}</p>
          <p class="mt-3 font-medium text-ink">{fact.summary}</p>
          {#if fact.relecture}<p class="mt-2 text-xs text-muted">{fact.relecture.note}</p>{/if}
          <details class="mt-4 border-t border-line pt-3">
            <summary class="cursor-pointer font-semibold text-brand-strong">{fact.verdict === 'a_completer' ? 'Ouvrir la source du témoignage' : 'Ouvrir les pièces et le raisonnement'}</summary>
            <ul class="mt-3 list-disc space-y-2 pl-5 text-sm text-muted">
              {#each fact.reasoning as point, i (i)}<li>{point}</li>{/each}
            </ul>
            {#if fact.scenario}
              <div class="mt-4 rounded-lg bg-brand-soft p-3 text-sm text-ink">
                <p class="font-semibold">{fact.scenario.label}</p>
                <p class="mt-1">{fact.scenario.reading}</p>
                <details class="mt-2"><summary class="cursor-pointer">Entrées du cas</summary><pre class="mt-1 overflow-auto text-xs">{JSON.stringify(fact.scenario.inputs, null, 2)}</pre></details>
              </div>
            {/if}
            {#if fact.missing.length}
              <h4 class="mt-4 text-sm font-semibold text-ink">Ce qui pourrait changer la conclusion</h4>
              <ul class="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">{#each fact.missing as item, i (i)}<li>{item}</li>{/each}</ul>
            {/if}
            {#if fact.coverage}<p class="mt-4 text-sm text-muted"><strong>État du corpus au {snapshotDate(data.facts.checkedAt)} :</strong> {fact.coverage}</p>{/if}
            <ul class="mt-4 space-y-1 text-sm">
              {#each fact.sources as source, i (i)}
                <li class="flex flex-wrap gap-x-2">
                  {#if source.kind === 'corpus' && source.articleId}
                    <a class="text-brand-strong underline" href={resolve('/article/[legiarti]', { legiarti: source.articleId })}>{source.label}{source.level ? ' · ' + source.level + ' au relevé' : ''}</a>
                  {:else}
                    <a class="text-brand-strong underline" href={source.url} rel="external">{source.label}</a>
                  {/if}
                  {#if source.githubUrl}<a class="text-brand-strong underline" href={source.githubUrl} rel="external">GitHub</a>{/if}
                </li>
              {/each}
            </ul>
          </details>
        </article>
      {/each}
    </div>
    {#if factLimit < factList.length}
      <button type="button" class="btn btn-secondary mt-4" onclick={() => { factLimit += 8 }}>
        Afficher plus de cas ({factCards.length}/{factList.length})
      </button>
    {/if}
  </section>

  <section id="simuler" class="scroll-mt-6 border-b border-line py-10 sm:py-14">
    <h2 class="mt-2 text-3xl text-ink sm:text-4xl">Qu’est-ce qui changerait pour un ménage ?</h2>
    <p class="mt-3 max-w-[48ch] text-muted">Les sources renseignent les règles, pas les ménages. Les profils ci-dessous sont fictifs. Les résultats, produits par Catala, isolent le prélèvement étudié : ce ne sont ni un gain de pouvoir d’achat global ni un chiffrage national.</p>
    {#if selected}
      <label class="mt-5 flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm font-semibold text-ink">
        Mesure simulée
        <select class="w-full min-w-0 max-w-full rounded border border-line bg-surface p-2 sm:w-auto" value={selected.id} onchange={(event) => { scenario = event.currentTarget.value }}>
          {#each scenarios as item (item.id)}<option value={item.id}>{item.title}</option>{/each}
        </select>
      </label>
      <div class="mt-5 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div class="min-w-0 rounded-xl border border-line p-4 sm:p-5">
          <h3 class="text-xl text-ink">{selected.title}</h3>
          <p class="mb-5 mt-2 text-sm text-muted">{selected.description}</p>
          {#if selected.id === 'csg-salaires'}
            <p class="mb-4 rounded-lg border border-line p-3 text-sm text-muted">
              Ce scénario isole le taux de 6,6 % annoncé le 2 décembre 2026. Le compte rendu de Lyon
              <a class="underline text-brand-strong" href="https://www.unenouvelleenergie.fr/a-lyon-le-souffle-de-lespoir-15-000-francais-reunis-autour-de-david-lisnard/" rel="external">publié le 18 décembre</a>
              évoque une variante à 6,2 %, non simulée ici. Il ne s’agit pas d’un chiffrage actualisé du programme.
            </p>
          {/if}
          {#key selected.id}
            <ScenarioChart cases={selected.cases} unitLabel={'Montants ' + (selected.period === 'event' ? 'par transmission' : 'annuels') + ' · référence ' + data.results.referenceYear} referenceLabel={selected.series.find((s) => s.id === 'reference')?.label ?? 'Référence'} proposalLabel={selected.series.find((s) => s.id === 'proposal')?.label ?? 'Scénario'} />
          {/key}
        </div>
        <aside class="rounded-xl border border-line bg-brand-soft p-5">
          <h3 class="text-lg text-ink">Ce que ce calcul ne dit pas</h3>
          <ul class="mt-3 list-disc space-y-2 pl-5 text-sm text-ink">
            {#each selected.limitations as item, index (index)}<li>{item}</li>{/each}
          </ul>
          <ul class="mt-4 space-y-2 border-t border-line pt-4 text-sm">
            {#each selected.sources as source, index (index)}<li><a class="text-brand-strong underline" href={source.url} rel="external">{source.label}</a></li>{/each}
            <li><a class="text-brand-strong underline" href={archive + '/scenarios'} rel="external">Textes simplifiés, modèles Catala, tests et résultats JSON</a></li>
          </ul>
        </aside>
      </div>
      {#if context}
        <div class="mt-4 rounded-xl border border-line px-4 py-3 text-sm text-muted">
          <p class="font-semibold text-ink">Repère statistique · {context.year}</p>
          <p class="mt-1">{context.label} : <strong class="text-ink">{number.format(context.value)} {context.unit}</strong>.</p>
          <p class="mt-1">{context.limit} <a class="text-brand-strong underline" href={context.url} rel="external">{context.source}</a></p>
        </div>
      {/if}
    {/if}
  </section>

  <section id="propositions" class="scroll-mt-6 border-b border-line py-10 sm:py-14">
    <h2 class="mt-2 text-3xl text-ink sm:text-4xl">Propositions et arguments</h2>
    <p class="mt-3 max-w-[48ch] text-muted">{data.programme.perimeter.summary} Inventaire de travail : ses 175 attributions n’ont pas fait l’objet d’une nouvelle relecture exhaustive.</p>
    <details class="mt-3 text-sm">
      <summary class="cursor-pointer font-semibold text-brand-strong">Périmètre et sources de l’inventaire</summary>
      <ul class="mt-2 list-disc space-y-1 pl-5 text-muted">{#each data.programme.perimeter.notes as note, i (i)}<li>{note}</li>{/each}</ul>
      <ul class="mt-3 space-y-1">{#each data.programme.perimeter.sources as source, i (i)}<li><a class="text-brand-strong underline" href={source.url} rel="external">{source.label}</a></li>{/each}</ul>
    </details>
    <div class="mt-6 flex flex-wrap gap-4">
      <label class="grid gap-1 text-sm font-semibold text-ink">
        Rechercher
        <input type="search" class="min-w-0 rounded border border-line bg-surface p-2" placeholder="Ex. impôt" bind:value={term} oninput={() => { visible = 12 }} />
      </label>
      <label class="grid gap-1 text-sm font-semibold text-ink">
        Thème
        <select class="w-full min-w-0 max-w-full rounded border border-line bg-surface p-2 sm:w-auto" bind:value={theme} onchange={() => { visible = 12 }}>
          <option value="">Tous les thèmes</option>
          {#each themes as name (name)}<option value={name}>{name}</option>{/each}
        </select>
      </label>
    </div>
    <p class="mt-4 text-sm text-muted" aria-live="polite">{Math.min(visible, filtered.length)} affichés sur {filtered.length} résultats</p>
    <ul class="mt-3 divide-y divide-line rounded-xl border border-line">
      {#each filtered.slice(0, visible) as item (item.id)}
        <li class="p-4">
          <p class="text-xs font-semibold uppercase tracking-wide text-brand-strong">{item.theme}{item.status ? ' · ' + item.status : ''}</p>
          <h3 class="mt-1 text-lg text-ink">{item.title}</h3>
          <p class="mt-1 text-sm text-muted">{item.summary}</p>
          {#if item.modelability}<p class="mt-1 text-sm text-ink">Simulation : {item.modelability}</p>{/if}
          <details class="mt-2 text-sm">
            <summary class="cursor-pointer font-semibold text-brand-strong">Sources et arguments</summary>
            {#if item.arguments?.length}
              <ul class="mt-2 list-disc space-y-1 pl-5 text-muted">{#each item.arguments as argument, i (i)}<li>{argument}</li>{/each}</ul>
            {/if}
            <ul class="mt-2 space-y-1">{#each item.sources as source, i (i)}<li><a class="text-brand-strong underline" href={source.url} rel="external">{source.label}</a></li>{/each}</ul>
          </details>
        </li>
      {:else}<li class="p-4 text-sm text-muted">Aucune entrée ne correspond à cette recherche.</li>{/each}
    </ul>
    {#if visible < filtered.length}<button type="button" class="btn btn-secondary mt-4" onclick={() => { visible += 12 }}>Afficher 12 entrées de plus</button>{/if}
  </section>

  <section id="methode" class="py-10 sm:py-14">
    <h2 class="mt-2 text-3xl text-ink sm:text-4xl">Ce que BugDeLoi rend vérifiable</h2>
    <p class="mt-3 max-w-[48ch] text-muted">Le corpus garde les textes en vigueur et leurs versions. Le dossier garde à part les annonces, les observations et les hypothèses. Catala permet de rejouer un résultat sur les mêmes entrées ; il ne décide pas à lui seul quelle lecture du droit est correcte ni si un témoignage s’est produit.</p>
    <ul class="mt-5 flex flex-wrap gap-x-5 gap-y-3 text-sm">
      <li><a class="text-brand-strong underline" href={archive} rel="external">Données, cas et commandes sur GitHub</a></li>
      <li><a class="text-brand-strong underline" href={archive + '/droit-positif'} rel="external">Extraits ERP exécutables en Catala</a></li>
      <li><a class="text-brand-strong underline" href={resolve('/experiences/parlement')}>Tester un amendement</a></li>
      <li><a class="text-brand-strong underline" href={resolve('/anomalies')}>Parcourir les constats du corpus</a></li>
    </ul>
  </section>
</div>
