<script lang="ts">
import { ArrowRight } from '@lucide/svelte'
import { scaleLinear } from 'd3-scale'
import EvidenceBadge from '#lib/components/v2/EvidenceBadge.svelte'
import SchemaLoiCode from '#lib/components/v2/SchemaLoiCode.svelte'
import { PUBLIC_PHOTOS } from '#lib/photos.ts'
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

// Aperçu graphique épuré de la chute RSA/APL dans l'exemple de l'accueil (calculé sur la vraie courbe).
const apercu = $derived.by(() => {
  const pts = data.courbeExemple
  if (pts.length < 2) return null
  const [w, h] = [440, 126]
  const [ml, mr, mt, mb] = [14, 14, 22, 24]
  const x = scaleLinear()
    .domain([pts[0]?.revenu ?? 0, pts.at(-1)?.revenu ?? 1])
    .range([ml, w - mr])
  const ys = pts.map((p) => p.revenuDisponible)
  const y = scaleLinear()
    .domain([Math.min(...ys), Math.max(...ys)])
    .nice(3)
    .range([h - mb, mt])
  const trace = pts
    .map((p, i) => `${i ? 'L' : 'M'}${x(p.revenu).toFixed(1)} ${y(p.revenuDisponible).toFixed(1)}`)
    .join('')
  const parRevenu = new Map(pts.map((p) => [p.revenu, p.revenuDisponible]))
  const f = data.falaiseExemple
  const haut = f ? parRevenu.get(f.revenuAvant) : undefined
  const bas = f ? parRevenu.get(f.revenuApres) : undefined
  const chute =
    f && haut !== undefined && bas !== undefined ? { x: x(f.revenuApres), y1: y(haut), y2: y(bas) } : null
  return { w, h, trace, chute, mb }
})

