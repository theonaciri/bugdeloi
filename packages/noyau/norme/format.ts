/**
 * Format des normes, version 1 : docs/ARCHITECTURE-IR.md, étape 1. Une hypothèse sur ce qu'un texte pose, jamais une source du droit.
 *
 * Tout est fermé. Il n'y a ni booléen libre, ni texte interprété, ni champ facultatif oublié : une absence s'écrit `null` et se lit. Un fait est un
 * événement, une quantité, un état énuméré ou une appréciation. Ce qu'une règle décide se cite par `decide` ou `resultat`, jamais comme un fait.
 */

export const VERSION = 1

/** Mots exacts d'un segment de LEGI. `texte` est redondant : il est comparé à la source. */
export interface Passage {
  legiarti: string
  segment: string
  debut: number
  fin: number
  texte: string
}

/** Chose ou personne nommée par le texte. Deux concepts sont distincts tant que rien ne les identifie. */
export const NATURES = ['personne', 'document', 'chose', 'grandeur', 'acte'] as const
export interface Concept {
  id: string
  /** `personne` : être humain, organisme ou institution. Seule une personne ou un document (« les statuts déterminent ») peut agir. */
  nature: (typeof NATURES)[number]
  nom: string
  passages: Passage[]
}

interface FaitDeBase {
  id: string
  concept: string
  passages: Passage[]
}
export type UniteQuantite = 'euro' | 'part' | 'nombre'
export type Fait =
  | (FaitDeBase & { genre: 'evenement' })
  | (FaitDeBase & { genre: 'quantite'; unite: UniteQuantite })
  | (FaitDeBase & { genre: 'etat'; valeurs: { id: string; passages: Passage[] }[] })
  /** Notion que seul quelqu'un apprécie : `standard` la nomme, `auteur` dit qui en juge. Elle n'est pas un verdict de droit. */
  | (FaitDeBase & { genre: 'appreciation'; standard: string; auteur: string })

export type Unite = UniteQuantite | 'euro_par_part' | 'taux'
/** `valeur` : décimal exact, relu dans le passage. */
export interface Constante {
  op: 'constante'
  valeur: string
  unite: Unite
  passages: Passage[]
}
export type Expression =
  | Constante
  | { op: 'quantite'; fait: string }
  | { op: 'resultat'; noeud: string }
  | { op: 'plus' | 'moins' | 'fois' | 'divise' | 'min' | 'max'; a: Expression; b: Expression }
  /** Chaque tranche taxe la part de `base` comprise entre le seuil précédent et `jusqua`. La dernière n'a pas de limite. Un taux `null` : le texte ne taxe pas
   * cette tranche. */
  | { op: 'bareme'; base: Expression; tranches: { jusqua: Constante | null; taux: Constante | null }[] }
  /** Au multiple de `pas` le plus proche ; `demi` dit où va le milieu. */
  | { op: 'arrondi'; de: Expression; pas: Constante; demi: 'haut' | 'bas' }
  | { op: 'selon'; cas: { si: Formule; alors: Expression }[]; sinon: Expression | null }

export const COMPARATEURS = ['<', '<=', '=', '>=', '>'] as const
export type Formule =
  | { op: 'survenu'; fait: string }
  | { op: 'est'; fait: string; valeur: string }
  | { op: 'apprecie'; fait: string }
  | { op: 'compare'; a: Expression; cmp: (typeof COMPARATEURS)[number]; b: Expression }
  /** `a` strictement avant `b`, tous deux survenus. Deux actes du même jour laissent l'ordre indéterminé. */
  | { op: 'avant'; a: string; b: string }
  | { op: 'decide'; noeud: string; resultat: 'applicable' | 'conforme' }
  | { op: 'non'; de: Formule }
  | { op: 'et' | 'ou'; liste: Formule[] }

export type Partie = 'legislative' | 'reglementaire'
/** Article d'un code, écrit sans point ni espace : « L243-4 », « 197 ». */
export type Visee =
  | { genre: 'article'; code: string; article: string; passages: Passage[] }
  /** « L. 243-4 à L. 243-6 » : les deux bornes, et tout article dont le numéro est entre elles. */
  | { genre: 'plage'; code: string; premier: string; dernier: string; passages: Passage[] }
  /** « La section 4 du chapitre 3 du titre IV du livre II », du plus large au plus étroit. La même division existe souvent dans la partie
   * législative et dans la partie réglementaire : `partie: null` dit que le texte ne choisit pas, et l'appartenance reste indéterminée. */
  | { genre: 'division'; code: string; partie: Partie | null; chemin: string[]; passages: Passage[] }

