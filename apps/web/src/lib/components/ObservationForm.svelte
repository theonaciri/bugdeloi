<script lang="ts" module>
export interface CitedArticle {
  id: string
  num: string | null
  code: string | null
  dateDebut: string | null
}
</script>

<script lang="ts">
import { QUEUE_FULL_DAYS, QUEUE_NOTICE_DAYS, SLOT_SENTENCE } from '@bugdeloi/core/observations'
import { onMount, tick } from 'svelte'
import { formatLegiDate } from '#lib/format.ts'
import { categories } from '#lib/observation.ts'
import {
  EXPLANATION_MAX,
  inForceLabel,
  OBSERVATION_CONTRACT,
  type ObservationField,
  type ObservationInput,
  type ObservationKind,
  observationPrompt,
  parseAiReply,
  parseObservation,
} from '#lib/observation-contract.ts'
import type { ObservationReply } from '#lib/server/observations.ts'

let {
  id,
  claim,
  articles,
  queue,
  reviews,
}: { id: string; claim: string; articles: CitedArticle[]; queue: number; reviews: boolean } = $props()

let type = $state<ObservationKind>('contre-exemple')
let article = $state('')
let version = $state('')
let passage = $state('')
let explication = $state('')
let otherDate = $state(false)
let aiConsent = $state(false)
let askOtherDate = $state(false)

let ready = $state(false)
let sending = $state(false)
let refusal = $state<{ field: ObservationField | null; message: string } | null>(null)
let receipt = $state<Extract<ObservationReply, { ok: true }> | null>(null)
/** Le même envoi, renvoyé après une coupure, garde sa clé et donc son numéro. */
let attempt = { body: '', key: '' }
let reply = $state('')
let aiMessage = $state('')
let copyMessage = $state('')
let form = $state<HTMLFormElement>()
let result = $state<HTMLElement>()

const prompt = $derived(
  observationPrompt(
    id,
    claim,
    articles.map((a) => a.id),
  ),
)
const replay = $derived(type === 'rejeu')
const invalid = (field: ObservationField) => (refusal?.field === field ? true : undefined)

onMount(() => {
  ready = true
})

/** Une adresse Légifrance collée se réduit à l'identifiant qu'elle contient. */
function readArticle() {
  article = /LEGIARTI\d{12}(?!\d)/.exec(article.toUpperCase())?.[0] ?? article.trim()
}

/** Une date choisie pour un autre article ne vaut plus. */
function changeArticle() {
  readArticle()
  version = ''
}

function choose(cited: CitedArticle) {
  article = cited.id
  version = cited.dateDebut ?? ''
}

async function copyPrompt() {
  try {
    await navigator.clipboard.writeText(prompt)
    copyMessage = 'Consigne copiée. Collez-la dans votre IA.'
  } catch {
    copyMessage = 'Copie impossible ici. Dépliez la consigne et sélectionnez-la.'
  }
}

function fill() {
  const parsed = parseAiReply(reply, id)
  if (!parsed.ok) {
    aiMessage = parsed.message
    return
  }
  const { value } = parsed
  type = value.type
  article = value.article ?? ''
  version = value.version ?? ''
  passage = value.passage ?? ''
  explication = value.explication
  otherDate = value.autre_date
  askOtherDate = value.autre_date
  refusal = null
  aiMessage = 'Formulaire rempli. Relisez chaque champ avant d’envoyer : une IA peut se tromper.'
}

async function refuse(next: NonNullable<typeof refusal>) {
  refusal = next
  if (next.field === 'autre_date') askOtherDate = true
  await tick()
  const field = next.field ? form?.querySelector<HTMLElement>(`[name="${next.field}"]`) : null
  ;(field ?? result)?.focus()
}

async function send(event: SubmitEvent) {
  event.preventDefault()
  if (sending) return
  readArticle()
  const parsed = parseObservation({
    contrat: OBSERVATION_CONTRACT,
    constat: id,
    type,
    article: article || null,
    version: version || null,
    passage: passage.trim() ? passage : null,
    explication,
    autre_date: otherDate,
  } satisfies ObservationInput)
  if (!parsed.ok) return refuse(parsed)
  sending = true
  const body = JSON.stringify({ observation: parsed.value, examen_ia: aiConsent })
  if (attempt.body !== body) attempt = { body, key: crypto.randomUUID() }
  refusal = null
  try {
    const response = await fetch('/api/observations', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': attempt.key },
      body,
    })
    const answer = (await response.json()) as ObservationReply
    if (!answer.ok) return await refuse(answer)
    receipt = answer
    attempt = { body: '', key: '' }
    passage = explication = reply = aiMessage = ''
    otherDate = askOtherDate = aiConsent = false
    await tick()
    result?.focus()
  } catch {
    await refuse({ field: null, message: 'Envoi impossible. Vérifiez votre connexion, puis réessayez.' })
  } finally {
    sending = false
  }
}
</script>