const photoBiblio = PUBLIC_PHOTOS.bibliothequeLois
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
    <h2 id="exemple-titre">Un exemple concret : la sortie du RSA</h2>
    {#if apercu}
      <div class="visuel-courbe">
        <svg
          viewBox={`0 0 ${apercu.w} ${apercu.h}`}
          role="img"
          aria-label={`Courbe du revenu disponible d’une famille avec deux enfants : la courbe monte avec le revenu puis chute brutalement de ${perteFormatee} € par an à la sortie du RSA.`}
        >
          <line x1="14" x2={apercu.w - 14} y1={apercu.h - apercu.mb} y2={apercu.h - apercu.mb} class="axe-ligne" />
          <path d={apercu.trace} class="courbe-path" />
          {#if apercu.chute}
            <line
              x1={apercu.chute.x}
              x2={apercu.chute.x}
              y1={apercu.chute.y1}
              y2={apercu.chute.y2}
              class="chute-ligne"
            />
            <circle cx={apercu.chute.x} cy={apercu.chute.y1} r="4" class="chute-pt" />
            <text x={apercu.chute.x + 10} y={apercu.chute.y1 + 5} class="chute-label">
              −{perteFormatee} € / an
            </text>
          {/if}
          <text x="14" y={apercu.h - 6} class="axe-txt">Revenu annuel du foyer →</text>
          <text x={apercu.w - 14} y="14" text-anchor="end" class="axe-txt">Revenu disponible</text>
        </svg>
      </div>
    {/if}
    <ol class="parcours">
      <li>
        <h3>Texte de loi</h3>
        <p class="source-ref">Code de la construction, art. R. 822-17</p>
        <blockquote>
          « Il n’est tenu compte ni des revenus d’activité professionnelle, ni des indemnités de chômage » pour
          calculer l’APL d’un bénéficiaire du RSA.
        </blockquote>
      </li>
      <li class="constat">
        <h3>Effet quand les codes se croisent</h3>
        <p>
          Dès qu’une famille avec deux enfants quitte le RSA, ses revenus recommencent soudain à compter pour l’APL :
          son revenu disponible baisse de <strong class="mono">{perteFormatee} €</strong> par an.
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
  <SchemaLoiCode />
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
      <a href="/enquetes" class="tous"
        >Voir les {data.totalEnquetes} enquêtes <ArrowRight class="size-4" aria-hidden="true" /></a
      >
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
  <div class="methode-grille">
    <div>
      <div class="tete-methode">
        <h2 id="methode-titre">Comment les résultats sont contrôlés</h2>
        <p class="sous-titre">Aucun modèle d’IA ne valide un calcul. Chaque étape reste ouverte et vérifiable.</p>
      </div>
      <ol class="etapes-liste">
        {#each controles as c (c.titre)}
          <li>
            <h3>{c.titre}</h3>
            <p class="detail mono">{c.detail}</p>
            <p>{c.texte}</p>
          </li>
        {/each}
      </ol>
      <p class="lien-methode">
        <a href="/methode" class="tous">Lire la méthode et les limites <ArrowRight class="size-4" aria-hidden="true" /></a>
      </p>
    </div>

    <figure class="photo-cadre">
      <img src={photoBiblio.src} alt={photoBiblio.alt} width="1280" height="960" loading="lazy" />
      <figcaption>
        {photoBiblio.title} — {photoBiblio.caption}
        <span class="credit">Photo : {photoBiblio.credit} ({photoBiblio.license})</span>
      </figcaption>
    </figure>
  </div>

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
    padding-block: clamp(2.25rem, 5.5vw, 4.25rem) clamp(2.75rem, 5.5vw, 4.5rem);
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
    gap: 1rem;
    background: var(--surface-2);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    padding: clamp(1.25rem, 3vw, 1.75rem);
  }
  .exemple h2 {
    font-family: var(--font-sans);
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: 0;
    color: var(--ink);
  }
  .visuel-courbe {
    padding-block: 0.25rem 0.15rem;
  }
  .visuel-courbe svg {
    display: block;
    width: 100%;
    height: auto;
  }
  .axe-ligne {
    stroke: var(--line);
    stroke-width: 1;
  }
  .courbe-path {
    fill: none;
    stroke: var(--brand);
    stroke-width: 2.25;
    stroke-linejoin: round;
  }
  .chute-ligne {
    stroke: var(--vermillion);
    stroke-width: 3.5;
  }
  .chute-pt {
    fill: var(--vermillion);
    stroke: var(--surface);
    stroke-width: 1.5;
  }
  .chute-label {
    fill: var(--ko);
    font-family: var(--font-mono);
    font-size: 12.5px;
    font-weight: 700;
  }
  .axe-txt {
    fill: var(--ink-subtle);
    font-family: var(--font-sans);
    font-size: 12.5px;
  }
  .parcours {
    display: grid;
    gap: 0;
  }
  .parcours li {
    display: grid;
    gap: 0.3rem;
    border-top: 1px solid var(--line);
    padding-block: 0.85rem;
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
    font-size: 0.96rem;
    line-height: 1.5;
    color: var(--ink);
  }
  .parcours .constat {
    margin-top: 0.2rem;
    background: var(--ko-soft);
    border: 1px solid var(--coral-line);
    border-radius: var(--radius);
    padding: 0.85rem 1rem;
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

  .methode-grille {
    display: grid;
    gap: 2rem 3rem;
    align-items: start;
  }
  .tete-methode {
    margin-bottom: 1.5rem;
  }
  .etapes-liste {
    display: grid;
    gap: 1.1rem;
  }
  .etapes-liste li {
    display: grid;
    gap: 0.25rem;
    border-top: 1px solid var(--line);
    padding-top: 1rem;
  }
  .etapes-liste h3 {
    font-size: 1.125rem;
  }
  .etapes-liste p:not(.detail) {
    font-size: 0.95rem;
    line-height: 1.55;
    color: var(--ink-muted);
  }
  .lien-methode {
    margin-top: 1.25rem;
  }
  .photo-cadre {
    display: grid;
    gap: 0.6rem;
  }
  .photo-cadre img {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    border-radius: var(--radius-lg);
    border: 1px solid var(--line);
  }
  .photo-cadre figcaption {
    font-size: var(--fs-small);
    line-height: 1.5;
    color: var(--ink-muted);
  }
  .credit {
    display: block;
    font-size: 0.8125rem;
    color: var(--ink-subtle);
    margin-top: 0.2rem;
  }

  .detail {
    font-size: var(--fs-small);
    font-weight: 600;
    color: var(--brand-strong);
  }
  .badges {
    margin-top: 2.25rem;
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
      grid-template-columns: minmax(0, 1.02fr) minmax(0, 0.98fr);
    }
    .grille-trois,
    .badges {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .methode-grille {
      grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
    }
  }
</style>
