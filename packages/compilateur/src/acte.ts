/**
 * Un effet, un acte. L'épreuve du 27/12/2026 (#1667) a admis « Il peut être créé », sans dire quoi, et réuni deux obligations sous une seule
 * réponse. Les essais passaient : ils demandaient la même étiquette. Ces contrôles n'ont besoin ni d'essai ni de modèle.
 */
import type { Acte, Citation, Regle } from './contrat.ts'
import { restreint } from './personne.ts'
import { type Segment, situer, type Zone } from './source.ts'

/** Modaux, auxiliaires, pronoms et mots de liaison : seuls, ils ne disent ni ce qui est fait, ni sur quoi. */
const CREUX = new Set(
  'à a ai ainsi au aucun aucune aussi autre autres aux avoir avec c ce ceci cela celle celles celui ceux ces cet cette ci comme dans de des dessous dessus doit doivent du elle elles en entre est et être été eux fait faire font il ils j l la là le les leur leurs lui m même mêmes n ne ni nous on ont ou par pas pendant peut peuvent pour pourra pourront pouvoir près qu quant que quel quelle quelles quels qui quoi s sa sans se sera seront ses soi soient soit son sont sous sur t tel telle telles tels tous tout toute toutes très un une y notamment suivant suivante suivantes suivants article articles alinéa alinéas'.split(
    ' ',
  ),
)
const pleins = (t: string) =>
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
  /(?<![\p{L}])(?:est|sont|être|été|sera|seront|se|s'|a lieu|ont lieu|cessent?|entraînent?|comprend|comprennent)(?![\p{L}])/iu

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
    if (objet.s === verbe.s && objet.debut < verbe.debut && !SUJET_AVANT.test(acte.verbe.t))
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

/** Mots qui restreignent ce qu'ils accompagnent : « ayant accompli le stage », « qui réside en France », « licencié ». Une condition. */
const RESTRICTION =
  /(?<![\p{L}])(?:qui|que|qu'|dont|où|lorsque|si|sauf|ayant|étant|sans|non|ne|moins|plus|seule?s?|uniquement|inscrite?s?|soumis|soumise?s?|admis|admise?s?|compris|comprise?s?|atteinte?s?|issue?s?|reconnue?s?|titulaires?)(?![\p{L}])/iu
const PARTICIPE = /(?<![\p{L}])\p{L}{3,}(?:ée?s?|ante?s?)(?![\p{L}])/giu
/** Noms qui ont la forme d'un participe, et renvois, qui désignent sans restreindre. */
const NOM =
  /^(?:sociétés?|autorités?|unités?|qualités?|activités?|collectivités?|indemnités?|communautés?|comités?|santé|sécurité|solidarité|salariée?s?|enfants?|assistante?s?|montants?|journées?|années?|durées?|entrées?|arrivées?|arrêtés?|députée?s?|déléguée?s?|marchés?|congés?|clés?|avant|pendant|durant|suivant|étudiante?s?|dirigeante?s?|représentante?s?|mentionnée?s?|visée?s?|prévue?s?|définie?s?|dénommée?s?)$/iu
export const restrictif = (t: string) =>
  RESTRICTION.test(t) || [...t.matchAll(PARTICIPE)].some((m) => !NOM.test(m[0]))

/**
 * Rôle de l'effet que ces mots nomment en entier, `null` sinon. Un cas où l'acte porte sur un autre objet, ailleurs ou à un autre moment
 * n'est pas un cas où une condition manque : c'est un autre acte, que la règle ne vise pas. Nier une partie du rôle, ou un objet ou un
 * bénéficiaire qualifié (« le salarié étranger »), peut révéler une condition oubliée : l'essai garde alors tout son poids.
 */
export function roleNomme(r: Regle, c: Citation, segments: Segment[]): string | null {
  if (restrictif(c.t)) return null
  const z = situer(c, segments)
  if (typeof z === 'string') return null
  const texte = segments.find((s) => s.id === c.s)?.texte ?? ''
  for (const role of ['objet', 'beneficiaire', 'lieu', 'moment'] as const) {
    const cite = r.acte?.[role]
    const y = cite && situer(cite, segments)
    if (!cite || !y || typeof y === 'string' || cite.s !== c.s) continue
    const mots = pleins(texte.slice(y.debut, y.fin)).map((m) => y.debut + m.index)
    if (!mots.length || !mots.every((m) => m >= z.debut && m < z.fin)) continue
    if (pleins(c.t).length !== mots.length) continue
    // Un nom et son complément court désignent (« le comité d'entreprise ») ; un nom et un adjectif peuvent restreindre.
    if ((role === 'objet' || role === 'beneficiaire') && restreint(cite.t)) continue
    return role
  }
  return null
}

/** Mots pleins d'un rôle, sans modal ni article : « doit délivrer » et « délivrer » disent le même acte. */
const mots = (c: Citation | null | undefined) =>
  c ? pleins(c.t).map((m) => m[0].toLowerCase().replace(/[sx]$/, '')) : []

/**
 * Compare l'acte de la règle à celui qu'une lecture indépendante du texte y voit. La forme ne dit pas qui reçoit et ce qui est donné : seule
 * cette seconde lecture le confirme. `autre` : un rôle nomme autre chose. `incertain` : l'un des deux en dit plus que l'autre.
 */
export function comparerActes(
  a: Acte,
  lu: Partial<Record<'verbe' | 'objet' | 'beneficiaire', Citation | null>>,
): { accord: 'meme' | 'autre' | 'incertain'; role?: 'verbe' | 'objet' | 'beneficiaire' } {
  let doute: 'verbe' | 'objet' | 'beneficiaire' | undefined
  for (const role of ['verbe', 'objet', 'beneficiaire'] as const) {
    const [x, y] = [new Set(mots(a[role])), new Set(mots(lu[role]))]
    if (!x.size && !y.size) continue
    if (x.size && y.size && ![...x].some((m) => y.has(m))) return { accord: 'autre', role }
    if (x.size !== y.size || [...x].some((m) => !y.has(m))) doute ??= role
  }
  return doute ? { accord: 'incertain', role: doute } : { accord: 'meme' }
}
