/** Contrôles sans modèle : citations, types, constantes, conditions et renvois que la proposition aurait laissés de côté. */
import { poseUneRegle } from '@bugdeloi/core/fiche'
import {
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

export function segmentsDe(r: Regle, p: Proposition): string[] {
  return [...new Set(citationsDe(r, p.faits).map((c) => c.s))]
}

export function controler(p: Proposition, source: Source, segments: Segment[]): Diagnostic[] {
  const out: Diagnostic[] = []
  const faits = new Map(p.faits.map((f) => [f.id, f]))
  const dire = (code: string, message: string, ou: { regle?: string; segment?: string }) =>
    out.push({ code, message, ...ou })

  for (const r of p.regles) {
    const ou = { regle: r.cle }
    const inconnus = faitsDe(r).filter((id) => !faits.has(id))
    for (const id of inconnus) dire('FAIT', `fait « ${id} » non déclaré`, ou)
    if (inconnus.length) continue
    for (const c of citationsDe(r, p.faits)) {
      const z = situer(c, segments)
      if (typeof z === 'string') dire('CITATION', z, ou)
    }
    for (const c of mesuresDe(r))
      if (!lireConstante(c.t))
        dire('CONSTANTE', `« ${c.t} » : cite le nombre et son unité, sans autre mot`, ou)
    try {
      typerFormule(garde(r), faits)
      if (r.calcul) typer(r.calcul, faits)
    } catch (e) {
      if (!(e instanceof Incompatible)) throw e
      dire('TYPE', e.message, ou)
    }
    for (const i of r.incertitudes) dire('AMBIGU', `« ${i.cite.t} » : ${i.lectures.join(' / ')}`, ou)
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
    for (const o of ouvertures(s.texte)) {
      const proche = (z: Zone) =>
        (z.debut >= o.debut && z.debut <= o.fin + 90) || (z.debut < o.fin && z.fin > o.debut)
      const ok = conditions.some(proche) || exceptions.some(proche) || (o.exception && effets.some(proche))
      if (!ok)
        dire(
          'CONDITION_OUBLIEE',
          `« ${s.texte.slice(o.debut, o.fin + 60)}… » n'est repris par aucune condition`,
          ou,
        )
    }
  }
  return out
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
