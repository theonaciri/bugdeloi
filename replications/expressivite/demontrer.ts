/**
 * Ce que les critères « capacité » et « cas structurant » exigent au-delà d'un effet complet. Une étiquette posée par les inventaires ne démontre rien :
 * l'opération doit être dans les nœuds de l'effet, et les cas doivent la faire jouer. Chaque fonction rend la raison du refus, ou `null`.
 */
import type { Document, Expression, Noeud, Passage } from '../../packages/noyau/norme/format.ts'
import { interroger, type Reponse } from '../../packages/noyau/norme/interprete.ts'
import { usages } from '../../packages/noyau/norme/lire.ts'
import { compare, divise, ecrireQ, fois, lireQ, moins, type Q, q } from '../../packages/noyau/norme/nombre.ts'
import type { ContexteLu } from '../../packages/noyau/norme/question.ts'
import { atteints, type Chemin, determinee, HORS_ECHELLE, poser, sans } from './eprouver.ts'
import type { Cas } from './mesurer.ts'
import type { Capacite, Exigence } from './rapprocher.ts'

/** Un encodage d'un effet : son document, son témoin et les nœuds qu'il déclare pour cet effet. */
export interface Encode {
  famille: string
  document: Document
  temoin: string
  noeuds: string[]
}

/** Réponse du nœud au cas. Un fait que le document ne connaît pas est omis, comme dans le rejeu. */
function repondre(d: Document, id: string, c: Cas, contexte: ContexteLu): Reponse | null {
  const connus = new Set(d.faits.map((f) => f.id))
  const faits = Object.fromEntries(Object.entries(c.question.faits).filter(([k]) => connus.has(k)))
  try {
    return interroger(d, { ...c.question, faits }, contexte).get(id) ?? null
  } catch {
    return null
  }
}

// ─── Capacités de calcul ────────────────────────────────────────────────────────────────────────

