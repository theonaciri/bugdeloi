<script lang="ts">
import { ArrowRight } from '@lucide/svelte'
import EvidenceBadge from '#lib/components/v2/EvidenceBadge.svelte'
import { STATUTS } from '#lib/statuts.ts'
import type { PageProps } from './$types'

let { data }: PageProps = $props()

const usages = $derived([
  {
    href: '/simuler',
    titre: 'Simulateur impôt et aides',
    pour: 'Pour un foyer',
    texte:
      'Saisissez un revenu, une situation familiale et un loyer. Cliquez sur chaque montant calculé pour lire la formule et l’article de loi qui l’expliquent.',
    action: 'Ouvrir le simulateur',
  },
  {
    href: '/enquetes',
    titre: 'Enquêtes sur les effets de seuil',
    pour: 'Pour comprendre les anomalies',
    texte:
      'Chute brutale d’aide au logement à la sortie du RSA, seuil d’impôt à 61 €, écarts entre simulateurs : chaque cas est expliqué simplement et rejouable.',
    action: `Lire les ${data.totalEnquetes} enquêtes`,
  },
  {
    href: '/reformes',
    titre: 'Comparateur de réformes',
    pour: 'Pour le débat public',
    texte:
      'Modifiez un barème, un plafond ou un quotient familial et voyez immédiatement ce qui change, en euros par an, pour cinq foyers types ou pour le vôtre.',
    action: 'Comparer des réformes',
  },
  {
    href: '/atelier',
    titre: 'API ouverte et serveur MCP',
    pour: 'Pour développeurs et assistants IA',
    texte:
      'Branchez un assistant ou une application sur notre moteur en lecture seule, sans compte ni clé, pour obtenir un calcul sourcé au texte officiel.',
    action: 'Connecter l’API ou le MCP',
  },
])

const benefices = [
  {
    titre: 'Relier les codes entre eux',
    texte:
      'Impôt sur le revenu, allocations familiales, APL, RSA et prime d’activité sont écrits séparément. Les exécuter ensemble rend visibles des effets de seuil qu’un article isolé ne montre pas.',
  },
  {
    titre: 'Remonter à la source de chaque euro',
    texte:
      'Un simulateur ordinaire affiche un total sans montrer le chemin. Ici, chaque ligne renvoie à la règle appliquée et au texte en vigueur sur Légifrance.',
  },
  {
    titre: 'Chiffrer avant de décider',
    texte:
      'Changer un seuil ou un barème peut produire des effets inattendus ailleurs. Tester une réforme en code permet de mesurer ses conséquences avec les mêmes critères pour tous.',
  },
]

const controles = [
  {
    titre: 'Textes officiels LEGI',
    detail: 'DILA · Légifrance',
    texte: 'Chaque règle part du texte officiel en vigueur, daté et identifiable mot pour mot.',
  },
  {
    titre: 'Programmes ouverts Catala',
    detail: 'Catala 1.3.2',
    texte:
      'Les articles sont traduits dans un langage conçu avec l’Inria pour garder le code lisible à côté de la loi.',
  },
  {
    titre: 'Comparaisons indépendantes',
    detail: 'DGFiP · OpenFisca',
    texte:
      'Les résultats sont confrontés aux références publiques selon leur champ, avec les écarts et limites affichés.',
  },
]

const perteFormatee = $derived(
  new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(data.perte),
)
</script>

<svelte:head>
  <title>BugDeLoi · Comprendre comment la loi calcule vraiment</title>
  <meta
    name="description"
    content="BugDeLoi traduit les règles fiscales et sociales françaises en programmes ouverts pour expliquer chaque montant, repérer les effets de seuil et tester des réformes."
  />
  <meta property="og:title" content="BugDeLoi · Comprendre comment la loi calcule vraiment" />
  <meta
    property="og:description"
    content="Simulateur transparent, enquêtes sur les effets de seuil, comparateur de réformes et API ouverte reliés aux articles de Légifrance."
  />
</svelte:head>

<section class="container-wide hero" aria-labelledby="titre">
  <div class="hero-texte">
    <h1 id="titre">Comprendre comment la loi calcule vraiment</h1>
    <p class="chapeau">
      En France, les impôts et les aides sociales dépendent de centaines d’articles dispersés dans plusieurs codes.
      BugDeLoi traduit ces textes officiels en programmes ouverts pour expliquer chaque montant, repérer les effets de
      seuil et mesurer l’impact des réformes.
    </p>
    <div class="actions">
      <a href="/simuler" class="btn btn-primary">Simuler un foyer</a>
      <a href="/enquetes" class="btn btn-secondary">Lire les {data.totalEnquetes} enquêtes</a>
    </div>
    <p class="note-hero">
      Calculs exécutés dans votre navigateur · sans compte ni cookie · textes officiels de Légifrance cités.
    </p>
  </div>

  <aside class="exemple" aria-labelledby="exemple-titre">
    <h2 id="exemple-titre">Un exemple concret</h2>
    <ol class="parcours">
      <li>
        <h3>Texte de loi</h3>
        <p class="source-ref">Code de la construction, art. R. 822-17</p>
        <blockquote>
          « Il n’est tenu compte ni des revenus d’activité professionnelle, ni des indemnités de chômage » pour
          calculer l’APL d’un bénéficiaire du RSA.
        </blockquote>
      </li>
      <li>
        <h3>Effet quand les codes se croisent</h3>
        <p>
          Tant qu’un foyer touche le RSA, ses revenus d’activité ne comptent pas dans l’APL. Dès qu’il sort du RSA,
          tous ses revenus sont soudain pris en compte.
        </p>
      </li>
      <li class="constat">
        <h3>Conséquence mesurée</h3>
        <p>
          Une famille avec deux enfants perd <strong class="mono">{perteFormatee} €</strong> par an d’aides au moment
          où elle quitte le RSA.
        </p>
      </li>
    </ol>
    <p class="exemple-liens">
      <a href="/enquetes/falaise-rsa-apl">Lire l’enquête complète <ArrowRight class="size-4" aria-hidden="true" /></a>
      <a href={data.lienExempleSimulateur}>Ouvrir ce cas dans le simulateur</a>
    </p>
  </aside>
