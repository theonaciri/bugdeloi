<script lang="ts">
import { VERDICT_LABEL } from '@bugdeloi/core/findings'
import { AuthorChip, Disclosure, ShareBar } from '#lib/components/editorial/index.ts'
import FlowDiagram from '#lib/components/FlowDiagram.svelte'
import { findingSteps } from '#lib/finding-guide.ts'
import { etatLabel, formatDateTime, formatLegiDate } from '#lib/format.ts'
import type { PageProps } from './$types'

const STATUS: Record<string, { label: string; pill: string }> = {
  candidate: { label: 'Candidat', pill: 'pill-sky' },
  reproduced: { label: 'Reproduit', pill: 'pill-amber' },
  qualified: { label: 'Qualifié par un juriste', pill: 'pill-emerald' },
  published: { label: 'Publié après verdict humain', pill: 'pill-emerald' },
  rejected: { label: 'Écarté par un juriste', pill: 'pill-coral' },
}

let { data }: PageProps = $props()
const item = $derived(data.finding)
const rejected = $derived(item.status === 'rejected')
const pending = $derived(item.status === 'candidate' || item.status === 'reproduced')
const title = $derived(item.type === 'SYNTAXE' ? 'Défaut typographique' : item.typeLabel)
const currentStep = $derived(findingSteps.findIndex((step) => step.status === item.status))
const status = $derived(STATUS[item.status] ?? { label: 'Statut indisponible', pill: 'pill-neutral' })
const otherArticles = $derived(
  item.articles.filter((article) => article.id !== item.source?.id && article.id !== item.target?.id),
)
const abrogation = $derived(
  item.target?.etat === 'ABROGE' && item.target.dateFin && !item.target.dateFin.startsWith('2999')
    ? `Abrogé le ${formatLegiDate(item.target.dateFin)}`
    : null,
)

function articleLabel(ref: typeof item.source, fallback: string) {
  const label = ref?.num ? [ref.code, ref.num].filter(Boolean).join(' · ') : null
  return label && label.length <= 20 ? `Art. ${label}` : fallback
}
</script>

<svelte:head>
  <title>{title} · {item.id} · BugDeLoi</title>
  <meta name="description" content="Le texte concerné, les contrôles effectués et l’état de la relecture humaine pour le dossier {item.id}." />
</svelte:head>

