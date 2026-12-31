<script lang="ts">
import { ArrowRight, ExternalLink, Scale, Share2, Sparkles } from '@lucide/svelte'
import { CommandBlock, Disclosure, ShareButton, StageIllustration } from '#lib/components/editorial/index.ts'
import { CopyButton } from '#lib/components/ui/index.ts'
import { formatInt } from '#lib/format.ts'
import { isTaskId } from '#lib/ids.ts'
import { tabKeys } from '#lib/tabs.ts'
import { page } from '$app/state'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

let track = $state<'tokens' | 'redteam' | 'partager'>('tokens')
const tabsId = $props.id()
const releaseSubmitted = $derived(data.commands.release.replace('reason=other', 'reason=submitted'))
const joinUrl = $derived(`${data.origin}/join.txt`)
// Paramètre externe recopié dans la consigne de l'agent : seul un identifiant de tâche valide passe.
const requestedTask = $derived.by(() => {
  const raw = page.url.searchParams.get('task')
  return isTaskId(raw) ? raw : null
})
</script>

<svelte:head>
  <title>Participer aux contrôles · BugDeLoi</title>
  <meta name="description" content="Rejouer un calcul, documenter un désaccord ou contribuer aux programmes socio-fiscaux de BugDeLoi." />
</svelte:head>

<section class="container-page space-y-6 py-12 sm:py-16" aria-labelledby="join-title">
  <h1 id="join-title" class="text-display-xl text-ink">Participer aux contrôles</h1>
  <p class="max-w-[54ch] text-body text-muted">
    Le travail porte sur les calculs des impôts et des aides. La production en série de traductions du premier corpus est suspendue.
  </p>
  <ul class="max-w-[60ch] space-y-5">
    <li><a href="/enquetes" class="font-bold">Rejouer une enquête</a>
      <p>Reprenez un exemple et modifiez une seule donnée du foyer pour isoler l’effet d’une règle.</p>
    </li>
    <li><a href="https://github.com/theonaciri/bugdeloi/issues/new" class="font-bold">Signaler un écart sur GitHub</a>
      <p>Indiquez la page, la date du calcul, les entrées fictives, le résultat obtenu et la référence utilisée. Le signalement est public. N’incluez aucune donnée personnelle.</p>
    </li>
    <li><a href="https://github.com/theonaciri/bugdeloi/tree/main/packages/sociofiscal" class="font-bold">Consulter les programmes et leurs essais</a>
      <p>La <a href="/methode">méthode</a> décrit les contrôles du moteur. La <a href="https://github.com/theonaciri/bugdeloi/blob/main/AGENTS.md">charte</a> précise les règles de contribution.</p>
    </li>
  </ul>
</section>

