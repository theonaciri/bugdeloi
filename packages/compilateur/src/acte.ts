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

/** Second verbe joint au premier : « à siéger … et à remplacer », « crée ou supprime », « ni annuler ». */
const SECOND_ACTE =
  /(?<![\p{L}])(?:et|ou|ni|puis)\s+(?:(?:à|de|d'|ne|n'|se|s'|en|y|les?|la|l'|leur|lui)\s*)*(?:(?:doi(?:t|vent)|peu(?:t|vent)|est|sont|a|ont|sera|seront)(?![\p{L}])|\p{L}{2,}(?:er|ir|dre|tre|ire|ure)(?![\p{L}]))/iu
/** Noms qui ont la forme d'un infinitif. */
const NOMS =
  /(?:et|ou|ni|puis)\s+(?:(?:de|d'|les?|la|l')\s*)*(?:particulier|premier|dernier|dossier|loyer|foyer|courrier|atelier|métier|papier|calendrier|immobilier|mobilier|financier|hospitalier|avenir|loisir|plaisir|souvenir|registre|titre|centre|ministre|maître|lettre|mesure|procédure|nature|structure|facture|signature|fermeture|ouverture|couverture|fourniture|agriculture|culture|voiture|préfecture|autre|contre|notre|votre|ordre|cadre|gendre|moindre|territoire|salaire|honoraire|bénéficiaire|titulaire|propriétaire|locataire|supplémentaire|complémentaire|judiciaire|solidaire|partenaire|maire|affaire|horaire|commissaire|notaire)s?(?![\p{L}])/iu

export const ROLES = ['verbe', 'objet', 'beneficiaire', 'lieu', 'moment', 'maniere'] as const

export const citationsActe = (a: Acte | null | undefined): Citation[] =>
  a ? ROLES.flatMap((r) => a[r] ?? []) : []

/** Défauts d'un effet, `null` si l'effet dit un acte et un seul. `portees` : ce que la règle cite d'autre, personne et conditions. */
export function defautsActe(
  r: Regle,
  segments: Segment[],
  portees: (Zone & { s: string })[],
): { code: 'EFFET_INCOMPLET' | 'ACTES_REUNIS'; message: string }[] {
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
  const zone = (c: Citation) => {
    const z = situer(c, segments)
    return typeof z === 'string' ? null : { ...z, s: c.s }
  }
  const [effet, verbe, objet] = [zone(r.effet), zone(acte.verbe), acte.objet && zone(acte.objet)]
  // Une citation introuvable a déjà son diagnostic.
  if (!effet || !verbe || (acte.objet && !objet)) return []
  if (verbe.s !== effet.s || verbe.debut < effet.debut || verbe.fin > effet.fin)
    return incomplet(`« ${acte.verbe.t} » n'est pas dans l'effet cité`)
  if (acte.objet && objet && verbe.s === objet.s && verbe.debut < objet.fin && objet.debut < verbe.fin)
    return incomplet(`« ${acte.objet.t} » recouvre le verbe : un mot n'a qu'un rôle`)
  const texte = segments.find((s) => s.id === effet.s)?.texte ?? ''
  const reunis = (t: string) => [
    {
      code: 'ACTES_REUNIS' as const,
      message: `« ${t.trim()} » est un second acte : fais-en une autre règle, avec ses propres conditions`,
    },
  ]
  if (/(?<![\p{L}])(?:et|ou|ni)(?![\p{L}])|,/iu.test(acte.verbe.t)) return reunis(acte.verbe.t)
  for (const c of [r.effet, ...citationsActe(acte)]) {
    const m = SECOND_ACTE.exec(c.t)
    if (m && !NOMS.test(c.t.slice(m.index))) return reunis(c.t.slice(m.index, m.index + 60))
  }
  // Dans l'effet, chaque mot plein a un rôle. Celui qui n'en a pas est un second acte, un second objet ou une condition.
  const zones = [...citationsActe(acte).flatMap((c) => zone(c) ?? []), ...portees].filter(
    (z) => z.s === effet.s,
  )
  const seuls = pleins(texte.slice(effet.debut, effet.fin)).filter((m) => {
    const a = effet.debut + m.index
    return !zones.some((z) => z.debut <= a && z.fin >= a + m[0].length)
  })
  return seuls.length
    ? incomplet(
        `« ${seuls.map((m) => m[0]).join(' ')} » n'a aucun rôle dans l'effet : objet, bénéficiaire, lieu, moment, manière, ou autre règle`,
      )
    : []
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
