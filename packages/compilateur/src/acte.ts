/**
 * Un effet, un acte. L'épreuve du 27/12/2026 (#1667) a admis « Il peut être créé », sans dire quoi, et réuni deux obligations sous une seule
 * réponse. Les essais passaient : ils demandaient la même étiquette. Ces contrôles n'ont besoin ni d'essai ni de modèle.
 */
import type { Acte, Citation, Regle } from './contrat.ts'
import { type Segment, situer, type Zone } from './source.ts'

/** Modaux, auxiliaires, pronoms et mots de liaison : seuls, ils ne disent ni ce qui est fait, ni sur quoi. */
const CREUX = new Set(
  'à a ai ainsi au aucun aucune aussi autre autres aux avoir avec c ce chaque ceci cela celle celles celui ceux ces cet cette ci comme dans de des dessous dessus doit doivent du elle elles en entre est et être été eux fait faire font il ils j l la là le les leur leurs lui m même mêmes n ne ni nous on ont ou par pas pendant peut peuvent pour pourra pourront pouvoir près qu quant que quel quelle quelles quels qui quoi s sa sans se sera seront ses soi soient soit son sont sous sur t tel telle telles tels tous tout toute toutes très un une y notamment suivant suivante suivantes suivants article articles alinéa alinéas'.split(
    ' ',
  ),
)
export const pleins = (t: string) =>
  [...t.matchAll(/[\p{L}\d]+/gu)].filter((m) => !CREUX.has(m[0].toLowerCase()) && !/^\d/.test(m[0]))

/** Verbes complets sans objet. Liste fermée : un verbe absent d'ici demande un objet, au prix d'une abstention. */
const SANS_OBJET =
  /^(?:agir|agit|agissent|démissionner|démissionne|comparaître|comparaît|voter|vote|votent)$/iu

/** Déterminant complet : un mot entier, ou une élision suivie de son nom. */
const DET =
  "(?:(?:les?|la|une?|des?|du|aux?|ce|cet|cette|ces|son|sa|ses|leurs?|chaque|toute?s?|tous|aucune?|plusieurs|quelques|deux|trois|quatre|cinq|six)(?![\\p{L}])|[ld]['’])"
