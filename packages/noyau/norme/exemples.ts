/**
 * Les cinq cas structurants d'ARCHITECTURE-IR et un volet fiscal, écrits à la main par un modèle (famille anthropic). Ils éprouvent le format. Ce ne
 * sont ni des règles admises, ni une mesure : ces articles sont connus.
 *
 * L'état contraire à celui du texte (« ancien titulaire », « titulaire présent ») cite les mots qui l'excluent : le texte ne le nomme pas.
 */

import contexte from './contexte.json'
import type {
  Champ,
  Constante,
  Couverture,
  Document,
  Expression,
  Formule,
  Noeud,
  Passage,
  Unite,
} from './format.ts'
import { type Segment, type Source, segmenter } from './lire.ts'
import { lireContexte } from './question.ts'
import textes from './textes.json'

const sources = new Map<string, Source & { segments: Segment[] }>(
  textes.map(({ num, ...t }) => {
    const segments = segmenter(t)
    if (!segments) throw new Error(`${num} : texte différent de son empreinte`)
    return [num, { ...t, segments }]
  }),
)
const source = (num: string) => {
  const s = sources.get(num)
  if (!s) throw new Error(`${num} : texte absent`)
  return s
}
/** Source telle que le lecteur la reçoit : le HTML et les dates de LEGI, sans rien de déjà découpé. */
const fournir = (num: string): Source => {
  const { segments: _, ...s } = source(num)
  return s
}
/** Passage cité par ses mots. Répété dans son segment, il lui faut un rang. */
const citer =
  (num: string) =>
  (segment: string, texte: string, rang?: number): Passage[] => {
    const { legiarti, segments } = source(num)
    const t = segments.find((x) => x.id === segment)?.texte ?? ''
    const places: number[] = []
    for (let i = t.indexOf(texte); i >= 0; i = t.indexOf(texte, i + 1)) places.push(i)
    const debut = places[(rang ?? 1) - 1]
    if (debut === undefined || (places.length > 1 && !rang))
      throw new Error(`${num} ${segment} « ${texte} » : ${places.length} fois`)
    return [{ legiarti, segment, debut, fin: debut + texte.length, texte }]
  }
const couvrir = (nums: string[], dits: Record<string, [Couverture['statut'], string]>): Couverture[] =>
  nums.flatMap((num) =>
    source(num).segments.map((g) => {
      const [statut, motif] = dits[`${num}/${g.id}`] ?? ['non_traite', 'hors de cet exemple']
      return { legiarti: source(num).legiarti, segment: g.id, statut, motif }
    }),
  )
const entete = (...nums: string[]): Pick<Document, 'version' | 'sources'> => ({
  version: 1,
  sources: nums.map((n) => {
    const { legiarti, sha256, date_debut, date_fin } = source(n)
    return { legiarti, sha256, date_debut, date_fin }
  }),
})
export interface Exemple {
  nom: string
  document: Document
  sources: Source[]
}

