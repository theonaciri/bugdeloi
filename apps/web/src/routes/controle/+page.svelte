<script lang="ts">
import { FINDING_SIGNAL_LABEL, type FindingSignal } from '@bugdeloi/core/findings'
import type { DraftFinding, DraftKind } from '@bugdeloi/sweep/text-check'
import { ArrowRight, ChevronDown } from '@lucide/svelte'
import { tick, untrack } from 'svelte'
import { formatInt, formatLegiDate } from '#lib/format.ts'
import { enhance } from '$app/forms'
import type { PageProps } from './$types'

let { data, form }: PageProps = $props()

const KINDS: Record<DraftKind, { title: string; method: string }> = {
  renvoi_abroge: { title: 'Renvoi vers un article qui n’est plus en vigueur', method: 'renvois' },
  renvoi_inconnu: { title: 'Renvoi vers un numéro absent de la base', method: 'renvois' },
  subdivision_inexistante: { title: 'Renvoi vers une subdivision non retrouvée', method: 'subdivisions' },
  subdivision_dupliquee: { title: 'Numérotation répétée', method: 'numerotation' },
  periode_echue: { title: 'Période échue', method: 'periodes' },
  montant_en_francs: { title: 'Montant en francs', method: 'periodes' },
  syntaxe: { title: 'Ponctuation non appariée', method: 'syntaxe' },
  decret: { title: 'Mesure renvoyée à un décret ou à un arrêté', method: 'decrets' },
}
const SIGNAL_PILL: Record<FindingSignal, string> = {
  fort: 'pill-coral',
  moyen: 'pill-amber',
  faible: 'pill-neutral',
}
const CODES = [
  { value: '', label: 'Aucun code en particulier' },
  { value: 'CSS', label: 'Code de la sécurité sociale' },
  { value: 'CGI', label: 'Code général des impôts' },
  { value: 'CCH', label: 'Code de la construction et de l’habitation' },
]
const SOURCES = 'https://github.com/theonaciri/bugdeloi/blob/main/packages/sweep/src'

// Valeur initiale seulement : ensuite la zone de saisie appartient à la personne.
let selectedExample = $state(untrack(() => data.example))
let draft = $state(untrack(() => (form ? form.text : (data.example?.text ?? ''))))
let code = $state<string>(untrack(() => (form ? (form.code ?? '') : (data.example?.code ?? ''))))
let pending = $state(false)
let field = $state<HTMLTextAreaElement>()
let results = $state<HTMLElement>()

const report = $derived(form?.report ?? null)
const tooLong = $derived(draft.length > data.maxLength)
const plural = (n: number, one: string, many: string) => (n > 1 ? many : one)

function fill(example: (typeof data.examples)[number], event: MouseEvent) {
  event.preventDefault()
  selectedExample = example
  draft = example.text
  code = example.code
  field?.focus()
}

const excerptsHidden = (finding: DraftFinding) => finding.occurrences - finding.excerpts.length
</script>

<svelte:head>
  <title>Contrôler un projet de texte · BugDeLoi</title>
  <meta
    name="description"
    content="Collez un projet de loi, de décret ou un amendement : des programmes relèvent les renvois à vérifier, les périodes échues, la ponctuation non appariée et les mesures renvoyées à un décret. Le texte n’est pas enregistré."
  />
</svelte:head>

<header class="band-wash">
  <div class="container-page space-y-4 py-10 sm:py-14">
    <h1 class="text-4xl tracking-tight text-ink sm:text-5xl">Contrôler un projet de texte</h1>
    <p class="max-w-[54ch] text-lg leading-relaxed text-muted">
      Collez un projet de loi, de décret ou un amendement. Des programmes qui lisent les codes en vigueur le relisent et
      relèvent des indices à vérifier.
    </p>
  </div>
</header>

