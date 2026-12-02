<script lang="ts">
import { VERDICT_LABEL } from '@bugdeloi/core/findings'
import { AuthorChip } from '#lib/components/editorial/index.ts'
import { etatLabel, formatDateTime, formatInt, formatLegiDate, plural } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
const pending = $derived(data.pending)
const totalAll = $derived(pending.refMorteCount + pending.syntaxeCount)
const lastPage = $derived(Math.max(1, Math.ceil(pending.total / pending.pageSize)))
const filters = $derived([
  { type: null, label: 'Tous', count: totalAll },
  { type: 'REF_MORTE', label: 'Renvois vers un article abrogé', count: pending.refMorteCount },
  { type: 'SYNTAXE', label: 'Défauts typographiques', count: pending.syntaxeCount },
])

function listHref(type: string | null, page = 1) {
  const params = new URLSearchParams()
  if (type) params.set('type', type)
  if (page > 1) params.set('page', String(page))
  const query = params.toString()
  return query ? `/anomalies?${query}` : '/anomalies'
}

function readableClaim(claim: string) {
  return claim
    .replace(/ \(LEGIARTI[0-9]+\)/gu, '')
    .replace(/\b[0-9]{4}-[0-9]{2}-[0-9]{2}\b/gu, formatLegiDate)
    .replace(' a un lien de citation vers ', ' cite ')
    .replace(
      /, la dernière a l'état ([A-Z_]+)/u,
      (_, status: string) => `. Statut de la dernière version : ${etatLabel(status).toLowerCase()}`,
    )
    .replace(' ; fin le ', ', avec une fin au ')
}
</script>

<svelte:head>
  <title>Anomalies et signalements · BugDeLoi</title>
  <meta name="description" content="Consultez les anomalies qualifiées par un juriste et les signalements en attente de relecture humaine." />
</svelte:head>

<header class="band-wash">
  <div class="container-wide space-y-5 py-12 sm:py-16">
    <h1 class="text-4xl tracking-tight sm:text-5xl">Anomalies et signalements</h1>
    <p class="max-w-3xl font-display text-xl leading-relaxed text-ink/90">
      Les détecteurs de BugDeLoi signalent des anomalies potentielles dans les codes suivis : renvois vers des
      articles abrogés, défauts typographiques ou effets de seuil entraînant une baisse du revenu disponible.
    </p>
    <p class="max-w-3xl leading-relaxed text-muted">
      Une disposition transitoire peut renvoyer volontairement à une rédaction antérieure.
      <strong class="text-ink">Un signalement n’entre dans le compteur public qu’après reproduction indépendante et verdict humain signé.</strong>
    </p>
    <nav aria-label="En savoir plus sur les signalements" class="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      <a href="/methode#cycle">Consulter le processus de qualification</a>
      <a href="/anomalies/cimetiere">Consulter les signalements écartés (cimetière)</a>
      <a href="/anomalies/arrondis">Consulter les points d’arrondi du corpus</a>
    </nav>
  </div>
</header>