interface Site {
  noeud: Noeud
  chemin: Chemin
  e: Expression
}
const OPERATIONS = 'quantite resultat plus moins fois divise min max bareme arrondi selon constante'.split(
  ' ',
)
function sites(n: Noeud): Site[] {
  const l: Site[] = []
  const visiter = (x: unknown, chemin: Chemin): void => {
    if (!x || typeof x !== 'object') return
    if ('op' in x && OPERATIONS.includes(x.op as string)) l.push({ noeud: n, chemin, e: x as Expression })
    for (const [k, v] of Object.entries(x)) visiter(v, [...chemin, Array.isArray(x) ? Number(k) : k])
  }
  visiter(n, [])
  return l
}
const constante = (valeur: string): Expression => ({
  op: 'constante',
  valeur,
  unite: 'nombre',
  passages: [],
})
const memes = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function defautCapacite(
  capacite: Capacite,
  { document: d, temoin, noeuds }: Encode,
  cas: Cas[],
  contexte: ContexteLu,
): string | null {
  const siens = d.noeuds.filter((n) => noeuds.includes(n.id) && atteints(d, temoin).has(n.id))
  const chiffres = cas.filter((c) => determinee('valeur', c.attendu.valeur) !== null)
  const valeurDe = (id: string) => d.noeuds.find((n) => n.id === id && n.genre === 'valeur')
  /** Une référence vaut l'expression du nœud qu'elle cite. */
  const suivre = (e: Expression, reste = 20): Expression => {
    const n = e.op === 'resultat' && reste ? valeurDe(e.noeud) : undefined
    return n?.genre === 'valeur' ? suivre(n.expression, reste - 1) : e
  }
  const SONDE = ' sonde'
  /** Valeur d'une expression dans un cas, même là où le document ne l'évalue pas. */
  const valoir = (expression: Expression, c: Cas): Q | null => {
    const sonde: Noeud = {
      id: SONDE,
      genre: 'valeur',
      effet: [],
      champ: [{ genre: 'universel', motif: '', passages: [] }],
      exceptions: [],
      concept: '',
      unite: 'nombre',
      expression,
      borne: 'exacte',
    }
    return repondre({ ...d, noeuds: [...d.noeuds, sonde] }, SONDE, c, contexte)?.valeur ?? null
  }
  /** Le cas tient-il encore si `s` devient `y` ? */
  const tient = (s: Site, y: Expression, c: Cas): boolean => {
    const m = structuredClone(s.noeud)
    poser(m, s.chemin, y)
    const v = repondre({ ...d, noeuds: d.noeuds.map((n) => (n === s.noeud ? m : n)) }, temoin, c, contexte)
    const voulue = lireQ(c.attendu.valeur ?? '')
    return !!v?.valeur && !!voulue && compare(v.valeur, voulue) === 0
  }
  const compte = (s: Site, c: Cas) => !HORS_ECHELLE.every((v) => tient(s, constante(v), c))
  /** Une même expression, dans tous les cas, suffirait-elle à la place de `s` ? */
  const suffit = (s: Site, y: Expression) => chiffres.every((c) => tient(s, y, c))
  const ecrits = (l: (Q | null)[]) => [...new Set(l.flatMap((v) => (v ? [ecrireQ(v)] : [])))]

  /** Montant fixé par le texte, éventuellement par part ou selon la situation. Une différence ou un taux n'en est pas un. */
  const montant = (e: Expression): boolean => {
    const x = suivre(e)
    if (x.op === 'constante')
      return ['euro', 'euro_par_part'].includes(x.unite) && compare(lireQ(x.valeur) ?? q(0n), q(0n)) > 0
    if (x.op === 'fois') return montant(x.a) || montant(x.b)
    if (x.op === 'divise') return montant(x.a)
    if (x.op === 'arrondi') return montant(x.de)
    if (x.op === 'selon') return x.cas.every((c) => montant(c.alors)) && (!x.sinon || montant(x.sinon))
    return false
  }
  /** Faits lus par un nœud, directement ou par les nœuds qu'il cite. */
  const lusPar = (n: Noeud, vus = new Set<string>()): Set<string> => {
    const u = usages(n)
    const faits = new Set([...u.faits].filter((x) => d.faits.some((f) => f.id === x)))
    vus.add(n.id)
    for (const id of u.noeuds) {
      const m = d.noeuds.find((x) => x.id === id)
      if (m && !vus.has(id)) for (const x of lusPar(m, vus)) faits.add(x)
    }
    return faits
  }
  /**
   * Le nœud calcule-t-il un nombre de parts depuis les faits bruts ? Un nombre de parts reçu, sous quelque unité que ce soit, n'est pas un calcul :
   * aucun fait en parts en amont, et aucune quantité reçue que le résultat recopierait dans tous les cas.
   */
  const calculeLesParts = (n: Noeud | undefined): boolean => {
    if (
      n?.genre !== 'valeur' ||
      n.unite !== 'part' ||
      ['constante', 'quantite', 'resultat'].includes(n.expression.op) ||
      !usages(n.expression).constantes.length
    )
      return false
    const faits = d.faits.filter((f) => lusPar(n).has(f.id))
    if (!faits.length || faits.some((f) => f.genre === 'quantite' && f.unite === 'part')) return false
    return !faits.some((f) => {
      if (f.genre !== 'quantite') return false
      const paires = chiffres.flatMap((c) => {
        const v = valoir(n.expression, c)
        const recu = lireQ((c.question.faits[f.id] as { quantite?: string } | undefined)?.quantite ?? '')
        return v && recu ? [compare(v, recu) === 0] : []
      })
      return paires.length > 0 && paires.every(Boolean)
    })
  }

  const essais: Record<Capacite, { absent: string; essayer: (s: Site) => string | null | undefined }> = {
    /** `undefined` : ce n'est pas l'opération cherchée. */
    bareme: {
      absent: 'aucun barème par tranches dans les nœuds de l’effet',
      essayer: (s) => {
        if (s.e.op !== 'bareme') return
        const { base, tranches } = s.e
        const taux = ecrits(tranches.map((t) => lireQ(t.taux?.valeur ?? '0')))
        if (tranches.length < 2 || taux.length < 2) return 'barème sans deux tranches de taux différents'
        const rangs = chiffres.flatMap((c) => {
          const b = valoir(base, c)
          if (!b || compare(b, q(0n)) <= 0 || !compte(s, c)) return []
          return [tranches.findIndex((t) => !t.jusqua || compare(b, lireQ(t.jusqua.valeur) ?? b) <= 0)]
        })
        if (new Set(rangs).size < 2) return 'aucun seuil franchi entre deux cas'
        const plat = (v: string): Expression => ({ op: 'fois', a: structuredClone(base), b: constante(v) })
        return taux.some((v) => suffit(s, plat(v))) ? 'un taux unique donne les mêmes réponses' : null
      },
    },
    arrondi: {
      absent: 'aucun arrondi dans les nœuds de l’effet',
      essayer: (s) => {
        if (s.e.op !== 'arrondi') return
        const { de, pas } = s.e
        const vus = new Set<string>()
        for (const c of chiffres) {
          const [x, r, p] = [valoir(de, c), valoir(s.e, c), lireQ(pas.valeur)]
          if (!x || !r || !p || tient(s, de, c)) continue
          const ecart = moins(r, x)
          vus.add(compare(ecart, q(0n)) > 0 ? 'vers le haut' : 'vers le bas')
          const double = divise(fois(ecart, q(2n)), p)
          if (double && compare(fois(double, double), q(1n)) === 0) vus.add('au milieu exact')
        }
        const manque = ['vers le haut', 'vers le bas', 'au milieu exact'].filter((x) => !vus.has(x))
        return manque.length ? `aucun cas n’arrondit ${manque.join(', ni ')}` : null
      },
    },
    plafonnement: {
      absent: 'aucun minimum ou maximum qui limite par un montant du texte',
      essayer: (s) => {
        const { e } = s
        if (e.op !== 'min' && e.op !== 'max') return
        const limite = ([x, autre]: [Expression, Expression]) => {
          if (e.op === 'min') return montant(x) && !montant(autre)
          // « L'avantage ne peut excéder K » s'écrit aussi : l'impôt ne descend pas sous l'impôt sans avantage moins K.
          const y = suivre(x)
          return y.op === 'moins' && montant(y.b) && !montant(y.a) && suivre(autre).op !== 'constante'
        }
        if (!limite([e.a, e.b]) && !limite([e.b, e.a])) return
        if (suffit(s, e.a) || suffit(s, e.b)) return 'aucun cas ne passe d’un côté à l’autre du plafond'
        return null
      },
    },
    decote: {
      absent: 'aucune différence entre un montant du texte et une fraction de l’impôt',
      essayer: (s) => {
        if (s.e.op !== 'moins' || !montant(s.e.a)) return
        const f = suivre(s.e.b)
        if (f.op !== 'fois') return
        const estTaux = (x: Expression) => {
          const y = suivre(x)
          return y.op === 'constante' && y.unite === 'taux'
        }
        const impot = estTaux(f.a) ? f.b : estTaux(f.b) ? f.a : null
        if (!impot || montant(impot)) return
        const vus = new Set<string>()
        for (const c of chiffres) {
          const [x, v] = [valoir(s.e, c), valoir(impot, c)]
          if (!x || !v || compare(v, q(0n)) <= 0) continue
          const [nulle, entiere] = [tient(s, constante('0'), c), tient(s, impot, c)]
          if (compare(x, q(0n)) <= 0) {
            if (nulle) vus.add('éteinte')
          } else if (compare(x, v) >= 0) {
            if (entiere && !nulle) vus.add('limitée au montant de l’impôt')
          } else if (!nulle && !entiere) vus.add('partielle')
        }
        const manque = ['partielle', 'limitée au montant de l’impôt', 'éteinte'].filter((x) => !vus.has(x))
        return manque.length ? `aucun cas où la décote est ${manque.join(', ni ')}` : null
      },
    },
    parts: {
      absent:
        'aucun nombre de parts calculé depuis les faits : diviser par un nombre de parts reçu ne le calcule pas',
      essayer: (s) => {
        const { noeud, e } = s
        const compteur = memes(s.chemin, ['expression']) && calculeLesParts(noeud)
        const quotient =
          e.op === 'divise' &&
          e.b.op === 'resultat' &&
          calculeLesParts(d.noeuds.find((n) => e.b.op === 'resultat' && n.id === e.b.noeud))
        if (!compteur && !quotient) return
        const place: Site = quotient ? { noeud, chemin: [...s.chemin, 'b'], e: e.b } : s
        const lus = ecrits(chiffres.filter((c) => compte(place, c)).map((c) => valoir(place.e, c)))
        return !lus.length || lus.some((v) => suffit(place, constante(v)))
          ? 'un même nombre de parts donne toutes les réponses'
          : null
      },
    },
  }
  const { absent, essayer } = essais[capacite]
  const resultats = siens.flatMap(sites).flatMap((s) => {
    const r = essayer(s)
    return r === undefined ? [] : [r]
  })
  return resultats.includes(null) ? null : (resultats[0] ?? absent)
}

