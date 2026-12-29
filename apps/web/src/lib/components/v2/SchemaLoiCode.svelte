<script lang="ts">
/** Schéma éditorial : comment trois codes séparés convergent dans un même calcul vérifié. */
</script>

<figure class="schema">
  <svg
    viewBox="0 0 880 268"
    role="img"
    aria-label="Schéma : les articles du Code des impôts, du Code de la construction et du Code de l’action sociale sont traduits dans un programme Catala ouvert, qui produit le simulateur sourcé, les enquêtes d’effets de seuil et le comparateur de réformes."
  >
    <defs>
      <pattern id="bdl-grille-schema" width="24" height="24" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r="1" class="pt-grille" />
      </pattern>
    </defs>

    <rect x="0" y="0" width="880" height="268" rx="10" class="fond" />
    <rect x="0" y="0" width="880" height="268" rx="10" fill="url(#bdl-grille-schema)" />

    <!-- Connecteurs gauche -> centre -->
    <path d="M 244 58 C 296 58, 296 112, 344 112" class="fil" />
    <path d="M 244 134 L 344 134" class="fil actif" />
    <path d="M 244 210 C 296 210, 296 156, 344 156" class="fil actif" />

    <!-- Connecteurs centre -> droite -->
    <path d="M 536 112 C 584 112, 584 58, 636 58" class="fil" />
    <path d="M 536 134 L 636 134" class="fil alerte" />
    <path d="M 536 156 C 584 156, 584 210, 636 210" class="fil" />

    <!-- Colonne 1 : trois codes séparés -->
    <g>
      <rect x="28" y="28" width="216" height="60" rx="6" class="bloc" />
      <text x="44" y="53" class="titre">Code général des impôts</text>
      <text x="44" y="73" class="meta">Barème, quotient, décote</text>
    </g>
    <g>
      <rect x="28" y="104" width="216" height="60" rx="6" class="bloc accent" />
      <text x="44" y="129" class="titre">Code de la construction</text>
      <text x="44" y="149" class="meta">Aide au logement (APL)</text>
    </g>
    <g>
      <rect x="28" y="180" width="216" height="60" rx="6" class="bloc accent" />
      <text x="44" y="205" class="titre">Code de l’action sociale</text>
      <text x="44" y="225" class="meta">RSA et prime d’activité</text>
    </g>

    <!-- Colonne 2 : moteur unique ouvert -->
    <g>
      <rect x="344" y="64" width="192" height="140" rx="8" class="moteur" />
      <text x="440" y="102" text-anchor="middle" class="moteur-titre">Moteur ouvert</text>
      <text x="440" y="124" text-anchor="middle" class="moteur-sous">Catala · LEGI</text>
      <line x1="372" y1="142" x2="508" y2="142" class="sep" />
      <text x="440" y="164" text-anchor="middle" class="moteur-note">Exécute les règles</text>
      <text x="440" y="183" text-anchor="middle" class="moteur-note">ensemble sur un foyer</text>
      <circle cx="536" cy="134" r="5" class="noeud-alerte" />
    </g>

    <!-- Colonne 3 : usages concrets -->
    <g>
      <rect x="636" y="28" width="216" height="60" rx="6" class="bloc" />
      <text x="652" y="53" class="titre">Simulateur sourcé</text>
      <text x="652" y="73" class="meta">Chaque montant relié à son article</text>
    </g>
    <g>
      <rect x="636" y="104" width="216" height="60" rx="6" class="bloc bloc-alerte" />
      <text x="652" y="129" class="titre titre-alerte">Effets de seuil repérés</text>
      <text x="652" y="149" class="meta">Ruptures entre deux codes</text>
    </g>
    <g>
      <rect x="636" y="180" width="216" height="60" rx="6" class="bloc" />
      <text x="652" y="205" class="titre">Réformes et API</text>
      <text x="652" y="225" class="meta">Comparer et fiabiliser l’IA</text>
    </g>
  </svg>
  <figcaption>
    Au lieu de lire chaque code isolément, BugDeLoi exécute leurs règles ensemble sur un même foyer.
  </figcaption>
</figure>

<style>
  .schema {
    display: grid;
    gap: 0.65rem;
    margin-bottom: 2.25rem;
  }
  svg {
    display: block;
    width: 100%;
    height: auto;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
  }
  .fond {
    fill: var(--surface-2);
  }
  .pt-grille {
    fill: var(--line);
  }
  .fil {
    fill: none;
    stroke: var(--line-strong);
    stroke-width: 1.75;
  }
  .fil.actif {
    stroke: var(--brand);
    stroke-width: 2;
  }
  .fil.alerte {
    stroke: var(--vermillion);
    stroke-width: 2.25;
  }
  .bloc {
    fill: var(--surface);
    stroke: var(--line);
    stroke-width: 1.25;
  }
  .bloc.accent {
    stroke: var(--brand-line);
  }
  .bloc-alerte {
    fill: var(--ko-soft);
    stroke: var(--coral-line);
  }
  .moteur {
    fill: var(--brand);
    stroke: var(--brand-strong);
    stroke-width: 1.5;
  }
  .sep {
    stroke: rgb(255 255 255 / 0.28);
    stroke-width: 1;
  }
  .noeud-alerte {
    fill: var(--vermillion);
    stroke: var(--surface);
    stroke-width: 2;
  }
  .titre {
    fill: var(--ink);
    font-family: var(--font-sans);
    font-size: 14px;
    font-weight: 700;
  }
  .titre-alerte {
    fill: var(--ko);
  }
  .meta {
    fill: var(--ink-muted);
    font-family: var(--font-sans);
    font-size: 12px;
  }
  .moteur-titre {
    fill: var(--brand-ink);
    font-family: var(--font-display);
    font-size: 18px;
    font-weight: 700;
  }
  .moteur-sous {
    fill: rgb(255 255 255 / 0.85);
    font-family: var(--font-mono);
    font-size: 12px;
    font-weight: 600;
  }
  .moteur-note {
    fill: rgb(255 255 255 / 0.92);
    font-family: var(--font-sans);
    font-size: 12.5px;
  }
  figcaption {
    font-size: var(--fs-small);
    color: var(--ink-muted);
  }
</style>