<article>
  <header class="band-wash">
    <div class="container-wide space-y-5 py-12 sm:py-16">
      <p class="text-sm">
        <a href={rejected ? '/anomalies/cimetiere' : '/anomalies'}>
          {rejected ? '← Retour aux signalements écartés' : '← Retour aux anomalies'}
        </a>
      </p>
      <h1 class="text-4xl tracking-tight sm:text-5xl">{title}</h1>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <code class="text-sm text-muted">{item.id}</code>
        <span class="pill {status.pill}">{status.label}</span>
      </div>

      {#if pending}
        <div class="max-w-3xl space-y-1 rounded-[var(--radius-lg)] border border-amber-line bg-notice p-5 text-notice-ink">
          <p class="font-semibold">En attente de qualification</p>
          <p class="text-sm leading-relaxed">
            {#if item.status === 'reproduced'}
              Deux programmes indépendants ont retrouvé ce signalement. Un juriste doit encore relire le texte et
              signer son verdict. Le signalement ne compte pas parmi les anomalies qualifiées.
            {:else}
              Un premier programme a repéré ce signalement. Un contrôle indépendant doit d’abord retrouver le résultat.
              Si ce contrôle le confirme, un juriste pourra examiner le dossier. Le signalement ne compte pas parmi
              les anomalies qualifiées.
            {/if}
          </p>
        </div>
      {/if}
      <ShareBar title={title} text={`${title} · ${item.id} (${status.label}) · BugDeLoi`} />
    </div>
  </header>

  <div class="border-t border-line bg-bg">
    <div class="container-wide space-y-12 py-12 sm:py-16">
      <section class="max-w-3xl space-y-4" aria-labelledby="constat">
        <h2 id="constat" class="text-2xl sm:text-3xl">Ce que le programme a repéré</h2>
        <AuthorChip institution="sweep" size="sm" />
        {#if item.type === 'REF_MORTE'}
          <p class="leading-relaxed">Un article en vigueur renvoie à un article que le programme a identifié comme abrogé à la date du contrôle.</p>
          <FlowDiagram
            title="Le renvoi signalé"
            description={`${articleLabel(item.source, 'L’article qui fait le renvoi')} cite ${articleLabel(item.target, 'l’article cité')}.`}
            from={articleLabel(item.source, 'Article source')}
            to={articleLabel(item.target, 'Article cité')}
            relation="Cite"
            detail={abrogation}
          />
          <p class="leading-relaxed text-muted">
            Un renvoi à un ancien texte peut être volontaire. Une règle de transition peut, par exemple, maintenir
            les anciennes règles pour certaines situations. Un juriste examine le contexte du renvoi pour trancher.
          </p>
          <Disclosure title="Afficher le signalement enregistré par le programme">
            <p class="text-sm leading-relaxed">{item.claim}</p>
          </Disclosure>
        {:else}
          <p class="leading-relaxed">{item.claim}</p>
        {/if}
      </section>

      <section class="space-y-4 border-t border-line pt-8" aria-labelledby="verification">
        <h2 id="verification" class="text-2xl sm:text-3xl">Avancement des contrôles</h2>
        <ol class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Étapes de traitement du signalement">
          {#each findingSteps as step, index (step.status)}
            {@const reached = rejected ? index < 2 : index < currentStep}
            {@const active = item.status === step.status}
            <li
              class="space-y-2 rounded-[var(--radius-xl)] border bg-surface p-4
                {active ? 'border-line-strong ring-1 ring-line-strong' : 'border-line'}"
              aria-current={active ? 'step' : undefined}
            >
              <p class="font-display text-lg font-bold">{step.term}</p>
              <p class="pill {(active || reached ? STATUS[step.status]?.pill : null) ?? 'pill-neutral'}">
                {active ? 'Étape actuelle' : reached ? 'Étape terminée' : rejected ? 'Étape non atteinte' : 'Étape à venir'}
              </p>
              <p class="text-sm leading-relaxed text-muted">{step.definition}</p>
            </li>
          {/each}
        </ol>
        {#if rejected}
          <p class="text-sm text-muted">Un juriste a écarté le signalement. <a href="#verdict">Lire son motif</a>.</p>
        {:else if item.humanQualified}
          <p class="text-sm"><a href="#verdict">Lire le verdict du juriste</a></p>
        {/if}
      </section>

      <section class="max-w-3xl space-y-4" aria-labelledby="passage">
        <h2 id="passage" class="text-2xl sm:text-3xl">Passage exact du texte de loi</h2>
        {#if item.excerpts.length > 0}
          <p class="text-sm leading-relaxed text-muted">Le surlignage montre le passage relevé par le programme dans les extraits du certificat.</p>
          {#each item.excerpts as excerpt}
            <blockquote class="wrap-anywhere whitespace-pre-wrap rounded-[var(--radius-xl)] border border-line bg-surface p-5 font-law text-lg leading-relaxed">{excerpt.before}<mark>{excerpt.marked}</mark>{excerpt.after}</blockquote>
          {/each}
        {:else}
          <p class="text-muted">Le dossier ne contient pas d’extrait. Les liens vers Légifrance ci-dessous donnent accès aux textes concernés.</p>
        {/if}
        {#if item.hints.length}
          <h3 class="text-xl">Mots et expressions à examiner</h3>
          <p class="text-sm leading-relaxed text-muted">Ces expressions proches du passage peuvent aider à comprendre le contexte du signalement.</p>
          <ul class="list-disc space-y-1 ps-5">
            {#each item.hints as hint}<li>« {hint} »</li>{/each}
          </ul>
        {/if}
      </section>

      <section class="max-w-4xl space-y-4 border-t border-line pt-8" aria-labelledby="articles">
        <h2 id="articles" class="text-2xl sm:text-3xl">Articles concernés</h2>
        {#if item.projectionDate}
          <p class="text-sm text-muted">Textes en vigueur examinés à la date du {formatLegiDate(item.projectionDate)}.</p>
        {/if}
        {#if item.source || item.target}
          <div class="grid gap-y-5 {item.source && item.target ? 'sm:grid-cols-2 sm:divide-x sm:divide-line' : ''}">
            {@render version(item.type === 'REF_MORTE' ? 'Article qui fait le renvoi' : 'Article signalé', item.source)}
            {@render version('Article cité (dernière version connue)', item.target, Boolean(item.source))}
          </div>
        {/if}
        {#if otherArticles.length}
          <ul aria-label="Versions d’articles sur Légifrance" class="space-y-2 text-sm">
            {#each otherArticles as article (article.id)}
              <li>
                <a href={article.url} rel="external">{article.id} sur Légifrance</a>{#if article.dateDebut} · version du {formatLegiDate(article.dateDebut)}{/if}
              </li>
            {/each}
          </ul>
        {:else if !item.source && !item.target}
          <p class="text-sm text-muted">Aucune référence d’article n’est disponible pour ce dossier.</p>
        {/if}
      </section>

      <div class="grid gap-4 border-t border-line pt-8 lg:grid-cols-2">
        <section class="min-w-0 space-y-3 rounded-[var(--radius-xl)] border border-line bg-surface p-5 sm:p-6" aria-labelledby="controle-independant">
          <h2 id="controle-independant" class="text-2xl sm:text-3xl">Contrôle indépendant</h2>
          <p class="leading-relaxed text-muted">
            Un second programme examine les archives séparément pour voir s’il retrouve le même signalement.
          </p>
          {#if typeof item.reproduction.verdict === 'string'}
            <p class="font-semibold">
              {item.reproduction.verdict === 'confirmé'
                ? 'Le second programme a retrouvé le même résultat.'
                : `Résultat enregistré : ${item.reproduction.verdict}`}
            </p>
            <dl class="space-y-2 text-sm">
              {#if typeof item.reproduction.source === 'string'}
                <div><dt class="text-muted">Source du contrôle</dt><dd class="wrap-anywhere">{item.reproduction.source}</dd></div>
              {/if}
              {#if typeof item.reproduction.checked_at === 'string'}
                <div><dt class="text-muted">Date du contrôle</dt><dd>{formatDateTime(item.reproduction.checked_at)}</dd></div>
              {/if}
            </dl>
          {:else}
            <p class="text-sm text-muted">Le résultat de ce contrôle ne figure pas encore dans le dossier.</p>
          {/if}
        </section>

        <section class="min-w-0 space-y-3 rounded-[var(--radius-xl)] border border-line bg-surface p-5 sm:p-6" aria-labelledby="verdict">
          <h2 id="verdict" class="text-2xl sm:text-3xl">Verdict humain</h2>
          {#if item.qualification}
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <AuthorChip handle={item.qualification.reviewer} roleLabel="Relecture humaine" size="sm" />
              <time class="text-sm text-muted" datetime={item.qualification.qualified_at}>
                {formatDateTime(item.qualification.qualified_at)}
              </time>
            </div>
            <p class="pill {status.pill}">{VERDICT_LABEL[item.qualification.verdict]}</p>
            <p class="whitespace-pre-wrap leading-relaxed">{item.qualification.note}</p>
            <p class="text-sm"><a href="https://github.com/theonaciri/bugdeloi/commit/{item.qualification.commit}" rel="external">Consulter le verdict signé sur GitHub</a></p>
          {:else if pending}
            <p class="leading-relaxed text-muted">Un juriste doit encore déterminer si le signalement correspond à un défaut du texte, à une lacune ou à un choix volontaire.</p>
          {:else}
            <p class="text-muted">Le détail du verdict est indisponible dans ce dossier.</p>
          {/if}
        </section>
      </div>
    </div>
  </div>

  <section class="border-t border-line bg-bg" aria-labelledby="donnees-techniques">
    <div class="container-wide space-y-4 py-12 sm:py-16">
      <h2 id="donnees-techniques" class="text-2xl sm:text-3xl">Données techniques et reproductibilité</h2>
      <p class="max-w-[54ch] leading-relaxed text-muted">
        Le certificat regroupe les données et les versions utilisées pour le contrôle. La commande permet de relancer ce contrôle.
      </p>
      <div class="grid max-w-4xl gap-3">
        <Disclosure title="Commande de rejeu">
          {#if item.replay}
            <pre class="wrap-anywhere whitespace-pre-wrap rounded-[var(--radius)] bg-obs-bg p-4 text-sm text-obs-ink"><code>{item.replay}</code></pre>
          {:else}
            <p class="text-sm text-muted">Le certificat ne contient aucune commande.</p>
          {/if}
        </Disclosure>
        <Disclosure title="Certificat complet (JSON)">
          <pre class="wrap-anywhere whitespace-pre-wrap rounded-[var(--radius)] bg-obs-bg p-4 text-sm text-obs-ink"><code>{item.certificate}</code></pre>
        </Disclosure>
      </div>
    </div>
  </section>
</article>

{#snippet version(label: string, ref: typeof item.source, separated = false)}
  {#if ref}
    <div class="min-w-0 space-y-2 pr-5 {separated ? 'sm:pl-5' : ''}">
      <h3 class="text-xl">{label}</h3>
      <p>
        {#if ref.code || ref.num}
          <strong>{[ref.code, ref.num ? `Article ${ref.num}` : null].filter(Boolean).join(' · ')}</strong>
        {:else}
          <strong>{ref.id}</strong>
        {/if}
      </p>
      <p class="text-sm">
        <a href={ref.url} target="_blank" rel="external noopener">Lire l’article sur Légifrance</a>
      </p>
      <dl class="space-y-1 text-sm">
        <div><dt class="inline text-muted">État :</dt> <dd class="inline">{etatLabel(ref.etat)}</dd></div>
        <div><dt class="inline text-muted">Début de la version :</dt> <dd class="inline">{ref.dateDebut ? formatLegiDate(ref.dateDebut) : 'Date inconnue'}</dd></div>
        <div><dt class="inline text-muted">Fin de la version :</dt> <dd class="inline">{ref.dateFin ? formatLegiDate(ref.dateFin) : 'Date inconnue'}</dd></div>
      </dl>
    </div>
  {/if}
{/snippet}
