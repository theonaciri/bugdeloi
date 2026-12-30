<script lang="ts">
import { DATE_DE_CALCUL } from '@bugdeloi/sociofiscal'
import { CopyButton } from '#lib/components/ui/index.ts'
import { formatLegiDate } from '#lib/format.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

const dateReference = formatLegiDate(DATE_DE_CALCUL)
const mcp = $derived(`${data.origine}/api/mcp`)
const connexions = $derived([
  { nom: 'Claude Code', texte: `claude mcp add --transport http bugdeloi ${mcp}` },
  { nom: 'Codex', texte: `codex mcp add bugdeloi --url ${mcp}` },
  {
    nom: 'Cursor (mcp.json)',
    texte: JSON.stringify({ mcpServers: { bugdeloi: { url: mcp } } }, null, 2),
  },
  {
    nom: 'OpenCode (opencode.json)',
    texte: JSON.stringify({ mcp: { bugdeloi: { type: 'remote', url: mcp, enabled: true } } }, null, 2),
  },
])
const outils = $derived([
  {
    nom: 'simuler_situation',
    role: 'Calcule l’impôt et les aides d’un foyer, avec la trace complète.',
    entrees: 'situation',
  },
  {
    nom: 'comparer_transition',
    role: 'Compare deux revenus et nomme les règles qui basculent.',
    entrees: 'situation, deltaEuros (facultatif, écart par défaut de 1 €, au centime près)',
  },
  {
    nom: 'chasser_falaises',
    role: 'Parcourt une plage de revenus et liste les pertes et les pics marginaux.',
    entrees: 'situation, options (facultatif) : min, max, pas en euros entiers',
  },
  {
    nom: 'simuler_reforme',
    role: `Applique l’une des ${data.nombres.reformes} réformes du catalogue au droit de référence du ${dateReference} et mesure l’écart en euros.`,
    entrees: 'situation, reformeId',
  },
  {
    nom: 'lister_enquetes',
    role: `Donne les ${data.nombres.enquetes} enquêtes, leurs textes, leur badge et leurs limites.`,
    entrees: 'slug (facultatif, pour un seul dossier)',
  },
])
const routes = [
  {
    nom: 'POST /api/v2/calcul',
    role: 'Calcule un foyer. Avec deltaEuros, compare deux revenus. En GET, la route donne son schéma et un exemple.',
    entrees: 'situation, deltaEuros (facultatif)',
  },
  {
    nom: 'POST /api/v2/falaises',
    role: 'Liste les pertes et les pics marginaux sur une plage de revenus, de 0 à 60 000 € par défaut.',
    entrees: 'situation, options (facultatif) : min, max, pas',
  },
  {
    nom: 'POST /api/v2/reforme',
    role: `Compare le droit de référence au ${dateReference} et un scénario de réforme. En GET, la route donne le catalogue, ses identifiants et la date de calcul.`,
    entrees: 'situation, reformeId',
  },
  {
    nom: 'GET /api/v2/enquetes',
    role: 'Donne toutes les enquêtes, ou une seule avec son slug.',
    entrees: '?slug= (facultatif)',
  },
]
const champsRequis = [
  'revenuNetImposableEuros',
  'situationFamiliale',
  'domicileFiscal',
  'appreciationVitSeul',
  'enfantsAChargeExclusiveOuPrincipale',
]
const champsFacultatifs = [
  'enfantsEnResidenceAlternee',
  'enfantsOuvrantMajoration',
  'adultesInvalides',
  'ancienCombattantPlus74',
  'logement { zone, loyerMensuelEuros }',
  'activite { deuxRevenus, appreciationIsoleMajore, appreciationCompterEnfantsAlternes }',
]
const ateliers = [
  {
    href: '/editeur',
    titre: 'Bac à sable Catala',
    texte: 'Modifiez un taux, un seuil ou une exception, puis lancez les tests de l’article et comparez.',
    action: 'Modifier une règle',
  },
  {
    href: '/controle',
    titre: 'Contrôle d’un brouillon',
    texte:
      'Collez un projet de loi, de décret ou un amendement. Des programmes relèvent les renvois à vérifier.',
    action: 'Contrôler un texte',
  },
  {
    href: '/impact',
    titre: 'Impact d’un amendement',
    texte: 'Choisissez un article : la page liste les textes en vigueur qui le citent et pourraient casser.',
    action: 'Mesurer un impact',
  },
]
</script>

