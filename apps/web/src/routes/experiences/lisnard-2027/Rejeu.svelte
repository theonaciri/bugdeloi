<script lang="ts">
import {
  commandeNeuve,
  commandes,
  plancher,
  planchers,
  renvoiImpayes,
} from '../../../../../../replications/lisnard-2027/rejeu.ts'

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
    <div class="rounded-lg border border-line p-3">
      <div class="grid gap-1 text-sm font-semibold text-ink"><label for="rejeu-plancher">Plancher</label>
        <select id="rejeu-plancher" class="min-w-0 rounded border border-line bg-surface p-2" bind:value={sol}>
          {#each planchers as item (item.id)}<option value={item.id}>{item.label}</option>{/each}
        </select>
      </div>
      <p class="mt-3 text-sm text-muted" aria-live="polite">Travail : <strong>{resultatSol[0]}</strong><br />Hygiène vétérinaire : <strong>{resultatSol[1]}</strong></p>
    </div>
    <div class="rounded-lg border border-line p-3">
      <div class="grid gap-1 text-sm font-semibold text-ink"><label for="rejeu-commande">Équipement électrique</label>
        <select id="rejeu-commande" class="min-w-0 rounded border border-line bg-surface p-2" bind:value={commande}>
          {#each commandes as item (item.id)}<option value={item.id}>{item.label}</option>{/each}
        </select>
      </div>
      <p class="mt-3 text-sm text-muted" aria-live="polite">Clause de hauteur des commandes : <strong>{resultatCommande}</strong></p>
    </div>
    <div class="rounded-lg border border-line p-3">
      <div class="grid gap-1 text-sm font-semibold text-ink"><label for="rejeu-renvoi">Renvoi aux impayés de loyer</label>
        <select id="rejeu-renvoi" class="min-w-0 rounded border border-line bg-surface p-2" bind:value={version}>
          <option value="2026">Fin 2026</option>
          <option value="2027">Au 1er janvier 2027</option>
        </select>
      </div>
      <p class="mt-3 text-sm text-muted" aria-live="polite">Lien écrit : <strong>{renvoiImpayes(version, 'litterale')}</strong><br />Définition : <strong>{renvoiImpayes(version, 'article-impaye')}</strong></p>
    </div>
  </div>
</div>
