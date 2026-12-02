<script lang="ts">
/**
 * Illustrations éditoriales colorées sur mesure (SVG vectoriels légers, palette BugDeLoi)
 * pour rendre les étapes techniques et la participation citoyenne immédiatement lisibles par tous.
 */
export type IllustrationKind =
  | 'texte'
  | 'analyse'
  | 'traduction'
  | 'oracles'
  | 'epreuve'
  | 'relecture'
  | 'tokens'
  | 'agent'
  | 'credit'
  | 'cliff'

let { kind, size = 56 }: { kind: IllustrationKind; size?: number } = $props()
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 64 64"
  fill="none"
  aria-hidden="true"
  class="shrink-0"
>
  {#if kind === 'texte'}
    <!-- N0 : Texte officiel LEGI scellé par une empreinte -->
    <rect x="6" y="6" width="52" height="52" rx="16" fill="#eceef4" />
    <rect x="17" y="13" width="26" height="34" rx="5" fill="#ffffff" stroke="#14151c" stroke-width="2" />
    <path d="M23 22h14M23 28h14M23 34h9" stroke="#4b4e60" stroke-width="2.2" stroke-linecap="round" />
    <circle cx="44" cy="43" r="10" fill="#0d7a56" stroke="#ffffff" stroke-width="2.5" />
    <path d="M40 43l2.6 2.6L48 40" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />

  {:else if kind === 'analyse'}
    <!-- N1 : Découpage alinéa par alinéa avec marqueurs de couleur -->
    <rect x="6" y="6" width="52" height="52" rx="16" fill="#e0f3fe" />
    <rect x="14" y="14" width="36" height="10" rx="4" fill="#ffffff" stroke="#0369a1" stroke-width="2" />
    <circle cx="20" cy="19" r="2.5" fill="#1dc489" />
    <path d="M26 19h18" stroke="#0369a1" stroke-width="2" stroke-linecap="round" />
    <rect x="14" y="28" width="36" height="10" rx="4" fill="#ffffff" stroke="#0369a1" stroke-width="2" />
    <circle cx="20" cy="33" r="2.5" fill="#f59e0b" />
    <path d="M26 33h14" stroke="#0369a1" stroke-width="2" stroke-linecap="round" />
    <rect x="14" y="42" width="36" height="8" rx="4" fill="#bae6fd" />
    <circle cx="20" cy="46" r="2.2" fill="#0369a1" />
    <path d="M26 46h11" stroke="#0369a1" stroke-width="2" stroke-linecap="round" />

  {:else if kind === 'traduction'}
    <!-- N2 : Loi traduite en blocs Catala compilés -->
    <rect x="6" y="6" width="52" height="52" rx="16" fill="#fef1cf" />
    <rect x="13" y="15" width="38" height="34" rx="7" fill="#161823" />
    <circle cx="19" cy="21" r="1.8" fill="#fb5371" />
    <circle cx="24" cy="21" r="1.8" fill="#f59e0b" />
    <circle cx="29" cy="21" r="1.8" fill="#1dc489" />
    <path d="M19 30l4 4-4 4" stroke="#5ee6b3" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M27 38h16" stroke="#fbcf58" stroke-width="2.4" stroke-linecap="round" />
    <path d="M27 30h10" stroke="#8cc4ff" stroke-width="2.4" stroke-linecap="round" />

  {:else if kind === 'oracles'}
    <!-- N3 : Balance de comparaison indépendante (programme vs source officielle) -->
    <rect x="6" y="6" width="52" height="52" rx="16" fill="#dcf6ea" />
    <path d="M32 16v32M22 48h20" stroke="#14151c" stroke-width="2.2" stroke-linecap="round" />
    <path d="M16 24h32" stroke="#0d7a56" stroke-width="2.4" stroke-linecap="round" />
    <circle cx="32" cy="24" r="3.5" fill="#0d7a56" />
    <rect x="12" y="29" width="14" height="10" rx="5" fill="#ffffff" stroke="#0d7a56" stroke-width="2" />
    <rect x="38" y="29" width="14" height="10" rx="5" fill="#1dc489" stroke="#0d7a56" stroke-width="2" />
    <path d="M19 24v5M45 24v5" stroke="#0d7a56" stroke-width="1.8" />

  {:else if kind === 'epreuve'}
    <!-- N4 : 10 000 simulations & chasse aux seuils / falaises -->
    <rect x="6" y="6" width="52" height="52" rx="16" fill="#e8e9ff" />
    <path d="M14 44h36" stroke="#3730a3" stroke-width="2" stroke-linecap="round" />
    <path d="M16 40l8-6 7 3 7-15 10 4" stroke="#3730a3" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
    <circle cx="38" cy="22" r="5" fill="#fb5371" stroke="#ffffff" stroke-width="2" />
    <circle cx="24" cy="34" r="3" fill="#6366f1" />
    <circle cx="48" cy="26" r="3" fill="#6366f1" />

  {:else if kind === 'relecture'}
    <!-- N5 : Revue juriste signée -->
    <rect x="6" y="6" width="52" height="52" rx="16" fill="#dcf6ea" />
    <rect x="15" y="14" width="28" height="36" rx="6" fill="#ffffff" stroke="#0d7a56" stroke-width="2" />
    <path d="M21 23h16M21 29h12" stroke="#4b4e60" stroke-width="2" stroke-linecap="round" />
    <path d="M21 39c3-4 6 3 9-2 2-3 4 1 6 1" stroke="#0d7a56" stroke-width="2.2" stroke-linecap="round" />
    <circle cx="45" cy="43" r="9.5" fill="#f59e0b" stroke="#ffffff" stroke-width="2.5" />
    <path d="M45 38l1.4 3 3.2.4-2.3 2.2.6 3.2L45 45.2l-2.9 1.6.6-3.2-2.3-2.2 3.2-.4Z" fill="#ffffff" />

  {:else if kind === 'tokens'}
    <!-- Citoyen : vos tokens LLM inutilisés transformés en bien commun -->
    <rect x="4" y="4" width="56" height="56" rx="18" fill="#fef1cf" />
    <circle cx="24" cy="26" r="10" fill="#f59e0b" stroke="#ffffff" stroke-width="2.5" />
    <circle cx="39" cy="34" r="10" fill="#1dc489" stroke="#ffffff" stroke-width="2.5" />
    <circle cx="28" cy="42" r="9" fill="#38bdf8" stroke="#ffffff" stroke-width="2.5" />
    <path d="M24 22v8M20 26h8" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" />
    <path d="M36 34l2.2 2.2L43 31.5" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />

  {:else if kind === 'agent'}
    <!-- Votre agent sur votre machine (zéro clé partagée) -->
    <rect x="4" y="4" width="56" height="56" rx="18" fill="#e0f3fe" />
    <rect x="13" y="16" width="38" height="25" rx="6" fill="#ffffff" stroke="#0369a1" stroke-width="2.2" />
    <path d="M21 25l4 4-4 4M29 33h11" stroke="#0d7a56" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M22 46h20" stroke="#0369a1" stroke-width="2.6" stroke-linecap="round" />
    <circle cx="46" cy="18" r="6" fill="#1dc489" stroke="#ffffff" stroke-width="2" />

  {:else if kind === 'credit'}
    <!-- Votre nom cité et remercié publiquement -->
    <rect x="4" y="4" width="56" height="56" rx="18" fill="#e8e9ff" />
    <rect x="13" y="15" width="38" height="34" rx="8" fill="#ffffff" stroke="#3730a3" stroke-width="2" />
    <circle cx="24" cy="28" r="5.5" fill="#6366f1" />
    <path d="M33 25h12M33 31h9" stroke="#14151c" stroke-width="2.2" stroke-linecap="round" />
    <rect x="19" y="38" width="26" height="5.5" rx="2.75" fill="#dcf6ea" />

  {:else if kind === 'cliff'}
    <!-- Effet de falaise fiscale (+1 € → chute) -->
    <rect x="4" y="4" width="56" height="56" rx="18" fill="#ffe3e9" />
    <path d="M12 44h40" stroke="#be123c" stroke-width="1.8" stroke-linecap="round" />
    <path d="M14 24h18v16h18" stroke="#be123c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    <circle cx="32" cy="24" r="4" fill="#fb5371" stroke="#ffffff" stroke-width="2" />
    <circle cx="32" cy="40" r="4" fill="#be123c" stroke="#ffffff" stroke-width="2" />
  {/if}
</svg>
