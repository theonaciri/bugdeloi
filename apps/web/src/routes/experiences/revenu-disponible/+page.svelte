<script lang="ts">
import { calculerSituation, calculerSousDroit, type SituationFoyer } from '@bugdeloi/sociofiscal'
import { droitReforme, REFORMES_CATALOGUE } from '@bugdeloi/sociofiscal/reforms'
import Simulateur from '#lib/components/v2/Simulateur.svelte'
import { page } from '$app/state'
import balayage from '../../../../../../replications/c0.7/summary.json'

// Les mesures restent celles de C0.7. Chaque clic rejoue les entrées avec le moteur du site.
function foyerEtudie(revenuNetImposableEuros: number): SituationFoyer {
  return {
    revenuNetImposableEuros,
    situationFamiliale: 'ImpositionCommune',
    enfantsAChargeExclusiveOuPrincipale: 2,
    appreciationVitSeul: false,
    domicileFiscal: 'Métropole',
    logement: { zone: 2, loyerMensuelEuros: balayage.foyer.loyerMensuelEuros },
    activite: {},
  }
}
const baisses = balayage.effetsDeSeuil.filter((e) => e.variationRevenuDisponibleEuros < 0)
const plagesEnBaisse = balayage.plagesSansGain.filter((p) => p.variationRevenuDisponibleEuros <= -1)
const presets = baisses.map((e) => ({
  libelle: `Seuil étudié à ${e.revenuApresEuros.toLocaleString('fr-FR')} €`,
  situation: foyerEtudie(e.revenuAvantEuros),
}))
let depart = $state(foyerEtudie(baisses[0]?.revenuAvantEuros ?? 0))
let titre: HTMLHeadingElement

function essayerFoyerEtudie(revenuChoisi: number) {
  depart = foyerEtudie(revenuChoisi)
  titre.focus()
}

const amendements = REFORMES_CATALOGUE.filter((r) => r.articlesModifies.every((a) => a.code === 'CGI'))
let selectedAmendmentId = $state(amendements[0]?.id)
const amendementActif = $derived(amendements.find((a) => a.id === selectedAmendmentId))

const foyersComparaison = [
  {
    label: 'Célibataire (1 part) · 25 000 €',
    rev: 25000,
    foyer: {
      situationFamiliale: 'Célibataire' as const,
      enfantsAChargeExclusiveOuPrincipale: 0,
      appreciationVitSeul: false,
      domicileFiscal: 'Métropole' as const,
    },
  },
  {
    label: 'Célibataire proche du seuil · 17 592 €',
    rev: 17592,
    foyer: {
      situationFamiliale: 'Célibataire' as const,
      enfantsAChargeExclusiveOuPrincipale: 0,
      appreciationVitSeul: false,
      domicileFiscal: 'Métropole' as const,
    },
  },
  {
    label: 'Couple sans enfant (2 parts) · 55 000 €',
    rev: 55000,
    foyer: {
      situationFamiliale: 'ImpositionCommune' as const,
      enfantsAChargeExclusiveOuPrincipale: 0,
      appreciationVitSeul: false,
      domicileFiscal: 'Métropole' as const,
    },
  },
  {
    label: 'Couple 2 enfants (3 parts) · 90 000 €',
    rev: 90000,
    foyer: {
      situationFamiliale: 'ImpositionCommune' as const,
      enfantsAChargeExclusiveOuPrincipale: 2,
      appreciationVitSeul: false,
      domicileFiscal: 'Métropole' as const,
    },
  },
]

const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
const signes = (n: number) => `${n > 0 ? '+' : ''}${euros.format(n)}`
</script>

<svelte:head>
  <title>Revenu disponible et simulateur d’amendement · BugDeLoi</title>
  <meta
    name="description"
    content="Additionnez impôt sur le revenu, allocations familiales, aide au logement, prime d’activité et RSA, puis mesurez en euros l’impact d’un amendement."
  />
</svelte:head>

