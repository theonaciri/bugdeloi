/**
 * Grammaire juridique contrôlée : une phrase n'est reconnue que si une forme la couvre en entier, du premier au dernier
 * caractère. Un mot de trop, une condition cachée dans un groupe nominal, une unité qui ne va pas avec la grandeur : le
 * noyau s'abstient. Il ne cherche jamais « la forme la plus proche ».
 */

import type {
  Abstention,
  Delai,
  Designation,
  Mesure,
  Passage,
  Peine,
  Primitive,
  Reconnaissance,
  Renvoi,
  Unite,
} from './ir.ts'
import lexique from './lexique.json'
import lexiqueFaits from './lexique-faits.json'
import { lireClasse, lireMesure } from './nombres.ts'

class Refus extends Error {
  constructor(
    readonly motif: Abstention,
    readonly detail: string,
  ) {
    super(detail)
  }
}

// ─── Renvois ────────────────────────────────────────────────────────────────────────────────────

const NUM = String.raw`(?:[LRDA]\. ?(?:O\. ?)?\*? ?)?\d+(?:-\d+)*(?: (?:bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies))?(?: [A-Z](?![\p{L}'.]))?`
const SUBDIVISION = String.raw`(?:(?:premier|première|deuxième|second|seconde|troisième|quatrième|cinquième|sixième|septième|huitième|neuvième|dixième|dernier|dernière) (?:alinéa|phrase)|[IVX]+(?: (?:bis|ter))?|\d+°|[a-z]\)?)`
const CODE = String.raw`(?: du (?:présent code|code (?:de |du |des |d'|général |monétaire )[\p{L}' ]+?(?= est| sont| ne |$|\.)))?`
/** « mentionné au 2° du I de l'article L. 432-12 » : un seul article visé, jamais « ou », jamais une plage. */
const RENVOI = new RegExp(
  String.raw`(?:(?:en application de |(?:mentionnée?s?|prévue?s?|visée?s?|fixée?s?|définie?s?|instituée?s?|énoncée?s?) ))(?:l'article |(?:à la|au|à l'|à) (?:${SUBDIVISION} (?:du |de la |de l'|de )){0,4}l'article |à l'article |par l'article |au (?:${SUBDIVISION} (?:du |de la |de )){0,4}(?:${SUBDIVISION} )?de l'article )(${NUM})(${CODE})`,
  'gu',
)

/** Les renvois d'un groupe, et le groupe sans eux. */
function extraireRenvois(texte: string, decalage: number): { reste: string; renvois: Renvoi[] } {
  const renvois: Renvoi[] = []
  const reste = texte.replace(RENVOI, (tout, num: string, code: string, position: number) => {
    const nom = code.replace(/^ du /, '')
    renvois.push({
      num: num.replace(/[ .*]/g, ''),
      code: !nom || nom === 'présent code' ? null : nom,
      passage: { debut: decalage + position, fin: decalage + position + tout.length },
    })
    return '§'
  })
  return { reste, renvois }
}

/** Tous les renvois des primitives, dans l'ordre du texte, sans doublon. */
export function renvois(primitives: Primitive[]): Renvoi[] {
  const vus = new Map<number, Renvoi>()
  const visiter = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(visiter)
    else if (x && typeof x === 'object') {
      for (const y of (x as { renvois?: Renvoi[] }).renvois ?? []) vus.set(y.passage.debut, y)
      Object.values(x).forEach(visiter)
    }
  }
  visiter(primitives)
  return [...vus.values()].sort((a, b) => a.passage.debut - b.passage.debut)
}

// ─── Désignations ───────────────────────────────────────────────────────────────────────────────

/**
 * Mots qui portent une condition, une alternative, une négation, un ajustement ou une répartition. Dans une désignation,
 * ils cacheraient une règle que personne ne prouverait. La liste est large à dessein : un refus de trop coûte une
 * abstention, un oubli coûte un certificat faux.
 */
const INTERDITS =
  /(?<![\p{L}])(?:sauf|toutefois|si|s'il|s'ils|sinon|lorsque?|lorsqu'\p{L}+|quand|cas|exceptions?|excepté|excluant|exclus?|exclues?|exclusion|hors|réserve|limite|après|avant|moins|plus|ou|soit|ni|non|ne|pas|sans|jusqu'\p{L}+|dès|pendant|durant|selon|suivant|majorée?s?|minorée?s?|augmentée?s?|diminuée?s?|déduction|déduite?s?|notamment|chacune?|chaque|respectivement|par|même|mêmes|ledit|ladite|lesdits|lesquels|celui|celle|ceux|celles|présente?|ci-dessus|ci-après|précédente?s?|environ|partir|compter|et|dont|où|duquel|laquelle|lequel)(?![\p{L}])/iu

