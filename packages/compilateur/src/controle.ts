/** Contrôles sans modèle : citations, types, constantes, conditions et renvois que la proposition aurait laissés de côté. */
import { poseUneRegle } from '@bugdeloi/core/fiche'
import { comptes, defautsActe, PREALABLE, participe, phrase, pleins, sansChamp } from './acte.ts'
import {
  booleens,
  type Citation,
  citationsDe,
  type Diagnostic,
  faitsDe,
  mesuresDe,
  type Proposition,
  type Regle,
} from './contrat.ts'
import { garde, Incompatible, typer, typerFormule } from './logique.ts'
import {
  chevauchement,
  constantesDuTexte,
  lireConstante,
  nuances,
  ouvertures,
  type Segment,
  type Source,
  situer,
  type Zone,
} from './source.ts'

const zone = (c: Citation, s: Segment[]): (Zone & { s: string }) | null => {
  const z = situer(c, s)
  return typeof z === 'string' ? null : { ...z, s: c.s }
}

/** Un jour ouvrable n'est pas un jour : cette unité, que rien ne calcule encore, n'est jamais simplifiée en silence. */
const QUALIFIE = /^\s*(?:ouvrables?|ouvrés?|francs?|révolus?)(?![\p{L}])/iu
const MINIMUM =
  /(?<![\p{L}])(?:au moins|au minimum|minimum|minimale?|ne peu(?:t|vent)[^.;]{0,40} inférieure?s?|pas inférieure?s?)(?![\p{L}])/iu
