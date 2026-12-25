/**
 * Représentation intermédiaire du noyau : ce qu'un texte pose, exprimé avec les seules primitives autorisées. Chaque
 * primitive a une sémantique (`semantique.ts`) et des obligations de preuve (`preuves.ts`). Rien ici n'est du Catala :
 * le code est engendré (`catala.ts`). Référence : docs/NOYAU.md.
 */

/** Passage exact du texte normalisé : `texte.slice(debut, fin)`. */
export interface Passage {
  debut: number
  fin: number
}

export type Unite =
  'centime' | 'millionième' | 'jour' | 'mois' | 'an' | 'heure' | 'point' | 'unité' | 'classe'

/** Constante lue par le serveur. `valeur` est toujours un entier, dans l'unité indiquée : aucun arrondi. */
export interface Mesure {
  valeur: number
  unite: Unite
  passage: Passage
}

/** Renvoi à un article, tel qu'il est écrit. `code` est vide quand le texte vise son propre code. */
export interface Renvoi {
  num: string
  code: string | null
  passage: Passage
  /** Numéro lu dans une liste (« des articles L. 1 et L. 2 ») : l'article entier est visé. */
  liste?: true
}

/**
 * Grandeur ou fait que le texte désigne sans que le noyau l'interprète. Le certificat vaut pour « ce que le texte appelle
 * ainsi » et ne dit rien du sens de ces mots.
 */
export interface Designation {
  texte: string
  passage: Passage
  renvois: Renvoi[]
}

interface Base {
  /** Phrase entière qui justifie la primitive. */
  passage: Passage
}

/** « X est fixé à N ». */
export interface ValeurFixee extends Base {
  genre: 'valeur_fixée'
  objet: Designation
  mesure: Mesure
}

/** « X ne peut excéder N », « X ne peut être inférieur à N ». La borne elle-même est toujours permise. */
export interface Limite extends Base {
  genre: 'limite'
  objet: Designation
  sens: 'maximum' | 'minimum'
  mesure: Mesure
}

/**
 * « Le fait de F est puni de P ». `faits` garde tous les mots de la description, conditions comprises : le noyau ne les
 * interprète pas et ne dit jamais s'ils sont réunis. Seules les peines sont lues.
 */
export interface Peine extends Base {
  genre: 'peine'
  faits: Designation
  emprisonnement: Mesure | null
  amende: Mesure | null
  /** Classe de la contravention, quand le texte renvoie à son amende sans la chiffrer. */
  classe: Mesure | null
}

/** « Dans les N jours qui suivent E, A est fait », réductible par une circonstance. Un délai par destinataire. */
export interface Delai extends Base {
  genre: 'délai'
  depart: Designation
  acte: Designation
  mesure: Mesure
  /** « à compter de » laisse discuter si le jour de départ compte ; « qui suivent » l'exclut. */
  depart_discute: boolean
  exception: { circonstance: Designation; mesure: Mesure; passage: Passage } | null
  /** Cas que le texte retire du champ, décrit par un autre article. */
  exclusion: Designation | null
}

/** « En cas de C, Q peut, après P, faire A » : l'acte n'est autorisé que si chaque préalable le précède. */
export interface Autorisation extends Base {
  genre: 'autorisation'
  acte: Designation
  circonstance: Designation | null
  prealables: Designation[]
}

/** Élection d'une seule personne : majorité absolue aux deux premiers tours, relative ensuite, puis l'âge. */
export interface Election extends Base {
  genre: 'élection'
  fonction: Designation
  /** Dernier tour à la majorité absolue. */
  tours_absolus: number
}

/** Phrase qui ne règle ni valeur, ni délai, ni droit : forme, publicité, désignation d'un organe. */
export interface SansCalcul extends Base {
  genre: 'sans_calcul'
  motif: string
}

export type Primitive = ValeurFixee | Limite | Peine | Delai | Autorisation | Election | SansCalcul

/** D'où vient le lien entre le texte et la primitive. Seule une forme de la grammaire peut mener à un certificat. */
export type Origine = { type: 'grammaire'; formes: string[] } | { type: 'proposition'; auteur: string }

export interface Representation {
  origine: Origine
  primitives: Primitive[]
}

export type Reconnaissance =
  { ok: true; representation: Representation } | { ok: false; motif: Abstention; detail: string }

/** Pourquoi le noyau s'abstient. Ce n'est jamais un jugement sur la loi. */
export type Abstention =
  | 'phrase_non_reconnue'
  | 'designation_conditionnelle'
  | 'mot_hors_lexique'
  | 'contraintes_multiples'
  | 'unite_incompatible'
  | 'note_a_lire'
  | 'aucune_regle'
  | 'unite_non_prise_en_charge'
  | 'renvoi_non_lu'
  | 'renvoi_non_resolu'
  | 'grandeur_absente_du_renvoi'
