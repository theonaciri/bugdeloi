<script lang="ts">
import { isRemovedFindingStage, VERDICT_LABEL } from '@bugdeloi/core/findings'
import Observation from '#lib/components/CitizenObservation.svelte'
import { AuthorChip, Disclosure, ShareBar } from '#lib/components/editorial/index.ts'
import { independentControls } from '#lib/finding-control.ts'
import { findingListHref } from '#lib/finding-links.ts'
import {
  certificateSections,
  exportText,
  repository,
  reviewText,
  sharingMetadata,
  stageExplanation,
} from '#lib/finding-review.ts'
import { isRoundingFinding } from '#lib/finding-rounding.ts'
import { REUSED_TITLE, reusedNumber, usedInComputation } from '#lib/finding-texts.ts'
import { formatDateTime, formatLegiDate } from '#lib/format.ts'
import type { PageProps } from './$types'

const STATUS_PILLS: Record<string, string> = {
  candidate: 'pill-sky',
  reproduced: 'pill-amber',
  qualified: 'pill-emerald',
  published: 'pill-emerald',
  rejected: 'pill-coral',
  withdrawn: 'pill-coral',
}

let { data }: PageProps = $props()
const item = $derived(data.finding)
const isRounding = $derived(
  isRoundingFinding({ type: item.type, certificate: item.certificate, claim: item.claim }),
)
const removed = $derived(isRemovedFindingStage(item.status))
const registryHref = $derived(findingListHref(item.category, removed ? 'removed' : undefined))
const texts = $derived(data.texts)
const reused = $derived(reusedNumber(item.certificate))
const title = $derived(
  reused ? REUSED_TITLE : item.type === 'SYNTAXE' ? 'Défaut typographique' : item.typeLabel,
)
const share = $derived(sharingMetadata(item, title))
const statusPill = $derived(STATUS_PILLS[item.status] ?? 'pill-neutral')
const controls = $derived(independentControls(item.certificate))
const prompt = $derived(reviewText(item).prompt)
let feedback = $state<{ id: string; message: string }>()
let instruction = $state<HTMLDetailsElement>()

async function copyPrompt() {
  const id = item.id
  try {
    await navigator.clipboard.writeText(prompt)
    feedback = { id, message: 'Consigne copiée. Collez-la dans votre assistant.' }
  } catch {
    feedback = { id, message: 'Copie impossible. Sélectionnez la consigne ci-dessous.' }
    if (instruction && item.id === id) instruction.open = true
  }
}