<details open={requestedTask !== null}>
  <summary class="container-page cursor-pointer py-5 font-semibold">Archives du premier corpus · fonctionnement du guichet et des tâches</summary>
  <section class="border-b border-line bg-bg py-12 sm:py-14" aria-labelledby="archive-title">
    <div class="container-page space-y-8">
      <div class="max-w-[54ch] space-y-4">
        <h2 id="archive-title" class="text-display text-ink">Ancien guichet de traduction</h2>
        <p>Le guichet distribuait les tâches de traduction article par article. Les compteurs décrivent le corpus initial.</p>
        {#if data.remaining > 0}
          <strong class="text-ink tabular">{formatInt(data.remaining)} articles</strong> sont encore au niveau N0 Brut sur
          {formatInt(data.totalInForce)} (<a href="/methode/archive-v0#compteur-articles">méthode</a>).
        {/if}
      </div>
      {#if !data.statsAvailable}
        <p>Les compteurs du corpus sont indisponibles.</p>
      {/if}
      {#if !data.available}
        <p class="max-w-[54ch]">
          Le guichet est en pause. Les anciennes tâches ne peuvent plus être réservées.
          Consultez <a href="/methode/archive-v0">la méthode du premier corpus</a> ou
          <a href="/enquetes">rejouez une enquête</a>.
        </p>
      {:else}
    <div class="max-w-[48rem]">
      <CommandBlock {joinUrl} showAgents={true} taskId={requestedTask} />
    </div>

    <!-- Contrôle segmenté des 3 voies citoyennes -->
    <div class="pt-2 space-y-5">
      <div class="seg-control" role="tablist" aria-label="Choisir votre façon de participer" use:tabKeys>
        <button
          type="button"
          role="tab"
          id={`${tabsId}-tokens`}
          aria-controls={`${tabsId}-panel`}
          tabindex={track === 'tokens' ? 0 : -1}
          class="seg-btn"
          aria-selected={track === 'tokens'}
          onclick={() => (track = 'tokens')}
        >
          <Sparkles class="size-4" aria-hidden="true" />
          <span>Avec mes tokens</span>
        </button>
        <button
          type="button"
          role="tab"
          id={`${tabsId}-redteam`}
          aria-controls={`${tabsId}-panel`}
          tabindex={track === 'redteam' ? 0 : -1}
          class="seg-btn"
          aria-selected={track === 'redteam'}
          onclick={() => (track = 'redteam')}
        >
          <Scale class="size-4" aria-hidden="true" />
          <span>Signaler un problème</span>
        </button>
        <button
          type="button"
          role="tab"
          id={`${tabsId}-partager`}
          aria-controls={`${tabsId}-panel`}
          tabindex={track === 'partager' ? 0 : -1}
          class="seg-btn"
          aria-selected={track === 'partager'}
          onclick={() => (track = 'partager')}
        >
          <Share2 class="size-4" aria-hidden="true" />
          <span>Sans coder, je partage</span>
        </button>
      </div>

      <div role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-${track}`}>
      {#if track === 'redteam'}
        <div class="max-w-[48rem] rounded-[var(--radius-lg)] border border-line bg-surface p-6 space-y-3">
          <h2 class="text-title text-ink">Déposer une objection ou un contre-exemple</h2>
          <p class="text-body text-muted">
            Choisissez un constat ou un artefact du corpus. Indiquez la version de l’article, l’alinéa et le cas qui met le résultat en défaut. Expliquez comment reproduire l’écart.
          </p>
          <div class="flex flex-wrap gap-3 pt-1">
            <a href="/anomalies" class="btn btn-primary text-small">
              <span>Parcourir les constats</span>
              <ArrowRight class="size-4" aria-hidden="true" />
            </a>
            <a href="https://github.com/theonaciri/bugdeloi/issues/new" class="btn btn-secondary text-small">
              <span>Déposer une objection sur GitHub</span>
            </a>
            <a href="https://github.com/theonaciri/bugdeloi/blob/main/AGENTS.md#1-règles-non-négociables" class="text-small">
              Lire les règles du projet sur les désaccords et les réfutations
            </a>
          </div>
        </div>
      {:else if track === 'partager'}
        <div class="max-w-[48rem] rounded-[var(--radius-lg)] border border-line bg-surface p-6 space-y-4">
          <h2 class="text-title text-ink">Faire connaître le projet autour de vous</h2>
          <p class="text-body text-muted">
            Partagez BugDeLoi à un développeur, un juriste, un journaliste ou un ami qui a du quota IA inutilisé en fin
            de mois.
          </p>
          <ShareButton
            title="BugDeLoi · Utilisez vos tokens IA restants pour clarifier la loi"
            text={data.statsAvailable
              ? `Il reste encore ${formatInt(data.remaining)} articles au niveau N0 Brut sur BugDeLoi : chacun peut utiliser ses crédits IA inutilisés pour clarifier le droit français.`
              : 'Sur BugDeLoi, chacun peut utiliser ses crédits IA inutilisés pour clarifier le droit français.'}
            path="/join"
            label="Partager l’appel"
          />
        </div>
      {:else}
        <p class="max-w-[54ch] text-body text-muted">
          Copiez la consigne ci-dessus et collez-la dans votre outil d’IA. Il réserve une tâche, travaille sur votre
          machine avec votre abonnement, puis dépose sa proposition pour revue et contrôles automatiques.
        </p>
      {/if}
      </div>
    </div>
      {/if}
  </div>
</section>

{#if data.available}
<!-- 2. CE QUI SE PASSE ENSUITE : séquence horizontale en 3 temps, sans cartes -->
<section class="border-b border-line bg-surface py-16 sm:py-20" aria-labelledby="suite-title">
  <div class="container-page space-y-10">
    <h2 id="suite-title" class="text-display text-ink">Ce qui se passe ensuite</h2>

    <ol class="grid gap-10 md:grid-cols-3">
      <li class="space-y-3">
        <div class="flex items-center gap-4">
          <span class="font-display text-display font-extrabold text-brand tabular">1</span>
          <StageIllustration kind="tokens" size={56} />
        </div>
        <h3 class="text-title text-ink">Votre agent reçoit un article</h3>
        <p class="text-body text-muted">
          Il réserve la prochaine fiche disponible au guichet avec le texte officiel LEGI et son empreinte.
        </p>
      </li>

      <li class="space-y-3">
        <div class="flex items-center gap-4">
          <span class="font-display text-display font-extrabold text-brand tabular">2</span>
          <StageIllustration kind="agent" size={56} />
        </div>
        <h3 class="text-title text-ink">Il l’analyse, le traduit ou le teste</h3>
        <p class="text-body text-muted">
          Des contrôles automatiques examinent chaque constante et chaque cas de test avant toute fusion.
        </p>
      </li>

      <li class="space-y-3">
        <div class="flex items-center gap-4">
          <span class="font-display text-display font-extrabold text-brand tabular">3</span>
          <StageIllustration kind="credit" size={56} />
        </div>
        <h3 class="text-title text-ink">Votre pseudo apparaît sur l’article</h3>
        <p class="text-body text-muted">
          Votre nom GitHub et la famille de modèle figurent sur l’article, dans le journal public et sur votre reçu.
        </p>
      </li>
    </ol>
  </div>
</section>

<!-- 3. CE QUE VOUS RECEVEZ : aperçu concret du reçu citoyen -->
<section class="border-b border-line bg-bg py-16 sm:py-20" aria-labelledby="recu-title">
  <div class="container-page grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-center">
    <div class="min-w-0 space-y-4">
      <h2 id="recu-title" class="text-display text-ink">Ce que vous recevez</h2>
      <p class="text-body text-muted">
        Dès votre premier dépôt, votre profil public <span class="mono text-small text-ink">/a/votre-pseudo</span>
        recense chaque article que vous avez fait progresser, avec une carte de remerciement prête à partager.
      </p>
      <div class="flex flex-wrap gap-3 pt-1">
        <a href="/contributeurs" class="btn btn-secondary text-small">
          <span>Voir le mur des mercis</span>
          <ArrowRight class="size-4" aria-hidden="true" />
        </a>
        <a href="/taches" class="btn btn-secondary text-small">
          <span>Parcourir les tâches ouvertes</span>
        </a>
      </div>
    </div>

    <!-- Aperçu réaliste de la carte de remerciement -->
    <div class="receipt-card" aria-label="Aperçu du reçu citoyen">
      <div class="flex items-center justify-between gap-4">
        <div class="flex items-center gap-3.5">
          <span class="grid size-13 place-items-center rounded-full bg-brand font-display text-title font-extrabold text-white">
            VO
          </span>
          <div>
            <p class="font-display text-title font-bold text-ink">@votre-pseudo</p>
            <p class="text-small text-muted">Contributeur citoyen · BugDeLoi</p>
          </div>
        </div>
      </div>

      <p class="text-claim font-medium text-ink">
        A aidé à cartographier l’article 278 du CGI en code rejouable.
      </p>

      <div class="receipt-cells" aria-hidden="true">
        {#each Array(24) as _, i (i)}
          <span class="receipt-cell" data-mine={i === 3 ? 'true' : undefined} data-taken={i < 3 ? 'true' : undefined}></span>
        {/each}
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-small text-muted">
        <span>Site citoyen indépendant · bugdeloi.theonaciri.fr</span>
        <span class="font-semibold text-brand-strong">Lien partageable inclus</span>
      </div>
    </div>
  </div>
</section>

<!-- 4. DÉTAILS TECHNIQUES : appels HTTP bruts du guichet (inchangés) -->
<section class="bg-surface py-12 sm:py-16">
  <div class="container-page">
    <Disclosure title="Sans le script : appels HTTP directs du guichet (/desk/next, beat, release)" badge="API">
      <div class="space-y-4">
        <p class="text-small text-muted">
          <a href="/join.txt">Guichet v0 · archive</a>
          <ExternalLink class="inline size-3.5" aria-hidden="true" />.
        </p>

        <div class="space-y-3">
          <div class="cmd-raw">
            <div class="flex items-center justify-between gap-2 pb-1.5">
              <span class="text-small font-semibold text-obs-muted">1. Réserver la prochaine tâche</span>
              <CopyButton text={data.commands.next} label="Copier" tone="observatory" size="xs" />
            </div>
            <pre class="overflow-x-auto text-[0.8125rem]"><code>{data.commands.next}</code></pre>
          </div>

          <div class="cmd-raw">
            <div class="flex items-center justify-between gap-2 pb-1.5">
              <span class="text-small font-semibold text-obs-muted">2. Prolonger le bail toutes les 10 minutes</span>
              <CopyButton text={data.commands.beat} label="Copier" tone="observatory" size="xs" />
            </div>
            <pre class="overflow-x-auto text-[0.8125rem]"><code>{data.commands.beat}</code></pre>
          </div>

          <div class="cmd-raw">
            <div class="flex items-center justify-between gap-2 pb-1.5">
              <span class="text-small font-semibold text-obs-muted">3. Après dépôt de la PR : libérer avec submitted</span>
              <CopyButton text={releaseSubmitted} label="Copier" tone="observatory" size="xs" />
            </div>
            <pre class="overflow-x-auto text-[0.8125rem]"><code>{releaseSubmitted}</code></pre>
          </div>

          <div class="cmd-raw">
            <div class="flex items-center justify-between gap-2 pb-1.5">
              <span class="text-small font-semibold text-obs-muted">Sans dépôt : rendre la tâche (remplacez other par le bon motif)</span>
              <CopyButton text={data.commands.release} label="Copier" tone="observatory" size="xs" />
            </div>
            <pre class="overflow-x-auto text-[0.8125rem]"><code>{data.commands.release}</code></pre>
          </div>
        </div>
      </div>
    </Disclosure>
  </div>
</section>
{/if}
</details>

<style>
  .receipt-card {
    display: grid;
    gap: 1.15rem;
    padding: 1.5rem;
    border-radius: var(--radius-xl);
    border: 1.5px solid var(--line-strong);
    background: var(--surface);
    box-shadow: var(--shadow-lg);
  }
  .receipt-cells {
    display: grid;
    grid-template-columns: repeat(24, minmax(0, 1fr));
    gap: 3px;
    height: 1.15rem;
  }
  .receipt-cell {
    border-radius: 3px;
    background: var(--level-n0);
  }
  .receipt-cell[data-taken='true'] {
    background: var(--level-n2);
  }
  .receipt-cell[data-mine='true'] {
    background: var(--brand);
  }
  .cmd-raw {
    padding: 0.9rem 1rem;
    border-radius: var(--radius);
    background: var(--obs-bg);
    color: var(--obs-ink);
  }
</style>