const a = citer('R131-44')
const chequier: Exemple = {
  nom: 'R131-44',
  sources: [fournir('R131-44')],
  document: {
    ...entete('R131-44'),
    domaine: [],
    concepts: [
      { id: 'banquier', nature: 'personne', nom: 'banquier', passages: a('A1', 'Tout banquier') },
      {
        id: 'formules',
        nature: 'chose',
        nom: 'formules de chèques',
        passages: a('A1', 'formules de chèques'),
      },
      {
        id: 'interrogation',
        nature: 'acte',
        nom: 'interrogation de la Banque de France',
        passages: a('A1', 'interroger la Banque de France'),
      },
      {
        id: 'reponses',
        nature: 'document',
        nom: 'réponses de la Banque de France',
        passages: a('A2', 'Les réponses'),
      },
      {
        id: 'titulaire',
        nature: 'personne',
        nom: 'titulaire du compte',
        passages: a('A1', 'titulaire de compte'),
      },
    ],
    faits: [
      {
        id: 'delivrance',
        genre: 'evenement',
        concept: 'formules',
        passages: a('A1', 'délivrance de formules de chèques'),
      },
      {
        id: 'interrogation_faite',
        genre: 'evenement',
        concept: 'interrogation',
        passages: a('A1', 'interroger la Banque de France'),
      },
      {
        id: 'titulaire_du_compte',
        genre: 'etat',
        concept: 'titulaire',
        passages: a('A1', 'nouveau titulaire de compte'),
        valeurs: [
          { id: 'nouveau', passages: a('A1', 'nouveau') },
          { id: 'ancien', passages: a('A1', 'nouveau') },
        ],
      },
      { id: 'reponse_recue', genre: 'evenement', concept: 'reponses', passages: a('A2', 'Les réponses') },
      { id: 'conservation', genre: 'evenement', concept: 'reponses', passages: a('A2', 'conservées') },
      { id: 'destruction', genre: 'evenement', concept: 'reponses', passages: a('A2', 'conservées') },
    ],
    noeuds: [
      {
        id: 'interroger_avant',
        genre: 'prealable',
        effet: a('A1', 'doit interroger la Banque de France avant de procéder à la première délivrance'),
        champ: [
          {
            genre: 'condition',
            si: { op: 'est', fait: 'titulaire_du_compte', valeur: 'nouveau' },
            passages: a('A1', 'à un nouveau titulaire de compte'),
          },
        ],
        exceptions: [],
        acte: {
          sujet: 'banquier',
          destinataire: null,
          action: a('A1', 'procéder à la première délivrance'),
          mode: 'tous',
          objets: [{ concept: 'formules', accompli: 'delivrance' }],
        },
        prealable: 'interrogation_faite',
        consequence: { genre: 'conformite' },
      },
      {
        id: 'conserver',
        genre: 'obligation',
        effet: a('A2', 'Les réponses doivent être conservées pendant deux ans'),
        champ: [{ genre: 'universel', motif: 'toute réponse reçue', passages: a('A2', 'Les réponses') }],
        exceptions: [],
        acte: {
          sujet: null,
          destinataire: null,
          action: a('A2', 'doivent être conservées'),
          mode: 'tous',
          objets: [{ concept: 'reponses', accompli: 'conservation' }],
        },
        declencheur: { si: { op: 'survenu', fait: 'reponse_recue' }, passages: a('A2', 'Les réponses') },
        delai: {
          genre: 'pendant',
          duree: { valeur: '2', unite: 'an', passages: a('A2', 'deux ans') },
          depuis: 'reponse_recue',
          cesse: 'destruction',
        },
      },
    ],
    couverture: couvrir(['R131-44'], {
      'R131-44/A1': ['couvert', 'préalable à la première délivrance'],
      'R131-44/A2': ['partiel', 'le texte ne dit ni qui conserve, ni de quel jour courent les deux ans'],
    }),
  },
}

