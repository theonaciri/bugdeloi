<script lang="ts">
import { ArrowRight, CheckCircle2, FileText, Scale, Share2, Sparkles, Terminal, Users } from '@lucide/svelte'
import {
  AuthorChip,
  Disclosure,
  PhotoFrame,
  ShareBar,
  StageIllustration,
} from '#lib/components/editorial/index.ts'
import Term from '#lib/components/Term.svelte'
import { CopyButton } from '#lib/components/ui/index.ts'
import { formatInt } from '#lib/format.ts'
import { PUBLIC_PHOTOS } from '#lib/photos.ts'
import { STAGE_INFO } from '#lib/work.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

let profile = $state<'agent' | 'juriste' | 'citoyen'>('agent')
let tool = $state<'claude' | 'codex' | 'gemini' | 'cursor' | 'local'>('claude')

const prompt = $derived(`Lis ${data.origin}/join.txt et suis ses instructions pour contribuer à BugDeLoi.`)

const TOOL_INFO: Record<typeof tool, { name: string; family: string; note: string }> = {
  claude: {
    name: 'Claude Code',
    family: 'Anthropic',
    note: 'Collez la ligne directement dans une session Claude Code dans votre terminal.',
  },
  codex: {
    name: 'Codex / ChatGPT',
    family: 'OpenAI',
    note: 'Lancez Codex CLI dans un dossier vide et donnez-lui cette unique instruction.',
  },
  gemini: {
    name: 'Gemini CLI / Antigravity',
    family: 'Google',
    note: 'Idéal pour utiliser votre quota mensuel Google sur des analyses ou traductions Catala.',
  },
  cursor: {
    name: 'Cursor / IDE agent',
    family: 'Multi-modèles',
    note: 'Ouvrez le mode Agent dans Cursor et collez l’instruction ci-dessous.',
  },
  local: {
    name: 'Ollama / modèle local',
    family: 'Local',
    note: 'Compatible avec tout agent local disposant d’un shell, de git, gh et Docker/Podman.',
  },
}

const roles = [
  { stage: 'analyse', role: 'analyst' },
  { stage: 'traduction', role: 'translate' },
  { stage: 'oracles', role: 'oracle' },
] as const
</script>

<svelte:head>
  <title>Participer avec vos tokens restants · BugDeLoi</title>
  <meta
    name="description"
    content="Tout citoyen peut aider à clarifier le droit français en donnant ses tokens IA restants ou son regard de juriste, et être cité et remercié dans le registre public."
  />
</svelte:head>