<svelte:head>
  <title>API ouverte, serveur MCP et outils Catala · BugDeLoi</title>
  <meta
    name="description"
    content="Branchez un assistant IA ou une application sur des calculs fiscaux et sociaux sourcés aux articles de loi, ou modifiez une règle en Catala."
  />
</svelte:head>

<div class="container-wide">
  <header>
    <h1>API ouverte, serveur MCP et outils Catala</h1>
    <p>
      Pour les développeurs, chercheurs et utilisateurs d’assistants IA. Au lieu de laisser un modèle estimer un barème
      ou se tromper d’arrondi, appelez notre moteur ouvert en lecture seule pour obtenir un calcul exact relié aux
      articles de Légifrance.
    </p>
  </header>

  <section aria-labelledby="mcp" class="bloc">
    <h2 id="mcp">Brancher votre assistant</h2>
    <div class="deux">
      <ul class="connexions">
        {#each connexions as c (c.nom)}
          <li>
            <div class="tete">
              <h3>{c.nom}</h3>
              <CopyButton text={c.texte} label={`Copier pour ${c.nom.split(' (')[0]}`} />
            </div>
            <pre class="atelier"><code>{c.texte}</code></pre>
          </li>
        {/each}
      </ul>
      <div>
        <h3>Cinq outils de calcul</h3>
        <dl>
          {#each outils as o (o.nom)}
            <div>
              <dt class="mono">{o.nom}</dt>
              <dd>{o.role}</dd>
              <dd>Entrées : <span class="mono">{o.entrees}</span></dd>
            </div>
          {/each}
        </dl>
        <p class="note">
          Lecture seule, sans compte ni clé. Les réponses portent leurs hypothèses et ne sont pas un conseil juridique.
          <a href="/api/mcp" data-sveltekit-reload>Voir le manifeste du serveur</a>
        </p>
      </div>
    </div>
  </section>
</div>

<section class="bande-appel" aria-labelledby="appel">
  <div class="container-wide appel">
    <h2 id="appel">Exemple d’appel tracé</h2>
    <p>{data.libelle} : comparaison entre deux niveaux de revenu consécutifs via l’outil MCP ou l’API REST.</p>
    <div class="echange">
      <figure class="atelier">
        <figcaption>
          <span class="mono">POST /api/v2/calcul</span>
          <CopyButton text={data.requete} label="Copier la requête" tone="observatory" />
        </figcaption>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <pre tabindex="0" aria-label="Requête JSON"><code>{data.requete}</code></pre>
      </figure>
      <figure class="atelier">
        <figcaption><span>Réponse abrégée, calculée par le moteur de ce site</span></figcaption>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <pre tabindex="0" aria-label="Réponse JSON"><code>{data.reponse}</code></pre>
      </figure>
    </div>
  </div>
</section>

<section class="container-wide bloc" aria-labelledby="routes">
  <h2 id="routes">Quatre routes REST v2</h2>
  <div class="deux">
    <dl>
      {#each routes as r (r.nom)}
        <div>
          <dt class="mono">{r.nom}</dt>
          <dd>{r.role}</dd>
          <dd>Entrées : <span class="mono">{r.entrees}</span></dd>
        </div>
      {/each}
    </dl>
    <div>
      <h3>Décrire un foyer : l’objet situation</h3>
      <dl>
        <div>
          <dt>Champs obligatoires</dt>
          {#each champsRequis as c (c)}<dd class="mono">{c}</dd>{/each}
        </div>
        <div>
          <dt>Champs facultatifs</dt>
          {#each champsFacultatifs as c (c)}<dd class="mono">{c}</dd>{/each}
        </div>
      </dl>
      <p class="note">
        Les outils MCP et les routes REST lisent le même objet. Sans logement ou sans activité, l’aide correspondante
        n’est pas calculée. Outre-mer, seul l’impôt est modélisé.
      </p>
    </div>
  </div>
</section>

<section class="container-wide bloc" aria-labelledby="ateliers">
  <h2 id="ateliers">Outils d’analyse dans le navigateur</h2>
  <ul class="ateliers">
    {#each ateliers as a (a.href)}
      <li>
        <h3>{a.titre}</h3>
        <p>{a.texte}</p>
        <a href={a.href} class="btn btn-secondary">{a.action}</a>
      </li>
    {/each}
  </ul>
</section>

<style>
  header {
    display: grid;
    gap: 1rem;
    padding-block: clamp(2rem, 5vw, 3.5rem) 2rem;
  }
  h1 {
    font-size: clamp(2.25rem, 5.4vw, 4.25rem);
  }
  header p {
    font-size: var(--fs-claim);
  }
  h2 {
    font-size: var(--fs-display);
  }
  h3 {
    font-size: 1.125rem;
  }
  .bloc {
    border-top: 1px solid var(--line);
    padding-block: 2rem clamp(3rem, 6vw, 4.5rem);
  }
  .bloc.container-wide {
    border-top: 0;
    padding-top: clamp(3rem, 6vw, 4.5rem);
  }
  .deux {
    display: grid;
    gap: 2.5rem 4rem;
    margin-top: 1.5rem;
  }
  .deux > * {
    min-width: 0;
  }
  .connexions {
    display: grid;
    gap: 1.5rem;
  }
  .connexions li {
    min-width: 0;
  }
  .tete {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
  }
  pre {
    font-size: 0.8125rem;
    line-height: 1.6;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .connexions pre {
    border-radius: var(--radius);
    padding: 0.9rem 1rem;
  }
  dl {
    margin-top: 0.75rem;
    border-bottom: 1px solid var(--line);
  }
  dl div {
    border-top: 1px solid var(--line);
    padding-block: 0.8rem;
  }
  dt {
    font-weight: 700;
    font-size: var(--fs-small);
  }
  dd,
  dt {
    overflow-wrap: anywhere;
  }
  dd {
    margin-top: 0.2rem;
    font-size: var(--fs-small);
    line-height: 1.5;
  }
  .note {
    margin-top: 1rem;
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
  .bande-appel {
    background: var(--surface-2);
    border-block: 1px solid var(--line);
  }
  .appel {
    display: grid;
    gap: 1rem;
    padding-block: clamp(2.5rem, 5vw, 4rem);
  }
  .echange {
    display: grid;
    gap: 1.5rem 2rem;
    margin-top: 0.75rem;
  }
  figure {
    min-width: 0;
    border-radius: var(--radius-lg);
    padding: 1rem 1.25rem 1.25rem;
  }
  figcaption {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    min-height: 2.75rem;
    margin-bottom: 0.75rem;
    border-bottom: 1px solid var(--obs-line);
    padding-bottom: 0.5rem;
    font-size: var(--fs-small);
    font-weight: 600;
  }
  .ateliers {
    display: grid;
    gap: 1.5rem;
    margin-top: 1.75rem;
  }
  .ateliers li {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.75rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    padding: 1.35rem 1.45rem;
  }
  .ateliers h3 {
    font-size: var(--fs-title);
  }
  .ateliers .btn {
    margin-top: auto;
  }
  @media (min-width: 60rem) {
    .deux,
    .echange {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .ateliers {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
</style>