const b = citer('D634-2-4')
const rachat: Exemple = {
  nom: 'D634-2-4',
  sources: [fournir('D634-2-4')],
  document: {
    ...entete('D634-2-4'),
    domaine: [],
    concepts: [
      {
        id: 'versement',
        nature: 'acte',
        nom: 'versement complémentaire',
        passages: b('A1', 'versement complémentaire'),
      },
      { id: 'assure', nature: 'personne', nom: 'assuré', passages: b('A3', "l'assuré") },
      {
        id: 'decompte',
        nature: 'document',
        nom: 'décompte de rachat',
        passages: b('A1', 'décompte de rachat'),
      },
      {
        id: 'cotisations',
        nature: 'grandeur',
        nom: 'cotisations dues au titre du rachat',
        passages: b('A3', 'cotisations dues au titre du rachat'),
      },
      {
        id: 'versements',
        nature: 'grandeur',
        nom: 'versements effectués',
        passages: b('A3', 'les versements effectués'),
      },
    ],
    faits: [
      {
        id: 'notification',
        genre: 'evenement',
        concept: 'decompte',
        passages: b('A1', 'la notification du décompte de rachat'),
      },
      { id: 'versement_effectue', genre: 'evenement', concept: 'versement', passages: b('A1', 'effectué') },
      {
        id: 'cotisations_du_rachat',
        genre: 'etat',
        concept: 'cotisations',
        passages: b('A3', 'la totalité des cotisations dues au titre du rachat'),
        valeurs: [
          { id: 'versees_en_totalite', passages: b('A3', 'la totalité') },
          { id: 'non_versees_en_totalite', passages: b('A3', "n'a pas été versée") },
        ],
      },
      { id: 'remboursement', genre: 'evenement', concept: 'versements', passages: b('A3', 'remboursés') },
    ],
    noeuds: [
      {
        id: 'verser',
        genre: 'obligation',
        effet: b('A1', 'doit être effectué dans un délai de trois mois'),
        champ: [
          {
            genre: 'universel',
            motif: 'tout versement complémentaire de cet article',
            passages: b('A1', "Le versement complémentaire mentionné à l'article L. 634-2-1"),
          },
        ],
        exceptions: [],
        acte: {
          sujet: null,
          destinataire: null,
          action: b('A1', 'doit être effectué'),
          mode: 'tous',
          objets: [{ concept: 'versement', accompli: 'versement_effectue' }],
        },
        declencheur: {
          si: { op: 'survenu', fait: 'notification' },
          passages: b('A1', 'à compter de la notification'),
        },
        delai: {
          genre: 'dans',
          duree: { valeur: '3', unite: 'mois', passages: b('A1', 'trois mois') },
          depuis: 'notification',
        },
      },
      {
        id: 'rembourser',
        genre: 'obligation',
        effet: b('A3', "les versements effectués sont remboursés à l'assuré"),
        champ: [
          {
            genre: 'condition',
            si: { op: 'est', fait: 'cotisations_du_rachat', valeur: 'non_versees_en_totalite' },
            passages: b(
              'A3',
              "Lorsque la totalité des cotisations dues au titre du rachat n'a pas été versée",
            ),
          },
        ],
        exceptions: [],
        acte: {
          sujet: null,
          destinataire: 'assure',
          action: b('A3', 'sont remboursés'),
          mode: 'tous',
          objets: [{ concept: 'versements', accompli: 'remboursement' }],
        },
        declencheur: null,
        delai: null,
      },
    ],
    couverture: couvrir(['D634-2-4'], {
      'D634-2-4/A1': ['couvert', 'obligation, déclencheur et terme'],
      'D634-2-4/A2': [
        'non_formalisable',
        "premier jour du mois civil suivant : ce terme n'est pas dans le format",
      ],
      'D634-2-4/A3': ['partiel', "l'annulation du rachat n'est pas représentée, le remboursement l'est"],
    }),
  },
}

const c = citer('R246-1')
const champRetraite: Champ = {
  genre: 'dispositions',
  exhaustive: true,
  liste: [
    { genre: 'article', code: 'CSS', article: 'R243-59', passages: c('A1', 'R. 243-59') },
    { genre: 'article', code: 'CSS', article: 'R244-3', passages: c('A1', 'R. 244-3') },
    {
      genre: 'plage',
      code: 'CSS',
      premier: 'L243-4',
      dernier: 'L243-6',
      passages: c('A2', 'L. 243-4 à L. 243-6'),
    },
    {
      genre: 'division',
      code: 'CSS',
      partie: null,
      chemin: ['livre II', 'titre IV', 'chapitre 3', 'section 4'],
      passages: c('A2', 'la section 4 du chapitre 3 du titre IV du livre II'),
    },
    {
      genre: 'division',
      code: 'CSS',
      partie: null,
      chemin: ['livre II', 'titre IV', 'chapitre 4'],
      passages: c('A2', 'chapitre 4 du titre IV du livre II'),
    },
  ],
}
const assimiler = (id: string, effet: string, de: string, a: string): Noeud => ({
  id,
  genre: 'assimilation',
  effet: c('A2', effet),
  champ: [structuredClone(champRetraite)],
  exceptions: [],
  source: de,
  cible: a,
})
const retraite: Exemple = {
  nom: 'R246-1',
  sources: [fournir('R246-1')],
  document: {
    ...entete('R246-1'),
    domaine: [],
    concepts: [
      {
        id: 'debiteur',
        nature: 'personne',
        nom: 'débiteur des avantages de retraite',
        passages: c('A2', 'le débiteur des avantages de retraite'),
      },
      { id: 'employeur', nature: 'personne', nom: 'employeur', passages: c('A2', 'un employeur') },
      {
        id: 'avantage',
        nature: 'chose',
        nom: 'avantage de retraite',
        passages: c('A2', "l'avantage de retraite"),
      },
      { id: 'salaire', nature: 'chose', nom: 'salaire', passages: c('A2', 'un salaire') },
      {
        id: 'beneficiaire',
        nature: 'personne',
        nom: 'bénéficiaire de ces avantages',
        passages: c('A2', 'le bénéficiaire de ces avantages'),
      },
      { id: 'salarie', nature: 'personne', nom: 'salarié', passages: c('A2', 'un salarié') },
    ],
    faits: [],
    noeuds: [
      assimiler(
        'debiteur_employeur',
        'le débiteur des avantages de retraite est assimilé à un employeur',
        'debiteur',
        'employeur',
      ),
      assimiler('avantage_salaire', "l'avantage de retraite à un salaire", 'avantage', 'salaire'),
      assimiler(
        'beneficiaire_salarie',
        'le bénéficiaire de ces avantages à un salarié',
        'beneficiaire',
        'salarie',
      ),
    ],
    couverture: couvrir(['R246-1'], {
      'R246-1/A1': [
        'non_formalisable',
        "étendre l'application d'un article à une matière n'est pas dans le format",
      ],
      'R246-1/A2': [
        'partiel',
        'la section 4 et le chapitre 4 existent dans les deux parties du code, le texte ne dit pas laquelle',
      ],
    }),
  },
}

