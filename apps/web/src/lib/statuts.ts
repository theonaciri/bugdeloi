import type { CategorieEnquete, StatutEnquete } from '@bugdeloi/sociofiscal/enquetes'

/** Les trois badges publics, du plus simple au plus exigeant. Définitions : AGENTS.md §4. */
export const STATUTS: { id: StatutEnquete; libelle: string; garantit: string; neGarantitPas: string }[] = [
  {
    id: 'compile',
    libelle: 'Compilé',
    garantit: 'Le programme Catala compile avec la version du compilateur fixée par le projet.',
    neGarantitPas: 'Que la traduction lit bien le texte, ni qu’une administration trouve le même montant.',
  },
  {
    id: 'confronte',
    libelle: 'Confronté',
    garantit:
      'Des cas rejouables sont comparés à une référence indépendante, qui n’est pas un modèle de langage. Les écarts sont publiés.',
    neGarantitPas:
      'Que la référence a raison, ni que les cas absents de la comparaison donnent le même résultat.',
  },
  {
    id: 'eprouve',
    libelle: 'Éprouvé',
    garantit:
      'Une campagne de comparaison et des contre-épreuves, dont des erreurs introduites exprès, sont rejouables. L’examen contradictoire est public.',
    neGarantitPas: 'Une vérité au-delà des propriétés testées et du périmètre publié.',
  },
]

/** Libellé des dossiers sans badge : une comparaison de textes, sans programme Catala. */
export const CONSTAT_TEXTUEL = 'Constat textuel · LEGI'

export const CATEGORIES_ENQUETE: { id: CategorieEnquete; libelle: string }[] = [
  { id: 'falaise', libelle: 'Falaises' },
  { id: 'taux_marginal', libelle: 'Taux marginal' },
  { id: 'ecart_simulateurs', libelle: 'Écarts simulateurs' },
  { id: 'texte', libelle: 'Textes détournés' },
]
