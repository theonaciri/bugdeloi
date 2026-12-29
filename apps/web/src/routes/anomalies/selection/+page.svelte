<script lang="ts">
import { FINDING_STATUS_LABEL, type FindingStatus } from '@bugdeloi/core/findings'
import { plural } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

const code: Record<string, string> = {
  CGI: 'code général des impôts',
  CSS: 'code de la sécurité sociale',
  CCH: 'code de la construction et de l’habitation',
  CT: 'code du travail',
  CASF: 'code de l’action sociale et des familles',
  CMF: 'code monétaire et financier',
  CCONS: 'code de la consommation',
}
const statut = (s: string) => FINDING_STATUS_LABEL[s as FindingStatus]
/** Une citation coupée le dit, au début comme à la fin. */
const extrait = (t: string) =>
  `${/^(?:\p{Lu}|\d+°)/u.test(t) ? '' : '[…] '}${t}${/[.]$/u.test(t) ? '' : ' […]'}`
const source = 'https://github.com/theonaciri/bugdeloi/blob/main/apps/web/src/lib/server/selection.ts'
</script>

<svelte:head>
  <title>Quelle règle pose question ? · BugDeLoi</title>
  <meta
    name="description"
    content="Des renvois qui mènent à un autre sujet, des points disparus et des dates passées, avec les textes de loi cités."
  />
</svelte:head>

<header class="border-b border-line bg-bg py-12 sm:py-16">
  <div class="container-page space-y-6">
    <p class="text-small"><a href="/anomalies">← Retour aux anomalies</a></p>
    <div class="max-w-[58ch] space-y-4">
      <h1 class="text-display text-ink">Quelle règle pose question ?</h1>
      <p class="text-body text-muted">
        <a href="#methode">{plural(data.affiches, 'cas expliqué', 'cas expliqués')}</a> à partir des articles en vigueur.
        Comparez les passages cités. Un écart dans le texte ne suffit pas à établir un effet sur vos droits.
      </p>
      <p class="text-small text-muted">Une IA a choisi et expliqué ces cas sans relecture juridique.</p>
      <details id="methode" class="text-small text-muted">
        <summary class="cursor-pointer font-semibold text-brand-strong">Comment les cas sont-ils comptés ?</summary>
        <p class="mt-2">Un cas peut réunir plusieurs constats ou venir d’une discussion GitHub.
          Le <a href={source} rel="external">programme de sélection</a> masque le cas si une version de LEGI ou une pièce du certificat change,
          ou si un constat quitte le registre actif. Les discussions et les sources complémentaires ne sont pas suivies automatiquement.
          {#if data.retires}{plural(data.retires, 'cas masqué', 'cas masqués')} depuis la dernière lecture.{/if}
        </p>
      </details>
    </div>
    {#if data.groupes.length > 1}
      <nav aria-label="Sur cette page">
        <ul class="flex flex-wrap gap-x-6 gap-y-2 text-small font-semibold">
          {#each data.groupes as groupe (groupe.id)}
            <li><a href="#{groupe.id}">{groupe.titre} ({groupe.cas.length})</a></li>
          {/each}
        </ul>
      </nav>
    {/if}
  </div>
</header>

{#snippet passage(x: { num: string; code: string; legiarti: string; texte: string }, role: string)}
  <figure class="space-y-2">
    <figcaption class="text-small text-muted">
      {role} : <a href="/article/{x.legiarti}">article {x.num}</a> du {code[x.code]}
    </figcaption>
    <blockquote class="legal-text max-w-[62ch] font-serif text-ink">« {extrait(x.texte)} »</blockquote>
  </figure>
{/snippet}

{#each data.groupes as groupe, i (groupe.id)}
  <section
    class="py-12 sm:py-16 {i % 2 ? 'bg-bg' : 'bg-surface'}"
    aria-labelledby={groupe.id}
  >
    <div class="container-page space-y-8">
      <div class="max-w-[58ch] space-y-2">
        <h2 id={groupe.id} class="scroll-mt-20 text-title text-ink">{groupe.titre}</h2>
        <p class="text-body text-muted">{groupe.chapeau}</p>
      </div>
      <ol class="divide-y divide-line border-y border-line">
        {#each groupe.cas as cas (cas.titre)}
          <li class="scroll-mt-20 grid gap-6 py-8 lg:grid-cols-2 lg:gap-12">
            <div class="max-w-[52ch] space-y-3">
              <h3 class="text-title text-ink">{cas.situation}</h3>
              <dl class="space-y-3">
                <div><dt class="font-semibold">Problème</dt><dd>{cas.titre}</dd></div>
                <div><dt class="font-semibold">Résultat</dt><dd>{cas.explication}</dd></div>
                <div class="text-small text-muted">
                  <dt class="font-semibold text-ink">Limite</dt>
                  <dd>{cas.reserve}
                    {#each cas.sources ?? [] as x, n (x.url)}{n ? ', ' : ' '}<a href={x.url} rel="external">{x.nom}</a>{/each}
                  </dd>
                </div>
              </dl>
              <p class="text-small">
                {#each cas.statuts as s, n (s.id)}{n ? ', ' : ''}<a href="/anomalies/{s.id}">{s.id}</a> ({statut(s.statut)}){/each}
                {#if cas.issue}
                  <a href="https://github.com/theonaciri/bugdeloi/issues/{cas.issue}" rel="external">Sans constat au registre, discussion {cas.issue}</a>
                {/if}
              </p>
            </div>
            <div class="min-w-0 space-y-5 wrap-anywhere">
              {@render passage(cas.citant, 'Règle')}
              {#if cas.vise}{@render passage(cas.vise, 'Ce que dit aujourd’hui l’article cité')}{/if}
            </div>
          </li>
        {/each}
      </ol>
    </div>
  </section>
{:else}
  <section class="bg-surface py-12 sm:py-16">
    <div class="container-page">
      <p class="text-body text-muted">
        Aucun cas ne remplit actuellement les conditions de sélection.
        <a href="/anomalies">Voir toutes les anomalies</a>
      </p>
    </div>
  </section>
{/each}