const e = citer('L512-5')
const statuts: Exemple = {
  nom: 'L512-5',
  sources: [fournir('L512-5')],
  document: {
    ...entete('L512-5'),
    domaine: [],
    concepts: [
      {
        id: 'statuts',
        nature: 'document',
        nom: 'statuts de la banque populaire',
        passages: e('A1.1', 'Les statuts de chaque banque populaire'),
      },
      { id: 'siege', nature: 'chose', nom: 'siège', passages: e('A1.1', 'le siège') },
      {
        id: 'circonscription',
        nature: 'chose',
        nom: 'circonscription territoriale',
        passages: e('A1.1', 'la circonscription territoriale'),
      },
      {
        id: 'duree',
        nature: 'grandeur',
        nom: 'durée de la société',
        passages: e('A1.1', 'la durée de la société'),
      },
      {
        id: 'agrement',
        nature: 'acte',
        nom: "agrément de l'organe central",
        passages: e('A4.2', "agrément de l'organe central"),
      },
    ],
    faits: [
      {
        id: 'statuts_adoptes',
        genre: 'evenement',
        concept: 'statuts',
        passages: e('A1.1', 'Les statuts de chaque banque populaire'),
      },
      { id: 'siege_determine', genre: 'evenement', concept: 'siege', passages: e('A1.1', 'le siège') },
      {
        id: 'circonscription_determinee',
        genre: 'evenement',
        concept: 'circonscription',
        passages: e('A1.1', 'la circonscription territoriale'),
      },
      {
        id: 'duree_determinee',
        genre: 'evenement',
        concept: 'duree',
        passages: e('A1.1', 'la durée de la société'),
      },
      { id: 'statuts_modifies', genre: 'evenement', concept: 'statuts', passages: e('A4.2', 'modifiés') },
      {
        id: 'agrement_donne',
        genre: 'evenement',
        concept: 'agrement',
        passages: e('A4.2', "agrément de l'organe central"),
      },
    ],
    noeuds: [
      {
        id: 'contenu',
        genre: 'obligation',
        effet: e('A1.1', 'déterminent le siège, la circonscription territoriale et la durée de la société'),
        champ: [
          {
            genre: 'universel',
            motif: 'toute banque populaire',
            passages: e('A1.1', 'chaque banque populaire'),
          },
        ],
        exceptions: [],
        acte: {
          sujet: 'statuts',
          destinataire: null,
          action: e('A1.1', 'déterminent'),
          mode: 'tous',
          objets: [
            { concept: 'siege', accompli: 'siege_determine' },
            { concept: 'circonscription', accompli: 'circonscription_determinee' },
            { concept: 'duree', accompli: 'duree_determinee' },
          ],
        },
        declencheur: {
          si: { op: 'survenu', fait: 'statuts_adoptes' },
          passages: e('A1.1', 'Les statuts de chaque banque populaire'),
        },
        delai: { genre: 'aussitot', evenement: 'statuts_adoptes', passages: e('A1.1', 'déterminent') },
      },
      {
        id: 'agrement_prealable',
        genre: 'prealable',
        effet: e('A4.2', "sont modifiés après agrément de l'organe central"),
        champ: [{ genre: 'universel', motif: 'toute modification', passages: e('A4.2', 'Ils') }],
        exceptions: [],
        acte: {
          sujet: 'statuts',
          destinataire: null,
          action: e('A4.2', 'sont modifiés'),
          mode: 'tous',
          objets: [{ concept: 'statuts', accompli: 'statuts_modifies' }],
        },
        prealable: 'agrement_donne',
        consequence: { genre: 'conformite' },
      },
    ],
    couverture: couvrir(['L512-5'], {
      'L512-5/A1.1': ['couvert', 'trois éléments exigés ensemble'],
      'L512-5/A4.2': ['couvert', "l'agrément est un préalable, pas un devoir de modifier"],
    }),
  },
}