<section class="bg-bg">
  <div class="container-wide py-6 sm:py-8">
    <p class="text-sm"><a href="/experiences">← Toutes les expériences</a></p>
    <h1 class="mt-4 max-w-4xl text-4xl tracking-tight text-ink sm:text-5xl">
      Revenu disponible et effet d’un amendement
    </h1>
    <p class="mt-5 max-w-[54ch] text-lg leading-relaxed text-muted">
      Modifiez le salaire ou le loyer du couple étudié pour voir comment évoluent son impôt et ses aides. Le tableau compare les montants de part et d’autre du seuil choisi.
    </p>
    <p class="mt-3 max-w-[54ch] text-sm leading-relaxed text-muted">
      Ce modèle simplifié n’a pas fait l’objet d’une relecture juridique. Il illustre l’interaction entre plusieurs
      dispositifs et ne se substitue pas aux simulateurs officiels.
    </p>
  </div>
</section>

<section class="border-t border-line bg-surface" aria-labelledby="combo-titre">
  <div class="container-wide pt-6">
    <h2 id="combo-titre" bind:this={titre} tabindex="-1" class="scroll-mt-24 text-2xl text-ink sm:text-3xl">
      Cinq règles appliquées au même foyer
    </h2>
  </div>
  {#key depart}
    <Simulateur {depart} {presets} rapportInitial={null} origine={page.url.origin} comparaison />
  {/key}
  <div class="container-wide pb-12">
    <div class="mt-12 border-t border-line pt-8">
      <h3 class="text-xl text-ink">Effets de seuil du relevé historique C0.7</h3>
      <p class="mt-2 max-w-[54ch] text-sm leading-relaxed text-muted">
        Pour un couple avec deux enfants, un seul revenu et un loyer de {euros.format(balayage.foyer.loyerMensuelEuros)}
        par mois en zone 2, un programme a comparé les revenus de {euros.format(balayage.balayage.deEuros)} à
        {euros.format(balayage.balayage.aEuros)}. Les chiffres ci-dessous viennent du relevé d’origine. Les boutons ouvrent le foyer juste avant le seuil dans le moteur actuel.
      </p>
      <ul class="mt-5 grid gap-3 md:grid-cols-3">
        {#each baisses as effet (effet.revenuApresEuros)}
          <li class="flex flex-col rounded-xl border border-line bg-bg p-4">
            <p class="font-display text-2xl font-semibold text-ko tabular">
              {signes(effet.variationRevenuDisponibleEuros)}
              <span class="text-sm font-normal text-muted">par an</span>
            </p>
            <p class="mt-1 text-sm text-ink">à {euros.format(effet.revenuApresEuros)} de revenu annuel</p>
            <p class="mt-1 text-xs text-muted">{effet.lois}</p>
            <button
              type="button"
              onclick={() => essayerFoyerEtudie(effet.revenuAvantEuros)}
              class="mt-3 cursor-pointer self-start rounded-[var(--radius)] border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-ink hover:border-brand"
            >
              Rejouer le seuil de {euros.format(effet.revenuApresEuros)}
            </button>
          </li>
        {/each}
      </ul>

      <h4 class="mt-8 text-sm font-semibold text-ink">Plages où gagner plus fait baisser le revenu disponible</h4>
      <ul class="mt-3 space-y-2 text-sm text-ink">
        {#each plagesEnBaisse as plage (plage.deEuros)}
          <li>
            De {euros.format(plage.deEuros)} à {euros.format(plage.aEuros)} :
            <span class="font-semibold text-ko tabular">{signes(plage.variationRevenuDisponibleEuros)}</span>
            <span class="text-muted">· {plage.lois}</span>
          </li>
        {/each}
      </ul>
      <p class="mt-4 max-w-[54ch] text-xs leading-relaxed text-muted">
        S’y ajoutent {balayage.marchesArrondiAideLogement.nombre} petites marches, de
        {euros.format(balayage.marchesArrondiAideLogement.perteMaximaleEuros)} par an au plus : l’aide au logement arrondit
        les ressources à la centaine d’euros supérieure.
        <a href="https://github.com/theonaciri/bugdeloi/tree/main/replications/c0.7">Méthode, code et résultats complets</a>
      </p>
    </div>

  </div>
</section>

<section class="border-t border-line bg-bg" aria-labelledby="amendement-titre">
  <div class="container-wide py-12 sm:py-16">
    <h2 id="amendement-titre" class="text-2xl text-ink sm:text-3xl">
      L’effet d’un amendement en euros
    </h2>
    <p class="mt-3 max-w-[54ch] text-base leading-relaxed text-muted">
      Choisissez une hypothèse de modification de la loi (type projet de loi de finances) pour comparer instantanément
      l’impôt en vigueur en 2026 et l’impôt après amendement sur quatre foyers types.
    </p>

    <div class="mt-6 flex flex-wrap gap-2.5">
      {#each amendements as am (am.id)}
        <button
          type="button"
          onclick={() => (selectedAmendmentId = am.id)}
          aria-pressed={selectedAmendmentId === am.id}
          class="cursor-pointer rounded-[var(--radius)] border px-4 py-2 text-sm font-medium transition {selectedAmendmentId === am.id
            ? 'border-brand bg-brand-soft text-brand-strong'
            : 'border-line bg-surface text-ink hover:bg-surface-2'}"
        >
          {am.titre}
        </button>
      {/each}
    </div>

    {#if amendementActif}
      {@const droit = droitReforme(amendementActif.id)}
      <p class="mt-3 text-sm text-muted">{amendementActif.description}</p>
      <a href="/reformes?reforme={amendementActif.id}">Consulter les hypothèses et comparer d’autres foyers</a>

      <div class="mt-6 overflow-x-auto">
        <table class="w-full min-w-[38rem] border-collapse text-left text-sm">
          <thead>
            <tr class="border-b border-line-strong text-muted">
              <th scope="col" class="py-3 pr-4 font-semibold">Foyer type</th>
              <th scope="col" class="py-3 pr-4 font-semibold">Loi en vigueur 2026</th>
              <th scope="col" class="py-3 pr-4 font-semibold">Après amendement</th>
              <th scope="col" class="py-3 font-semibold">Différence en euros</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line">
            {#each foyersComparaison as item (item.label)}
              {@const entree = { ...item.foyer, revenuNetImposableEuros: item.rev }}
              {@const avant = calculerSituation(entree).impot}
              {@const apres = calculerSousDroit(droit, entree).impot}
              {@const ecart = apres - avant}
              <tr>
                <th scope="row" class="py-3.5 pr-4 font-medium text-ink">{item.label}</th>
                <td class="py-3.5 pr-4 font-mono tabular">{euros.format(avant)}</td>
                <td class="py-3.5 pr-4 font-mono tabular">{euros.format(apres)}</td>
                <td class="py-3.5 font-mono font-semibold tabular {ecart < 0 ? 'text-ok' : ecart > 0 ? 'text-ko' : 'text-muted'}">
                  {ecart > 0 ? '+' : ''}{euros.format(ecart)}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</section>

<section class="border-t border-line bg-surface">
  <div class="container-wide py-12">
    <h2 class="text-2xl text-ink">Données et contrôles</h2>
    <p class="mt-3 max-w-[54ch] text-sm leading-relaxed text-muted">
      La <a href="/methode">méthode actuelle</a> précise le périmètre des simulations. Les études antérieures restent disponibles pour comparaison.
    </p>
    <div class="mt-5 flex flex-wrap gap-3">
      <a
        href="/experiences/openfisca"
        class="inline-flex items-center rounded-[var(--radius)] bg-brand px-5 py-2.5 text-sm font-semibold text-white no-underline hover:bg-brand-strong"
      >
        Comparaison OpenFisca-France (C0.8) →
      </a>
      <a
        href="/experiences/parlement"
        class="inline-flex items-center rounded-[var(--radius)] border border-line bg-bg px-5 py-2.5 text-sm font-semibold text-ink no-underline hover:border-brand"
      >
        Veille parlementaire (Tricoteuses) →
      </a>
      <a
        href="https://github.com/theonaciri/bugdeloi/blob/main/replications/c0.7/summary.json"
        rel="external"
        class="inline-flex items-center rounded-[var(--radius)] border border-line bg-bg px-5 py-2.5 text-sm font-semibold text-ink no-underline hover:border-brand"
      >
        Données brutes du balayage C0.7 (JSON) →
      </a>
    </div>
  </div>
</section>