function download() {
  const blob = new Blob([exportText(item)], { type: 'text/plain;charset=utf-8' })
  const link = document.createElement('a')
  link.download = `${item.id}.txt`
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
</script>

<svelte:head>
  <title>{share.title}</title>
  <meta name="description" content={share.description} />
  <meta property="og:title" content={share.title} />
  <meta property="og:description" content={share.description} />
</svelte:head>

<article>
  <header class="band-wash">
    <div class="container-wide space-y-5 py-12 sm:py-16">
      <p class="text-sm">
        <a href={registryHref}>
          {removed ? '← Retour au cimetière' : item.category === 'renvois' ? '← Retour aux renvois' : '← Retour aux anomalies'}
        </a>
      </p>
      <h1 class="text-4xl tracking-tight sm:text-5xl">{title}</h1>
      <a href="#observation" class="inline-block text-small font-semibold">Déposer une observation</a>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <code class="text-sm text-muted">{item.id}</code>
        <span class="pill {statusPill}">{item.statusLabel}</span>
        {#if isRounding}
          <span class="pill pill-neutral">Écart d’arrondi</span>
        {/if}
        {#if item.signalLabel}
          <span class="text-sm text-muted">{item.signalLabel}</span>
        {/if}
      </div>
      <p class="max-w-[62ch] text-body text-muted">{stageExplanation(item.status)}</p>
      {#if removed}
        <p class="max-w-[62ch] wrap-anywhere"><strong>Motif</strong> · {item.removalReason ?? 'Motif absent du certificat.'}</p>
      {/if}
      <p class="max-w-[60ch] text-claim text-ink wrap-anywhere">{item.claim}</p>
      <div class="flex flex-wrap items-center gap-4">
        <ShareBar title={share.title} path={`/anomalies/${item.id}`} text={share.title} />
        <button type="button" class="btn btn-secondary" onclick={download}>Exporter la fiche (.txt)</button>
        <a href="#donnees-techniques" class="text-small font-semibold">Certificat et rejeu</a>
      </div>
    </div>
  </header>

  <div class="border-t border-line bg-bg">
    <div class="container-wide space-y-12 py-12 sm:py-16">
      <section class="space-y-6" aria-labelledby="passage">
        <h2 id="passage" class="scroll-mt-24 text-display text-ink">
          {texts.length === 1
            ? 'Le texte en cause'
            : usedInComputation(item.certificate).length
              ? 'Les textes du calcul'
              : 'Comparer les textes'}
        </h2>
        <p class="max-w-[62ch] text-small text-muted">
          Les versions viennent de LEGI, la base de la DILA.
          {#if item.projectionDate}Date du contrôle des textes · {formatLegiDate(item.projectionDate)}.{:else}Date du contrôle des textes absente.{/if}
        </p>
        {#if reused?.reemploi}
          <p class="max-w-[62ch]">Le numéro cité sert à un autre texte depuis le {formatLegiDate(reused.reemploi)}. « Aujourd’hui » désigne la date du contrôle.</p>
        {/if}
        <ul class="grid items-start gap-8 {texts.length === 3 ? 'lg:grid-cols-3' : texts.length > 1 ? 'md:grid-cols-2' : ''}">
          {#each texts as text (text.id)}
            <li class="min-w-0 max-w-[62ch] space-y-2 border-t-2 border-ink pt-4 wrap-anywhere">
              <h3 class="text-title text-ink">{text.role}</h3>
              <p class="font-semibold">{text.title}{#if text.code}&nbsp;· {text.code}{/if}</p>
              <p class="text-small text-muted">{text.dates}</p>
              {#if text.note}<p class="text-small">{text.note}</p>{/if}
              <p class="text-small text-muted">Texte LEGI, hors certificat</p>
              {#if text.changed}
                <p class="text-small"><strong>Le texte en base a changé depuis le contrôle :</strong> son empreinte diffère de celle du certificat.</p>
              {/if}
              {#if text.missing}
                <p>Le texte de cette version n’est pas dans la base du site.</p>
              {:else if text.preview}
                <div class="group space-y-2">
                  <p class="font-serif text-lg leading-relaxed group-has-[details[open]]:hidden">{#each text.preview as part}{#if part.marked}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</p>
                  <details>
                    <summary class="cursor-pointer text-small font-semibold text-brand-strong">Lire la suite<span class="sr-only"> · {text.title}, {text.role}</span></summary>
                    <p class="mt-2 font-serif text-lg leading-relaxed">{#each text.full as part}{#if part.marked}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</p>
                  </details>
                </div>
              {:else}
                <p class="font-serif text-lg leading-relaxed">{#each text.full as part}{#if part.marked}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</p>
              {/if}
              <a class="inline-block text-small" href={text.url} rel="external">{text.id} sur Légifrance</a>
            </li>
          {:else}
            <li>Aucune version LEGI renseignée.</li>
          {/each}
        </ul>
        {#if item.excerpts.length}
          <div class="space-y-3">
            <h3 class="text-title text-ink">Extrait relevé par le certificat</h3>
            {#each item.excerpts as excerpt}
              <blockquote class="max-w-[62ch] min-w-0 wrap-anywhere whitespace-pre-wrap border-y border-line py-4 font-serif text-lg leading-relaxed">{excerpt.before}<mark>{excerpt.marked}</mark>{excerpt.after}</blockquote>
            {/each}
          </div>
        {/if}
        {#if item.hints.length}
          <p class="max-w-[62ch] text-small wrap-anywhere">Expressions à examiner · {item.hints.join(' · ')}</p>
        {/if}
        {#if item.type === 'REF_MORTE'}
          <p class="max-w-[62ch]">Un renvoi à un ancien texte peut être volontaire. Une règle de transition peut maintenir les anciennes règles pour certaines situations.</p>
        {:else if isRounding}
          <p class="max-w-[62ch]">Le placement de l’arrondi peut modifier le résultat ou faire franchir un seuil.</p>
        {/if}
      </section>

      {#key item.id}
        <section class="space-y-4 border-t border-line pt-8" aria-labelledby="contre-exemple">
          <h2 id="contre-exemple" class="scroll-mt-24 text-title">Chercher un contre-exemple</h2>
          <p class="max-w-[62ch] text-body">Copiez une consigne pour votre assistant. Vous choisissez où la coller. Rien ne lui est envoyé ici. Sa réponse reste une piste à examiner.</p>
          <button type="button" class="btn btn-primary" onclick={copyPrompt}>Vérifier avec mon IA</button>
          <p class="text-small" role="status">{feedback?.id === item.id ? feedback.message : ''}</p>
          <details bind:this={instruction} class="max-w-[65ch] text-small">
            <summary class="cursor-pointer font-semibold text-brand-strong">Lire la consigne et les liens</summary>
            <p class="mt-3 whitespace-pre-wrap wrap-anywhere select-all">{prompt}</p>
          </details>
        </section>
      {/key}
      <div class="grid gap-4 border-t border-line pt-8 {item.qualification ? 'lg:grid-cols-2' : ''}">
        <section class="min-w-0 space-y-3 rounded-[var(--radius-xl)] border border-line bg-surface p-5 sm:p-6" aria-labelledby="controle-independant">
          <h2 id="controle-independant" class="text-2xl sm:text-3xl">Contrôle indépendant</h2>
          {#each controls as control}
            <div class="max-w-[62ch] space-y-3 wrap-anywhere border-t border-line pt-4 first-of-type:border-0 first-of-type:pt-0">
              <p class="font-semibold">Résultat enregistré : {control.verdict}</p>
              {#if control.reason}<p>{control.reason}</p>{/if}
              {#if control.effet}
                <h3 class="text-title">Ce que cela change</h3>
                <p>{control.effet}</p>
              {/if}
              {#if control.portee}
                <h3 class="text-title">Ce que cela ne dit pas</h3>
                <p>{control.portee}</p>
              {/if}
              {#if control.objections.length}
                <h3 class="text-title">Objections essayées</h3>
                <ul class="space-y-3">
                  {#each control.objections as objection}
                    <li>
                      <p class="font-semibold">{objection.hypothese}</p>
                      <p class="text-small">Vérification · {objection.verification}</p>
                      <p class="text-small">Résultat · {objection.resultat}</p>
                    </li>
                  {/each}
                </ul>
              {/if}
              {#if control.limites.length}
                <h3 class="text-title">Limites</h3>
                <ul class="list-disc space-y-1 pl-5">
                  {#each control.limites as limite}<li>{limite}</li>{/each}
                </ul>
              {/if}
              {#if control.replay}
                <h3 class="text-title">Rejouer ce contrôle</h3>
                <p class="text-small text-muted">Relisez la commande avant de la lancer.</p>
                <pre class="wrap-anywhere whitespace-pre-wrap rounded-[var(--radius)] bg-obs-bg p-4 text-sm text-obs-ink"><code>{control.replay}</code></pre>
              {/if}
              <dl class="space-y-1 text-small">
                {#if control.source}<div><dt class="inline text-muted">Source du contrôle · </dt><dd class="inline">{control.source}</dd></div>{/if}
                {#if control.checker}<div><dt class="inline text-muted">Contrôle mené par · </dt><dd class="inline">{control.checker}</dd></div>{/if}
                {#if control.agent}<div><dt class="inline text-muted">Agent · </dt><dd class="inline">{control.agent}</dd></div>{/if}
                {#if control.checkedAt}<div><dt class="inline text-muted">Date du contrôle · </dt><dd class="inline">{formatDateTime(control.checkedAt)}</dd></div>{/if}
                {#if control.referenceDate}<div><dt class="inline text-muted">Textes à la date du · </dt><dd class="inline">{formatLegiDate(control.referenceDate)}</dd></div>{/if}
                {#if control.dossier}
                  <div>
                    <dt class="inline text-muted">Dossier ·&nbsp;</dt>
                    <dd class="inline">{#if control.dossierUrl}<a href={control.dossierUrl} rel="external">{control.dossier} sur GitHub</a>{:else}{control.dossier}{/if}</dd>
                  </div>
                {/if}
              </dl>
            </div>
          {:else}
            <p class="text-sm text-muted">Aucun résultat indépendant renseigné.</p>
          {/each}
          {#if controls.length}
            <p class="max-w-[62ch] text-small text-muted">Un contrôle indépendant ne remplace pas le verdict du mainteneur.</p>
          {/if}
        </section>

        {#if item.qualification}
          <section class="min-w-0 space-y-3 rounded-[var(--radius-xl)] border border-line bg-surface p-5 sm:p-6" aria-labelledby="verdict">
            <h2 id="verdict" class="text-2xl sm:text-3xl">Verdict du mainteneur</h2>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <AuthorChip handle={item.qualification.reviewer} roleLabel="Mainteneur" size="sm" />
              <time class="text-sm text-muted" datetime={item.qualification.qualified_at}>
                {formatDateTime(item.qualification.qualified_at)}
              </time>
            </div>
            <p class="pill {statusPill}">{VERDICT_LABEL[item.qualification.verdict]}</p>
            <p class="whitespace-pre-wrap leading-relaxed">{item.qualification.note}</p>
            <p class="text-sm"><a href="https://github.com/theonaciri/bugdeloi/commit/{item.qualification.commit}" rel="external">Voir le commit du verdict sur GitHub</a></p>
          </section>
        {:else}
          <p class="text-small text-muted">Aucun verdict du mainteneur renseigné.</p>
        {/if}
      </div>
    </div>
  </div>

  {#key item.id}
    <Observation id={item.id} status={item.status} claim={item.claim} {...data.observation} />
  {/key}

  <section class="border-t border-line bg-bg" aria-labelledby="donnees-techniques">
    <div class="container-wide space-y-4 py-12 sm:py-16">
      <h2 id="donnees-techniques" class="scroll-mt-24 text-display">Certificat et rejeu</h2>
      <p class="max-w-[54ch] leading-relaxed text-muted">
        Le certificat conserve les données du contrôle. Pour le rejouer, consultez le <a href={repository} rel="external">dépôt GitHub de BugDeLoi</a> et les versions indiquées. Relisez toute commande avant de la lancer.
      </p>
      <div class="grid max-w-4xl gap-3">
        <h3 class="text-title">Commande de rejeu</h3>
          {#if item.replay}
            <pre class="wrap-anywhere whitespace-pre-wrap rounded-[var(--radius)] bg-obs-bg p-4 text-sm text-obs-ink"><code>{item.replay}</code></pre>
          {:else}
            <p class="text-sm text-muted">Le certificat ne contient aucune commande.</p>
          {/if}
        {#each certificateSections(item.certificate) as section (section.title)}
          {#if section.content}
            <Disclosure title={section.title}>
              <pre class="whitespace-pre-wrap wrap-anywhere text-small"><code>{section.content}</code></pre>
            </Disclosure>
          {:else if section.field === 'evidence'}
            <p class="max-w-[62ch] text-small text-muted">
              Les champs <code>evidence</code> et <code>proof</code> sont absents ou vides. D’autres parties du certificat peuvent contenir les entrées et les résultats.
              Ouvrez le certificat complet ci-dessous pour les consulter.
            </p>
          {:else}
            <p class="text-small text-muted">{section.title} · champ <code>{section.field}</code> absent ou vide</p>
          {/if}
        {/each}
        <details id="certificat" class="scroll-mt-24 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
          <summary class="cursor-pointer text-small font-semibold">Certificat complet et données du contrôle (JSON)</summary>
          <pre class="mt-4 wrap-anywhere whitespace-pre-wrap rounded-[var(--radius)] bg-obs-bg p-4 text-sm text-obs-ink"><code>{item.certificate}</code></pre>
        </details>
      </div>
    </div>
  </section>
</article>