</section>

<section class="bande" aria-labelledby="usages-titre">
  <div class="container-wide bloc">
    <div class="intro-bloc">
      <h2 id="usages-titre">Quatre façons d’utiliser BugDeLoi</h2>
      <p>
        Un même moteur ouvert couvre l’impôt sur le revenu, les allocations familiales, l’aide au logement, le RSA et
        la prime d’activité.
      </p>
    </div>
    <ul class="grille-usages">
      {#each usages as u (u.href)}
        <li class="carte">
          <h3>{u.titre}</h3>
          <p class="public">{u.pour}</p>
          <p>{u.texte}</p>
          <a href={u.href} class="action">{u.action} <ArrowRight class="size-4" aria-hidden="true" /></a>
        </li>
      {/each}
    </ul>
  </div>
</section>

<section class="container-wide bloc" aria-labelledby="pourquoi-titre">
  <div class="intro-bloc">
    <h2 id="pourquoi-titre">Pourquoi traduire la loi en code ?</h2>
    <p>
      Une règle écrite en prose reste difficile à vérifier dès que plusieurs aides et impôts s’appliquent au même
      foyer.
    </p>
  </div>
  <ul class="grille-trois">
    {#each benefices as b (b.titre)}
      <li class="colonne">
        <h3>{b.titre}</h3>
        <p>{b.texte}</p>
      </li>
    {/each}
  </ul>
</section>

<section class="bande" aria-labelledby="enquetes-titre">
  <div class="container-wide bloc">
    <div class="tete">
      <div>
        <h2 id="enquetes-titre">Exemples d’enquêtes</h2>
        <p class="sous-titre">Des cas précis, documentés à partir des textes officiels et rejouables en un clic.</p>
      </div>
      <a href="/enquetes" class="tous">Voir les {data.totalEnquetes} enquêtes <ArrowRight class="size-4" aria-hidden="true" /></a>
    </div>
    <ol class="liste-enquetes">
      {#each data.enquetesUne as e (e.slug)}
        <li class="carte enquete">
          <div class="enquete-texte">
            <h3><a href={`/enquetes/${e.slug}`}>{e.titre}</a></h3>
            <p>{e.chapeau}</p>
          </div>
          <div class="enquete-meta">
            <p class="repere">
              <strong class="mono">{e.chiffreChoc.valeur}</strong>
              <span>{e.chiffreChoc.legende}</span>
            </p>
            <EvidenceBadge statut={e.statut} />
          </div>
        </li>
      {/each}
    </ol>
  </div>
</section>

<section class="container-wide bloc" aria-labelledby="methode-titre">
  <div class="tete">
    <div>
      <h2 id="methode-titre">Comment les résultats sont contrôlés</h2>
      <p class="sous-titre">Aucun modèle d’IA ne valide un calcul. Chaque étape reste ouverte et vérifiable.</p>
    </div>
    <a href="/methode" class="tous">Lire la méthode et les limites <ArrowRight class="size-4" aria-hidden="true" /></a>
  </div>
  <ol class="grille-trois etapes-methode">
    {#each controles as c (c.titre)}
      <li class="carte">
        <h3>{c.titre}</h3>
        <p class="detail mono">{c.detail}</p>
        <p>{c.texte}</p>
      </li>
    {/each}
  </ol>
  <dl class="badges">
    {#each STATUTS as s (s.id)}
      <div>
        <dt><EvidenceBadge statut={s.id} /></dt>
        <dd>{s.garantit}</dd>
      </div>
    {/each}
  </dl>
</section>

<style>
  .hero {
    display: grid;
    gap: 2.5rem 3.5rem;
    align-items: start;
    padding-block: clamp(2.5rem, 6vw, 4.75rem) clamp(3rem, 6vw, 5rem);
  }
  .hero-texte {
    display: grid;
    gap: 1.35rem;
    align-content: start;
  }
  h1 {
    font-size: clamp(2.25rem, 4.6vw, 3.65rem);
    line-height: 1.06;
    max-width: 15ch;
  }
  .chapeau {
    font-size: clamp(1.0625rem, 1.6vw, 1.2rem);
    line-height: 1.65;
    color: var(--ink-muted);
    max-width: 48ch;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 0.25rem;
  }
  .note-hero {
    font-size: var(--fs-small);
    color: var(--ink-subtle);
    max-width: 50ch;
  }

  .exemple {
    display: grid;
    gap: 1.25rem;
    background: var(--surface-2);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    padding: clamp(1.25rem, 3vw, 1.85rem);
  }
  .exemple h2 {
    font-family: var(--font-sans);
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: 0;
    color: var(--ink);
  }
  .parcours {
    display: grid;
    gap: 0;
  }
  .parcours li {
    display: grid;
    gap: 0.3rem;
    border-top: 1px solid var(--line);
    padding-block: 0.95rem;
  }
  .parcours li:last-child {
    padding-bottom: 0;
  }
  .parcours h3 {
    font-family: var(--font-sans);
    font-size: 0.9375rem;
    font-weight: 700;
    letter-spacing: 0;
  }
  .parcours p {
    font-size: var(--fs-small);
    line-height: 1.55;
    color: var(--ink-muted);
    max-width: none;
  }
  .source-ref {
    font-weight: 600;
    color: var(--brand-strong);
  }
  .parcours blockquote {
    font-family: var(--font-law);
    font-size: 0.98rem;
    line-height: 1.5;
    color: var(--ink);
  }
  .parcours .constat {
    margin-top: 0.25rem;
    background: var(--ko-soft);
    border: 1px solid var(--coral-line);
    border-radius: var(--radius);
    padding: 0.9rem 1rem;
  }
  .parcours .constat p {
    color: var(--ink);
  }
  .parcours .constat strong {
    color: var(--ko);
    font-weight: 700;
  }
  .exemple-liens {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.5rem;
    font-size: var(--fs-small);
    font-weight: 600;
    max-width: none;
  }
  .exemple-liens a {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .bande {
    background: var(--surface-2);
    border-block: 1px solid var(--line);
  }
  .bloc {
    padding-block: clamp(3rem, 6vw, 4.75rem);
  }
  .intro-bloc {
    display: grid;
    gap: 0.6rem;
    margin-bottom: 2rem;
  }
  .intro-bloc p,
  .sous-titre {
    color: var(--ink-muted);
    max-width: 56ch;
  }
  .sous-titre {
    margin-top: 0.45rem;
  }
  h2 {
    font-size: clamp(1.65rem, 3vw, 2.35rem);
  }
  .tete {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem 2rem;
    margin-bottom: 2rem;
  }
  .tous {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-weight: 600;
    font-size: var(--fs-small);
  }

  .grille-usages,
  .grille-trois,
  .liste-enquetes,
  .badges {
    display: grid;
    gap: 1.25rem;
  }
  .carte {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    padding: 1.4rem 1.5rem;
  }
  .carte h3,
  .colonne h3 {
    font-size: 1.25rem;
    line-height: 1.25;
  }
  .public {
    font-size: var(--fs-small);
    font-weight: 600;
    color: var(--brand-strong);
  }
  .carte p:not(.public):not(.detail):not(.repere),
  .colonne p {
    font-size: 0.95rem;
    line-height: 1.6;
    color: var(--ink-muted);
  }
  .action {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    margin-top: auto;
    padding-top: 0.75rem;
    font-size: var(--fs-small);
    font-weight: 600;
  }

  .colonne {
    display: grid;
    gap: 0.6rem;
    align-content: start;
    border-top: 2px solid var(--line);
    padding-top: 1.15rem;
  }

  .enquete {
    gap: 1rem 2rem;
  }
  .enquete-texte {
    display: grid;
    gap: 0.5rem;
  }
  .enquete-texte h3 a {
    color: var(--ink);
    text-decoration: none;
  }
  .enquete-texte h3 a:hover {
    color: var(--brand);
    text-decoration: underline;
    text-decoration-color: var(--brand);
  }
  .enquete-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem 1.5rem;
    border-top: 1px solid var(--line);
    padding-top: 0.9rem;
  }
  .repere {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.45rem;
    font-size: var(--fs-small);
    color: var(--ink-muted);
    max-width: none;
  }
  .repere strong {
    font-size: 1.0625rem;
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }

  .detail {
    font-size: var(--fs-small);
    font-weight: 600;
    color: var(--brand-strong);
  }
  .badges {
    margin-top: 2rem;
    padding-top: 1.75rem;
    border-top: 1px solid var(--line);
  }
  .badges dd {
    margin-top: 0.45rem;
    font-size: var(--fs-small);
    line-height: 1.55;
    color: var(--ink-muted);
  }

  @media (min-width: 48rem) {
    .grille-usages {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .enquete {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 17rem;
      align-items: center;
    }
    .enquete-meta {
      flex-direction: column;
      align-items: flex-start;
      border-top: 0;
      border-left: 1px solid var(--line);
      padding-top: 0;
      padding-left: 1.5rem;
    }
  }
  @media (min-width: 62rem) {
    .hero {
      grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
    }
    .grille-trois,
    .badges {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
</style>
