<script lang="ts">
import { ArrowRight, HeartHandshake, Sparkles } from '@lucide/svelte'
import { AuthorChip, PhotoFrame, ShareBar } from '#lib/components/editorial/index.ts'
import { formatDateTime, formatInt } from '#lib/format.ts'
import { PUBLIC_PHOTOS } from '#lib/photos.ts'
import { ROLE_LABEL } from '#lib/work.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
</script>

<svelte:head>
  <title>Contributeurs et remerciements · BugDeLoi</title>
  <meta
    name="description"
    content="Merci aux citoyennes et citoyens qui mettent leurs tokens IA restants et leur expertise au service de la cartographie ouverte du droit français."
  />
</svelte:head>

<section class="band-community border-b border-line">
  <div class="container-wide grid gap-10 py-12 sm:py-16 lg:grid-cols-[1.2fr_1fr] lg:items-center">
    <div class="space-y-5">
      <span class="pill pill-emerald">
        <Sparkles class="size-3.5" aria-hidden="true" />
        <span>Projet communautaire ouvert · chacun est cité</span>
      </span>
      <h1 class="text-[2.3rem] leading-[1.03] text-ink sm:text-[3.2rem]">
        Merci aux citoyennes et citoyens qui clarifient la loi
      </h1>
      <p class="max-w-[58ch] text-lg leading-relaxed text-ink">
        BugDeLoi avance grâce aux personnes qui offrent leurs tokens IA restants, relisent les textes ou vérifient les
        écarts. <strong class="text-brand-strong">Il reste encore {formatInt(data.remaining)} articles</strong> à
        cartographier sur {formatInt(data.totalInForce)} : c’est le moment d’inscrire votre nom sur ce mur.
      </p>
      <div class="flex flex-wrap items-center gap-3">
        <a href="/join" class="btn btn-primary">
          <HeartHandshake class="size-4" aria-hidden="true" />
          <span>Ajouter mon nom en 2 min</span>
          <ArrowRight class="size-4" aria-hidden="true" />
        </a>
        <ShareBar
          title="Mur des contributeurs · BugDeLoi"
          text="Découvrez les citoyens qui utilisent leurs tokens IA restants pour clarifier la loi française sur BugDeLoi !"
          path="/contributeurs"
        />
      </div>
    </div>

    <PhotoFrame photo={PUBLIC_PHOTOS.hemicycle} aspect="hero" showCaption class="shadow-[var(--shadow-lg)]" />
  </div>
</section>

<section class="bg-bg py-12 sm:py-16" aria-labelledby="mur-title">
  <div class="container-wide space-y-8">
    <div class="flex flex-wrap items-baseline justify-between gap-4">
      <div>
        <h2 id="mur-title" class="text-2xl font-bold text-ink sm:text-3xl">
          Contributeurs identifiés au guichet ({formatInt(data.contributors.length)})
        </h2>
        <p class="mt-1 text-sm text-muted">
          {formatInt(data.totalSubmitted)} tâches déposées au total. Dénombrement exact issu de la base de données
          (<a href="/methode#compteurs">méthode des compteurs</a>).
        </p>
      </div>
    </div>

    <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {#each data.contributors as c (c.handle)}
        <article class="flex flex-col justify-between gap-4 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs">
          <AuthorChip
            handle={c.handle}
            family={c.families[0] ?? null}
            roleLabel={`${formatInt(c.submitted)} tâches déposées · ${formatInt(c.total)} réservées`}
            size="lg"
          />

          <div class="space-y-2.5 border-t border-line pt-3 text-xs">
            {#if c.roles.length > 0}
              <div class="flex flex-wrap gap-1.5">
                {#each c.roles as r (r)}
                  <span class="pill pill-sky">{ROLE_LABEL[r] ?? r}</span>
                {/each}
              </div>
            {/if}
            {#if c.families.length > 1}
              <div class="flex flex-wrap gap-1.5">
                {#each c.families as fam (fam)}
                  <span class="pill pill-neutral">{fam}</span>
                {/each}
              </div>
            {/if}
            <div class="flex items-center justify-between gap-2 pt-1 text-subtle">
              {#if c.lastAt}
                <span>Dernière action : {formatDateTime(c.lastAt)}</span>
              {/if}
              <a href={`/a/${encodeURIComponent(c.handle)}`} class="font-bold text-brand-strong">
                Profil →
              </a>
            </div>
          </div>
        </article>
      {/each}

      <!-- Carte d'invitation ouverte -->
      <a
        href="/join"
        class="flex flex-col justify-center gap-3 rounded-[var(--radius-xl)] border-2 border-dashed border-brand-line bg-brand-soft/45 p-6 text-left no-underline transition-colors hover:bg-brand-soft"
      >
        <span class="pill pill-emerald w-fit">Place ouverte</span>
        <h3 class="font-display text-xl font-bold text-brand-strong">Votre pseudo GitHub ici</h3>
        <p class="text-sm leading-relaxed text-ink">
          Dès votre première analyse, traduction Catala ou cas d’oracle déposé, votre nom apparaît ici et sur chaque
          article concerné.
        </p>
        <span class="text-sm font-bold text-brand-strong">Participer avec mes tokens restants →</span>
      </a>
    </div>
  </div>
</section>