{#snippet problem(field: ObservationField)}
  {#if refusal?.field === field}<p id="obs-erreur-{field}" class="refusal">{refusal.message}</p>{/if}
{/snippet}

{#if receipt}
  <div class="space-y-3 rounded-lg border border-line-strong bg-bg p-5" bind:this={result} tabindex="-1" role="status">
    <h3 class="text-title">{receipt.kind === 'rejeu' ? 'Observation reçue' : 'Passage retrouvé'}</h3>
    <p>
      Votre observation porte le n° {receipt.id}.
      {#if receipt.article && receipt.kind !== 'rejeu'}
        Le passage figure dans {receipt.num ? `l’article ${receipt.num}` : receipt.article}{receipt.version ? `, version du ${formatLegiDate(receipt.version)}` : ''}.
      {/if}
      {#if receipt.article}{inForceLabel(receipt)}{/if}
    </p>
    <p class="text-small text-muted">Explication reçue, non publiée. {receipt.slot ? SLOT_SENTENCE[receipt.slot] : 'Aucun examen par IA demandé.'} Gardez le numéro : aucun message ne vous sera envoyé.</p>
    <div class="flex flex-wrap gap-3">
      <a class="btn btn-primary" href="/observations/{receipt.id}">Suivre l’observation n° {receipt.id}</a>
      <button type="button" class="btn btn-secondary" onclick={() => (receipt = null)}>Écrire une autre observation</button>
    </div>
  </div>
{:else}
  <form method="POST" action="/api/observations" class="space-y-5" novalidate bind:this={form} onsubmit={send}>
    <details class="text-small">
      <summary class="cursor-pointer font-semibold text-brand-strong">Remplir avec mon IA</summary>
      <div class="mt-3 space-y-3">
        <p>Copiez la consigne dans l’IA de votre choix, puis collez sa réponse ici. BugDeLoi n’envoie rien à une IA.</p>
        <button type="button" class="btn btn-secondary" disabled={!ready} onclick={copyPrompt}>Copier la consigne</button>
        <p role="status">{copyMessage}</p>
        <details>
          <summary class="cursor-pointer font-semibold">Lire la consigne</summary>
          <pre class="mt-2 wrap-anywhere whitespace-pre-wrap rounded-lg bg-bg p-3">{prompt}</pre>
        </details>
        <label class="block space-y-2">
          <span class="block font-semibold">Réponse de votre IA</span>
          <textarea rows="4" class="field mono" bind:value={reply} spellcheck="false" autocomplete="off"></textarea>
        </label>
        <button type="button" class="btn btn-secondary" disabled={!ready} onclick={fill}>Remplir le formulaire</button>
        <p role="status">{aiMessage}</p>
      </div>
    </details>

    <label class="block space-y-2">
      <span class="block font-semibold">Que souhaitez-vous signaler ?</span>
      <select name="type" bind:value={type} class="field">
        {#each categories as c (c.id)}<option value={c.id}>{c.title}</option>{/each}
      </select>
    </label>

    <div class="space-y-2">
      <label for="obs-article" class="block font-semibold">Article concerné{replay ? ' (facultatif)' : ''}</label>
      <p id="obs-article-aide" class="text-small text-muted">Identifiant LEGIARTI, ou adresse de l’article sur Légifrance.</p>
      {#if articles.length}
        <ul class="flex flex-wrap gap-2" aria-label="Articles cités par la fiche">
          {#each articles as cited (cited.id)}
            <li>
              <button type="button" class="choice" aria-pressed={article === cited.id} disabled={!ready} onclick={() => choose(cited)}>
                {cited.num ? [cited.code, `art. ${cited.num}`].filter(Boolean).join(' · ') : cited.id}{#if cited.dateDebut}, version du {formatLegiDate(cited.dateDebut)}{/if}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
      <input id="obs-article" name="article" class="field mono" bind:value={article} onchange={changeArticle} autocomplete="off" spellcheck="false" required={!replay} aria-invalid={invalid('article')} aria-describedby="obs-article-aide {invalid('article') ? 'obs-erreur-article' : ''}" />
      {@render problem('article')}
    </div>

    <div class="space-y-2">
      <label for="obs-version" class="block font-semibold">Début de la version (facultatif)</label>
      <input id="obs-version" name="version" type="date" class="field" bind:value={version} aria-invalid={invalid('version')} aria-describedby={invalid('version') ? 'obs-erreur-version' : undefined} />
      {@render problem('version')}
    </div>

    <div class="space-y-2">
      <label for="obs-passage" class="block font-semibold">Passage exact{replay ? ' (facultatif)' : ''}</label>
      <p id="obs-passage-aide" class="text-small text-muted">Copiez-le depuis l’article, mot pour mot.</p>
      <textarea id="obs-passage" name="passage" rows="4" class="field" bind:value={passage} required={!replay} aria-invalid={invalid('passage')} aria-describedby="obs-passage-aide {invalid('passage') ? 'obs-erreur-passage' : ''}"></textarea>
      {@render problem('passage')}
    </div>

    {#if askOtherDate}
      <div class="space-y-2">
        <label class="flex items-start gap-3">
          <input type="checkbox" name="autre_date" class="mt-1 size-5 shrink-0" bind:checked={otherDate} aria-invalid={invalid('autre_date')} aria-describedby={invalid('autre_date') ? 'obs-erreur-autre_date' : undefined} />
          <span>Je cite volontairement une version que LEGI ne signale pas en vigueur à la date du contrôle.</span>
        </label>
        {@render problem('autre_date')}
      </div>
    {/if}

    <div class="space-y-2">
      <label for="obs-explication" class="block font-semibold">Votre explication</label>
      <p id="obs-explication-aide" class="text-small text-muted">Non publiée. Aucune donnée personnelle. {explication.length} / {EXPLANATION_MAX} caractères.</p>
      <textarea id="obs-explication" name="explication" rows="5" class="field" bind:value={explication} required aria-invalid={invalid('explication')} aria-describedby="obs-explication-aide {invalid('explication') ? 'obs-erreur-explication' : ''}"></textarea>
      {@render problem('explication')}
    </div>

    {#if !reviews}
      <p class="text-small text-muted">L’examen par IA est fermé pour le moment. Votre observation sera enregistrée sans examen.</p>
    {:else if queue > QUEUE_FULL_DAYS}
      <p class="text-small text-muted">Trop d’observations attendent un examen par IA : il n’est pas proposé pour le moment. La vôtre sera enregistrée sans examen.</p>
    {:else}
      <div class="space-y-2">
        <label class="flex items-start gap-3">
          <input type="checkbox" name="examen_ia" class="mt-1 size-5 shrink-0" bind:checked={aiConsent} aria-describedby="obs-ia-aide" />
          <span>J’accepte que des modèles d’IA d’Anthropic et de Google lisent mon explication pour me répondre.</span>
        </label>
        <p id="obs-ia-aide" class="text-small text-muted">
          Facultatif. Sans accord, l’observation est enregistrée mais pas examinée.{#if queue > QUEUE_NOTICE_DAYS}{' '}Attente actuelle : environ {queue} jours.{/if}
          L’explication part chez ces deux sociétés, selon leurs propres règles de conservation. N’y mettez rien de personnel.
        </p>
      </div>
    {/if}

    {#if refusal && !['article', 'version', 'passage', 'autre_date', 'explication'].includes(refusal.field ?? '')}
      <p class="refusal" role="alert" tabindex="-1" bind:this={result}>
        {refusal.message}
      </p>
    {/if}
    <button type="submit" class="btn btn-primary" disabled={!ready} aria-disabled={sending}>
      {sending ? 'Contrôle en cours…' : 'Contrôler et envoyer'}
    </button>
  </form>
{/if}

<style>
  .field {
    display: block;
    width: 100%;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    padding: 0.75rem;
  }
  textarea.field {
    resize: vertical;
  }
  [aria-invalid='true'] {
    border-color: var(--coral);
  }
  .choice {
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    padding: 0.5rem 0.75rem;
    font-size: var(--fs-small, 0.875rem);
    text-align: left;
    cursor: pointer;
  }
  .choice:hover,
  .choice[aria-pressed='true'] {
    border-color: var(--brand);
    background: var(--brand-soft);
  }
  .refusal {
    color: var(--coral);
    font-weight: 600;
    font-size: var(--fs-small, 0.875rem);
  }
  button:disabled {
    cursor: progress;
    opacity: 0.7;
  }
</style>