const MAXIMUM =
  /(?<![\p{L}])(?:au plus|au maximum|maximum|maximale?|excéder|dépasser|dans la limite|jusqu'à|ne peu(?:t|vent)[^.;]{0,40} supérieure?s?|pas supérieure?s?)(?![\p{L}])/iu

const RESERVE = /(?<![\p{L}])sous (?:la |les |toutes? )?réserves?(?![\p{L}])/iu

const ANAPHORE =
  /(?<![\p{L}])(?:(?:dans|en)\s+(?:(?:tous|toutes|ces?|cet|cette|les?|la|un|une|chaque|pareil|tel|tels|de tels|deux|trois|premier|second|dernier|autres?|seuls?|mêmes?)\s+)+(?:cas|hypothèses?|conditions?|circonstances?)|à ce titre)(?![\p{L}])/giu

export function segmentsDe(r: Regle, p: Proposition): string[] {
  return [...new Set(citationsDe(r, p.faits).map((c) => c.s))]
}

/** Tous les défauts qu'un contrôle sans modèle peut relever. Un lot ne peut en citer aucun autre. */
export const CODES = [
  'FACULTE',
  'FAIT',
  'CITATION',
  'CONSTANTE',
  'UNITE',
  'BORNE',
  'TYPE',
  'AMBIGU',
  'RENVOI',
  'NON_LU',
  'STATUT',
  'EXCLUSION',
  'CONSTANTE_OUBLIEE',
  'NUANCE_OUBLIEE',
  'CONDITION_OUBLIEE',
  'MOT_OUBLIE',
  'EFFET_LARGE',
  'EFFET_INCOMPLET',
  'ACTES_REUNIS',
  'FORME_DOUTEUSE',
  'NON_CALCULE',
  'PORTEE_PERDUE',
  'PREALABLE',
] as const

export function controler(p: Proposition, source: Source, segments: Segment[]): Diagnostic[] {
  const out: Diagnostic[] = []
  const faits = new Map(p.faits.map((f) => [f.id, f]))
  const dire = (code: (typeof CODES)[number], message: string, ou: { regle?: string; segment?: string }) =>
    out.push({ code, message, ...ou })

  for (const r of p.regles) {
    const ou = { regle: r.cle }
    for (const id of faitsDe(r)) {
      const f = faits.get(id)
      if (
        f?.nature === 'oui_non' &&
        /(?<![\p{L}])(?:peut|peuvent|pourra|pourront)(?![\p{L}])/iu.test(f.cite.t)
      )
        dire(
          'FACULTE',
          `« ${f.cite.t} » est une faculté, toujours vraie : cite le fait lui-même, ou fais-en une règle`,
          ou,
        )
    }
    const inconnus = faitsDe(r).filter((id) => !faits.has(id))
    for (const id of inconnus) dire('FAIT', `fait « ${id} » non déclaré`, ou)
    if (inconnus.length) continue
    for (const c of citationsDe(r, p.faits)) {
      const z = situer(c, segments)
      if (typeof z === 'string') dire('CITATION', z, ou)
    }
    const autres = [...(r.destinataire ? [r.destinataire] : []), ...mesuresDe(r)]
    for (const id of faitsDe(r)) autres.push(...[faits.get(id)?.cite ?? []].flat())
    for (const d of defautsActe(
      r,
      segments,
      autres.flatMap((c) => zone(c, segments) ?? []),
    ))
      dire(d.code, d.message, ou)
    const calcules = [...mesuresDe(r), ...faitsDe(r).flatMap((id) => faits.get(id)?.cite ?? [])]
    if (r.genre !== 'valeur') {
      // Un autre acte de la phrase peut dire ses propres mots. Une valeur, une condition ou un moment d'ailleurs peuvent valoir aussi pour celui-ci.
      const autresActes = p.regles.flatMap((x) =>
        x.cle !== r.cle && x.genre !== 'valeur' ? comptes(x, segments, []) : [],
      )
      const siennes = comptes(
        r,
        segments,
        calcules.flatMap((x) => zone(x, segments) ?? []),
      )
      const ze = zone(r.effet, segments)
      const t = segments.find((s) => s.id === ze?.s)?.texte ?? ''
      const omis = ze
        ? motsOublies(
            t,
            ze,
            // « Si », « sauf », « toutefois » : CONDITION_OUBLIEE vérifie déjà que ce qu'ils ouvrent est repris.
            [...[...siennes, ...autresActes].filter((x) => x.s === ze.s), ...ouvertures(t)],
            phrase(t, ze),
          ).filter((m) => pleins(m).length)
        : []
      // « Dans ce cas », « à ce titre » : des mots de liaison qui renvoient à une condition posée ailleurs. Un nombre n'est pas un mot, mais il compte.
      if (ze) {
        const bornes = phrase(t, ze)
        const libre = (debut: number, fin: number) =>
          debut >= bornes.debut &&
          fin <= bornes.fin &&
          ![...siennes, ...autresActes].some((k) => k.s === ze.s && k.debut <= debut && k.fin >= fin)
        const portes = ouvertures(t)
        for (const m of t.matchAll(ANAPHORE))
          if (
            libre(m.index, m.index + m[0].length) &&
            !portes.some((o) => o.debut < m.index + m[0].length && o.fin > m.index)
          )
            omis.push(m[0])
        const s = segments.find((x) => x.id === ze.s)
        for (const n of s ? constantesDuTexte(s) : [])
          if (
            n.debut >= bornes.debut &&
            n.debut < bornes.fin &&
            ![...siennes, ...autresActes].some((k) => k.s === ze.s && chevauchement(k, n) > 0)
          )
            omis.push(n.texte)
      }
      // Un rôle peut citer un autre segment que l'effet.
      const ailleurs = [r.acte?.moment, r.acte?.lieu, r.acte?.maniere].flatMap((c) => {
        const z = c && c.s !== r.effet.s ? zone(c, segments) : null
        return c && z && !siennes.some((k) => k.s === z.s && k.debut <= z.debut && k.fin >= z.fin)
          ? [c.t]
          : []
      })
      const champ = sansChamp(r) ? [r.acte?.verbe.t ?? ''] : []
      for (const m of [...(omis.length ? [omis.join(' ')] : []), ...ailleurs, ...champ])
        dire(
          'NON_CALCULE',
          `« ${m} » porte sur cet effet, mais la réponse n'en dépend pas : fais-en une condition si le texte le permet`,
          ou,
        )
    }
    if (participe(r))
      dire(
        'PORTEE_PERDUE',
        `« ${r.acte?.verbe.t} » dépend de la phrase qui le contient : seule, cette règle vaudrait hors de ce cas`,
        ou,
      )
    if (r.genre === 'obligation' && r.si)
      for (const id of booleens(r.si)) {
        const t = faits.get(id)?.cite.t
        if (t && PREALABLE.test(t))
          dire(
            'PREALABLE',
            `« ${t} » : exigé pour agir, ou déclencheur du devoir ? La forme ne le dit pas`,
            ou,
          )
      }
    for (const c of mesuresDe(r))
      if (!lireConstante(c.t))
        dire('CONSTANTE', `« ${c.t} » : cite le nombre et son unité, sans autre mot`, ou)
    for (const c of mesuresDe(r)) {
      const z = zone(c, segments)
      const suite = z && segments.find((s) => s.id === c.s)?.texte.slice(z.fin)
      if (suite && QUALIFIE.test(suite))
        dire(
          'UNITE',
          `« ${c.t}${QUALIFIE.exec(suite)?.[0]} » : cette unité n'est pas prise en charge, le segment est non_formalisable pour cette règle`,
          ou,
        )
    }
    if (r.calcul && r.borne !== 'minimum' && r.borne !== 'maximum')
      for (const c of [r.effet, ...mesuresDe({ ...r, si: null, sauf: [] })]) {
        const z = zone(c, segments)
        const t = segments.find((s) => s.id === c.s)?.texte ?? ''
        const autour = z ? t.slice(Math.max(0, z.debut - 40), z.fin + 30) : ''
        if (MINIMUM.test(autour) || MAXIMUM.test(autour)) {
          dire(
            'BORNE',
            `« ${autour} » pose une limite : écris "borne":"minimum" ou "maximum", ou explique la condition`,
            ou,
          )
          break
        }
      }
    if (r.calcul && r.borne && r.borne !== 'exacte') {
      const z = zone(mesuresDe({ ...r, si: null, sauf: [] })[0] ?? r.effet, segments)
      const t = z
        ? (segments.find((s) => s.id === z.s)?.texte ?? '').slice(Math.max(0, z.debut - 40), z.fin + 30)
        : ''
      const [bas, haut] = [MINIMUM.test(t), MAXIMUM.test(t)]
      if (bas !== haut && (r.borne === 'minimum') !== bas)
        dire('BORNE', `« ${t} » pose un ${bas ? 'minimum' : 'maximum'}, pas un ${r.borne}`, ou)
    }
    try {
      typerFormule(garde(r), faits)
      if (r.calcul) typer(r.calcul, faits)
    } catch (e) {
      if (!(e instanceof Incompatible)) throw e
      dire('TYPE', e.message, ou)
    }
    for (const i of r.incertitudes) dire('AMBIGU', `« ${i.cite.t} » : ${i.lectures.join(' / ')}`, ou)
    // Une réserve peut adapter la règle sans l'écarter, et renvoie presque toujours à un autre texte : son effet est inconnu.
    for (const s of segments)
      if (segmentsDe(r, p).includes(s.id) && RESERVE.test(s.texte))
        dire('RENVOI', 'une réserve accompagne cette règle, et son effet n’est pas établi', ou)
    if (source.note) dire('RENVOI', 'LEGI joint à cette version une note qui n’est pas lue', ou)
    for (const v of renvoisDe(r, p, source))
      if (!v.cibles.length) dire('RENVOI', `« ${v.texte} » ne mène à aucune version de LEGI lue`, ou)
  }

  // Ce que le texte dit et que la proposition ne reprend pas.
  for (const s of segments) {
    const lecture = p.segments.find((x) => x.s === s.id)
    const regles = p.regles.filter((r) => segmentsDe(r, p).includes(s.id))
    const ou = { segment: s.id }
    if (!lecture) {
      dire('NON_LU', 'segment absent de la proposition', ou)
      continue
    }
    if ((lecture.statut === 'regle') !== regles.length > 0) {
      dire(
        'STATUT',
        regles.length
          ? `une règle cite ce segment classé « ${lecture.statut} »`
          : 'segment classé « regle » sans règle',
        ou,
      )
      continue
    }
    if (lecture.statut === 'sans_effet' && poseUneRegle(s.texte))
      dire('EXCLUSION', 'classé sans effet, mais ses mots posent souvent une règle : à relire', ou)
    if (lecture.statut !== 'regle') continue
    const zones = (l: Citation[]) => l.map((c) => zone(c, segments)).filter((z) => z?.s === s.id) as Zone[]
    // Un nombre placé dans une incertitude déclarée est visible, et sa règle ne sera pas admise.
    const mesures = zones(regles.flatMap((r) => [...mesuresDe(r), ...r.incertitudes.map((i) => i.cite)]))
    for (const c of constantesDuTexte(s))
      if (!mesures.some((m) => chevauchement(m, c) > 0))
        dire('CONSTANTE_OUBLIEE', `« ${c.texte} » n'est repris par aucune règle`, ou)
    const conditions = zones(
      regles.flatMap((r) => [
        ...faitsDe(r).flatMap((id) => faits.get(id)?.cite ?? []),
        ...mesuresDe(r),
        ...r.incertitudes.map((i) => i.cite),
      ]),
    )
    const exceptions = zones(regles.flatMap((r) => r.sauf.map((e) => e.cite)))
    // Une dérogation peut aussi être une règle à part, dont l'effet suit le mot.
    const effets = zones(regles.map((r) => r.effet))
    const portees = zones(regles.flatMap((r) => citationsDe(r, p.faits)))
    for (const o of nuances(s.texte))
      if (!portees.some((z) => z.debut < o.fin + 3 && z.fin > o.debut))
        dire('NUANCE_OUBLIEE', `« ${s.texte.slice(o.debut, o.fin + 50)}… » n'est porté par aucune règle`, ou)
    const portes = ouvertures(s.texte)
    for (const [i, o] of portes.entries()) {
      // Chaque mot de condition répond de ce qui le suit, jusqu'au prochain : « si A et lorsque B » pose deux conditions.
      const suivante = portes.slice(i + 1).find((x) => /\p{L}{3}/u.test(s.texte.slice(o.fin, x.debut)))
      const borne = Math.min(o.fin + 90, suivante ? suivante.debut - 1 : Number.POSITIVE_INFINITY)
      const proche = (z: Zone) =>
        (z.debut >= o.debut && z.debut <= borne) || (z.debut < o.fin && z.fin > o.debut)
      const ok = conditions.some(proche) || exceptions.some(proche) || (o.exception && effets.some(proche))
      if (!ok)
        dire(
          'CONDITION_OUBLIEE',
          `« ${s.texte.slice(o.debut, o.fin + 60)}… » n'est repris par aucune condition`,
          ou,
        )
    }
    for (const r of regles) {
      const z = zone(r.effet, segments)
      if (z?.s !== s.id) continue
      const dedans = ouvertures(s.texte).find((o) => o.debut >= z.debut && o.debut < z.fin)
      if (dedans)
        dire(
          'EFFET_LARGE',
          `l'effet cité contient « ${dedans.mot} » : arrête l'effet avant la condition, et place-la dans si ou sauf`,
          { regle: r.cle },
        )
      const l = motsOublies(s.texte, z, portees)
      if (l.length)
        dire(
          'MOT_OUBLIE',
          `« ${l.join(' ')} », dans la même proposition que « ${r.effet.t} », n'est repris par aucune citation : condition, personne, objet ou effet plus long`,
          { regle: r.cle },
        )
    }
    for (const z of [...conditions, ...exceptions])
      for (const v of coordonnes(s.texte, z))
        if (!portees.some((x) => chevauchement(x, v) > 0))
          dire(
            'CONDITION_OUBLIEE',
            `« ${s.texte.slice(v.debut, v.fin)} », joint à « ${s.texte.slice(z.debut, z.fin)} », n'est repris par aucune règle`,
            ou,
          )
  }
  return out
}

/** Mots de liaison, numéros et renvois : les renvois sont suivis par LEGI, pas par les citations. */
const LIAISON = new Set(
  'le la les l un une tout toute tous toutes chaque au aux ce cet cette ces son sa ses leur leurs de du des d en cas si lorsque lorsqu quand est sont a ont été être par pour à dans sur que qu qui il elle ils elles et ou ne n se s y doit doivent peut peuvent dont ainsi notamment également moins plus égal égale égaux égales augmenté augmentée diminué diminuée supérieur supérieure inférieur inférieure toutefois celui celle ceux celles ci là prévu prévue prévus prévues mentionné mentionnée mentionnés mentionnées visé visée visés visées défini définie définis définies article articles alinéa alinéas premier deuxième troisième quatrième code chapitre titre section livre'.split(
    ' ',
  ),
)
const DE_CE_TEXTE =
  /^présente?s? (?:codes?|articles?|chapitres?|titres?|sections?|livres?|alinéas?|décrets?|lois?|paragraphes?|parties?)/iu
/** Mots pleins de la proposition où se trouve l'effet, qu'aucune règle ne cite. La virgule et le deux-points la bornent. */
function motsOublies(t: string, z: Zone, portees: Zone[], bornes?: Zone): string[] {
  const debut =
    bornes?.debut ?? Math.max(...[',', ';', ':', '. '].map((x) => t.lastIndexOf(x, z.debut - 1) + 1), 0)
  const suite = t.slice(z.fin).search(/[,;:]|\.(?:\s|$)/u)
  const fin = bornes?.fin ?? (suite < 0 ? t.length : z.fin + suite)
  return [...t.slice(debut, fin).matchAll(/[\p{L}\d]+(?:-[\p{L}\d]+)*/gu)]
    .filter((m) => {
      const a = debut + m.index
      const b = a + m[0].length
      return (
        !LIAISON.has(m[0].toLowerCase()) &&
        !DE_CE_TEXTE.test(t.slice(a, b + 14)) &&
        !/^(?:[IVX]+|[A-Z]|[a-z]|(?:[LRDA]-?)?\d[\d-]*|\p{L}-\p{L})$/u.test(m[0]) &&
        !portees.some((x) => x.debut <= a && x.fin >= b)
      )
    })
    .map((m) => m[0])
}

const APRES =
  /^\s*(?:,?\s*(?:et\/ou|ou bien|ou|et|ni)(?![\p{L}])|,(?=\s*(?:de|du|des)\s|\s*d'))\s*([^,;.:]*[\p{L}\d])/iu
const AVANT =
  /(?<![\p{L}])(?:ou|et|ni)\s+(?:(?:de|du|des|la|le|les|un|une|par|à|au|aux|pour|en cas de)\s+|[dl]')*$/iu
/** Ce que « ou », « et » ou une énumération joint à une condition citée : « faute grave ou de fraude » nomme deux cas. */
function coordonnes(t: string, z: Zone): Zone[] {
  const l: Zone[] = []
  const a = APRES.exec(t.slice(z.fin))
  if (a?.[1]) l.push({ debut: z.fin + a[0].length - a[1].length, fin: z.fin + a[0].length })
  const tete = t.slice(0, z.debut)
  const b = AVANT.exec(tete)
  if (b) {
    const phrase = Math.max(...[',', ';', '.', ':'].map((x) => tete.lastIndexOf(x, b.index - 1) + 1))
    const debut = Math.max(phrase, ...ouvertures(tete.slice(0, b.index)).map((o) => o.fin))
    if (/\p{L}/u.test(tete.slice(debut, b.index))) l.push({ debut, fin: b.index })
  }
  return l
}

/** Renvois des segments dont une règle dépend. Le texte les donne : l'agent ne peut ni en oublier ni en ajouter. */
export const renvoisDe = (r: Regle, p: Proposition, source: Source) => {
  const s = segmentsDe(r, p)
  return source.renvois.filter((v) => s.includes(v.segment))
}

/** Diagnostics qui empêchent d'admettre une règle : les siens, et ceux des segments qu'elle cite. */
export const bloquants = (r: Regle, p: Proposition, l: Diagnostic[]) => {
  const s = segmentsDe(r, p)
  return l.filter((d) => d.regle === r.cle || (d.segment !== undefined && s.includes(d.segment)))
}