// ─── Cas structurants ───────────────────────────────────────────────────────────────────────────

/** Effet complet, avec les cas des deux familles et ses deux encodages. */
export interface Eprouve {
  effet: string
  cas: Cas[]
  encodages: Encode[]
}
const TENUES = ['conforme', 'conforme_a_ce_jour', 'pas_encore_exigible']
const ENONCES: Record<Exigence, string> = {
  ordre: 'un préalable, respecté puis violé selon les seules dates',
  terme: 'une obligation à durée, respectée puis violée selon les seules dates',
  champ: 'une assimilation, dans son champ puis hors de son champ selon la seule disposition en jeu',
  prealable_seul:
    'un préalable accompli qui n’oblige pas à l’acte, et un acte sans préalable qui est irrégulier',
  actes_distincts: 'deux actes, chacun applicable dans un cas où l’autre ne l’est pas',
}
const cite = (l: Passage[], legiarti: string, segment: string) =>
  l.some((p) => p.legiarti === legiarti && p.segment === segment)

/** Le cas décrit par ARCHITECTURE-IR est-il montré par un effet complet dont les deux témoins citent ce segment ? */
export function defautExigence(
  exige: Exigence,
  effets: Eprouve[],
  legiarti: string,
  segment: string,
  contexte: ContexteLu,
): string | null {
  const temoin = (x: Encode) => x.document.noeuds.find((n) => n.id === x.temoin)
  const poses = effets.filter(
    (e) =>
      e.encodages.length > 0 && e.encodages.every((x) => cite(usages(temoin(x)).passages, legiarti, segment)),
  )
  /** Deux cas qui ne diffèrent que par `quoi`, l'un des attendus dans `a`, l'autre dans `b`. */
  const bascule = (
    l: Cas[],
    quoi: 'date' | 'disposition',
    k: 'conformite' | 'applicabilite',
    a: string[],
    b: string[],
  ) =>
    [...Map.groupBy(l, (c) => sans(c, quoi)).values()].some((v) =>
      [a, b].every((voulus) => v.some((c) => voulus.includes(c.attendu[k] ?? ''))),
    )
  const etat = (c: Cas, fait: string) => (c.question.faits[fait] as { etat?: string } | undefined)?.etat
  const montre = (e: Eprouve): boolean =>
    e.encodages.every((x) => {
      const n = temoin(x)
      if (exige === 'terme')
        return (
          n?.genre === 'obligation' &&
          !!n.delai &&
          'duree' in n.delai &&
          bascule(e.cas, 'date', 'conformite', TENUES, ['non_conforme'])
        )
      if (exige === 'ordre')
        return (
          (n?.genre === 'prealable' || (n?.genre === 'obligation' && n.delai?.genre === 'avant')) &&
          bascule(e.cas, 'date', 'conformite', ['conforme'], ['non_conforme'])
        )
      if (exige === 'champ')
        return (
          n?.genre === 'assimilation' &&
          bascule(e.cas, 'disposition', 'applicabilite', ['applicable'], ['hors_champ'])
        )
      return (
        n?.genre === 'prealable' &&
        e.cas.some(
          (c) =>
            etat(c, n.prealable) === 'survenu' &&
            n.acte.objets.every((o) => etat(c, o.accompli) === 'non_survenu') &&
            c.attendu.conformite === 'non_pertinent',
        ) &&
        e.cas.some((c) => c.attendu.conformite === 'non_conforme' || c.attendu.prealable === 'non_satisfait')
      )
    })
  const separes = (e: Eprouve, f: Eprouve): boolean =>
    e.encodages.every((x) => {
      const y = f.encodages.find((z) => z.famille === x.famille)
      const [n, m] = [temoin(x), y && temoin(y)]
      if (!y || !n || !m || !('acte' in n) || !('acte' in m)) return false
      if (n.acte.objets.some((o) => m.acte.objets.some((r) => r.accompli === o.accompli))) return false
      const seul = (a: Encode, b: Encode) =>
        [...e.cas, ...f.cas].some(
          (c) =>
            repondre(a.document, a.temoin, c, contexte)?.applicabilite === 'applicable' &&
            ['non_applicable', 'hors_champ'].includes(
              repondre(b.document, b.temoin, c, contexte)?.applicabilite ?? '',
            ),
        )
      return seul(x, y) && seul(y, x)
    })
  const tenu =
    exige === 'actes_distincts'
      ? poses.some((e, i) => poses.slice(i + 1).some((f) => separes(e, f)))
      : poses.some(montre)
  return tenu ? null : `aucun effet complet ne montre ${ENONCES[exige]}`
}