/**
 * Où la norme vaut. Chaque élément restreint ; il en faut au moins un. Un champ universel se justifie par un passage.
 */
export type Champ =
  /**
   * Dispositions pour l'application desquelles la norme vaut. La question posée dit laquelle est en jeu. `exhaustive` : toutes celles que le texte vise
   * sont ici. Sinon, une disposition absente de la liste laisse la question ouverte : une liste partielle n'exclut rien.
   */
  | { genre: 'dispositions'; exhaustive: boolean; liste: Visee[] }
  | { genre: 'condition'; si: Formule; passages: Passage[] }
  | { genre: 'universel'; motif: string; passages: Passage[] }

export interface Duree {
  valeur: string
  unite: 'jour' | 'mois' | 'an'
  passages: Passage[]
}
/** Jours, mois et années civils. Jours ouvrés, ouvrables ou francs : non représentables, donc absents de ce type. */
export type Delai =
  | { genre: 'dans'; duree: Duree; depuis: string }
  | { genre: 'avant'; evenement: string; passages: Passage[] }
  /** Dû aussitôt que l'événement a eu lieu : « dès l'établissement du procès-verbal », ou le contenu d'un document qui existe. */
  | { genre: 'aussitot'; evenement: string; passages: Passage[] }
  /** L'acte dure. Son accomplissement est son début ; `cesse` est l'événement qui y met fin, et ne doit pas survenir avant le terme. */
  | { genre: 'pendant'; duree: Duree; depuis: string; cesse: string }

/** Un acte et ses objets. Chaque objet a son événement : « un seul manque » n'est pas « tous manquent ». */
export interface Acte {
  /** Qui est tenu, libre ou empêché. `null` : le texte ne le dit pas, et personne ne le devine. */
  sujet: string | null
  /** À qui l'acte s'adresse ou profite, si le texte le nomme. */
  destinataire: string | null
  action: Passage[]
  mode: 'tous' | 'un'
  objets: { concept: string; accompli: string }[]
}

interface NoeudDeBase {
  id: string
  /** Mots qui posent l'effet. */
  effet: Passage[]
  champ: Champ[]
  exceptions: { si: Formule; passages: Passage[] }[]
}
export type Noeud =
  | (NoeudDeBase & {
      genre: 'obligation'
      acte: Acte
      /** `null` : le devoir existe sans événement déclencheur. */
      declencheur: { si: Formule; passages: Passage[] } | null
      /** `null` : le texte ne fixe aucun terme. */
      delai: Delai | null
    })
  | (NoeudDeBase & { genre: 'interdiction'; acte: Acte })
  | (NoeudDeBase & {
      genre: 'permission'
      acte: Acte
      condition: { si: Formule; passages: Passage[] } | null
    })
  /** `acte` n'est régulier qu'après `prealable`. Ni l'un ni l'autre n'est dû pour lui-même. */
  | (NoeudDeBase & {
      genre: 'prealable'
      acte: Acte
      prealable: string
      /** La nullité ne s'écrit que si un passage l'établit. */
      consequence: { genre: 'conformite' } | { genre: 'validite'; passages: Passage[] }
    })
  | (NoeudDeBase & { genre: 'assimilation'; source: string; cible: string })
  | (NoeudDeBase & { genre: 'definition'; concept: string; si: Formule })
  | (NoeudDeBase & {
      genre: 'valeur'
      concept: string
      unite: Unite
      expression: Expression
      borne: 'exacte' | 'minimum' | 'maximum'
    })

/** Troisième question d'ARCHITECTURE-IR : que sait représenter cette hypothèse du passage ? */
export const COUVERTURES = [
  'couvert',
  'partiel',
  'non_formalisable',
  'ambigu',
  'sans_norme',
  /** Pas encore lu. Se compte comme non couvert. */
  'non_traite',
] as const
export interface Couverture {
  legiarti: string
  segment: string
  statut: (typeof COUVERTURES)[number]
  motif: string
}

/**
 * Limite du document, pas de la loi. Hors de là, il ne répond rien : une personne mariée n'est pas « hors du champ » de l'impôt parce que l'hypothèse ne
 * traite que les personnes seules.
 */
export interface Hypothese {
  si: Formule
  motif: string
  passages: Passage[]
}

export interface Document {
  version: typeof VERSION
  /** Versions de LEGI, avec leur période. Hors de la période commune, le document ne répond rien. */
  sources: { legiarti: string; sha256: string; date_debut: string; date_fin: string | null }[]
  domaine: Hypothese[]
  concepts: Concept[]
  faits: Fait[]
  noeuds: Noeud[]
  couverture: Couverture[]
}