<section class="border-t border-line bg-bg" aria-labelledby="anomalies-validees">
  <div class="container-wide space-y-5 py-12 sm:py-16">
    <h2 id="anomalies-validees" class="text-2xl sm:text-3xl">
      Anomalies qualifiées par un juriste ({formatInt(data.findings.length)})
    </h2>
    {#if data.findings.length > 0}
      <ul class="grid max-w-4xl gap-7">
        {#each data.findings as item (item.id)}
          <li class="min-w-0">
            <div class="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
              {#if item.qualification}
                <AuthorChip handle={item.qualification.reviewer} roleLabel="Relecture humaine" size="sm" />
                <time class="text-sm text-muted" datetime={item.qualification.qualified_at}>
                  {formatDateTime(item.qualification.qualified_at)}
                </time>
              {:else}
                <AuthorChip institution="sweep" size="sm" />
              {/if}
            </div>
            <div class="relative space-y-3 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-(--shadow) sm:p-6">
              <h3 class="text-xl">{item.typeLabel}</h3>
              <p class="max-w-[70ch] leading-relaxed">{item.claim}</p>
              {#if item.articles.length}
                <ul aria-label="Versions d’articles" class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {#each item.articles as article (article.id)}
                    <li><a href={article.url} rel="external">{article.id}</a>{#if article.dateDebut} · {formatLegiDate(article.dateDebut)}{/if}</li>
                  {/each}
                </ul>
              {/if}
              {#if item.qualification}
                <p class="text-sm text-muted">
                  {VERDICT_LABEL[item.qualification.verdict]}
                </p>
              {:else}
                <p class="text-sm text-muted">Le détail du verdict est indisponible.</p>
              {/if}
            </div>
            {@render findingLink(item.id, item.status === 'published' ? 'Publié' : 'Qualifié par un juriste', 'emerald')}
          </li>
        {/each}
      </ul>
    {:else}
      <div class="max-w-3xl space-y-2 rounded-[var(--radius-xl)] border border-line bg-surface p-5 sm:p-6">
        <p class="font-semibold">0 anomalie qualifiée par un juriste à ce jour.</p>
        <p class="leading-relaxed text-muted">
          {#if totalAll > 0}
            La reproduction indépendante est achevée sur les premiers lots de signalements. Ces dossiers sont prêts
            pour la relecture humaine. Le compteur reste à zéro jusqu’au premier verdict motivé confirmant un défaut du
            texte ou une lacune.
          {:else}
            Les premiers dossiers seront soumis à relecture humaine après reproduction par une seconde chaîne indépendante.
          {/if}
        </p>
      </div>
    {/if}
    <p class="text-sm"><a href="/methode#compteurs">Comment ce compteur est calculé</a></p>
  </div>
</section>

<section class="border-t border-line bg-bg" aria-labelledby="signalements">
  <div class="container-wide space-y-6 py-12 sm:py-16">
    <div class="space-y-2">
      <h2 id="signalements" class="text-2xl sm:text-3xl">
        Signalements en attente de relecture humaine ({formatInt(totalAll)})
      </h2>
      <p class="text-muted">
        {plural(totalAll, 'renvoi ou défaut de ponctuation confirmé par deux programmes indépendants', 'renvois ou défauts de ponctuation confirmés par deux programmes indépendants')}.
        {plural(pending.candidateCount, 'signalement en cours de contrôle', 'signalements en cours de contrôle')}.
        <a href="/methode#cycle">Les étapes du contrôle</a>
      </p>
    </div>
    {#if totalAll > 0}
      <p class="max-w-3xl rounded-[var(--radius-lg)] border border-amber-line bg-notice p-5 text-sm leading-relaxed text-notice-ink">
        <strong>Travaux en cours.</strong> Deux programmes indépendants ont retrouvé ces signalements.
        Chaque dossier attend encore un verdict humain avant de pouvoir être compté comme anomalie qualifiée.
      </p>
    {/if}

    <nav aria-label="Filtrer les signalements par type">
      <ul class="flex flex-wrap gap-2">
        {#each filters as filter (filter.type)}
          <li>
            <a
              href={listHref(filter.type)}
              aria-current={pending.activeType === filter.type ? 'true' : undefined}
              class="block rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink no-underline hover:bg-surface-2 aria-[current=true]:border-amber-line aria-[current=true]:bg-amber-soft aria-[current=true]:text-amber"
            >
              {filter.label} ({formatInt(filter.count)})
            </a>
          </li>
        {/each}
      </ul>
    </nav>

    {#if pending.items.length > 0}
      <ul class="grid max-w-4xl gap-7">
        {#each pending.items as item (item.id)}
          <li class="min-w-0">
            <div class="mb-2 px-1">
              <AuthorChip institution="sweep" size="sm" />
            </div>
            <div class="relative space-y-3 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-(--shadow) sm:p-6">
              <h3 class="text-xl">
                {item.type === 'SYNTAXE' ? 'Défaut typographique' : item.typeLabel}
              </h3>
              <p class="max-w-[70ch] leading-relaxed">{readableClaim(item.claim)}</p>
              {#if item.articleCode || item.articleNum}
                <p class="pill pill-neutral">
                  <span>{item.articleCode}{item.articleCode && item.articleNum ? ' · ' : ''}{item.articleNum ? `Article ${item.articleNum}` : ''}</span>
                </p>
              {:else if item.articleId}
                <p class="pill pill-neutral">{item.articleId}</p>
              {/if}
            </div>
            {@render findingLink(item.id, 'Reproduit · En attente de relecture', 'amber')}
          </li>
        {/each}
      </ul>
    {:else if pending.page > lastPage}
      <p class="text-muted">Cette page est vide. <a href={listHref(pending.activeType, lastPage)}>Aller à la dernière page disponible</a>.</p>
    {:else}
      <p class="border-t border-line py-5 text-muted">Aucun signalement en attente de relecture dans cette liste.</p>
    {/if}

    {#if pending.total > pending.pageSize && pending.page <= lastPage}
      <nav aria-label="Pages des signalements" class="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        {#if pending.page > 1}
          <a href={listHref(pending.activeType, pending.page - 1)} rel="prev">← Page précédente</a>
        {/if}
        <span class="text-muted">Page {formatInt(pending.page)} sur {formatInt(lastPage)}</span>
        {#if pending.page < lastPage}
          <a href={listHref(pending.activeType, pending.page + 1)} rel="next">Page suivante →</a>
        {/if}
      </nav>
    {/if}
  </div>
</section>

{#snippet findingLink(id: string, label: string, tone: 'emerald' | 'amber')}
  <a
    href="/anomalies/{id}"
    class="mx-2 -mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-b-[var(--radius-lg)] px-4 pt-4 pb-2.5 text-sm font-semibold text-white no-underline hover:text-white hover:underline
      {tone === 'emerald' ? 'bg-brand hover:bg-brand-strong' : 'bg-amber hover:bg-notice-ink'}"
  >
    <span>{label}</span>
    <span>Consulter le dossier <span class="mono text-xs">{id}</span> <span aria-hidden="true">→</span></span>
  </a>
{/snippet}
