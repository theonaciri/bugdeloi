<script lang="ts">
import { ArrowRight, Code2, ExternalLink } from '@lucide/svelte'
import { garantie } from '#lib/certificats.ts'
import EmptyState from '#lib/components/EmptyState.svelte'
import {
  Disclosure,
  JourneyLine,
  type JourneyStationMeta,
  ProofGauge,
  ShareButton,
} from '#lib/components/editorial/index.ts'
import { etatLabel, formatDateTime, formatLegiDate, formatPeriod, linkTypeLabel } from '#lib/format.ts'
import { LEVEL_INFO, type Level } from '#lib/levels.ts'
import { tabKeys } from '#lib/tabs.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
const a = $derived(data.article)
const title = $derived(a.num ? `Article ${a.num}` : a.id)

let activeTab = $state<'texte' | 'doctrine' | 'liens'>('texte')
const tabsId = $props.id()
// Navigation entre articles ou versions : on revient au texte, et jamais sur un onglet Doctrine vide.
$effect.pre(() => {
  void a.id
  activeTab = 'texte'
})
const shownTab = $derived(activeTab === 'doctrine' && data.doctrine.length === 0 ? 'texte' : activeTab)

const stationMeta = $derived.by(() => {
  const out: Partial<Record<Level, JourneyStationMeta>> = {}
  // Aucune identité déduite d’un bail ou d’un dépôt qui ne correspond pas à la version publiée.
  for (const c of data.contributors) {
    const lvl = c.role === 'analyst' ? 'N1' : 'N2'
    out[lvl] = {
      handle: c.handle,
      linked: c.linked,
      creditLabel:
        c.source === 'externe'
          ? 'Pseudo externe déclaré'
          : c.model
            ? `Modèle déclaré : ${c.model}${c.family ? ` · ${c.family}` : ''}`
            : 'Auteur déclaré',
      dateLabel: `Dépôt : ${formatLegiDate(c.submittedAt.slice(0, 10))}${c.integratedAt ? ` · Fusion : ${formatLegiDate(c.integratedAt.slice(0, 10))}` : ''}`,
    }
  }
  if (a.level !== 'N0' && !out.N1) out.N1 = { creditLabel: 'Attribution non documentée' }
  if (a.catalaFile && !out.N2) out.N2 = { creditLabel: 'Attribution non documentée' }
  return out
})
</script>

<svelte:head>
  <title>{title} · {a.text.short ?? a.text.title} · BugDeLoi</title>
  <meta
    name="description"
    content={`${title} du ${a.text.title} : texte officiel LEGI, parcours de vérification N0 à N4, auteurs et historique des versions.`}
  />
  <meta property="og:title" content={`${title} · ${a.text.title} · BugDeLoi`} />
</svelte:head>