/**
 * Mots de liaison d'un groupe nominal : articles et compléments introduits par « de ». « en », « à », « sur » ou « pour » peuvent
 * poser une condition (« en absence d'activité », « à la date de réception ») : ils ne passent que dans une locution relue.
 */
const LIAISONS = new Set(['le', 'la', 'les', 'l', 'un', 'une', 'du', 'de', 'des', 'd'])
const LOCUTIONS =
  /mise en demeure|autorisation d'absence|droit à la retraite progressive|société d'investissement à capital variable|^au ministre/g
const CONNUS = new Set(lexique as string[])

/**
 * Lit un groupe nominal que le noyau n'interprète pas. Chaque mot doit être une liaison ou figurer dans `lexique.json` :
 * un adverbe, une périodicité ou une condition n'y entrent jamais, donc ne passent jamais inaperçus.
 */
function designation(texte: string, decalage: number, autorise: RegExp | null = null): Designation {
  // « § » marque ci-dessous la place d'un renvoi lu : le texte ne peut pas l'imiter.
  if (texte.includes('§'))
    throw new Refus('designation_conditionnelle', `« ${texte} » contient un renvoi non lu`)
  const { reste, renvois } = extraireRenvois(texte, decalage)
  const nu = autorise ? reste.replace(autorise, '') : reste
  if (!/^[\p{L} '§-]*$/u.test(nu))
    throw new Refus(
      'designation_conditionnelle',
      `« ${texte} » contient une incise, un signe ou un nombre non lu`,
    )
  if (/alinéa|article|paragraphe|section|chapitre|titre |livre |décret|arrêté|annexe/i.test(nu))
    throw new Refus('designation_conditionnelle', `« ${texte} » contient un renvoi non lu`)
  const mot = INTERDITS.exec(nu)
  if (mot) throw new Refus('designation_conditionnelle', `« ${texte} » contient « ${mot[0]} »`)
  const inconnu = nu
    .replace(LOCUTIONS, '')
    .toLowerCase()
    .split(/[^\p{L}-]+/u)
    .find((m) => m && !LIAISONS.has(m) && !CONNUS.has(m))
  if (inconnu) throw new Refus('mot_hors_lexique', `« ${inconnu} » dans « ${texte} »`)
  if (!/\p{L}{2}/u.test(nu) && !renvois.length) throw new Refus('phrase_non_reconnue', texte)
  return { texte, passage: { debut: decalage, fin: decalage + texte.length }, renvois }
}

/** Unités que chaque grandeur admet. Une grandeur absente de la liste n'est pas reconnue. */
const GRANDEURS: [RegExp, Unite[]][] = [
  [
    /^(?:le|la|les|l'|un|une) ?(?:taux|pourcentages?|proportions?|fractions?|quotité)(?= |$)/i,
    ['millionième'],
  ],
  [
    /^(?:le|la|les|l'|un|une) ?(?:montants?|sommes?|prix|tarifs?|capital|amende|indemnité|redevance)(?= |$)/i,
    ['centime'],
  ],
  [/^(?:le|la|les|l'|un|une) ?(?:plafonds?|seuils?)(?= |$)/i, ['centime', 'millionième']],
  [/^(?:le|la|les|l'|un|une) ?(?:durées?|délais?|périodes?)(?= |$)/i, ['jour', 'mois', 'an', 'heure']],
  [/^(?:le|la|les|l'|un|une) ?(?:âge|limite d'âge)(?= |$)/i, ['an']],
  [/^(?:le|la|les|l'|un|une) ?(?:nombres?|effectifs?)(?= |$)/i, ['unité', 'point']],
]

function grandeur(texte: string, decalage: number, mesure: Mesure): Designation {
  const nature = GRANDEURS.find(([forme]) => forme.test(texte))
  if (!nature) throw new Refus('phrase_non_reconnue', `grandeur non répertoriée : « ${texte} »`)
  if (!nature[1].includes(mesure.unite))
    throw new Refus('unite_incompatible', `« ${texte} » exprimé en ${mesure.unite}`)
  // « limite d'âge » nomme la grandeur : ce n'est pas la limite d'une condition.
  return designation(texte, decalage, /^(?:la )?limite d'âge/i)
}

// ─── Faits punis ────────────────────────────────────────────────────────────────────────────────

const CHEMIN = String.raw`(?:(?:à la|au|à l'|à|du|de la|de l'|de) ${SUBDIVISION} ){0,4}`
/** « des dispositions du premier alinéa de l'article L. 1 » : le mot qui précède le chemin ouvre le renvoi. */
const RENVOI_FAITS = new RegExp(
  String.raw`(?<!\p{L})(?!alinéas? |phrases? )\p{Ll}{2,} ${CHEMIN}(?:de |à |par )?l'article (${NUM})(?![\p{L}\d-])`,
  'gu',
)
/** « aux articles L. 1, L. 2 et L. 3 ». Une plage (« L. 1 à L. 3 ») laisse un nombre non lu, donc un refus. */
const LISTE_FAITS = new RegExp(
  String.raw`(?<!\p{L})(?:aux|des|les) articles (${NUM}(?:, ${NUM})*(?: et | ou )${NUM})(?![\p{L}\d-])`,
  'gu',
)
/**
 * Mots relus des descriptions de faits. La liste est fermée : « entraîne », « son auteur », « undecies », « et suivants » ou « dans sa
 * rédaction » n'y sont pas, donc une conséquence, un numéro mal lu ou une version datée ne passent jamais inaperçus.
 */
const CONNUS_FAITS = new Set(lexiqueFaits as string[])
/** Verbes conjugués de cette liste. Chacun doit dépendre d'un « qui », « que »… : sinon la phrase a une autre règle principale. */
const CONJUGUES = new Set('a est soit comporte emploie exerce fournit justifient remplit tient'.split(' '))
/** « dont l'effectif est », « lorsque la dette est » : au plus trois mots entre le subordonnant et son verbe. */
const PORTEE = 4
/**
 * Ce mot ouvre-t-il une proposition, qui a donc son propre verbe ? « qui », « dont », « où », « lorsque » : toujours. « que » relie
 * aussi des noms (« ainsi que », « ne fournir que ») : il ne compte que devant un sujet qui ne laisse pas de doute. Comme tout
 * verbe conjugué du vocabulaire est relevé, un verbe de trop est celui d'une autre règle.
 */
const ouvre = (mot: string, avant: string, apres: string, ensuite: string): boolean =>
  ['qui', 'dont', 'où', 'lorsque', 'lesquels'].includes(mot) ||
  (mot === 'qu' && (apres === 'il' || apres === 'elle')) ||
  (mot === 'que' && ((apres === 'ce' && ensuite === 'soit') || (avant === 'sans' && apres === 'celle-ci')))
/** Noms qui sont aussi des verbes (« la fraude menace… ») : ils ne comptent comme noms qu'après un de ces mots. */
const AMBIGUS = new Set(
  'fait demande demeure offre compte mesure forme menace recherche annonce adresse contrôle fraude support écrit souscrit pratique commerce date mise part titre fausse légitime juge prescrit extrait concurrence conforme président agence banque injure ligne monnaie origine œuvre voie'.split(
    ' ',
  ),
)
const DETERMINANTS = new Set(
  'le la l un une d de du sa son leur au à par en sur sans pour toute tout chaque autre même sous après quelque non'.split(
    ' ',
  ),
)

/**
 * Un second sujet : « … fausse la concurrence et, en cas de fraude, le professionnel est puni ». Il s'accorde avec le participe,
 * donc il est singulier, masculin devant « puni ». Et rien ne le gouverne : un nom qui suit une préposition, un infinitif ou un
 * participe est un complément. Tout groupe singulier que ces mots n'introduisent pas est donc refusé, où qu'il soit et quel que
 * soit le verbe.
 */
const SUJET_POSSIBLE = {
  puni: new Set('le l un son leur ce cet celui celui-ci tout chaque chacun aucun il'.split(' ')),
  punie: new Set('la l une sa son leur cette celle celle-ci toute chaque chacune aucune elle'.split(' ')),
}
const GOUVERNE = new Set(
  `pour à d de dans par sur sous avant après avec hors en sans moyennant
  accepter accorder adresser afficher communiquer comptabiliser demander diffuser distribuer dresser délivrer déposer effectuer
  employer engager exercer exiger facturer fournir informer justifier mentionner méconnaître négocier obtenir percevoir porter
  promouvoir présenter prêter publier recevoir refuser rembourser remettre rendre respecter restituer rompre réclamer saisir
  souscrire supporter transmettre utiliser vendre établir
  assurant comportant définissant exerçant exploitant imposant méconnaissant ordonnant permettant produisant présentant
  réglementant`.split(/\s+/),
)
/**
 * « Le fait pour le prêteur ou le bailleur… » : tant que l'on énumère les personnes, aucune règle n'a pu commencer. Un mot qui
 * ressemble à un infinitif ferme ce préambule, même si c'est un nom.
 */
const preambule = (avant: string): boolean =>
  /^Le fait,? pour /.test(avant) && !/(?:er|ir|re)(?!\p{L})/iu.test(avant)

/** Description des faits, gardée mot pour mot. Seuls ses renvois sont lus ; un seul qui échappe, et le noyau s'abstient. */
function faits(texte: string, decalage: number, accord: 'puni' | 'punie'): Designation {
  const refus = (motif: Abstention, pourquoi: string) => new Refus(motif, `« ${texte} » ${pourquoi}`)
  if (texte.includes('§')) throw refus('designation_conditionnelle', 'contient un renvoi non lu')
  const renvois: Renvoi[] = []
  const ajouter = (num: string, debut: number, fin: number, liste: boolean) =>
    renvois.push({
      num: num.replace(/[ .*]/g, ''),
      code: null,
      passage: { debut: decalage + debut, fin: decalage + fin },
      ...(liste ? { liste: true as const } : {}),
    })
  // Les remplacements gardent la longueur : les positions restent celles du texte.
  const reste = texte
    .replace(LISTE_FAITS, (tout, suite: string, position: number) => {
      const debut = position + tout.length - suite.length
      for (const m of suite.matchAll(new RegExp(NUM, 'gu')))
        ajouter(m[0], debut + m.index, debut + m.index + m[0].length, true)
      return '§'.repeat(tout.length)
    })
    .replace(RENVOI_FAITS, (tout, num: string, position: number) => {
      ajouter(num, position, position + tout.length, false)
      // Le mot qui ouvre le renvoi reste lisible : il passe par le vocabulaire fermé comme les autres.
      const mot = tout.slice(0, tout.indexOf(' ') + 1)
      return mot + '§'.repeat(tout.length - mot.length)
    })
  // « l'article L. 1 de la convention » : le renvoi lu n'est peut-être pas celui du code.
  if (
    /§ (?:du|de la|de l'|des|de ce|dudit|de cette) ?/u.test(reste) ||
    /(?:alinéa|°|[IVX]|(?<!\p{L})[a-z]) §/u.test(reste)
  )
    throw refus('renvoi_non_lu', 'contient un renvoi dont la portée est incertaine')
  if (!/^[\p{L} ',§-]+$/u.test(reste))
    throw refus('designation_conditionnelle', 'contient un signe ou un nombre non lu')
  const mots = [...reste.toLowerCase().matchAll(/(§+)|([\p{L}-]+)('?)/gu)]
  // Rang du dernier « qui » ou « que » qu'aucun verbe n'a encore pris.
  let libre: number | null = null
  let sujetQui = false
  mots.forEach((m, i) => {
    const [, renvoi, mot = '', apostrophe] = m
    if (renvoi) return
    // Une lettre seule est un article élidé, ou une subdivision que rien n'a lue.
    if (!CONNUS_FAITS.has(mot) || (/^[a-z]$/.test(mot) && !apostrophe && !/^[ay]$/.test(mot)))
      throw refus('mot_hors_lexique', `contient « ${mot} »`)
    const avant = mots[i - 1]?.[2] ?? ''
    const precedent = mots[i - 1]
    const virgule = !!precedent && reste.slice(precedent.index, m.index).includes(',')
    // « dont l'effectif est », « que ce soit » : le sujet d'une proposition ouverte, dont le verbe est exigé plus bas.
    const ouverte = (libre !== null && libre === i - 1) || (mot === 'ce' && avant === 'que')
    // « qui fournit un service » : le complément d'un verbe dont le sujet est « qui ».
    const objet = sujetQui && CONJUGUES.has(avant)
    if (i > 0 && SUJET_POSSIBLE[accord].has(mot) && !ouverte && (virgule || (!objet && !GOUVERNE.has(avant))))
      if (!(virgule || avant === 'ou' || avant === 'et') || !preambule(reste.slice(0, m.index)))
        throw refus('phrase_non_reconnue', `a peut-être un second sujet, « ${mot} »`)
    if (ouvre(mot, avant, mots[i + 1]?.[2] ?? '', mots[i + 2]?.[2] ?? '')) {
      if (libre !== null) throw refus('phrase_non_reconnue', 'a une proposition sans verbe reconnu')
      libre = i
      sujetQui = mot === 'qui'
    }
    // « les menace », « … accord la menace » : un pronom, que rien ne gouverne, et non l'article d'un nom singulier.
    const pronom =
      /^(?:le|la|l|leur)$/.test(avant) &&
      i > 1 &&
      !/^(?:et|ou|qui)$/.test(mots[i - 2]?.[2] ?? '') &&
      !GOUVERNE.has(mots[i - 2]?.[2] ?? '')
    if (!CONJUGUES.has(mot) && !(AMBIGUS.has(mot) && (pronom || !DETERMINANTS.has(avant)))) return
    if (libre === null || i - libre > PORTEE)
      throw refus('phrase_non_reconnue', `a peut-être une autre règle, par « ${mot} »`)
    libre = null
  })
  if (libre !== null) throw refus('phrase_non_reconnue', 'a une proposition sans verbe reconnu')
  if (!/^(?:la |toute |l'inobservation )/i.test(texte) !== (accord === 'puni'))
    throw refus('phrase_non_reconnue', 'ne s’accorde pas avec la peine')
  // « … fausse la concurrence et, en cas de fraude, est puni » : le même sujet a deux verbes, et rien d'autre qu'un complément ne
  // suit « et ». Une énumération ne reprend jamais par une virgule ni par ces mots.
  const suspendu =
    /(?<!\p{L})(?:et|ou|mais),|(?<!\p{L})(?:et|ou|mais) (?:(?:à|de|pour) (?:ce|cet|cette)|à (?:compter|titre|défaut|l'expiration|l'échéance)|au titre|par|en|dans|sans|sur|avec|après|avant|sous|hors|lorsque|moyennant|conformément|préalablement|directement|effectivement|explicitement)(?!\p{L})/iu.exec(
      reste,
    )
  if (suspendu) throw refus('phrase_non_reconnue', `a peut-être un second verbe, après « ${suspendu[0]} »`)
  // « Le fait de F est interdit et est puni… » : une seconde règle, coupée au milieu.
  if (/(?:^|[ '])(?:et|ou|ni|mais|qui|que|ne|sinon|il|elle)$/u.test(reste.replace(/,$/, '')))
    throw refus('phrase_non_reconnue', 'n’est pas une description complète')
  renvois.sort((a, b) => a.passage.debut - b.passage.debut)
  return { texte, passage: { debut: decalage, fin: decalage + texte.length }, renvois }
}

// ─── Formes ─────────────────────────────────────────────────────────────────────────────────────

interface Phrase {
  texte: string
  debut: number
}

interface Forme {
  nom: string
  motif: RegExp
  lire: (g: Record<string, string>, ou: (nom: string) => number, phrase: Passage) => Primitive[]
}

const mesurer = (texte: string, debut: number): Mesure => {
  const m = lireMesure(texte, debut)
  if (!m) throw new Refus('phrase_non_reconnue', `mesure non lue : « ${texte} »`)
  return m
}
/** Un délai d'un jour ne laisse aucun jour entier après le départ : il se lit autrement et n'est pas pris en charge. */
const jours = (texte: string, debut: number): Mesure => {
  const m = mesurer(texte, debut)
  if (m.valeur < 2) throw new Refus('unite_non_prise_en_charge', `délai de ${m.valeur} jour`)
  return m
}
const N_JOURS = String.raw`[\p{L}\d][\p{L}\d -]*? jours`
/** « jours » seuls : les jours ouvrés, ouvrables ou francs se comptent autrement et ne sont pas pris en charge. */
const SUITE = String.raw`(?<mode>qui suivent|suivant|à compter de)`

const DUREE = String.raw`(?:d'(?=un an)|de )(?<duree>[\p{L}\d][\p{L}\d -]*? (?:mois|ans?))`
const EUROS = String.raw`(?<amende>\d[\d ]*(?: €| euros))`
/** Écritures d'une peine. La phrase finit avec elle : « prononcée autant de fois que… » n'est pas lu. */
const PEINES = [
  String.raw`(?:d'une amende de ${EUROS}|de ${EUROS.replace('<amende>', '<amende2>')} d'amende)`,
  String.raw`(?:d'un |d'une peine d')emprisonnement ${DUREE} et d'une amende de ${EUROS}`,
  String.raw`(?:d'une peine )?${DUREE} d'emprisonnement et (?:d'une amende de ${EUROS}|de ${EUROS.replace('<amende>', '<amende2>')} d'amende)`,
  String.raw`de (?:l'amende|la peine d'amende) prévue pour les contraventions de (?:la )?(?<classe>[\p{L}\d]+(?: e)? classe)`,
]
const FAITS = String.raw`(?:Le fait,? (?:de |d'|pour )|(?:La|Toute) violation |(?:La|Toute) méconnaissance |L'inobservation |Toute infraction |Le non-respect |Le défaut )`

const FORMES: Forme[] = [
  ...PEINES.map(
    (peine): Forme => ({
      nom: 'peine',
      motif: new RegExp(String.raw`^(?<faits>${FAITS}.+?),? est (?<accord>punie?) ${peine}\.$`, 'u'),
      lire: (g, ou, passage) => {
        const lue = (cle: string, lire: typeof lireMesure, unites: Unite[]): Mesure | null => {
          if (g[cle] === undefined) return null
          const m = lire(g[cle], ou(cle))
          if (!m || !unites.includes(m.unite))
            throw new Refus('phrase_non_reconnue', `peine non lue : « ${g[cle]} »`)
          return m
        }
        const p: Peine = {
          genre: 'peine',
          passage,
          faits: faits(g.faits ?? '', ou('faits'), g.accord as 'puni' | 'punie'),
          emprisonnement: lue('duree', lireMesure, ['mois', 'an']),
          amende: lue('amende', lireMesure, ['centime']) ?? lue('amende2', lireMesure, ['centime']),
          classe: lue('classe', lireClasse, ['classe']),
        }
        return [p]
      },
    }),
  ),
  {
    nom: 'valeur_fixée',
    motif:
      /^(?<objet>.+?) (?:est|sont) (?:fixée?s?|égale?s?|égaux) à (?<mesure>(?:[^,;:]|(?<=\d),(?=\d))+)\.$/u,
    lire: (g, ou, passage) => {
      const mesure = mesurer(g.mesure ?? '', ou('mesure'))
      return [{ genre: 'valeur_fixée', passage, mesure, objet: grandeur(g.objet ?? '', ou('objet'), mesure) }]
    },
  },
  {
    nom: 'limite',
    motif:
      /^(?<objet>.+?) ne (?:peut|peuvent|saurait|sauraient) (?<borne>excéder|dépasser|être supérieure?s? à|être inférieure?s? à) (?<mesure>(?:[^,;:]|(?<=\d),(?=\d))+)\.$/u,
    lire: (g, ou, passage) => {
      const mesure = mesurer(g.mesure ?? '', ou('mesure'))
      return [
        {
          genre: 'limite',
          passage,
          sens: g.borne?.includes('inférieur') ? 'minimum' : 'maximum',
          mesure,
          objet: grandeur(g.objet ?? '', ou('objet'), mesure),
        },
      ]
    },
  },
  {
    nom: 'délai_réductible',
    // CSS R200-3 : « Sauf dans le cas prévu à l'article R, l'avis doit être notifié … dans le délai de N jours … Toutefois … »
    motif: new RegExp(
      String.raw`^(?:Sauf dans (?<exclusion>le cas prévu à l'article ${NUM}), )?(?<acte>.+?) (?:doit|doivent) être (?<fait>\p{L}+ .+?) dans (?:le|un) délai de (?<mesure>${N_JOURS}) ${SUITE} (?<depart>.+?)\. Toutefois, en cas (?<cas>d'urgence), dûment invoquée dans la lettre de saisine, ce délai est réduit à (?<reduit>${N_JOURS})\.$`,
      'u',
    ),
    lire: (g, ou, passage) => {
      const mesure = jours(g.mesure ?? '', ou('mesure'))
      const reduite = jours(g.reduit ?? '', ou('reduit'))
      if (reduite.valeur >= mesure.valeur)
        throw new Refus('phrase_non_reconnue', 'délai « réduit » qui ne réduit pas')
      const debutException = passage.fin - (/ Toutefois, .*$/.exec(g.tout ?? '')?.[0].length ?? 1) + 1
      return [
        {
          genre: 'délai',
          passage,
          depart: designation(g.depart ?? '', ou('depart'), / ou réglementaire$/),
          acte: designation(
            `${g.acte} doit être ${g.fait}`,
            ou('acte'),
            / doit être notifié au(?= ministre )/,
          ),
          mesure,
          depart_discute: g.mode === 'à compter de',
          exception: {
            circonstance: {
              texte: 'urgence dûment invoquée dans la lettre de saisine',
              passage: { debut: ou('cas'), fin: ou('reduit') - ', ce délai est réduit à '.length },
              renvois: [],
            },
            mesure: reduite,
            passage: { debut: debutException, fin: passage.fin },
          },
          exclusion: g.exclusion ? designation(g.exclusion, ou('exclusion'), /^le cas /) : null,
        },
      ]
    },
  },
  {
    nom: 'délai_par_destinataire',
    // CSS R224-5, première phrase. Chaque destinataire a son propre délai : une seule date ne dirait rien de l'autre.
    motif: new RegExp(
      String.raw`^Dans les (?<mesure>${N_JOURS}) ${SUITE} (?<depart>[^,]+), (?<objet>[^,]+?) (?:est|sont) (?<verbe>envoyée?s?|transmise?s?|communiquée?s?|adressée?s?) (?<a>au [^,]+?) et (?<b>au [^,]+?)\.$`,
      'u',
    ),
    lire: (g, ou, passage) => {
      const mesure = jours(g.mesure ?? '', ou('mesure'))
      const depart = designation(g.depart ?? '', ou('depart'))
      // « du conseil ou du conseil d'administration » nomme l'organe selon la caisse : l'alternative ne change pas la règle.
      const objet = designation(g.objet ?? '', ou('objet'), / ou du conseil d'administration$/)
      return ['a', 'b'].map((cle): Delai => {
        const qui = designation(g[cle] ?? '', ou(cle))
        return {
          genre: 'délai',
          passage,
          depart,
          acte: { ...qui, texte: `${objet.texte} : ${g.verbe} ${qui.texte}` },
          mesure,
          depart_discute: g.mode === 'à compter de',
          exception: null,
          exclusion: null,
        }
      })
    },
  },
  {
    nom: 'autorisation_après_préalables',
    // CSS R224-5, seconde phrase. « après entente » et « qui lui a été communiquée » précèdent l'acte, donc le visa.
    motif: new RegExp(
      String.raw`^En cas (?<cas>d'urgence), (?<qui>le [^,]+?) peut,? après (?<prealable>entente avec le [^,]+?) (?<verbe>viser), (?<but>pour exécution immédiate), une (?<objet>délibération) (?<communiquee>qui lui a été communiquée en application de l'article ${NUM})\.$`,
      'u',
    ),
    lire: (g, ou, passage) => {
      const qui = designation(g.qui ?? '', ou('qui'))
      const { renvois } = extraireRenvois(g.communiquee ?? '', ou('communiquee'))
      return [
        {
          genre: 'autorisation',
          passage,
          acte: {
            // Qui agit fait partie de l'acte : le visa d'une autre autorité n'est pas celui que le texte permet.
            texte: `${g.verbe} ${g.but} une ${g.objet}, par ${qui.texte}`,
            passage: { debut: ou('qui'), fin: ou('objet') + (g.objet ?? '').length },
            renvois: [],
          },
          circonstance: {
            texte: 'urgence',
            passage: { debut: ou('cas'), fin: ou('cas') + (g.cas ?? '').length },
            renvois: [],
          },
          prealables: [
            designation(g.prealable ?? '', ou('prealable'), /^entente avec /),
            {
              // « lui » reprend le titulaire de l'autorisation.
              texte: `communication de la ${g.objet} a${qui.texte.replace(/^le /, 'u ')} ${g.communiquee?.replace('qui lui a été communiquée ', '')}`,
              passage: { debut: ou('communiquee'), fin: ou('communiquee') + (g.communiquee ?? '').length },
              renvois,
            },
          ],
        },
      ]
    },
  },
  {
    nom: 'élection_trois_tours',
    motif:
      /^Aux premier et deuxième tours de scrutin, l'élection a lieu à la majorité absolue des suffrages exprimés, exclusion faite des bulletins blancs ou nuls, et, au troisième tour, à la majorité relative des suffrages exprimés et, en cas de partage des voix, au bénéfice de l'âge\.$/u,
    lire: (_g, _ou, passage) => [
      {
        genre: 'élection',
        passage,
        fonction: { texte: 'fonction à pourvoir', passage, renvois: [] },
        tours_absolus: 2,
      },
    ],
  },
  {
    nom: 'organe_élu_en_son_sein',
    motif: /^(?<qui>Le conseil) élit en son sein (?<fonctions>le président et le vice-président)\.$/u,
    lire: (_g, _ou, passage) => [
      {
        genre: 'sans_calcul',
        passage,
        motif: "Désigne qui élit et parmi qui : l'éligibilité est un fait fourni au calcul.",
      },
    ],
  },
  {
    nom: 'scrutin_secret',
    motif: /^L'élection a lieu au scrutin secret\.$/u,
    lire: (_g, _ou, passage) => [
      { genre: 'sans_calcul', passage, motif: 'Forme du vote, sans effet sur le décompte.' },
    ],
  },
]

/** Coupe après un point suivi d'une majuscule. « L. 432-12 » n'est pas une fin de phrase. */
export function phrases(texte: string): Phrase[] {
  const out: Phrase[] = []
  let debut = 0
  for (const m of texte.matchAll(/(?<!(?:^|[ '])(?:[LRDA]|LO|art|p))\. (?=\p{Lu})/gu)) {
    out.push({ texte: texte.slice(debut, m.index + 1), debut })
    debut = m.index + 2
  }
  if (debut < texte.length) out.push({ texte: texte.slice(debut), debut })
  return out
}

function lirePhrase(p: Phrase): { primitives: Primitive[]; nom: string } | null {
  for (const forme of FORMES) {
    const m = new RegExp(forme.motif.source, `${forme.motif.flags}d`).exec(p.texte)
    if (!m) continue
    const ou = (nom: string) => {
      const i = m.indices?.groups?.[nom]
      if (!i) throw new Error(`Groupe ${nom} absent de ${forme.nom}`)
      return p.debut + i[0]
    }
    const passage = { debut: p.debut, fin: p.debut + p.texte.length }
    return { primitives: forme.lire({ ...m.groups, tout: p.texte }, ou, passage), nom: forme.nom }
  }
  return null
}

/** Reconnaît `texte` (normalisé) en entier, ou dit pourquoi non. */
export function reconnaitre(texte: string): Reconnaissance {
  const suite = phrases(texte)
  const primitives: Primitive[] = []
  const formes: string[] = []
  try {
    for (let i = 0; i < suite.length; i++) {
      const p = suite[i] as Phrase
      const suivante = suite[i + 1]
      // Une dérogation (« Toutefois ») se lit avec la règle qu'elle écarte, jamais seule.
      const paire = suivante ? { texte: `${p.texte} ${suivante.texte}`, debut: p.debut } : null
      const derogation = suivante && /^(?:Toutefois|Par dérogation|Cependant)/.test(suivante.texte)
      const lu = lirePhrase(derogation && paire ? paire : p)
      if (!lu) throw new Refus('phrase_non_reconnue', (derogation && paire ? paire : p).texte)
      primitives.push(...lu.primitives)
      formes.push(lu.nom)
      if (derogation) i++
    }
  } catch (e) {
    if (e instanceof Refus) return { ok: false, motif: e.motif, detail: e.detail }
    throw e
  }
  // Aucun renvoi ne se perd : chaque article nommé dans le texte est rattaché à une primitive, donc résolu et épinglé.
  const lus = renvois(primitives)
  for (const m of texte.matchAll(/articles? /giu))
    if (
      !lus.some(
        (r) =>
          (r.passage.debut <= m.index && m.index < r.passage.fin) ||
          // Une liste commence juste après « articles » ; ses autres numéros ont été lus avec le premier.
          (r.liste && r.passage.debut === m.index + m[0].length),
      )
    )
      return { ok: false, motif: 'renvoi_non_lu', detail: texte.slice(m.index, m.index + 60) }
  // Deux contraintes sur la même grandeur : leur compatibilité n'est pas étudiée, donc le noyau s'abstient. C'est peut-être
  // une anomalie du texte. Deux contraintes sur la même subdivision d'un article comptent comme la même grandeur ; si le
  // chemin ne permet pas de les distinguer avec certitude, elles comptent aussi.
  if (primitives.filter((x) => x.genre === 'peine').length > 1)
    return { ok: false, motif: 'contraintes_multiples', detail: 'Deux peines dans le même article' }
  const reglees: { nom: string; renvois: { cible: string; chemin: string }[] }[] = []
  for (const x of primitives) {
    if (x.genre !== 'valeur_fixée' && x.genre !== 'limite') continue
    const lue = {
      nom: x.objet.texte.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''),
      renvois: x.objet.renvois.map((y) => ({
        cible: `${y.code ?? ''}|${y.num}`,
        chemin: texte
          .slice(y.passage.debut, y.passage.fin)
          .replace(/^\p{L}+ |(?:de |à |par )?l'article .*$/gu, '')
          .replace(/[^\p{L}\p{N}°]/gu, ''),
      })),
    }
    const double = reglees.some(
      (y) =>
        y.nom === lue.nom ||
        y.renvois.some((a) =>
          lue.renvois.some((b) => a.cible === b.cible && (!a.chemin || !b.chemin || a.chemin === b.chemin)),
        ),
    )
    if (double)
      return { ok: false, motif: 'contraintes_multiples', detail: `« ${x.objet.texte} » est réglé deux fois` }
    reglees.push(lue)
  }
  if (!primitives.some((x) => x.genre !== 'sans_calcul'))
    return {
      ok: false,
      motif: 'aucune_regle',
      detail: 'Aucune phrase ne pose de valeur, de délai ou de droit.',
    }
  return { ok: true, representation: { origine: { type: 'grammaire', formes }, primitives } }
}