const f = citer('R182-2')
const sieger = (
  id: string,
  effet: string,
  action: string,
  accompli: string,
  etat: string,
  si: string,
): Noeud => ({
  id,
  genre: 'permission',
  effet: f('A2', effet),
  champ: [{ genre: 'universel', motif: 'tout suppléant du conseil', passages: f('A2', 'Les suppléants') }],
  exceptions: [],
  acte: {
    sujet: 'suppleant',
    destinataire: null,
    action: f('A2', action),
    mode: 'tous',
    objets: [{ concept: 'conseil', accompli }],
  },
  condition: { si: { op: 'est', fait: 'titulaire', valeur: etat }, passages: f('A2', si) },
})
const suppleants: Exemple = {
  nom: 'R182-2',
  sources: [fournir('R182-2')],
  document: {
    ...entete('R182-2'),
    domaine: [],
    concepts: [
      { id: 'suppleant', nature: 'personne', nom: 'suppléant', passages: f('A2', 'Les suppléants') },
      { id: 'conseil', nature: 'personne', nom: 'conseil', passages: f('A2', 'conseil') },
      { id: 'titulaire_du_siege', nature: 'personne', nom: 'titulaire', passages: f('A2', 'titulaires') },
    ],
    faits: [
      {
        id: 'titulaire',
        genre: 'etat',
        concept: 'titulaire_du_siege',
        passages: f('A2', 'titulaires'),
        valeurs: [
          { id: 'present', passages: f('A2', "l'absence") },
          { id: 'absent', passages: f('A2', "l'absence") },
          { id: 'siege_vacant', passages: f('A2', 'le siège deviendrait vacant') },
        ],
      },
      { id: 'suppleant_siege', genre: 'evenement', concept: 'conseil', passages: f('A2', 'siéger') },
      { id: 'suppleant_remplace', genre: 'evenement', concept: 'conseil', passages: f('A2', 'remplacer') },
    ],
    noeuds: [
      sieger(
        'sieger',
        "sont appelés à siéger au conseil en l'absence des titulaires",
        'siéger au conseil',
        'suppleant_siege',
        'absent',
        "en l'absence des titulaires",
      ),
      sieger(
        'remplacer',
        'remplacer ceux dont le siège deviendrait vacant',
        'remplacer',
        'suppleant_remplace',
        'siege_vacant',
        'dont le siège deviendrait vacant',
      ),
    ],
    couverture: couvrir(['R182-2'], {
      'R182-2/A2': ['couvert', 'deux actes, deux conditions'],
    }),
  },
}