<article>
  <header class="border-b border-line bg-bg py-10 sm:py-14">
    <div class="container-page space-y-6">
      <nav aria-label="Fil d’Ariane" class="text-small">
        <ol class="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-muted">
          <li>
            {#if a.text.code}<a href="/carte?code={a.text.code}">{a.text.title}</a>{:else}{a.text.title}{/if}
          </li>
          {#each a.crumbs as c (c.id)}
            <li class="flex items-baseline gap-2">
              <span aria-hidden="true">/</span>
              {#if a.text.code}<a href="/carte?code={a.text.code}&s={c.id}">{c.title}</a>{:else}{c.title}{/if}
            </li>
          {/each}
          <li class="flex items-baseline gap-2">
            <span aria-hidden="true">/</span>
            <span aria-current="page" class="font-semibold text-ink">{title}</span>
          </li>
        </ol>
      </nav>

      <div class="flex flex-wrap items-start justify-between gap-6">
        <div class="min-w-0 space-y-3">
          <h1 class="text-display text-ink">{title}</h1>
          <p class="font-display text-title font-semibold text-ink/85">{a.text.title}</p>
          <div class="flex flex-wrap items-center gap-3 pt-1">
            <ProofGauge level={a.level} isRef={a.level === 'REF' || a.coverage.length > 0} size="md" />
            <span class="text-small text-muted">
              {etatLabel(a.etat)} · {formatPeriod(a.dateDebut, a.dateFin)}
            </span>
          </div>
          <p class="max-w-[54ch] text-body text-muted">
            {#if a.flags.includes('contested')}
              <strong class="text-contested">Contesté.</strong> Le niveau reste gelé tant que l’objection est ouverte.
            {:else if a.level === 'N0'}
              Seul le texte officiel est importé. Aucune analyse ni traduction n’est encore intégrée.
            {:else}
              {LEVEL_INFO[a.level].meaning}
            {/if}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          {#if a.catalaFile}
            <a
              href="https://github.com/theonaciri/bugdeloi/blob/main/{a.catalaFile}"
              rel="external noopener"
              target="_blank"
              class="btn btn-primary text-small"
            >
              <Code2 class="size-4" aria-hidden="true" />
              <span>Voir le programme</span>
            </a>
          {:else if a.level === 'N0' || a.level === 'N1' || a.level === 'N2'}
            <a href="/join" class="btn btn-primary text-small">
              <span>Prendre cet article</span>
              <ArrowRight class="size-4" aria-hidden="true" />
            </a>
          {/if}
          <a href={data.legifrance} rel="external noopener" target="_blank" class="btn btn-secondary text-small">
            <span>Légifrance</span>
            <ExternalLink class="size-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      <!-- Ligne de métro unifiée N0 → N4 avec visages des auteurs -->
      <div class="pt-4">
        <JourneyLine currentLevel={a.level} {stationMeta} />
      </div>
    </div>
  </header>

  <div class="bg-surface py-12 sm:py-16">
    <div class="container-page space-y-10">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div class="seg-control" role="tablist" aria-label="Sections de l’article" use:tabKeys>
          <button
            type="button"
            role="tab"
            id={`${tabsId}-texte`}
            aria-controls={`${tabsId}-panel`}
            tabindex={shownTab === 'texte' ? 0 : -1}
            aria-selected={shownTab === 'texte'}
            class="seg-btn"
            onclick={() => (activeTab = 'texte')}
          >
            Texte officiel
          </button>
          {#if data.doctrine.length > 0}
            <button
              type="button"
              role="tab"
              id={`${tabsId}-doctrine`}
              aria-controls={`${tabsId}-panel`}
              tabindex={shownTab === 'doctrine' ? 0 : -1}
              aria-selected={shownTab === 'doctrine'}
              class="seg-btn"
              onclick={() => (activeTab = 'doctrine')}
            >
              Doctrine BOFiP ({data.doctrine.length})
            </button>
          {/if}
          <button
            type="button"
            role="tab"
            id={`${tabsId}-liens`}
            aria-controls={`${tabsId}-panel`}
            tabindex={shownTab === 'liens' ? 0 : -1}
            aria-selected={shownTab === 'liens'}
            class="seg-btn"
            onclick={() => (activeTab = 'liens')}
          >
            Versions ({a.versions.length}) & liens ({a.links.length})
          </button>
        </div>

        <ShareButton
          title={`${title} · ${a.text.title} · BugDeLoi`}
          text={`${title} du ${a.text.title} (${a.level}) sur BugDeLoi.`}
          path={`/article/${a.id}`}
        />
      </div>

      <div role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-${shownTab}`}>
      {#if shownTab === 'texte'}
        <section aria-labelledby="texte" class="max-w-[68ch] space-y-6">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="texte" class="text-title text-ink">Texte officiel</h2>
            <span class="text-small text-subtle">Seul le texte publié sur Légifrance fait foi.</span>
          </div>
          {#if data.contentSafe}
            <div class="legal-text text-ink">
              {@html data.contentSafe}
            </div>
          {:else}
            <EmptyState title="Les archives ne contiennent pas de texte pour cette version." />
          {/if}

          {#if data.notaSafe}
            <div class="rounded-[var(--radius-lg)] bg-amber-soft/60 p-5">
              <h3 class="font-display text-body font-bold text-amber">Note officielle (Nota)</h3>
              <div class="legal-text mt-2">{@html data.notaSafe}</div>
            </div>
          {/if}

          {#if data.certificat}
            {@const c = data.certificat.fiche}
            {@const dossier = `https://github.com/theonaciri/bugdeloi/blob/${data.certificat.revision ?? 'main'}`}
            <section id="certificat" class="scroll-mt-24 space-y-4 border-t border-line pt-6" aria-labelledby="certificat-title">
              <h2 id="certificat-title" class="text-title text-ink">Certificat du noyau</h2>
              {#if c.perime}
                <p class="text-body text-ink">Ce certificat ne vaut plus : {c.perime}.</p>
              {:else}
                <p class="text-body text-muted">
                  Le programme ci-dessous a été tiré de ce texte sans règle écrite par une IA. {garantie(c)}. Il vaut {formatPeriod(c.validite.debut, c.validite.fin)}.
                </p>
              {/if}
              <ul class="list-disc space-y-1 pl-5 text-small text-ink">
                {#each c.resumes as r, i (i)}<li>{r}</li>{/each}
              </ul>
              <h3 class="text-body font-bold text-ink">Limites</h3>
              <ul class="list-disc space-y-1 pl-5 text-small text-muted">
                {#each c.perimetre as l (l)}<li>{l}</li>{/each}
              </ul>
              <details>
                <summary class="cursor-pointer text-small font-semibold text-ink">Ce qui a été contrôlé</summary>
                <ul class="mt-2 list-disc space-y-1 pl-5 text-small text-muted">
                  {#each c.enonces as e (e.texte)}<li>{e.texte}{e.nombre > 1 ? ` (${e.nombre} fois)` : ''}</li>{/each}
                </ul>
              </details>
              <details>
                <summary class="cursor-pointer text-small font-semibold text-ink">Programme Catala engendré</summary>
                <!-- svelte-ignore a11y_no_noninteractive_tabindex : un code qui défile doit pouvoir se parcourir au clavier. -->
                <pre class="mono mt-2 max-h-[32rem] overflow-auto rounded-[var(--radius-lg)] border border-line bg-surface p-4 text-small" tabindex="0">{data.certificat.programme}</pre>
              </details>
              {#if c.dependances.length}
                <p class="text-small text-muted">
                  Articles cités et épinglés :
                  {#each c.dependances as d, i (d.legiarti)}{i ? ', ' : ''}<a href={`/article/${d.legiarti}`}>{d.num}</a>{/each}.
                </p>
              {/if}
              <p class="text-small text-muted">
                Pour tout recalculer :
                <a href={`${dossier}/certificats/${c.legiarti}/certificat.json`} rel="external noopener">certificat</a>,
                <a href={`${dossier}/certificats/${c.legiarti}/programme.catala_fr`} rel="external noopener">programme</a>,
                <a href={`${dossier}/certificats/textes/${c.legiarti}.json`} rel="external noopener">texte épinglé</a> et
                <a href={`${dossier}/docs/NOYAU.md`} rel="external noopener">commandes</a>{data.certificat.revision
                  ? `, à la révision ${data.certificat.revision.slice(0, 12)}`
                  : ''}. État comparé à notre copie de LEGI le {formatDateTime(data.certificat.controleLe)}.
              </p>
              <p class="text-small"><a href="/certificats">Tous les articles certifiés et les motifs d’abstention</a></p>
            </section>
          {/if}
        </section>
      {:else if shownTab === 'doctrine'}
        <section aria-labelledby="doctrine-tab" class="max-w-[68ch] space-y-5">
          <h2 id="doctrine-tab" class="text-title text-ink">Doctrine fiscale (BOFiP)</h2>
          <p class="text-body text-muted">
            Commentaires de l’administration fiscale, présentés séparément de la loi votée. Tout écart peut faire
            l’objet d’un signalement.
          </p>
          <ul class="space-y-4">
            {#each data.doctrine as entry (entry.bofipRef)}
              <li class="rounded-[var(--radius-lg)] border border-line bg-bg p-5 space-y-1.5">
                <a
                  href={entry.url}
                  rel="external noopener"
                  target="_blank"
                  class="inline-flex items-center gap-1 mono text-small font-bold text-brand-strong"
                >
                  <span>{entry.bofipRef}</span>
                  <ExternalLink class="size-3.5" aria-hidden="true" />
                </a>
                <p class="font-display text-body font-bold text-ink">{entry.title}</p>
                <p class="text-small text-muted">{entry.note}</p>
              </li>
            {/each}
          </ul>
        </section>
      {:else}
        <section aria-labelledby="versions" class="space-y-10">
          <div class="space-y-4">
            <h2 id="versions" class="text-title text-ink">Historique des versions</h2>
            <div class="overflow-x-auto rounded-[var(--radius-lg)] border border-line">
              <table class="w-full min-w-[32rem] border-collapse text-left text-small">
                <thead class="bg-bg text-[0.8125rem] text-muted">
                  <tr class="border-b border-line">
                    <th scope="col" class="px-4 py-2.5">Identifiant</th>
                    <th scope="col" class="px-4 py-2.5">État</th>
                    <th scope="col" class="px-4 py-2.5">Début</th>
                    <th scope="col" class="px-4 py-2.5">Fin</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-line">
                  {#each a.versions as v (v.id)}
                    <tr aria-current={v.id === a.id ? 'true' : undefined} class={v.id === a.id ? 'bg-brand-soft/40' : ''}>
                      <td class="px-4 py-2.5">
                        {#if v.id === a.id}
                          <span class="mono font-bold text-ink">{v.id}</span>
                          <span class="text-[0.8125rem] text-brand-strong"> (actuelle)</span>
                        {:else if v.inDb}
                          <a class="mono" href="/article/{v.id}">{v.id}</a>
                        {:else}
                          <a class="mono inline-flex items-center gap-1" href={data.versionLinks[v.id]} rel="external noopener" target="_blank">
                            <span>{v.id}</span>
                            <ExternalLink class="size-3" aria-hidden="true" />
                          </a>
                        {/if}
                      </td>
                      <td class="px-4 py-2.5">{v.inDb ? etatLabel(v.etat) : 'Légifrance'}</td>
                      <td class="px-4 py-2.5 tabular">{v.dateDebut ? formatLegiDate(v.dateDebut, 'debut') : 'Inconnue'}</td>
                      <td class="px-4 py-2.5 tabular">{v.dateFin ? formatLegiDate(v.dateFin) : 'Inconnue'}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          </div>

          <div class="space-y-4">
            <h2 id="liens" class="text-title text-ink">Articles liés</h2>
            {#if a.links.length === 0}
              <EmptyState title="Aucun lien enregistré pour cette version." />
            {:else}
              <div class="overflow-x-auto rounded-[var(--radius-lg)] border border-line">
                <table class="w-full min-w-[32rem] border-collapse text-left text-small">
                  <thead class="bg-bg text-[0.8125rem] text-muted">
                    <tr class="border-b border-line">
                      <th scope="col" class="px-4 py-2.5">Type</th>
                      <th scope="col" class="px-4 py-2.5">Sens</th>
                      <th scope="col" class="px-4 py-2.5">Texte lié</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-line">
                    {#each a.links as l, i (i)}
                      <tr class="align-top">
                        <td class="px-4 py-2.5">{linkTypeLabel(l.typeLien)}</td>
                        <td class="px-4 py-2.5 text-muted">
                          {#if l.sens === 'source'}
                            {l.typeLien === 'CITATION' ? 'Cet article cite' : 'Depuis cet article'}
                          {:else if l.sens === 'cible'}
                            {l.typeLien === 'CITATION' ? 'Cité par' : 'Vers cet article'}
                          {:else}
                            Non précisé
                          {/if}
                        </td>
                        <td class="px-4 py-2.5">
                          {#if l.label}<span class="block font-medium text-ink">{l.label}</span>{/if}
                          <span class="text-[0.8125rem] text-muted">
                            {[l.targetNature, l.targetTextNum, l.targetNum ? `art. ${l.targetNum}` : null, l.targetDate ? formatLegiDate(l.targetDate) : null]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          {#if l.targetId}
                            <span class="block text-[0.8125rem]">
                              {#if l.internal}
                                <a class="mono" href="/article/{l.targetId}">{l.targetId}</a>
                              {:else if data.targetLinks[l.targetId]}
                                <a class="mono inline-flex items-center gap-1" href={data.targetLinks[l.targetId]} rel="external noopener" target="_blank">
                                  <span>{l.targetId}</span>
                                  <ExternalLink class="size-3" aria-hidden="true" />
                                </a>
                              {:else}
                                <span class="mono">{l.targetId}</span>
                              {/if}
                            </span>
                          {/if}
                        </td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
              {#if a.linksTruncated}<p class="text-small text-muted">Liste limitée aux {a.links.length} premiers liens.</p>{/if}
            {/if}
          </div>
        </section>
      {/if}
      </div>

      {#if a.coverage.length > 0}
        <section class="max-w-[68ch] rounded-[var(--radius-lg)] border border-gold-line bg-gold-soft/45 p-5 space-y-3" aria-labelledby="couverture">
          <h2 id="couverture" class="font-display text-body font-bold text-ink">Couverture de recherche publique (Inria)</h2>
          <ul class="space-y-2 text-small">
            {#each a.coverage as c (`${c.source}:${c.file}:${c.legiarti}`)}
              <li class="rounded-[var(--radius)] bg-surface p-3 border border-line">
                <span class="font-bold text-ink">{c.source}</span>
                <span class="mono block wrap-anywhere text-muted">{c.file}{c.line ? `:${c.line}` : ''}</span>
                {#if c.heading}<span class="mt-0.5 block text-muted">{c.heading}</span>{/if}
                {#if c.legiarti !== a.id}
                  <span class="mt-0.5 block font-semibold text-amber">Cite la version {c.legiarti}</span>
                {/if}
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      <div class="max-w-[68ch]">
        <Disclosure title="Empreinte cryptographique & détails LEGI" badge="SHA-256">
          <p class="text-small text-muted">
            Empreinte du texte de cette version, tel qu’ingéré depuis LEGI : si une virgule change, l’empreinte change
            aussi. Elle ne dit rien d’un programme ; le contrôle de citation à l’identique n’intervient qu’au niveau N2.
          </p>
          <dl class="mt-4 space-y-2.5 text-small">
            <div><dt class="font-semibold text-muted">LEGIARTI</dt><dd class="mono text-ink">{a.id}</dd></div>
            {#if a.type}<div><dt class="font-semibold text-muted">Type LEGI</dt><dd class="mono text-ink">{a.type}</dd></div>{/if}
            <div><dt class="font-semibold text-muted">SHA-256</dt><dd class="mono break-all text-ink">{a.textSha256}</dd></div>
            <div><dt class="font-semibold text-muted">Dernière synchronisation</dt><dd class="text-ink">{formatDateTime(a.updatedAt)}</dd></div>
          </dl>
        </Disclosure>
      </div>
    </div>
  </div>
</article>
