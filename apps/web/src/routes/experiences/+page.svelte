<script lang="ts">
import Term from '#lib/components/Term.svelte'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
</script>

<svelte:head>
  <title>Expériences d’étalonnage · BugDeLoi</title>
  <meta
    name="description"
    content="Comment BugDeLoi teste ses programmes et les intelligences artificielles sur des textes de loi réels : impôt sur le revenu 2026, allocations familiales et ambiguïtés connues."
  />
</svelte:head>

<header class="band-wash">
  <div class="container-wide py-12 sm:py-16">
    <h1 class="max-w-4xl text-4xl tracking-tight text-ink sm:text-5xl">
      Expériences
    </h1>
    <p class="mt-5 max-w-[54ch] text-lg leading-relaxed text-muted">
      Ces simulateurs et études comparatives servent à étalonner la méthode : détection d’effets de seuil, comparaison
      avec OpenFisca-France et mesure de l’effet d’un amendement en euros. Il s’agit de résultats de travail qui n’ont
      pas encore été tranchés.
    </p>
  </div>
</header>

<section class="border-t border-line">
  <div class="container-wide py-12 sm:py-16">
    <ul class="grid gap-5 md:grid-cols-2">
      <li class="flex flex-col items-start gap-5 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs sm:p-6">
        <div>
          <h2 class="text-2xl text-ink">David Lisnard : les propositions à l’épreuve des textes</h2>
          <span class="mt-3 inline-flex rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-strong">Dossier civique indépendant</span>
          <p class="mt-4 leading-relaxed text-muted">
            Les contradictions du Livre noir comparées aux textes, un inventaire sourcé et des simulations Catala
            sur des ménages fictifs. Les hypothèses politiques restent séparées du droit en vigueur.
          </p>
        </div>
        <a href="/experiences/lisnard-2027" class="btn btn-primary mt-auto">Ouvrir le dossier →</a>
      </li>

      <li class="flex flex-col items-start gap-5 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs sm:p-6">
        <div>
          <h2 class="text-2xl text-ink">
            Revenu disponible : impôt, allocations, APL, RSA et prime d’activité
          </h2>
          <span class="mt-3 inline-flex rounded-full px-3 py-1 text-xs font-semibold bg-brand-soft text-brand-strong">Simulateur interactif</span>
          <p class="mt-4 text-base leading-relaxed text-muted">
            Ce simulateur combine l’impôt sur le revenu 2026 (avec garde alternée et demi-parts de l’article 195), les
            allocations familiales, l’APL, le RSA et la prime d’activité. Le balayage euro par euro de 0 € à 100 000 €
            relève <strong>{data.c07.effetsDeSeuilEnBaisse} effets de seuil en baisse</strong> candidats, dont une chute
            de 1 055,96 € à 12 192 € à la sortie du RSA (CCH art. R822-17).
          </p>
          <p class="mt-3 text-sm font-medium text-brand-strong">
            Simulateur multi-dispositifs (C0.7) · exécuté dans le navigateur ·
            <a
              href="https://github.com/theonaciri/bugdeloi/blob/main/replications/c0.7/summary.json"
              rel="external"
              class="underline"
            >
              données brutes JSON
            </a>
          </p>
        </div>
        <a href="/experiences/revenu-disponible" class="btn btn-primary mt-auto">
          Ouvrir le simulateur →
        </a>
      </li>

      <li class="flex flex-col items-start gap-5 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs sm:p-6">
        <div>
          <h2 class="text-2xl text-ink">
            Comparaison avec OpenFisca-France
          </h2>
          <span class="mt-3 inline-flex rounded-full px-3 py-1 text-xs font-semibold bg-sky-soft text-sky">Oracle indépendant</span>
          <p class="mt-4 text-base leading-relaxed text-muted">
            Comparaison automatique de nos moteurs sur <strong>{data.c08.foyersCompares} foyers</strong> face à
            OpenFisca-France {data.c08.openfiscaVersion} : 100 % d’accord exact sur les allocations familiales dans le
            périmètre, {data.c08.differencesPerimetre} différences de périmètre documentées et
            {data.c08.divergencesSimulateur} écarts dus à l’ordre des arrondis : 1 € de différence, qui suffit
            près du seuil de recouvrement de 61 €.
          </p>
          <p class="mt-3 text-sm font-medium text-brand-strong">
            23 tests ·
            <a
              href="https://github.com/theonaciri/bugdeloi/blob/main/replications/c0.8-openfisca/REPORT.md"
              rel="external"
              class="underline"
            >
              rapport complet
            </a>
          </p>
        </div>
        <a href="/experiences/openfisca" class="btn btn-primary mt-auto">
          Consulter la comparaison →
        </a>
      </li>

      <li class="flex flex-col items-start gap-5 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs sm:p-6">
        <div>
          <h2 class="text-2xl text-ink">
            Effet d’un amendement en euros
          </h2>
          <span class="mt-3 inline-flex rounded-full px-3 py-1 text-xs font-semibold bg-indigo-soft text-indigo">Parlement</span>
          <p class="mt-4 text-base leading-relaxed text-muted">
            Analyse automatique d’amendements au format ouvert Tricoteuses ciblant nos 7 articles formalisés (CGI et
            CSS). Toute clause non reconnue ou contradictoire bascule en <code>non_calculable</code>. Pour les autres,
            l’écart en euros est calculé sur quatre foyers types.
          </p>
          <p class="mt-3 text-sm font-medium text-brand-strong">
            42 tests unitaires · lecture stricte ·
            <a
              href="https://github.com/theonaciri/bugdeloi/tree/main/packages/parlement"
              rel="external"
              class="underline"
            >
              code packages/parlement
            </a>
          </p>
        </div>
        <a href="/experiences/parlement" class="btn btn-primary mt-auto">
          Consulter les exemples →
        </a>
      </li>

      <li class="flex flex-col items-start gap-5 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs sm:p-6">
        <div>
          <h2 class="text-2xl text-ink">
            Impôt sur le revenu 2026 : simulateur et effets de seuil
          </h2>
          <span class="mt-3 inline-flex rounded-full px-3 py-1 text-xs font-semibold bg-brand-soft text-brand-strong">Simulateur interactif</span>
          <p class="mt-4 text-base leading-relaxed text-muted">
            Formalisation en <Term id="catala">Catala</Term> des articles 193, 194, 197 et 1657 en vigueur en 2026, accompagnée d’un simulateur
            dans le navigateur. Le balayage historique au pas de 1 € sur quatre foyers types a repéré
            {data.c06.totalCliffs1657} falaises avant la correction des arrondis.
          </p>
          <p class="mt-3 text-sm font-medium text-brand-strong">
            Comparaison {data.c06.independent ? 'indépendante' : 'interne'} sur {data.c06.totalCases.toLocaleString('fr-FR')} cas ·
            {data.c06.divergences} divergence{data.c06.divergences > 1 ? 's' : ''} · {data.c06.mutationScore.toLocaleString('fr-FR')} % des mutations détectées
          </p>
        </div>
        <a href="/experiences/impot-revenu" class="btn btn-primary mt-auto">
          Ouvrir le simulateur →
        </a>
      </li>

      <li class="flex flex-col items-start gap-5 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs sm:p-6">
        <div>
          <h2 class="text-2xl text-ink">
            Allocations familiales : traduction à l’aveugle
          </h2>
          <span class="mt-3 inline-flex rounded-full px-3 py-1 text-xs font-semibold bg-amber-soft text-amber">Étude à l’aveugle</span>
          <p class="mt-4 text-base leading-relaxed text-muted">
            Un modèle d’IA a reçu uniquement le texte officiel du Code de la sécurité sociale, sans accès au programme
            ni aux tests de l’Inria. Sur 17 cas officiels, 12 réussissent (dont 9 montants identiques au centime), 3
            diffèrent de 0,01 € par placement d’arrondi, et 2 écarts de fond (Guyane et Mayotte) attendent une relecture
            juridique.
          </p>
          <p class="mt-3 text-sm font-medium text-notice-ink">
            Résultat provisoire · écarts non tranchés
          </p>
        </div>
        <a href="/experiences/allocations-familiales" class="btn btn-primary mt-auto">
          Consulter les 17 cas en euros →
        </a>
      </li>

      <li class="flex flex-col items-start gap-5 rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-xs sm:p-6">
        <div>
          <h2 class="text-2xl text-ink">
            Détection d’ambiguïtés connues (Inria et DGFiP)
          </h2>
          <span class="mt-3 inline-flex rounded-full px-3 py-1 text-xs font-semibold bg-amber-soft text-amber">Étude à l’aveugle</span>
          <p class="mt-4 text-base leading-relaxed text-muted">
            Les équipes de l’Inria et de la DGFiP ont annoté {data.c04.totalGroundTruth} questions d’interprétation et
            dépendances à la doctrine fiscale dans leurs programmes publics, dont {data.c04.inPacket} portent sur des
            versions d’articles présentes en base. Sans accès aux travaux de l’Inria, un analyste IA aveugle
            (Gemini 4 Neon) en retrouve <strong>{data.c04.blindMatched} sur {data.c04.inPacket} ({data.c04.blindRecallPct.toFixed(2).replace('.', ',')} %)</strong>,
            contre {data.c04.baselineMatched} sur {data.c04.inPacket} ({data.c04.baselineRecallPct !== null ? `${data.c04.baselineRecallPct.toFixed(2).replace('.', ',')} %` : '0 %'})
            pour un détecteur purement mécanique.
          </p>
          <p class="mt-3 text-xs text-muted">
            Dénombrement observé (non une probabilité) · {data.c04.blindObservations} observations aveugles contrôlées sans fuite.
          </p>
        </div>
        <a
          href="https://github.com/theonaciri/bugdeloi/blob/main/replications/c0.4/REPORT.md"
          rel="external"
          class="btn btn-primary mt-auto"
        >
          Lire le rapport C0.4 →
        </a>
      </li>
    </ul>
  </div>
</section>