const DEBUT_NOM = new RegExp(
  `^(?:(?:à|en|sur|par|dans|pour|avec|sous|vers|entre)\\s+)?${DET}|^(?:ceux|celui|celles?)(?![\\p{L}])`,
  'iu',
)
const APRES_DET = new RegExp(`(?<![\\p{L}])${DET}\\s*$`, 'iu')
const INFINITIF = /^\p{L}{2,}(?:er|ir|dre|tre|(?<![ao])ire|ure)$/iu
/** Verbes conjugués qui annoncent un sujet placé avant eux : le passif, le pronominal et quelques tournures. */
const SUJET_AVANT =
  /(?<![\p{L}])(?:est|sont|être|été|sera|seront|se|a lieu|ont lieu|cessent?|entraînent?|comprend|comprennent)(?![\p{L}])|(?<![\p{L}])s['’]/iu

/**
 * Passage qui joint un second acte, `null` s'il n'y en a pas. La structure décide, pas une liste de noms :
 * - « et transmettre », « ni à annuler » : infinitif sans article, coordonné à un autre infinitif ;
 * - « et doit », « et est » : second verbe conjugué ;
 * - « et informe le préfet » : mot sans article, suivi d'un nom qui en a un.
 * `douteux` : « examiner le dossier et le transmettre », où « le » est un article ou un pronom. On ne tranche pas.
 */
function second(t: string): { passage: string; douteux: boolean } | null {
  let doute: string | null = null
  for (const m of t.matchAll(/(?<![\p{L}])(?:et|ou|ni|puis)\s+|,\s*(?=\p{L})/giu)) {
    const suite = t.slice(m.index + m[0].length)
    const passage = t.slice(m.index, m.index + 60).trim()
    if (/^(?:doi(?:t|vent)|peu(?:t|vent)|est|sont|sera|seront)(?![\p{L}])/iu.test(suite))
      return { passage, douteux: false }
    // « Le greffier » a un article, « de délivrer » n'en a pas : le premier n'est pas un infinitif.
    const infinitifAvant = [...t.slice(0, m.index).matchAll(/\p{L}+/gu)].some(
      (x) =>
        INFINITIF.test(x[0]) &&
        !CREUX.has(x[0].toLowerCase()) &&
        !/(?<![\p{L}])(?:les?|la|l'|une?|des|du|aux?|ce|cet|cette|ces|son|sa|ses|leurs?)\s*$/iu.test(
          t.slice(0, x.index),
        ),
    )
    const x = /^((?:(?:à|de|d'|ne|n'|pas|se|s'|en|y)\s*)*)((?:les?|la|l'|leur|lui)\s*)?(\p{L}+)/iu.exec(suite)
    const mot = x?.[3] ?? ''
    if (!x || CREUX.has(mot.toLowerCase())) continue
    if (INFINITIF.test(mot) && infinitifAvant) {
      if (!x[2]) return { passage, douteux: false }
      doute ??= passage
      continue
    }
    if (
      !x[1] &&
      !x[2] &&
      /^\p{L}+\s+(?:les?|la|une?|sa|son|ses|leurs?)(?![\p{L}])|^\p{L}+\s+l'/iu.test(suite) &&
      !HORS_VERBE.test(mot)
    )
      return { passage, douteux: false }
  }
  return doute === null ? null : { passage: doute, douteux: true }
}
/** Prépositions et adverbes : suivis d'un article, ils n'annoncent pas un verbe. */
const HORS_VERBE =
  /^(?:après|avant|avec|chez|contre|depuis|dès|devant|durant|envers|hors|jusque?|lors|malgré|moyennant|parmi|selon|sauf|sinon|voire|vers|outre|concernant|également|notamment|toutefois|soit)$/iu

/**
 * Opérateurs de portée : négation, restriction, quantité. Classe fermée de la grammaire. Ils changent l'acte sans changer aucun mot plein : « ne
 * peut transmettre » interdit, « ne peut transmettre que le dossier » permet le dossier seul, « peut ne pas transmettre » permet de s'abstenir. Chacun
 * doit donc être cité par un rôle, et relu à la même place par la seconde lecture.
 */
const OPERATEUR =
  /(?<![\p{L}])(?:ne|non|pas|point|que|sans|sauf|hormis|excepté|jamais|guère|plus|moins|seule?s?|seulement|uniquement|exclusivement|strictement|aucune?s?|nulle?s?)(?![\p{L}])|(?<![\p{L}])(?:n|qu)['’]/giu
const operateurs = (t: string) => [...t.matchAll(OPERATEUR)].map((m) => ({ mot: m[0], index: m.index }))

export const ROLES = ['verbe', 'objet', 'acteur', 'beneficiaire', 'lieu', 'moment', 'maniere'] as const

export const citationsActe = (a: Acte | null | undefined): Citation[] =>
  a ? ROLES.flatMap((r) => a[r] ?? []) : []

/** Défauts d'un effet, `null` si l'effet dit un acte et un seul. `portees` : ce que la règle cite d'autre, personne et conditions. */
export function defautsActe(
  r: Regle,
  segments: Segment[],
  portees: (Zone & { s: string })[],
): { code: 'EFFET_INCOMPLET' | 'ACTES_REUNIS' | 'FORME_DOUTEUSE'; message: string }[] {
  // Une valeur dit déjà ce qu'elle fixe, et son calcul le précise.
  if (r.genre === 'valeur') return []
  const incomplet = (message: string) => [{ code: 'EFFET_INCOMPLET' as const, message }]
  const { acte } = r
  if (!acte) return incomplet(`« ${r.effet.t} » : l'acte et son objet ne sont pas déclarés`)
  if (!pleins(acte.verbe.t).length)
    return incomplet(
      `« ${acte.verbe.t} » ne dit pas ce qui est fait : cite le verbe plein, avec son auxiliaire`,
    )
  const seul = pleins(acte.verbe.t)
  if (!acte.objet && !(seul.length === 1 && SANS_OBJET.test(seul[0]?.[0] ?? '')))
    return incomplet(
      `« ${acte.verbe.t} » : sur quoi porte l'acte ? Sans objet, la règle ne permet pas de décider`,
    )
  if (acte.objet && !pleins(acte.objet.t).length)
    return incomplet(`« ${acte.objet.t} » renvoie à autre chose : cite l'objet là où le texte le nomme`)
  const texteDe = (id: string) => segments.find((s) => s.id === id)?.texte ?? ''
  const zone = (c: Citation) => {
    const z = situer(c, segments)
    return typeof z === 'string' ? null : { ...z, s: c.s }
  }
  /** Ce que la forme ne montre ni ne contredit : à confirmer par une lecture indépendante. */
  const doutes: string[] = []
  const [effet, verbe, objet] = [zone(r.effet), zone(acte.verbe), acte.objet && zone(acte.objet)]
  // Une citation introuvable a déjà son diagnostic.
  if (!effet || !verbe || (acte.objet && !objet)) return []
  if (verbe.s !== effet.s || verbe.debut < effet.debut || verbe.fin > effet.fin)
    return incomplet(`« ${acte.verbe.t} » n'est pas dans l'effet cité`)
  // Un nom a un déterminant, un verbe n'en a pas. Avec un pronom (« les informe »), l'objet n'est pas nommé : même refus.
  const tete = (z: Zone & { s: string }) => APRES_DET.test(texteDe(z.s).slice(0, z.debut))
  if (DEBUT_NOM.test(acte.verbe.t) || tete(verbe))
    return incomplet(`« ${acte.verbe.t} » se lit comme un nom : cite le verbe`)
  if (acte.objet && objet) {
    if (!DEBUT_NOM.test(acte.objet.t) && !tete(objet))
      // « Accorde réparation », « donne accès » : un objet complet peut n'avoir aucun article. La forme ne tranche pas.
      doutes.push(`« ${acte.objet.t} » n'a pas de déterminant : rien dans la forme ne dit que c'est l'objet`)
    if (
      objet.s === verbe.s &&
      objet.debut < verbe.debut &&
      r.genre !== 'statut' &&
      !SUJET_AVANT.test(acte.verbe.t)
    )
      return incomplet(`« ${acte.objet.t} » précède un verbe actif : c'est l'acteur, pas l'objet`)
  }
  // Un passage n'a qu'un rôle, destinataire compris.
  const roles = [
    ...ROLES.flatMap((nom) => (acte[nom] ? [{ nom: nom as string, c: acte[nom] as Citation }] : [])),
    ...(r.destinataire ? [{ nom: 'destinataire', c: r.destinataire }] : []),
  ].flatMap((x) => {
    const z = zone(x.c)
    return z ? [{ ...x, z }] : []
  })
  for (const [i, a] of roles.entries())
    for (const b of roles.slice(i + 1))
      if (a.z.s === b.z.s && a.z.debut < b.z.fin && b.z.debut < a.z.fin)
        return incomplet(`« ${b.c.t} » est à la fois ${a.nom} et ${b.nom} : un passage n'a qu'un rôle`)
  const reunis = (t: string) => [
    {
      code: 'ACTES_REUNIS' as const,
      message: `« ${t} » est un second acte : fais-en une autre règle, avec ses propres conditions`,
    },
  ]
  if (/(?<![\p{L}])(?:et|ou|ni)(?![\p{L}])|,/iu.test(acte.verbe.t)) return reunis(acte.verbe.t)
  const doubles = [r.effet, ...citationsActe(acte)].flatMap((c) => second(c.t) ?? [])
  const sur = doubles.find((d) => !d.douteux)
  if (sur) return reunis(sur.passage)
  if (doubles[0])
    doutes.push(`« ${doubles[0].passage} » : second acte ou second objet, la forme ne le dit pas`)
  const texte = texteDe(effet.s)
  // Dans l'effet, chaque mot plein a un rôle. Celui qui n'en a pas est un second acte, un second objet ou une condition.
  const zones = [...citationsActe(acte).flatMap((c) => zone(c) ?? []), ...portees].filter(
    (z) => z.s === effet.s,
  )
  const libre = operateurs(texte.slice(effet.debut, effet.fin)).find((o) => {
    const a = effet.debut + o.index
    return !zones.some((z) => z.debut <= a && z.fin >= a + o.mot.length)
  })
  if (libre)
    return incomplet(
      `« ${libre.mot} » change la portée de l'effet et aucun rôle ne le cite : ajoute-le au verbe ou à l'objet qu'il restreint`,
    )
  const seuls = pleins(texte.slice(effet.debut, effet.fin)).filter((m) => {
    const a = effet.debut + m.index
    return !zones.some((z) => z.debut <= a && z.fin >= a + m[0].length)
  })
  if (seuls.length)
    return incomplet(
      `« ${seuls.map((m) => m[0]).join(' ')} » n'a aucun rôle dans l'effet : objet, acteur, bénéficiaire, lieu, moment, manière, ou autre règle`,
    )
  return doutes.map((message) => ({ code: 'FORME_DOUTEUSE' as const, message }))
}

/**
 * Type des rôles. Un rôle qui contient autre chose que son type ne rend compte de rien : « informe après réception » n'est pas un verbe, « les
 * habitants sans délai » n'est pas un groupe nominal. Les listes sont des classes fermées et disent ce qui est admis ; le reste réserve la règle.
 */
const OUTILS_DU_VERBE = new Set(
  'ne n pas point jamais plus que qu se s y le la les l lui leur doit doivent devra devront peut peuvent pourra pourront est sont être été a ont avoir ait aient soit soient sera seront sera était étaient'.split(
    ' ',
  ),
)
/** Verbes en plusieurs mots, qu'aucun mot seul ne dit. */
const LOCUTION =
  /(?<![\p{L}])(?:avoir effet|prend(?:re|ra)? effet|prennent effet|produi(?:re|t|sent) effet|produit d['’]effet|donner? lieu à rachat|a(?:voir)? lieu|ont lieu|a(?:voir)? droit|ont droit|fait l['’]objet|font l['’]objet)(?![\p{L}])/iu
export function groupeVerbal(t: string): boolean {
  const reste = t.replace(LOCUTION, ' ')
  const mots = [...reste.matchAll(/\p{L}+/gu)].map((m) => m[0].toLowerCase())
  const autres = mots.filter((m) => !OUTILS_DU_VERBE.has(m) && m !== 'd')
  // « Cessent d'avoir effet » : un verbe et sa locution. « Informe après réception » : trois mots, dont un seul est un verbe.
  return !/[\d,;:]/.test(t) && autres.length <= 1 && (autres.length === 1 || reste !== t)
}

/**
 * Un nom, ses adjectifs et ses compléments en « de ». Toute autre préposition, une relative ou une virgule peut porter un moment, un lieu ou une
 * condition : « la décision dont il est saisi sous trois jours » ne dit pas ce que qualifie le délai. « Que » (« ne … que le dossier ») et « à » ne sont admis qu'en tête (« au salarié »), et « à »
 * devant un renvoi (« prévus à l'article 3 »).
 */
const HORS_DU_NOM =
  /(?<![\p{L}])(?:après|avant|dès|depuis|pendant|durant|jusque?|lors|lorsque?|quand|si|sauf|hors|hormis|sans|sous|sur|dans|en|par|pour|avec|selon|suivant|moyennant|contre|entre|vers|chez|malgré|outre|parmi|envers|eu égard|tant|dont|qui|que|où|(?:au|aux|du|des)?(?:les?|la)?quel(?:le)?s?)(?![\p{L}])|(?<![\p{L}])(?:jusqu|lorsqu|qu)['’]|(?<=\s)(?:à|au|aux)(?![\p{L}])(?!\s+(?:l['’]|la |le |les )?(?:présente?s? |premier |deuxième |second |troisième )?(?:articles?|alinéas?|[LRDA]\. ?\d|[IVX]+(?![\p{L}])|\d+°))/iu
const TETE =
  /^(?:(?:à l['’]égard de|en faveur de|auprès de|que|seulement|uniquement|exclusivement)(?![\p{L}])|qu['’])/iu
/** « La décision le lendemain », « le rapport chaque année », « l'avis deux fois » : un second groupe, que ni « de », ni « et », ni une virgule ne joint. */
const DEUX_GROUPES =
  /(?<=[\p{L}\d)»]\s)(?<!(?<![\p{L}])(?:de|et|ou|ni|à|que|tous|toutes?|les?|la|ces?|ses|leurs|des|aux?|du)\s)(?:(?:les?|la|une?|ce|cet|cette|ces|chaque|tous|toute?s?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|\d+)(?![\p{L}\d°-])|l['’])/iu
export function groupeNominal(t: string): boolean {
  // « Il est interdit de sanctionner le salarié » : l'objet est un acte, avec son propre objet.
  const nom = t
    .trim()
    .replace(TETE, '')
    .replace(
      /^d(?:e\s+|['’])\p{L}+(?:er|ir|re)\s+(?=(?:les?|la|une?|des?|du|ce|cet|cette|ces|son|sa|ses|leurs?|tout|toute|tous)\s|l['’])/iu,
      '',
    )
  return !HORS_DU_NOM.test(nom) && !DEUX_GROUPES.test(nom)
}

/** Une assimilation ou une fiction ne vaut que dans un champ. Sans condition, la règle l'étendrait à tout le droit. */
export const sansChamp = (r: Regle): boolean =>
  r.genre === 'statut' &&
  !r.si &&
  /(?<![\p{L}])(?:assimilée?s?|considérée?s?|réputée?s?|regardée?s?|présumée?s?|tenue?s? pour)(?![\p{L}])/iu.test(
    r.acte?.verbe.t ?? '',
  )

/**
 * Manières qui décrivent la forme de l'acte et ne limitent ni quand, ni où, ni pour qui il vaut. Liste fermée dans le sens sûr : une manière absente
 * d'ici réserve la règle. Aucune seconde lecture ne confirme ce rôle, il ne peut donc pas servir à ranger une condition.
 */
const FORME_ACTE =
  /^(?:en public|publiquement|gratuitement|par écrit|par (?:un |une )?(?:arrêté|décret|ordonnance|délibération|décision|lettre)(?: (?!dans|sous|sur|lors|pour|après|avant|dès|pendant|durant|chez|vers|entre|à |au|si |en (?!conseil))[\p{L}'’-]+(?: en conseil d['’][ée]tat)?)*)$/iu

type Lieu = Zone & { s: string }

/**
 * Ce qui, dans la règle elle-même, rend compte de mots du texte : les rôles que la seconde lecture confirme, un lieu universel, la forme de l'acte, et
 * `calcules`, ses conditions, exceptions et mesures. Le moment, le lieu et la portée n'y sont pas : les citer ne change pas la réponse.
 */
export function comptes(r: Regle, segments: Segment[], calcules: Lieu[]): Lieu[] {
  const a = r.acte
  if (!a) return calcules
  const universel =
    a.lieu && /(?<![\p{L}])(?:chaque|tout|toute)(?![\p{L}])/iu.test(a.lieu.t) && pleins(a.lieu.t).length === 1
  const cites = [
    groupeVerbal(a.verbe.t) ? a.verbe : null,
    a.objet && groupeNominal(a.objet.t) ? a.objet : null,
    // L'essayeur ne relit qu'une personne : le destinataire s'il y en a un, sinon l'acteur. Un rôle que personne ne relit ne rend compte de rien.
    ...[
      a.beneficiaire,
      r.destinataire ?? (r.genre === 'statut' || r.genre === 'droit' ? null : a.acteur),
    ].filter((c) => c && groupeNominal(c.t)),
    universel ? a.lieu : null,
    a.maniere && FORME_ACTE.test(a.maniere.t) ? a.maniere : null,
  ]
  return [
    ...calcules,
    ...cites.flatMap((c) => {
      const z = c ? situer(c, segments) : ''
      return c && typeof z !== 'string' ? [{ ...z, s: c.s }] : []
    }),
  ]
}

/**
 * Phrase qui contient l'effet. Une fin n'est retenue que si rien ne permet d'en douter : un mot de deux lettres ou plus, un point, puis un mot
 * capitalisé qui n'est ni une initiale (« art. L. 243-4 ») ni un numéro (« chap. II »). Sinon les deux phrases restent réunies, ce qui ne peut que
 * réserver davantage.
 */
export function phrase(texte: string, z: Zone): Zone {
  const fins = [
    ...texte.matchAll(
      /(?<![\p{L}](?:art|al|chap|sect|par|réf|cf|div|tit|liv|not|resp))(?<=[\p{L}\d]{2}[)»]?)\s?\.\s+(?=«?\s*(?:\p{Lu}\p{Ll}+|\p{Lu}['’]\p{L}|[AÀ]\s))/gu,
    ),
  ].map((m) => m.index + m[0].length)
  return {
    debut: Math.max(0, ...fins.filter((f) => f <= z.debut)),
    fin: Math.min(texte.length, ...fins.filter((f) => f >= z.fin)),
  }
}

/**
 * « Le débiteur étant assimilé à l'employeur » précise la phrase qui porte ce participe (« les articles s'appliquent au recouvrement »). Détachée
 * d'elle, l'assimilation vaudrait partout.
 */
export const participe = (r: Regle): boolean =>
  /^(?:(?:ne|se|en)\s+|[ns]['’])?\p{L}+ant(?![\p{L}])/iu.test(r.acte?.verbe.t ?? '')

/**
 * « Les statuts sont modifiés après agrément » : modifier exige l'agrément, qui n'oblige pas à modifier. « Après autorisation, le maire informe les
 * habitants » : l'autorisation déclenche le devoir. Les mêmes mots, deux dépendances : la forme ne tranche pas, la règle reste réservée.
 */
export const PREALABLE =
  /^(?:(?:après|sur|avec|sous réserve d['’e])\s*|préalablement à\s+)(?:(?:l|d)['’]|(?:les?|la|une?|du|des)\s+)?(?:agréments?|accords?|autorisations?|avis|approbations?|consultations?|homologations?|visas?)(?![\p{L}])/iu

/**
 * Rôle de l'effet que ces mots nomment en entier, `null` sinon. Nier un objet ou un bénéficiaire fait d'un seul nom (« au commerçant »), ou un lieu
 * universel (« dans chaque département »), parle d'un autre acte. Tout le reste peut être une condition que la règle a perdue : « au salarié de
 * nuit », « au salarié étranger », « dans les communes de montagne », « en période de crue ». L'essai garde alors tout son poids.
 */
export function roleNomme(
  r: Regle,
  c: Citation,
  segments: Segment[],
): 'objet' | 'beneficiaire' | 'lieu' | null {
  const z = situer(c, segments)
  if (typeof z === 'string') return null
  for (const role of ['objet', 'beneficiaire', 'lieu'] as const) {
    const cite = r.acte?.[role]
    const y = cite && situer(cite, segments)
    if (!cite || !y || typeof y === 'string' || cite.s !== c.s) continue
    const nomme = pleins(cite.t)
    const universel = /(?<![\p{L}])chaque(?![\p{L}])/iu.test(cite.t)
    // Un seul nom, rien d'autre : ni complément, ni adjectif, ni négation, ni quantité.
    if (nomme.length !== 1 || porteurs(sansDans(cite.t)).length > (universel ? 2 : 1)) continue
    if (role === 'lieu' && !universel) continue
    const debut = y.debut + (nomme[0]?.index ?? 0)
    if (debut >= z.debut && debut < z.fin && porteurs(sansDans(c.t)).length <= (universel ? 2 : 1))
      return role
  }
  return null
}

/** « Son dossier » et « cette décision » disent lequel : possessifs et démonstratifs comptent. */
const ARTICLE = /^(?:les?|la|l|une?|des?|du|d|aux?|à)$/iu
const sansDans = (t: string) => t.replace(/^(?:dans|en|sur)\s+/iu, '')
/** Mots qui portent un sens : noms, verbes, et aussi « et », « ou », « ni », négations, nombres et quantités. */
const porteurs = (t: string) => [...t.matchAll(/[\p{L}\d]+/gu)].filter((m) => !ARTICLE.test(m[0]))
const nu = (m: string) => m.toLowerCase().replace(/[sx]$/, '')

export type RoleLu = 'verbe' | 'objet' | 'beneficiaire'
/**
 * Compare l'acte de la règle à celui qu'une lecture indépendante du texte y voit. La forme ne dit pas qui reçoit et ce qui est donné : seule
 * cette seconde lecture le confirme. Les deux citent le même texte : on compare des passages, pas des sacs de mots. « Le conjoint ou le
 * créancier » n'est pas « le conjoint et le créancier ». Une citation introuvable ne confirme rien.
 * `autre` : un rôle nomme autre chose. `incertain` : absent, introuvable, ou plus large d'un côté que de l'autre.
 */
export function comparerActes(
  a: Acte,
  lu: Partial<Record<RoleLu, Citation | null>>,
  segments: Segment[],
): { accord: 'meme' | 'autre' | 'incertain'; role?: RoleLu } {
  let doute: RoleLu | undefined
  for (const role of ['verbe', 'objet', 'beneficiaire'] as const) {
    const [x, y] = [a[role] ?? null, lu[role] ?? null]
    if (!x && !y) continue
    if (!x || !y) {
      doute ??= role
      continue
    }
    const [p, q] = [situer(x, segments), situer(y, segments)]
    if (typeof p === 'string' || typeof q === 'string') {
      doute ??= role
      continue
    }
    // Le genre porte « doit » et « peut » : le verbe se compare par ses mots pleins, et par ses opérateurs, plus bas.
    const sens = (t: string) =>
      (role === 'verbe' ? pleins(t) : porteurs(t)).filter((w) => !operateurs(w[0]).length)
    const [m, n] = [sens(x.t), sens(y.t)]
    // « Ils sont modifiés » : un pronom ne nomme rien. Il ne contredit pas, et ne confirme pas.
    if (!pleins(x.t).length || !pleins(y.t).length) {
      doute ??= role
      continue
    }
    if (!pleins(x.t).some((u) => pleins(y.t).some((v) => nu(u[0]) === nu(v[0]))))
      return { accord: 'autre', role }
    const memePlace =
      x.s === y.s &&
      m.every((u) => p.debut + u.index >= q.debut && p.debut + u.index < q.fin) &&
      n.every((v) => q.debut + v.index >= p.debut && q.debut + v.index < p.fin)
    // Les mêmes mots ailleurs dans le texte (« la décision » du maire, puis celle du préfet) ne nomment pas forcément la même chose.
    if (!memePlace) doute ??= role
  }
  // « Ne … que » peut être cité d'un côté avec le verbe, de l'autre avec l'objet : seule compte sa place dans le texte.
  const places = (l: (Citation | null | undefined)[]) =>
    l
      .flatMap((c) => {
        const z = c ? situer(c, segments) : null
        return c && z && typeof z !== 'string'
          ? operateurs(c.t).map((o) => `${c.s}:${z.debut + o.index}`)
          : []
      })
      .sort()
      .join()
  if (places([a.verbe, a.objet, a.beneficiaire]) !== places([lu.verbe, lu.objet, lu.beneficiaire]))
    doute ??= 'verbe'
  return doute ? { accord: 'incertain', role: doute } : { accord: 'meme' }
}