<section class="border-t border-line" aria-label="Texte à contrôler">
  <div class="container-page space-y-6 py-8 sm:py-10">
    <div class="space-y-2">
      <h2 class="font-display text-title font-bold text-ink">Essayer avec un extrait de LEGI</h2>
      <ul class="flex flex-wrap gap-2">
        {#each data.examples as example (example.id)}
          <li>
            <a class="example" href="?exemple={example.id}#texte" onclick={(event) => fill(example, event)}>
              <span class="font-semibold">{example.label}</span>
              <span class="text-small text-muted">Article {example.article}</span>
            </a>
          </li>
        {/each}
      </ul>
      {#if selectedExample}
        <p class="text-small text-muted">
          Extrait recopié de l’article {selectedExample.article}, version du {formatLegiDate(selectedExample.versionStart)}
          (<a href="/article/{selectedExample.legiarti}" class="mono">{selectedExample.legiarti}</a>).
        </p>
      {/if}
    </div>

    <form
      method="POST"
      action="/controle{selectedExample ? `?exemple=${selectedExample.id}` : ''}#resultats"
      enctype="multipart/form-data"
      class="space-y-4"
      use:enhance={() => {
        pending = true
        return async ({ update }) => {
          await update({ reset: false })
          pending = false
          await tick()
          results?.focus()
        }
      }}
    >
      <div class="space-y-1.5">
        <label for="code" class="block font-semibold text-ink">Code que le texte modifie</label>
        <p id="code-aide" class="text-small text-muted">Un renvoi qui ne nomme pas son code est lu dans celui-ci.</p>
        <span class="select-wrap">
          <select id="code" name="code" bind:value={code} aria-describedby="code-aide">
            {#each CODES as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
          </select>
          <ChevronDown class="pointer-events-none absolute right-3 size-4 text-muted" aria-hidden="true" />
        </span>
      </div>

      <div class="space-y-1.5">
        <label for="texte" class="block font-semibold text-ink">Texte du projet</label>
        <p id="texte-aide" class="max-w-[42ch] text-small text-muted">
          Un alinéa par ligne. BugDeLoi lit le texte pour répondre et ne l’enregistre nulle part : ni base, ni fichier, ni
          journal. Il passe par le réseau de Cloudflare, qui relaie le site.
        </p>
        <textarea
          id="texte"
          name="texte"
          rows="14"
          required
          autocomplete="off"
          spellcheck="false"
          bind:this={field}
          bind:value={draft}
          aria-describedby="texte-aide texte-longueur"
          aria-invalid={tooLong}
        ></textarea>
        <p id="texte-longueur" class="tabular text-small" class:text-muted={!tooLong} class:too-long={tooLong}>
          {formatInt(draft.length)} caractères sur {formatInt(data.maxLength)} au plus{tooLong
            ? ' : contrôlez le texte en plusieurs parties.'
            : '.'}
        </p>
      </div>

      <button type="submit" class="btn btn-primary" disabled={pending}>
        {pending ? 'Contrôle en cours…' : 'Contrôler le texte'}
      </button>
    </form>
  </div>
</section>

<div id="resultats" class="scroll-mt-20" bind:this={results} tabindex="-1">
  {#if form?.message}
    <div class="container-page pb-10">
      <p class="refusal" role="alert">{form.message}</p>
    </div>
  {:else if report}
    <section class="border-t border-line bg-surface" aria-labelledby="resultats-titre">
      <div class="container-page space-y-6 py-10">
        <div class="space-y-2">
          <h2 id="resultats-titre" class="text-display text-ink">
            {#if report.findings.length === 0}
              Aucun indice relevé
            {:else}
              {formatInt(report.findings.length + report.omitted)}
              {plural(report.findings.length + report.omitted, 'indice à vérifier', 'indices à vérifier')}
            {/if}
          </h2>
          <p class="max-w-[58ch] text-muted">
            {formatInt(report.stats.paragraphs)}
            {plural(report.stats.paragraphs, 'alinéa lu', 'alinéas lus')} et {formatInt(report.stats.citations)}
            {plural(report.stats.citations, 'renvoi à un article', 'renvois à des articles')}, d’après les codes en vigueur
            au {formatLegiDate(report.asOf)}.
            {#if report.stats.unread > 0}
              {formatInt(report.stats.unread)}
              {plural(report.stats.unread, 'renvoi vise', 'renvois visent')} un texte que la page ne lit pas ou ne dit pas
              quel code il vise.
            {/if}
          </p>
          <p class="max-w-[58ch] text-muted">
            {#if report.findings.length === 0}
              Cela ne montre pas que le texte est exact : les contrôles ne portent que sur les points décrits plus bas.
            {:else}
              Un indice signale un passage à relire. Il peut être voulu par la rédaction.
            {/if}
          </p>
        </div>

        {#if report.findings.length > 0}
          <ol class="findings">
            {#each report.findings as finding, index (index)}
              {@const kind = KINDS[finding.kind]}
              <li>
                <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h3 class="font-display text-title font-bold text-ink">{kind.title}</h3>
                  <span class="pill {SIGNAL_PILL[finding.signal]}">{FINDING_SIGNAL_LABEL[finding.signal]}</span>
                </div>
                <p class="max-w-[58ch] text-ink">{finding.explanation}</p>
                {#each finding.excerpts as excerpt, at (at)}
                  <figure class="excerpt">
                    {#if excerpt.paragraph}<figcaption>Alinéa {formatInt(excerpt.paragraph)}</figcaption>{/if}
                    <blockquote>{excerpt.before}<mark>{excerpt.cited}</mark>{excerpt.after}</blockquote>
                  </figure>
                {/each}
                {#if excerptsHidden(finding) > 0}
                  <p class="text-small text-muted">
                    {formatInt(excerptsHidden(finding))}
                    {plural(excerptsHidden(finding), 'autre occurrence', 'autres occurrences')} dans le texte.
                  </p>
                {/if}
                <p class="flex flex-wrap gap-x-5 gap-y-1 text-small font-semibold">
                  {#if finding.target}
                    <a href="/article/{finding.target.legiarti}">Lire l’{finding.target.label}</a>
                  {/if}
                  <a href="#controle-{kind.method}">
                    Voir la méthode<span class="sr-only"> : {kind.title}</span>
                  </a>
                </p>
              </li>
            {/each}
          </ol>
        {/if}
        {#if report.omitted > 0}
          <p class="text-muted">
            {formatInt(report.omitted)}
            {plural(report.omitted, 'indice de plus faible force n’est pas affiché', 'indices de plus faible force ne sont pas affichés')}. Contrôlez le texte en
            plusieurs parties.
          </p>
        {/if}
      </div>
    </section>
  {/if}
</div>

<section class="border-t border-line" aria-labelledby="methode-titre">
  <div class="container-page space-y-8 py-10 sm:py-14">
    <div class="space-y-3">
      <h2 id="methode-titre" class="text-display text-ink">Ce que la page contrôle</h2>
      <p class="max-w-[58ch] text-muted">
        Ces programmes sont ceux qui relisent chaque nuit les codes en vigueur. Aucun modèle de langage n’intervient. La
        force d’un indice (fort, moyen, faible) suit une règle écrite dans chaque programme.
      </p>
    </div>

    <dl class="methods">
      <div id="controle-renvois">
        <dt>Renvois à un article</dt>
        <dd>
          Le numéro écrit après « article » est cherché dans le code que le texte nomme, sinon dans celui que vous avez
          choisi. La page signale un article sans version en vigueur : indice fort, ou faible si des mots proches annoncent
          une rédaction antérieure. Elle signale aussi un numéro absent de la base : indice moyen, ou faible si le texte
          crée cet article. Les renvois à une loi, à un décret ou à un autre code ne sont pas lus, ni les articles au milieu
          d’une série « X à Y ».
          <a href="{SOURCES}/detectors/ref-morte-texte.ts">Code du programme</a>
        </dd>
      </div>
      <div id="controle-subdivisions">
        <dt>Renvois à une subdivision</dt>
        <dd>
          Un renvoi comme « au 2° du I de l’article… » est comparé aux numéros qui ouvrent les alinéas de l’article en
          vigueur. Une liste présentée autrement peut échapper au programme, et un extrait collé peut ne pas contenir la
          subdivision qu’il cite.
          <a href="{SOURCES}/detectors/renvoi-subdivision.ts">Code du programme</a>
        </dd>
      </div>
      <div id="controle-numerotation">
        <dt>Numérotation</dt>
        <dd>
          Le programme signale deux marqueurs identiques de même niveau qui se suivent, par exemple « 2° » puis « 2° ». Un
          saut dans la numérotation n’est pas signalé.
          <a href="{SOURCES}/detectors/numerotation.ts">Code du programme</a>
        </dd>
      </div>
      <div id="controle-periodes">
        <dt>Périodes échues et montants en francs</dt>
        <dd>
          Une borne passée, comme « jusqu’au 31 décembre » d’une année terminée, est relevée avec la mention d’un montant en
          francs. Une période close peut encore régir des situations en cours.
          <a href="{SOURCES}/detectors/caduc.ts">Code du programme</a>
        </dd>
      </div>
      <div id="controle-syntaxe">
        <dt>Ponctuation</dt>
        <dd>
          Parenthèses, crochets et guillemets doivent se refermer sur l’ensemble du texte collé. Un extrait qui coupe une
          citation donne un indice à tort.
          <a href="{SOURCES}/detectors/syntaxe.ts">Code du programme</a>
        </dd>
      </div>
      <div id="controle-decrets">
        <dt>Mesures renvoyées à un décret ou à un arrêté</dt>
        <dd>
          Chaque formule qui confie une mesure à un décret ou à un arrêté est relevée, pour que le texte d’application ne
          soit pas oublié. La page ne cherche pas si ce texte existe déjà.
          <a href="{SOURCES}/detectors/decret-attendu.ts">Code du programme</a>
        </dd>
      </div>
    </dl>

    <div class="max-w-[58ch] space-y-3">
      <p class="text-muted">
        Seuls le code général des impôts, le code de la sécurité sociale et le code de la construction et de l’habitation
        sont lus. La page ne donne pas de conseil juridique et ne juge pas le fond du texte.
      </p>
      <p class="flex flex-wrap gap-x-6 gap-y-2 font-semibold">
        <a class="inline-flex items-center gap-1" href="/methode/archive-v0#limites">
          Lire les limites de la méthode <ArrowRight class="size-4" aria-hidden="true" />
        </a>
        <a class="inline-flex items-center gap-1" href="/anomalies">
          Consulter les constats sur les codes en vigueur <ArrowRight class="size-4" aria-hidden="true" />
        </a>
      </p>
    </div>
  </div>
</section>

<style>
  .example {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    padding: 0.65rem 1rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    text-decoration: none;
  }
  .example:hover,
  .example:focus-visible {
    border-color: var(--brand);
    background: var(--brand-soft);
  }
  .select-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    max-width: 100%;
  }
  select {
    appearance: none;
    max-width: 100%;
    height: 2.75rem;
    padding: 0 2.4rem 0 0.9rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    font-weight: 500;
  }
  textarea {
    display: block;
    width: 100%;
    min-height: 12rem;
    resize: vertical;
    padding: 0.9rem 1rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    font-size: var(--fs-body);
    line-height: 1.6;
  }
  textarea[aria-invalid='true'] {
    border-color: var(--coral);
  }
  .too-long {
    color: var(--coral);
    font-weight: 600;
  }
  button:disabled {
    cursor: progress;
    opacity: 0.7;
  }
  .refusal {
    padding: 0.9rem 1rem;
    border: 1px solid var(--coral-line);
    border-radius: var(--radius);
    background: var(--coral-soft);
    color: var(--ink);
    font-weight: 600;
  }
  .findings {
    border-top: 1px solid var(--line-strong);
  }
  .findings > li {
    display: grid;
    gap: 0.75rem;
    padding-block: 1.5rem;
    border-bottom: 1px solid var(--line);
  }
  .excerpt {
    max-width: 58ch;
    margin: 0;
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    background: var(--surface-2);
  }
  .excerpt figcaption {
    font-size: var(--fs-small);
    font-weight: 600;
    color: var(--ink-muted);
  }
  .excerpt blockquote {
    margin: 0;
    overflow-wrap: anywhere;
    color: var(--ink);
  }
  mark {
    background: var(--mark);
    color: var(--mark-ink);
    font-weight: 600;
  }
  .methods {
    display: grid;
    max-width: 52rem;
    border-top: 1px solid var(--line-strong);
  }
  .methods > div {
    scroll-margin-top: 6rem;
    padding-block: 1.1rem;
    border-bottom: 1px solid var(--line);
  }
  .methods dt {
    font-weight: 700;
    color: var(--ink);
  }
  .methods dd {
    max-width: 42ch;
    margin: 0.35rem 0 0;
    color: var(--ink-muted);
  }
  .methods dd a {
    white-space: nowrap;
  }
</style>
