<script lang="ts">
import {
  commandeNeuve,
  commandes,
  impayes2027,
  plancher,
  planchers,
  rejouerImpayes2027,
  renvoiImpayes,
} from '../../../../../../replications/lisnard-2027/rejeu.ts'

let casImpayes = $state<string>('450')
let organismeInforme = $state(true)
let procedure = $state<'non renseignée' | 'en cours' | 'achevée'>('non renseignée')
let resultatImpayes = $derived(
  rejouerImpayes2027(
    { ...(impayes2027.find((cas) => cas.id === casImpayes) ?? impayes2027[0]), organismeInforme },
    procedure,
  ),
)
let sol = $state('compatible')
let commande = $state('prise')
let version = $state<'2026' | '2027'>('2027')
let resultatSol = $derived(plancher((planchers.find((item) => item.id === sol) ?? planchers[0]).input))
let resultatCommande = $derived(
  commandeNeuve((commandes.find((item) => item.id === commande) ?? commandes[0]).input),
)
</script>

<div class="mt-6 rounded-xl border border-line p-4 sm:p-5">
  <h3 class="text-lg text-ink">Rejouer les cas limites</h3>
  <p class="mt-2 text-sm text-muted">Ces contrôles rejouent les seuls critères cités. Ils ne jugent ni la conformité complète d’un bâtiment, ni le droit d’un ménage.</p>
  <div class="mt-4 grid gap-4 lg:grid-cols-3">
    <div class="border-t border-line pt-3">
      <div class="grid gap-1 text-sm font-semibold text-ink"><label for="rejeu-plancher">Plancher</label>
        <select id="rejeu-plancher" class="min-w-0 rounded border border-line bg-surface p-2" bind:value={sol}>
          {#each planchers as item (item.id)}<option value={item.id}>{item.label}</option>{/each}
        </select>
      </div>
      <p class="mt-3 text-sm text-muted" aria-live="polite">Travail : <strong>{resultatSol[0]}</strong><br />Hygiène vétérinaire : <strong>{resultatSol[1]}</strong></p>
    </div>
    <div class="border-t border-line pt-3">
      <div class="grid gap-1 text-sm font-semibold text-ink"><label for="rejeu-commande">Équipement électrique</label>
        <select id="rejeu-commande" class="min-w-0 rounded border border-line bg-surface p-2" bind:value={commande}>
          {#each commandes as item (item.id)}<option value={item.id}>{item.label}</option>{/each}
        </select>
      </div>
      <p class="mt-3 text-sm text-muted" aria-live="polite">Clause de hauteur des commandes : <strong>{resultatCommande}</strong></p>
    </div>
    <div class="border-t border-line pt-3">
      <div class="grid gap-1 text-sm font-semibold text-ink"><label for="rejeu-renvoi">Renvoi aux impayés de loyer</label>
        <select id="rejeu-renvoi" class="min-w-0 rounded border border-line bg-surface p-2" bind:value={version}>
          <option value="2026">Fin 2026</option>
          <option value="2027">Au 1er janvier 2027</option>
        </select>
      </div>
      <p class="mt-3 text-sm text-muted" aria-live="polite">Lien écrit : <strong>{renvoiImpayes(version, 'litterale')}</strong><br />Définition : <strong>{renvoiImpayes(version, 'article-impaye')}</strong></p>
      {#if version === '2027'}
        <div class="mt-4 grid gap-2 text-sm text-muted">
          <p>Cas fictifs : premier défaut constaté le 10 janvier 2027. Aucun signalement avant 2027. Le solde exclut les sommes conservées par la caisse.</p>
          <label for="rejeu-impaye-cas">Dette du locataire</label>
          <select id="rejeu-impaye-cas" class="min-w-0 rounded border border-line bg-surface p-2" bind:value={casImpayes}>
            {#each impayes2027 as cas (cas.id)}<option value={cas.id}>{cas.label}</option>{/each}
          </select>
          <label class="flex gap-2"><input type="checkbox" bind:checked={organismeInforme} /> L’organisme connaît le défaut</label>
          <label for="rejeu-impaye-procedure">Si logement non décent ou surpeuplé : procédure d’impayé</label>
          <select id="rejeu-impaye-procedure" class="min-w-0 rounded border border-line bg-surface p-2" bind:value={procedure}>
            <option value="non renseignée">État non renseigné</option>
            <option value="en cours">En cours</option>
            <option value="achevée">Achevée</option>
          </select>
          <dl class="grid gap-1" aria-live="polite">
            <dt class="font-semibold">R824-2 · Impayé constitué</dt>
            <dd>{resultatImpayes.impaye ? 'Oui' : 'Non'}{resultatImpayes.parMontant ? ' · plus de 450 €' : ''}{resultatImpayes.parDuree ? ' · défaut persistant à trois mois' : ''}.</dd>
            <dt class="font-semibold">R824-5 · Saisine et information de la commission</dt>
            <dd>{resultatImpayes.saisine ? 'Requises dès connaissance du défaut, même sous le seuil.' : 'Non déclenchées sur les faits fournis ; cela ne préjuge pas d’un signalement par le bailleur.'}</dd>
            <dt class="font-semibold">R843-6 4° · Lecture littérale</dt>
            <dd>Critère {resultatImpayes.renvoiLitteral}. Suivre R824-2 à la place ne suffit pas à établir un droit à prolongation.</dd>
            <dt class="font-semibold">R843-8 · Maintien du droit pendant la procédure</dt>
            <dd>{resultatImpayes.maintienR843_8 === 'applicable'
              ? 'Le maintien prévu par cet article joue ; cela ne prouve pas le versement des sommes conservées.'
              : resultatImpayes.maintienR843_8 === 'sans objet'
                ? 'Ce maintien ne joue plus sur ce fondement ; aucune suspension n’en est déduite.'
                : 'Impossible de conclure sans connaître l’état de la procédure.'}</dd>
          </dl>
          <p><a class="underline" href="https://www.legifrance.gouv.fr/eli/decret/2026/2/12/2026-84/jo/article_1">Décret, art. 1</a> · <a class="underline" href="https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000053467147">Transition, art. 5</a> · <a class="underline" href="https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000038878631/2027-01-01">R843-8</a></p>
        </div>
      {/if}
    </div>
  </div>
</div>
