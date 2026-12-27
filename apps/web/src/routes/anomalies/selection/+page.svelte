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
  <title>Constats choisis et expliqués · BugDeLoi</title>
  <meta
    name="description"
    content="Des renvois qui mènent à un autre sujet, des points disparus et des dates passées, avec les textes de loi cités."
  />
</svelte:head>

<header class="border-b border-line bg-bg py-12 sm:py-16">
  <div class="container-page space-y-6">
    <p class="text-small"><a href="/anomalies">← Retour aux anomalies</a></p>
    <div class="max-w-[58ch] space-y-4">
      <h1 class="text-display text-ink">Constats choisis et expliqués</h1>
      <p class="text-body text-muted">
        {plural(data.affiches, 'cas relevé', 'cas relevés')} dans des articles en vigueur, avec les mots de la loi. Un constat décrit ce que
        dit le texte. Il ne prouve ni une faute, ni un effet sur vos droits : une règle de transition ou un autre texte peut
        régler la question.
      </p>
      <p class="text-small text-muted">
        Un modèle d’IA a choisi et expliqué ces cas. Aucun juriste n’a relu ses explications. Un programme
        compare les articles de nos codes utilisés ici, anciens ou actuels, et la preuve des constats à ce qui a été lu.
        Si l’un d’eux change, le cas est retiré jusqu’à une nouvelle lecture
        (<a href={source} rel="external">liste et contrôle</a>). Les textes liés après « À savoir » et les discussions ne
        sont pas suivis automatiquement.
        {#if data.retires}{plural(data.retires, 'cas a disparu', 'cas ont disparu')} depuis la dernière lecture.{/if}
      </p>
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
        <h2 id={groupe.id} class="text-title text-ink">{groupe.titre}</h2>
        <p class="text-body text-muted">{groupe.chapeau}</p>
      </div>
      <ol class="divide-y divide-line border-y border-line">
        {#each groupe.cas as cas (cas.titre)}
          <li class="grid gap-6 py-8 lg:grid-cols-2 lg:gap-12">
            <div class="max-w-[52ch] space-y-3">
              <h3 class="text-claim font-semibold text-ink">{cas.titre}</h3>
              <p class="text-body">{cas.explication}</p>
              {#if cas.reserve}
                <p class="text-small text-muted">
                  À savoir : {cas.reserve}
                  {#each cas.sources ?? [] as x, n (x.url)}{n ? ', ' : ''}<a href={x.url} rel="external">{x.nom}</a>{/each}
                </p>
              {/if}
              <p class="text-small">
                {#each cas.statuts as s, n (s.id)}{n ? ', ' : ''}<a href="/anomalies/{s.id}">{s.id}</a> ({statut(s.statut)}){/each}
                {#if cas.issue}
                  <a href="https://github.com/theonaciri/bugdeloi/issues/{cas.issue}" rel="external">Hypothèse sans constat au registre, discussion {cas.issue}</a>
                {/if}
              </p>
            </div>
            <div class="space-y-5">
              {@render passage(cas.citant, cas.vise ? 'Le texte qui renvoie' : 'Le texte')}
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
        Aucun cas ne peut être affiché : les textes cités ne sont pas dans la base de ce site.
        <a href="/anomalies">Voir toutes les anomalies</a>
      </p>
    </div>
  </section>
{/each}