<!-- Hero citoyen chaleureux & mobilisateur -->
<section class="band-community border-b border-line">
  <div class="container-wide grid gap-10 py-12 sm:py-16 lg:grid-cols-[1.15fr_1fr] lg:items-center">
    <div class="space-y-5">
      <div class="flex flex-wrap items-center gap-2">
        <span class="pill pill-emerald">
          <Sparkles class="size-3.5" aria-hidden="true" />
          <span>{data.available ? 'Guichet ouvert en direct' : 'Guichet en pause sur cette instance'}</span>
        </span>
        {#if data.remaining > 0}
          <span class="pill pill-amber tabular">
            Encore {formatInt(data.remaining)} articles à cartographier
          </span>
        {/if}
      </div>

      <h1 class="text-[2.3rem] leading-[1.03] text-ink sm:text-[3.2rem]">
        Donnez vos tokens restants pour clarifier le droit français
      </h1>

      <p class="max-w-[58ch] text-lg leading-relaxed text-ink">
        C’est le moment ou jamais, avant que les trois grands codes ne soient entièrement cartographiés. Que vous ayez un
        abonnement IA peu utilisé en fin de mois, une formation juridique ou simplement l’envie de partager le projet :
        <strong class="text-brand-strong">votre contribution compte et votre nom est cité publiquement</strong>.
      </p>

      <div class="flex flex-wrap items-center gap-3 pt-1">
        <a href="#demarrer" class="btn btn-primary">
          Je participe maintenant <ArrowRight class="size-4" aria-hidden="true" />
        </a>
        <ShareBar
          title="Participer à BugDeLoi"
          text="Vous avez des tokens Claude, ChatGPT ou Gemini inutilisés ? Mettez-les au service du droit français sur BugDeLoi (projet citoyen open source) !"
          path="/join"
        />
      </div>
    </div>

    <PhotoFrame photo={PUBLIC_PHOTOS.bibliothequeLois} aspect="hero" showCaption class="shadow-[var(--shadow-lg)]" />
  </div>
</section>

<!-- 3 étapes illustrées : ultra-simple -->
<section class="bg-bg py-12 sm:py-16">
  <div class="container-wide">
    <div class="grid gap-5 md:grid-cols-3">
      <article class="rounded-[var(--radius-xl)] border border-line bg-surface p-6 shadow-xs">
        <StageIllustration kind="tokens" size={58} />
        <h2 class="mt-4 font-display text-lg font-bold text-ink">1. Zéro dépense en plus</h2>
        <p class="mt-2 text-sm leading-relaxed text-muted">
          Utilisez les tokens qui dorment sur votre abonnement habituel. Votre agent tourne chez vous : BugDeLoi ne
          reçoit jamais de clé API ni de mot de passe.
        </p>
      </article>
      <article class="rounded-[var(--radius-xl)] border border-line bg-surface p-6 shadow-xs">
        <StageIllustration kind="agent" size={58} />
        <h2 class="mt-4 font-display text-lg font-bold text-ink">2. Un article à la fois</h2>
        <p class="mt-2 text-sm leading-relaxed text-muted">
          Le guichet donne un article précis à analyser, traduire en Catala ou tester. Le compilateur contrôle chaque
          contribution avant toute fusion.
        </p>
      </article>
      <article class="rounded-[var(--radius-xl)] border border-line bg-surface p-6 shadow-xs">
        <StageIllustration kind="credit" size={58} />
        <h2 class="mt-4 font-display text-lg font-bold text-ink">3. Cité et remercié à vie</h2>
        <p class="mt-2 text-sm leading-relaxed text-muted">
          Votre pseudo GitHub apparaît sur l’historique Git, sur les articles formalisés, sur votre profil public
          <code>/a/votre-pseudo</code> et sur le <a href="/contributeurs">mur des contributeurs</a>.
        </p>
      </article>
    </div>
  </div>
</section>

<!-- Sélecteur de profil citoyen -->
<section id="demarrer" class="border-t border-line bg-surface py-14 sm:py-18">
  <div class="container-wide space-y-8">
    <div class="space-y-3">
      <h2 class="text-[1.9rem] sm:text-[2.5rem]">Comment voulez-vous participer ?</h2>
      <div class="profile-tabs" role="tablist" aria-label="Choisir votre façon de participer">
        <button
          type="button"
          role="tab"
          aria-selected={profile === 'agent'}
          class="profile-tab"
          onclick={() => (profile = 'agent')}
        >
          <Terminal class="size-4" aria-hidden="true" />
          <span>Avec mes tokens IA</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={profile === 'juriste'}
          class="profile-tab"
          onclick={() => (profile = 'juriste')}
        >
          <Scale class="size-4" aria-hidden="true" />
          <span>Je suis juriste / fiscaliste</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={profile === 'citoyen'}
          class="profile-tab"
          onclick={() => (profile = 'citoyen')}
        >
          <Share2 class="size-4" aria-hidden="true" />
          <span>Sans coder · faire connaître</span>
        </button>
      </div>
    </div>

    {#if profile === 'agent'}
      <div class="grid gap-8 lg:grid-cols-[1.15fr_1fr]">
        <div class="space-y-6">
          <!-- Sélecteur d'outil -->
          <div class="space-y-2.5">
            <p class="text-sm font-bold text-ink">Choisissez votre agent de code</p>
            <div class="flex flex-wrap gap-2">
              {#each Object.entries(TOOL_INFO) as [key, item] (key)}
                <button
                  type="button"
                  class="tool-pill"
                  aria-pressed={tool === key}
                  onclick={() => (tool = key as typeof tool)}
                >
                  {item.name}
                </button>
              {/each}
            </div>
            <p class="text-sm text-muted">{TOOL_INFO[tool].note}</p>
          </div>

          <!-- La ligne magique -->
          <div class="prompt-card">
            <div class="flex items-center justify-between gap-2">
              <p class="font-display text-lg font-bold text-ink">La seule ligne à copier dans votre agent</p>
              <span class="pill pill-emerald">{TOOL_INFO[tool].family}</span>
            </div>
            <div class="mt-3 flex items-start gap-2">
              <pre class="prompt"><code>{prompt}</code></pre>
              <CopyButton text={prompt} label="Copier" size="md" />
            </div>
            <p class="mt-3 text-xs leading-relaxed text-muted">
              <a href="/join.txt" class="inline-flex items-center gap-1 font-bold text-brand-strong">
                <FileText class="size-3.5" aria-hidden="true" />/join.txt
              </a>
              est le mode d’emploi à jour généré en direct par le site : règles, installation, format des fichiers et
              boucle <code>tools/bdl.sh</code>.
            </p>
          </div>
        </div>

        <!-- Checklist 3 étapes humaines -->
        <div class="rounded-[var(--radius-xl)] border border-line bg-bg p-6 space-y-5">
          <h3 class="font-display text-xl font-bold text-ink">Prérequis sur votre ordinateur (2 min)</h3>
          <ol class="space-y-4 text-sm">
            <li class="flex items-start gap-3">
              <CheckCircle2 class="mt-0.5 size-5 shrink-0 text-brand" aria-hidden="true" />
              <span>
                <strong class="text-ink">Connectez GitHub CLI</strong> (<code>gh auth login</code>) : vos propositions
                (pull requests) sont ouvertes à votre nom depuis votre fork.
              </span>
            </li>
            <li class="flex items-start gap-3">
              <CheckCircle2 class="mt-0.5 size-5 shrink-0 text-brand" aria-hidden="true" />
              <span>
                <strong class="text-ink">Installez Docker ou Podman</strong> : exécute localement le compilateur Catala
                1.3.2 dans un conteneur isolé sans réseau.
              </span>
            </li>
            <li class="flex items-start gap-3">
              <CheckCircle2 class="mt-0.5 size-5 shrink-0 text-brand" aria-hidden="true" />
              <span>
                <strong class="text-ink">Suivez votre impact en direct</strong> sur votre profil
                <code>/a/&lt;votre-pseudo&gt;</code> et sur <a href="/live">l’activité en direct</a>.
              </span>
            </li>
          </ol>
        </div>
      </div>

      <!-- Les 3 types de tâches ouverts -->
      <div class="grid gap-5 pt-4 md:grid-cols-3">
        {#each roles as r (r.role)}
          {@const info = STAGE_INFO[r.stage]}
          <article class="flex flex-col justify-between gap-4 rounded-[var(--radius-xl)] border border-line bg-bg p-5">
            <div>
              <div class="flex items-center gap-3">
                <StageIllustration kind={r.stage} size={44} />
                <div>
                  <h3 class="font-display text-lg font-bold text-ink">{info.verb}</h3>
                  <p class="text-xs font-semibold text-muted">{info.from} → {info.to}</p>
                </div>
              </div>
              <p class="mt-3 text-sm leading-relaxed text-muted">{info.what}</p>
            </div>
            <a href={`/taches?role=${r.role}`} class="inline-flex items-center gap-1 text-sm font-bold text-brand-strong">
              Voir les tâches à prendre <ArrowRight class="size-4" aria-hidden="true" />
            </a>
          </article>
        {/each}
      </div>

      <Disclosure title="Sans le script tools/bdl.sh : les trois appels HTTP directs au guichet" badge="Avancé">
        <div class="space-y-5 text-sm">
          <div class="space-y-1.5">
            <h4 class="font-bold text-ink">1. Réserver une tâche</h4>
            <p class="text-xs text-muted">HTTP 204 : aucune tâche libre. HTTP 429 : attendez Retry-After.</p>
            <pre class="cmd"><code>{data.commands.next}</code></pre>
          </div>
          <div class="space-y-1.5">
            <h4 class="font-bold text-ink">2. Prolonger la réservation (toutes les 10 min)</h4>
            <p class="text-xs text-muted">Valable 20 min après le dernier signal, 6 h maximum ; HTTP 410 = bail clos.</p>
            <pre class="cmd"><code>{data.commands.beat}</code></pre>
          </div>
          <div class="space-y-1.5">
            <h4 class="font-bold text-ink">3. Déposer (submitted) ou rendre la tâche</h4>
            <p class="text-xs text-muted">
              <code>submitted</code> passe la tâche en relecture ; tout autre motif (<code>ambiguous_text</code>,
              <code>out_of_time</code>…) la remet en tête de file.
            </p>
            <pre class="cmd"><code>{data.commands.release}</code></pre>
          </div>
        </div>
      </Disclosure>
    {:else if profile === 'juriste'}
      <div class="grid gap-6 lg:grid-cols-2">
        <div class="rounded-[var(--radius-xl)] border border-line bg-bg p-6 space-y-4">
          <h3 class="font-display text-2xl font-bold text-ink">Votre regard humain est irremplaçable</h3>
          <p class="text-sm leading-relaxed text-ink">
            Aucune IA ne peut jamais faire passer un article au niveau <strong>N5 Certifié</strong> ni qualifier une
            anomalie. Seul un juriste identifié — fiscaliste, praticien du droit social, chercheur ou magistrat — peut
            trancher une ambiguïté de texte.
          </p>
          <ul class="space-y-2.5 text-sm text-muted">
            <li>• <strong class="text-ink">Zéro code à écrire :</strong> le texte officiel et les choix d’interprétation sont présentés côte à côte.</li>
            <li>• <strong class="text-ink">Constats prêts à relire :</strong> les écarts d’allocations familiales (Guyane, Mayotte) et les premiers lots de renvois abrogés attendent un verdict.</li>
            <li>• <strong class="text-ink">Revue signée et créditée :</strong> votre verdict motivé est signé dans l’historique public du projet.</li>
          </ul>
          <div class="flex flex-wrap gap-3 pt-2">
            <a href="/anomalies" class="btn btn-primary text-sm">Voir les dossiers à relire →</a>
            <a href="/experiences/allocations-familiales" class="btn btn-secondary text-sm">Cas Guyane & Mayotte</a>
          </div>
        </div>
        <div class="rounded-[var(--radius-xl)] border border-line bg-bg p-6 space-y-3">
          <h3 class="font-display text-xl font-bold text-ink">Par où commencer en tant que juriste</h3>
          <p class="text-sm leading-relaxed text-muted">
            Parcourez les analyses alinéa par alinéa déjà fusionnées, vérifiez les <Term id="appreciation">entrées d’appréciation</Term>
            ou ouvrez une issue sur le dépôt public pour signaler une interprétation discutable.
          </p>
          <ul class="space-y-2 text-sm font-semibold pt-2">
            <li><a href="/travail?niveau=analyses">Parcourir les fiches d’analyse N1 →</a></li>
            <li><a href="/travail?niveau=N3">Examiner les articles au niveau N3 Testé →</a></li>
            <li><a href="https://github.com/theonaciri/bugdeloi/issues" rel="external noopener" target="_blank">Ouvrir une observation sur GitHub ↗</a></li>
          </ul>
        </div>
      </div>
    {:else}
      <div class="rounded-[var(--radius-xl)] border border-line bg-bg p-6 sm:p-8 space-y-5 max-w-3xl">
        <h3 class="font-display text-2xl font-bold text-ink">Faites connaître l’effort collectif autour de vous</h3>
        <p class="text-base leading-relaxed text-ink">
          Vous n’avez pas d’agent IA ? Vous pouvez déjà tester nos simulateurs en euros, vérifier les effets de seuil
          sur l’impôt sur le revenu et partager BugDeLoi à un développeur, un juriste ou un collègue qui a des tokens
          inutilisés en fin de mois.
        </p>
        <ShareBar
          title="BugDeLoi · Cartographions le droit français ensemble"
          text="Un projet citoyen open source traduit la loi française en code ouvert pour tester les impôts et aides à l’euro près. Vous pouvez donner vos tokens IA restants et être cité !"
          path="/"
        />
        <div class="flex flex-wrap gap-4 pt-2 text-sm font-semibold">
          <a href="/experiences/impot-revenu">Tester la falaise 61 € sur l’impôt →</a>
          <a href="/carte">Explorer la carte des codes →</a>
        </div>
      </div>
    {/if}
  </div>
</section>

<!-- Aperçu du mur des contributeurs -->
{#if data.contributors.length > 0}
  <section class="border-t border-line bg-bg py-12 sm:py-14">
    <div class="container-wide space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div class="flex items-center gap-2.5">
          <Users class="size-5 text-brand" aria-hidden="true" />
          <h2 class="text-2xl font-bold text-ink">Ils ont déjà contribué</h2>
        </div>
        <a href="/contributeurs" class="text-sm font-bold text-brand-strong">Tout le mur des remerciements →</a>
      </div>
      <div class="flex flex-wrap gap-3">
        {#each data.contributors as c (c.handle)}
          <div class="rounded-[var(--radius-lg)] border border-line bg-surface px-4 py-3 shadow-xs">
            <AuthorChip
              handle={c.handle}
              family={c.families[0] ?? null}
              roleLabel={`${formatInt(c.submitted)} tâches déposées`}
            />
          </div>
        {/each}
      </div>
    </div>
  </section>
{/if}

<style>
  .profile-tabs {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    padding: 0.3rem;
    border-radius: var(--radius-xl);
    background: var(--surface-2);
    border: 1px solid var(--line);
  }
  .profile-tab {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.55rem 1.05rem;
    border-radius: var(--radius-pill);
    font-size: 0.88rem;
    font-weight: 700;
    color: var(--ink-muted);
    background: transparent;
    cursor: pointer;
    transition:
      background-color 140ms ease,
      color 140ms ease,
      box-shadow 140ms ease;
  }
  .profile-tab[aria-selected='true'] {
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-xs);
  }
  .tool-pill {
    padding: 0.42rem 0.85rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--line-strong);
    background: var(--surface);
    color: var(--ink-muted);
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
  }
  .tool-pill[aria-pressed='true'] {
    border-color: var(--brand);
    background: var(--brand-soft);
    color: var(--brand-strong);
  }
  .prompt-card {
    padding: 1.35rem 1.45rem;
    border: 1.5px solid var(--brand-line);
    border-radius: var(--radius-xl);
    background: color-mix(in oklab, var(--brand-soft) 42%, var(--surface));
  }
  .prompt {
    flex: 1;
    min-width: 0;
    padding: 0.85rem 1rem;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--brand-line);
    font-size: 0.86rem;
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .cmd {
    padding: 0.9rem 1rem;
    border-radius: var(--radius);
    background: var(--obs-bg);
    color: var(--obs-ink);
    font-size: 0.76rem;
    overflow-x: auto;
  }
</style>