const p193 = citer('193')
const p194 = citer('194')
const p197 = citer('197')
const p1657 = citer('1657')
const k = (valeur: string, unite: Unite, passages: Passage[]): Constante => ({
  op: 'constante',
  valeur,
  unite,
  passages,
})
const r = (noeud: string): Expression => ({ op: 'resultat', noeud })
const est = (fait: string, valeur: string): Formule => ({ op: 'est', fait, valeur })
const enfants = (n: string, passages: Passage[]): Formule => ({
  op: 'compare',
  a: { op: 'quantite', fait: 'enfants_a_charge' },
  cmp: '=',
  b: k(n, 'nombre', passages),
})
const universel = (passages: Passage[]): Noeud['champ'] => [
  { genre: 'universel', motif: 'tout contribuable de cet exemple', passages },
]
const euro = k('1', 'euro', p1657('A1', 'euro', 1))
const bareme = (parts: Expression): Expression => {
  const tranche = (seuil: string | null, lu: string, taux: string | null, seg: string, t: string) => ({
    jusqua: seuil === null ? null : k(seuil, 'euro_par_part', p197(seg, lu)),
    taux: taux === null ? null : k(taux, 'taux', p197(seg, t)),
  })
  return {
    op: 'fois',
    a: {
      op: 'bareme',
      base: { op: 'divise', a: r('revenu_arrondi'), b: parts },
      tranches: [
        tranche('11600', '11 600 €', null, 'A2', ''),
        tranche('29579', '29 579 €', '0.11', 'A3', '11 %'),
        tranche('84577', '84 577 €', '0.3', 'A4', '30 %'),
        tranche('181917', '181 917 €', '0.41', 'A5', '41 %'),
        tranche(null, '', '0.45', 'A6', '45 %'),
      ],
    },
    b: structuredClone(parts),
  }
}
const arrondi = (de: Expression): Expression => ({
  op: 'arrondi',
  de,
  pas: structuredClone(euro),
  demi: 'haut',
})
const valeur = (
  id: string,
  unite: Unite,
  effet: Passage[],
  expression: Expression,
  borne: 'exacte' | 'maximum' = 'exacte',
): Noeud => ({
  id,
  genre: 'valeur',
  effet,
  champ: universel(effet),
  exceptions: [],
  concept: id === 'parts' ? 'nombre_de_parts' : 'impot',
  unite,
  expression,
  borne,
})
const difference: Expression = {
  op: 'moins',
  a: k('897', 'euro', p197('A13', '897 €')),
  b: { op: 'fois', a: k('0.4525', 'taux', p197('A13', '45,25 %', 1)), b: r('impot_plafonne') },
}
type Etats = [id: string, concept: string, passages: Passage[], valeurs: [string, Passage[]][]]
/** Situations que l'exemple ne traite pas. Chacune est une question posée, pas un commentaire. */
const SITUATIONS: Etats[] = [
  [
    'situation_de_famille',
    'contribuable',
    p194('A2', 'SITUATION DE FAMILLE'),
    [
      ['celibataire', p194('A8', 'Célibataire')],
      ['divorce', p194('A8', 'divorcé')],
      ['veuf', p194('A4', 'veuf')],
      ['marie', p194('A6', 'Marié')],
    ],
  ],
  [
    'residence_fiscale',
    'contribuable',
    p197('A1', "visés à l'article 4 B"),
    [
      ['article_4_b', p197('A1', "visés à l'article 4 B")],
      ['autre', p197('A1', "visés à l'article 4 B")],
    ],
  ],
  [
    'domicile',
    'contribuable',
    p197('A12', 'domiciliés dans les départements', 1),
    [
      ['antilles_reunion', p197('A12', 'de la Guadeloupe, de la Martinique et de la Réunion')],
      ['guyane_mayotte', p197('A12', 'de la Guyane et de Mayotte')],
      ['ailleurs', p197('A12', 'domiciliés dans les départements', 1)],
    ],
  ],
  [
    'mode_de_vie',
    'contribuable',
    p194('A38.1', 'vivent seuls'),
    [
      ['seul', p194('A38.1', 'vivent seuls')],
      ['non_seul', p194('A38.1', 'vivent seuls')],
    ],
  ],
  [
    'garde_partagee',
    'enfant',
    p194('A33', 'à la charge égale de chacun des parents'),
    [
      ['aucun_enfant', p194('A33', 'à la charge égale de chacun des parents')],
      ['au_moins_un', p194('A33', 'à la charge égale de chacun des parents')],
    ],
  ],
  [
    'demi_part_article_195',
    'contribuable',
    p197('A10.1', "bénéficient d'une demi-part"),
    [
      ['aucune', p197('A10.1', "bénéficient d'une demi-part")],
      ['au_moins_une', p197('A10.1', "bénéficient d'une demi-part")],
    ],
  ],
  [
    'reductions_d_impot',
    'contribuable',
    p193('A4', "des réductions d'impôt"),
    [
      ['aucune', p193('A4', "des réductions d'impôt")],
      ['au_moins_une', p193('A4', "des réductions d'impôt")],
    ],
  ],
  [
    'cotisation',
    'impot',
    p1657('A7.2', 'Les cotisations initiales'),
    [
      ['initiale', p1657('A7.2', 'initiales')],
      ['supplementaire', p1657('A7.2', 'initiales')],
    ],
  ],
]
const hypothese = (motif: string, passages: Passage[], si: Formule) => ({ si, motif, passages })
const sansEnfant: Formule = enfants('0', p194('A4', 'sans'))
/** Personne célibataire ou divorcée, hors des cas de `SITUATIONS`. */
const impot: Exemple = {
  nom: 'CGI 193, 194, 197, 1657',
  sources: ['193', '194', '197', '1657'].map(fournir),
  document: {
    ...entete('193', '194', '197', '1657'),
    domaine: [
      hypothese('célibataire ou divorcé', p194('A8', 'Célibataire ou divorcé'), {
        op: 'ou',
        liste: [est('situation_de_famille', 'celibataire'), est('situation_de_famille', 'divorce')],
      }),
      hypothese(
        'domicile fiscal en France',
        p197('A1', "visés à l'article 4 B"),
        est('residence_fiscale', 'article_4_b'),
      ),
      hypothese(
        'ni Antilles, ni Réunion, ni Guyane, ni Mayotte',
        p197('A12', 'domiciliés dans les départements', 1),
        est('domicile', 'ailleurs'),
      ),
      hypothese('pas de majoration du parent qui vit seul', p194('A38.1', 'vivent seuls'), {
        op: 'ou',
        liste: [sansEnfant, est('mode_de_vie', 'non_seul')],
      }),
      hypothese(
        'aucun enfant à charge partagée',
        p194('A33', 'à la charge égale de chacun des parents'),
        est('garde_partagee', 'aucun_enfant'),
      ),
      hypothese(
        "aucune demi-part de l'article 195",
        p197('A10.1', "bénéficient d'une demi-part"),
        est('demi_part_article_195', 'aucune'),
      ),
      hypothese(
        "aucune réduction d'impôt",
        p193('A4', "des réductions d'impôt"),
        est('reductions_d_impot', 'aucune'),
      ),
    ],
    concepts: [
      { id: 'contribuable', nature: 'personne', nom: 'contribuable', passages: p193('A1', 'contribuable') },
      {
        id: 'nombre_de_parts',
        nature: 'grandeur',
        nom: 'nombre de parts',
        passages: p194('A1', 'nombre de parts'),
      },
      {
        id: 'impot',
        nature: 'grandeur',
        nom: "impôt sur le revenu d'un célibataire",
        passages: p193('A1', "l'impôt sur le revenu"),
      },
      {
        id: 'revenu',
        nature: 'grandeur',
        nom: 'revenu imposable',
        passages: p193('A1', 'le revenu imposable'),
      },
      { id: 'enfant', nature: 'personne', nom: 'enfant à charge', passages: p194('A8', 'enfant à charge') },
      {
        id: 'recouvrement',
        nature: 'acte',
        nom: 'mise en recouvrement',
        passages: p1657('A7.2', 'mises en recouvrement'),
      },
    ],
    faits: [
      ...SITUATIONS.map(([id, concept, passages, valeurs]) => ({
        id,
        genre: 'etat' as const,
        concept,
        passages,
        valeurs: valeurs.map(([v, x]) => ({ id: v, passages: x })),
      })),
      {
        id: 'revenu_imposable',
        genre: 'quantite',
        unite: 'euro',
        concept: 'revenu',
        passages: p193('A1', 'le revenu imposable'),
      },
      {
        id: 'enfants_a_charge',
        genre: 'quantite',
        unite: 'nombre',
        concept: 'enfant',
        passages: p194('A8', 'enfant à charge'),
      },
      {
        id: 'mise_en_recouvrement',
        genre: 'evenement',
        concept: 'recouvrement',
        passages: p1657('A7.2', 'mises en recouvrement'),
      },
    ],
    noeuds: [
      valeur(
        'revenu_arrondi',
        'euro',
        p193('A5.1', "sont arrondis à l'euro le plus proche"),
        arrondi({ op: 'quantite', fait: 'revenu_imposable' }),
      ),
      valeur('parts', 'part', p194('A1', 'Le nombre de parts'), {
        op: 'selon',
        cas: [
          { si: enfants('0', p194('A4', 'sans')), alors: k('1', 'part', p194('A5', '1')) },
          { si: enfants('1', p194('A8', 'un')), alors: k('1.5', 'part', p194('A9', '1,5')) },
          { si: enfants('2', p194('A12', 'deux')), alors: k('2', 'part', p194('A13', '2')) },
          { si: enfants('3', p194('A16', 'trois')), alors: k('3', 'part', p194('A17', '3')) },
        ],
        sinon: null,
      }),
      valeur(
        'impot_brut',
        'euro',
        p193('A3', "L'impôt brut est égal au produit de la cotisation ainsi obtenue par le nombre de parts"),
        bareme(r('parts')),
      ),
      valeur(
        'impot_une_part',
        'euro',
        p197('A7', "s'ajoutant à une part"),
        bareme(k('1', 'part', p197('A7', 'une part'))),
      ),
      valeur(
        'avantage_maximal',
        'euro',
        p197('A7', 'ne peut excéder 1 807 € par demi-part'),
        {
          op: 'fois',
          a: k('1807', 'euro', p197('A7', '1 807 €')),
          b: {
            op: 'divise',
            a: { op: 'moins', a: r('parts'), b: k('1', 'part', p197('A7', 'une part')) },
            b: k('0.5', 'part', p197('A7', 'demi-part')),
          },
        },
        'maximum',
      ),
      valeur(
        'impot_plafonne',
        'euro',
        p1657('A4', "Les cotisations d'impôts directs de toute nature sont arrondies"),
        arrondi({
          op: 'max',
          a: r('impot_brut'),
          b: { op: 'moins', a: r('impot_une_part'), b: r('avantage_maximal') },
        }),
      ),
      valeur(
        'impot_apres_decote',
        'euro',
        p197(
          'A13',
          'est diminué, dans la limite de son montant, de la différence entre 897 € et 45,25 % de son montant',
        ),
        {
          op: 'selon',
          cas: [
            {
              si: {
                op: 'compare',
                a: { op: 'fois', a: k('0.4525', 'taux', p197('A13', '45,25 %', 1)), b: r('impot_plafonne') },
                cmp: '<',
                b: k('897', 'euro', p197('A13', '897 €')),
              },
              alors: {
                op: 'moins',
                a: r('impot_plafonne'),
                b: arrondi({ op: 'min', a: r('impot_plafonne'), b: difference }),
              },
            },
          ],
          sinon: r('impot_plafonne'),
        },
      ),
      {
        id: 'ne_pas_recouvrer',
        genre: 'interdiction',
        effet: p1657('A7.2', 'ne sont pas mises en recouvrement'),
        champ: [
          {
            genre: 'condition',
            si: est('cotisation', 'initiale'),
            passages: p1657('A7.2', 'Les cotisations initiales'),
          },
          {
            genre: 'condition',
            si: {
              op: 'compare',
              a: r('impot_apres_decote'),
              cmp: '<',
              b: k('61', 'euro', p1657('A7.2', '61 €')),
            },
            passages: p1657(
              'A7.2',
              "lorsque leur montant, avant imputation de tout crédit d'impôt, est inférieur à 61 €",
            ),
          },
        ],
        exceptions: [],
        acte: {
          sujet: null,
          destinataire: null,
          action: p1657('A7.2', 'mises en recouvrement'),
          mode: 'tous',
          objets: [{ concept: 'recouvrement', accompli: 'mise_en_recouvrement' }],
        },
      },
    ],
    couverture: couvrir(['193', '194', '197', '1657'], {
      '193/A3': ['couvert', 'produit de la cotisation par le nombre de parts'],
      '193/A5.1': ['couvert', "arrondi du revenu à l'euro"],
      '194/A1': ['partiel', "célibataires jusqu'à trois enfants, sans la majoration du parent isolé"],
      '197/A7': ['partiel', 'une part de départ : contribuables seuls'],
      '197/A13': ['partiel', 'contribuables seuls'],
      '1657/A4': ['partiel', "arrondi de l'impôt et de la décote"],
      '1657/A7.2': ['couvert', 'seuil de mise en recouvrement'],
    }),
  },
}

export const EXEMPLES = { chequier, rachat, retraite, statuts, suppleants, impot }
/** Extrait de LEGI au 27/12/2026 : les seuls articles dont les exemples ont besoin. */
export const CONTEXTE = lireContexte(contexte)
