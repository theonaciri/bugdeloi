/**
 * Lecture stricte d'un document : forme, puis références, textes, constantes, unités, usages et cycles. Un document refusé donne ses défauts et rien
 * d'autre. Aucun défaut n'est corrigé, aucun champ n'est deviné.
 */
import { decouper } from '../../core/src/fiche.ts'
import { normalizeLegalText, sha256Hex } from '../../core/src/legi.ts'
import { lireMesure } from '../src/nombres.ts'
import {
  COMPARATEURS,
  COUVERTURES,
  type Concept,
  type Constante,
  type Document,
  type Duree,
  type Expression,
  type Fait,
  type Formule,
  NATURES,
  type Noeud,
  type Passage,
  type Unite,
  VERSION,
} from './format.ts'
import { compare, lireJour, lireQ, q } from './nombre.ts'
import { DIVISION, NUMERO, ordonne } from './question.ts'

/** Version de LEGI. Le texte est donné par son HTML : le lecteur en refait l'empreinte et le découpage. Les dates viennent de LEGI et ne se recalculent pas. */
export interface Source {
  legiarti: string
  sha256: string
  html: string
  /** Code dont vient le texte : « CSS », « CGI ». */
  code: string
  date_debut: string
  date_fin: string | null
}
export type Segment = { id: string; texte: string }
/** Segments d'une source intacte, `null` si le HTML n'a pas l'empreinte annoncée ou si le découpage perd du texte. */
export function segmenter(s: Source): Segment[] | null {
  const texte = normalizeLegalText(s.html)
  if (sha256Hex(texte) !== s.sha256) return null
  const segments = decouper(s.html).map(({ id, texte }) => ({ id, texte }))
  // Seuls l'espace et le séparateur de cellules de tableau peuvent différer.
  const nu = (t: string) => t.replace(/[\s|]+/g, '')
  return nu(segments.map((x) => x.texte).join('')) === nu(texte) ? segments : null
}
export type Lu = { ok: true; document: Document } | { ok: false; defauts: string[] }

// ─── Forme ──────────────────────────────────────────────────────────────────────────────────────

class Refus extends Error {}
const refuser = (ou: string, quoi: string): never => {
  throw new Refus(`${ou} : ${quoi}`)
}
type Lecteur = (x: unknown, ou: string) => void
const objet =
  (cles: Record<string, Lecteur>): Lecteur =>
  (x, ou) => {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return refuser(ou, 'objet attendu')
    const o = x as Record<string, unknown>
    for (const k of Object.keys(o)) if (!Object.hasOwn(cles, k)) refuser(ou, `champ inconnu « ${k} »`)
    for (const [k, lire] of Object.entries(cles)) {
      if (!Object.hasOwn(o, k)) refuser(ou, `champ « ${k} » absent`)
      lire(o[k], `${ou}.${k}`)
    }
  }
const liste =
  (lire: Lecteur, min = 0, max = 200): Lecteur =>
  (x, ou) => {
    if (!Array.isArray(x) || x.length < min || x.length > max)
      return refuser(ou, `liste de ${min} à ${max} éléments attendue`)
    for (const [i, e] of x.entries()) lire(e, `${ou}[${i}]`)
  }
const nul =
  (lire: Lecteur): Lecteur =>
  (x, ou) =>
    x === null ? undefined : lire(x, ou)
const parmi =
  (...l: readonly (string | number | boolean)[]): Lecteur =>
  (x, ou) =>
    l.includes(x as string) ? undefined : refuser(ou, `attendu : ${l.join(', ')}`)
const texte: Lecteur = (x, ou) =>
  typeof x === 'string' && x.trim() && x.length <= 3000 ? undefined : refuser(ou, 'texte attendu')
const ident: Lecteur = (x, ou) =>
  typeof x === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(x) ? undefined : refuser(ou, 'identifiant attendu')
const legiarti: Lecteur = (x, ou) =>
  typeof x === 'string' && /^LEGIARTI\d{12}$/.test(x) ? undefined : refuser(ou, 'LEGIARTI attendu')
const sha256: Lecteur = (x, ou) =>
  typeof x === 'string' && /^[0-9a-f]{64}$/.test(x) ? undefined : refuser(ou, 'empreinte attendue')
const rang: Lecteur = (x, ou) =>
  Number.isSafeInteger(x) && (x as number) >= 0 ? undefined : refuser(ou, 'position attendue')
const numero: Lecteur = (x, ou) =>
  typeof x === 'string' && NUMERO.test(x) ? undefined : refuser(ou, "numéro d'article sans point attendu")
const division: Lecteur = (x, ou) =>
  typeof x === 'string' && DIVISION.test(x) ? undefined : refuser(ou, 'division attendue : « chapitre 3 »')
const date: Lecteur = (x, ou) =>
  typeof x === 'string' && lireJour(x) !== null ? undefined : refuser(ou, 'date attendue')
const decimal: Lecteur = (x, ou) =>
  typeof x === 'string' && lireQ(x) ? undefined : refuser(ou, 'décimal attendu')
/** Union fermée : la valeur de `cle` choisit les champs. */
const selon =
  (cle: string, cas: Record<string, Lecteur>): Lecteur =>
  (x, ou) => {
    const v = x && typeof x === 'object' ? (x as Record<string, unknown>)[cle] : undefined
    if (typeof v !== 'string' || !Object.hasOwn(cas, v))
      return refuser(ou, `« ${cle} » attendu : ${Object.keys(cas).join(', ')}`)
    cas[v]?.(x, ou)
  }
let profondeur = 0
/** Les arbres sont bornés : un document ne peut pas épuiser la pile. */
const arbre =
  (lire: () => Lecteur): Lecteur =>
  (x, ou) => {
    if (profondeur > 24) refuser(ou, 'trop profond')
    profondeur++
    try {
      lire()(x, ou)
    } finally {
      profondeur--
    }
  }

const passage = objet({ legiarti, segment: texte, debut: rang, fin: rang, texte })
const passages = liste(passage, 1, 12)
const constante = objet({
  op: parmi('constante'),
  valeur: decimal,
  unite: parmi('euro', 'part', 'nombre', 'euro_par_part', 'taux'),
  passages,
})
const expression: Lecteur = arbre(() => {
  const deux = (op: string) => objet({ op: parmi(op), a: expression, b: expression })
  return selon('op', {
    constante,
    quantite: objet({ op: parmi('quantite'), fait: ident }),
    resultat: objet({ op: parmi('resultat'), noeud: ident }),
    ...Object.fromEntries(['plus', 'moins', 'fois', 'divise', 'min', 'max'].map((o) => [o, deux(o)])),
    bareme: objet({
      op: parmi('bareme'),
      base: expression,
      tranches: liste(objet({ jusqua: nul(constante), taux: nul(constante) }), 1, 30),
    }),
    arrondi: objet({ op: parmi('arrondi'), de: expression, pas: constante, demi: parmi('haut', 'bas') }),
    selon: objet({
      op: parmi('selon'),
      cas: liste(objet({ si: formule, alors: expression }), 1, 30),
      sinon: nul(expression),
    }),
  })
})
const formule: Lecteur = arbre(() =>
  selon('op', {
    survenu: objet({ op: parmi('survenu'), fait: ident }),
    est: objet({ op: parmi('est'), fait: ident, valeur: ident }),
    apprecie: objet({ op: parmi('apprecie'), fait: ident }),
    compare: objet({ op: parmi('compare'), a: expression, cmp: parmi(...COMPARATEURS), b: expression }),
    avant: objet({ op: parmi('avant'), a: ident, b: ident }),
    decide: objet({ op: parmi('decide'), noeud: ident, resultat: parmi('applicable', 'conforme') }),
    non: objet({ op: parmi('non'), de: formule }),
    et: objet({ op: parmi('et'), liste: liste(formule, 2, 30) }),
    ou: objet({ op: parmi('ou'), liste: liste(formule, 2, 30) }),
  }),
)
const duree = objet({ valeur: decimal, unite: parmi('jour', 'mois', 'an'), passages })
const condition = objet({ si: formule, passages })
const acte = objet({
  sujet: nul(ident),
  destinataire: nul(ident),
  action: passages,
  mode: parmi('tous', 'un'),
  objets: liste(objet({ concept: ident, accompli: ident }), 1, 40),
})
const noeud = (() => {
  const base = {
    id: ident,
    effet: passages,
    champ: liste(
      selon('genre', {
        dispositions: objet({
          genre: parmi('dispositions'),
          exhaustive: parmi(true, false),
          liste: liste(
            selon('genre', {
              article: objet({ genre: parmi('article'), code: texte, article: numero, passages }),
              plage: objet({
                genre: parmi('plage'),
                code: texte,
                premier: numero,
                dernier: numero,
                passages,
              }),
              division: objet({
                genre: parmi('division'),
                partie: nul(parmi('legislative', 'reglementaire')),
                code: texte,
                chemin: liste(division, 1, 8),
                passages,
              }),
            }),
            1,
            60,
          ),
        }),
        condition: objet({ genre: parmi('condition'), si: formule, passages }),
        universel: objet({ genre: parmi('universel'), motif: texte, passages }),
      }),
      1,
      12,
    ),
    exceptions: liste(condition, 0, 20),
  }
  const n = (genre: string, cles: Record<string, Lecteur>) => objet({ ...base, genre: parmi(genre), ...cles })
  return selon('genre', {
    obligation: n('obligation', {
      acte,
      declencheur: nul(condition),
      delai: nul(
        selon('genre', {
          dans: objet({ genre: parmi('dans'), duree, depuis: ident }),
          avant: objet({ genre: parmi('avant'), evenement: ident, passages }),
          aussitot: objet({ genre: parmi('aussitot'), evenement: ident, passages }),
          pendant: objet({ genre: parmi('pendant'), duree, depuis: ident, cesse: ident }),
        }),
      ),
    }),
    interdiction: n('interdiction', { acte }),
    permission: n('permission', { acte, condition: nul(condition) }),
    prealable: n('prealable', {
      acte,
      prealable: ident,
      consequence: selon('genre', {
        conformite: objet({ genre: parmi('conformite') }),
        validite: objet({ genre: parmi('validite'), passages }),
      }),
    }),
    assimilation: n('assimilation', { source: ident, cible: ident }),
    definition: n('definition', { concept: ident, si: formule }),
    valeur: n('valeur', {
      concept: ident,
      unite: parmi('euro', 'part', 'nombre', 'euro_par_part', 'taux'),
      expression,
      borne: parmi('exacte', 'minimum', 'maximum'),
    }),
  })
})()
const fait = (() => {
  const base = { id: ident, concept: ident, passages }
  return selon('genre', {
    evenement: objet({ ...base, genre: parmi('evenement') }),
    quantite: objet({ ...base, genre: parmi('quantite'), unite: parmi('euro', 'part', 'nombre') }),
    etat: objet({
      ...base,
      genre: parmi('etat'),
      valeurs: liste(objet({ id: ident, passages }), 2, 40),
    }),
    appreciation: objet({ ...base, genre: parmi('appreciation'), standard: texte, auteur: ident }),
  })
})()
const document = objet({
  version: parmi(VERSION),
  sources: liste(objet({ legiarti, sha256, date_debut: date, date_fin: nul(date) }), 1, 40),
  domaine: liste(objet({ si: formule, motif: texte, passages }), 0, 20),
  concepts: liste(objet({ id: ident, nature: parmi(...NATURES), nom: texte, passages }), 1),
  faits: liste(fait),
  noeuds: liste(noeud, 1),
  couverture: liste(objet({ legiarti, segment: texte, statut: parmi(...COUVERTURES), motif: texte }), 1, 400),
})

// ─── Parcours ───────────────────────────────────────────────────────────────────────────────────

/** Tout ce qu'un nœud cite, relevé dans sa structure : aucun champ ne peut échapper au contrôle. */
export interface Usages {
  faits: Set<string>
  concepts: Set<string>
  noeuds: Set<string>
  passages: Passage[]
  constantes: Constante[]
  durees: Duree[]
}
export function usages(x: unknown): Usages {
  const u: Usages = {
    faits: new Set(),
    concepts: new Set(),
    noeuds: new Set(),
    passages: [],
    constantes: [],
    durees: [],
  }
  const FAIT = new Set(['fait', 'a', 'b', 'accompli', 'depuis', 'cesse', 'evenement', 'prealable'])
  const CONCEPT = new Set(['concept', 'sujet', 'destinataire', 'source', 'cible', 'auteur'])
  const visiter = (v: unknown): void => {
    if (Array.isArray(v)) {
      for (const e of v) visiter(e)
      return
    }
    if (!v || typeof v !== 'object') return
    const o = v as Record<string, unknown>
    if (typeof o.segment === 'string' && typeof o.debut === 'number') {
      u.passages.push(o as unknown as Passage)
      return
    }
    if (o.op === 'constante') u.constantes.push(o as unknown as Constante)
    if ('unite' in o && 'valeur' in o && !('op' in o)) u.durees.push(o as unknown as Duree)
    for (const [k, e] of Object.entries(o)) {
      if (typeof e !== 'string') visiter(e)
      else if (FAIT.has(k)) u.faits.add(e)
      else if (CONCEPT.has(k)) u.concepts.add(e)
      else if (k === 'noeud') u.noeuds.add(e)
    }
  }
  visiter(x)
  return u
}

// ─── Sens ───────────────────────────────────────────────────────────────────────────────────────

const ECHELLES: Partial<Record<string, [Unite | Duree['unite'], bigint]>> = {
  centime: ['euro', 100n],
  millionième: ['taux', 1_000_000n],
  jour: ['jour', 1n],
  mois: ['mois', 1n],
  an: ['an', 1n],
  unité: ['nombre', 1n],
}
/** Relit une constante dans ses propres mots. « 11 600 € » vaut 11 600 euros, ou 11 600 euros par part si l'hypothèse le dit. */
function relire(valeur: string, unite: string, t: string): string | null {
  const nu = t.trim().replace(/ (?:parts?|personnes?)$/, '')
  const v = lireQ(valeur)
  // « À l'euro le plus proche », « demi-part » et « sans enfant » disent une quantité sans l'écrire en chiffres. « 1,5 » n'a pas d'unité.
  const mots = { euro: ['1', 'euro'], sans: ['0', 'nombre'], 'demi-part': ['0.5', 'part'] }[nu]
  const dec = /^\d+,\d+$/.test(nu) ? [nu.replace(',', '.'), 'part'] : mots
  if (dec) {
    const x = lireQ((dec[0] as string).replace(/(\.\d*?)0+$/, '$1'))
    if (dec[1] !== unite) return `« ${t} » est en ${dec[1]}, pas en ${unite}`
    return x && v && !compare(x, v) ? null : `« ${t} » ne vaut pas ${valeur}`
  }
  const m = lireMesure(nu, 0)
  const [u, k] = (m && ECHELLES[m.unite]) ?? []
  if (!m || !u || !k || !v) return `« ${t} » ne se lit pas comme une constante`
  const admises = u === 'euro' ? ['euro', 'euro_par_part'] : u === 'nombre' ? ['nombre', 'part'] : [u]
  if (!admises.includes(unite)) return `« ${t} » est en ${u}, pas en ${unite}`
  return compare(q(BigInt(m.valeur), k), v) ? `« ${t} » ne vaut pas ${valeur}` : null
}

class Incompatible extends Error {}
/** Unité d'une expression. Les seules opérations admises sont celles qui ont un sens. */
export function typer(e: Expression, faits: Map<string, Fait>, noeuds: Map<string, Noeud>): Unite {
  const t = (x: Expression) => typer(x, faits, noeuds)
  const non = (m: string): never => {
    throw new Incompatible(m)
  }
  const meme = (l: Unite[], quoi: string): Unite =>
    l.every((u) => u === l[0]) ? (l[0] as Unite) : non(`${quoi} : ${l.join(' et ')}`)
  if (e.op === 'constante') return e.unite
  if (e.op === 'quantite') {
    const f = faits.get(e.fait)
    return f?.genre === 'quantite' ? f.unite : non(`« ${e.fait} » n'est pas une quantité`)
  }
  if (e.op === 'resultat') {
    const n = noeuds.get(e.noeud)
    return n?.genre === 'valeur' ? n.unite : non(`« ${e.noeud} » ne donne pas de valeur`)
  }
  if (e.op === 'fois') {
    const [a, b] = [t(e.a), t(e.b)]
    if (b === 'taux' || b === 'nombre') return a
    if (a === 'taux' || a === 'nombre') return b
    if ([a, b].sort().join() === 'euro_par_part,part') return 'euro'
    return non(`${a} fois ${b}`)
  }
  if (e.op === 'divise') {
    const [a, b] = [t(e.a), t(e.b)]
    if (b === 'nombre' || b === 'taux') return a
    if (a === 'euro' && b === 'part') return 'euro_par_part'
    return a === b ? 'nombre' : non(`${a} divisé par ${b}`)
  }
  if (e.op === 'bareme') {
    const base = t(e.base)
    for (const x of e.tranches) {
      if (x.jusqua) meme([base, x.jusqua.unite], 'seuil du barème')
      if (x.taux && x.taux.unite !== 'taux') non('le barème attend des taux')
    }
    const seuils = e.tranches.map((x) => x.jusqua && lireQ(x.jusqua.valeur))
    if (seuils.at(-1) !== null || seuils.slice(0, -1).some((s) => !s))
      non('seule la dernière tranche est sans limite')
    seuils.slice(0, -1).forEach((s, i) => {
      const avant = seuils[i - 1]
      if (s && avant && compare(avant, s) >= 0) non('les seuils du barème doivent croître')
    })
    return base
  }
  if (e.op === 'arrondi') {
    const pas = lireQ(e.pas.valeur)
    if (!pas || pas.n <= 0n) non('le pas d’arrondi doit être positif')
    return meme([t(e.de), e.pas.unite], 'arrondi')
  }
  if (e.op === 'selon') {
    for (const c of e.cas) typerFormule(c.si, faits, noeuds)
    return meme([...e.cas.map((c) => t(c.alors)), ...(e.sinon ? [t(e.sinon)] : [])], 'cas')
  }
  return meme([t(e.a), t(e.b)], e.op)
}
export function typerFormule(f: Formule, faits: Map<string, Fait>, noeuds: Map<string, Noeud>): void {
  const genre = (id: string, g: Fait['genre']) => {
    if (faits.get(id)?.genre !== g) throw new Incompatible(`« ${id} » n'est pas ${g}`)
  }
  if (f.op === 'survenu') genre(f.fait, 'evenement')
  else if (f.op === 'apprecie') genre(f.fait, 'appreciation')
  else if (f.op === 'est') {
    const x = faits.get(f.fait)
    if (x?.genre !== 'etat' || !x.valeurs.some((v) => v.id === f.valeur))
      throw new Incompatible(`« ${f.fait} » n'a pas l'état « ${f.valeur} »`)
  } else if (f.op === 'avant') {
    genre(f.a, 'evenement')
    genre(f.b, 'evenement')
    if (f.a === f.b) throw new Incompatible(`« ${f.a} » ne peut se précéder`)
  } else if (f.op === 'compare') {
    const [a, b] = [typer(f.a, faits, noeuds), typer(f.b, faits, noeuds)]
    if (a !== b) throw new Incompatible(`comparaison entre ${a} et ${b}`)
  } else if (f.op === 'decide') {
    const n = noeuds.get(f.noeud)
    if (!n || n.genre === 'valeur') throw new Incompatible(`« ${f.noeud} » ne décide rien`)
    if (f.resultat === 'conforme' && !('acte' in n))
      throw new Incompatible(`« ${f.noeud} » n'a pas de conformité`)
  } else if (f.op === 'non') typerFormule(f.de, faits, noeuds)
  else for (const g of f.liste) typerFormule(g, faits, noeuds)
}

const dans = (a: Passage, b: Passage) =>
  a.legiarti === b.legiarti && a.segment === b.segment && a.debut <= b.debut && a.fin >= b.fin

export function lire(x: unknown, sources: Source[]): Lu {
  try {
    profondeur = 0
    document(x, 'document')
  } catch (e) {
    if (e instanceof Refus) return { ok: false, defauts: [e.message] }
    throw e
  }
  const d = x as Document
  const defauts: string[] = []
  const dire = (m: string) => void defauts.push(m)
  const table = <T extends { id: string }>(l: T[], quoi: string) => {
    const m = new Map<string, T>()
    for (const e of l) {
      if (m.has(e.id)) dire(`${quoi} « ${e.id} » déclaré deux fois`)
      m.set(e.id, e)
    }
    return m
  }
  const concepts = table<Concept>(d.concepts, 'concept')
  const faits = table<Fait>(d.faits, 'fait')
  const noeuds = table<Noeud>(d.noeuds, 'nœud')

  // Sources : exactement celles qui sont fournies, avec leur texte.
  const lues = new Map(sources.map((s) => [s.legiarti, { ...s, segments: segmenter(s) }]))
  if (lues.size !== sources.length || new Set(d.sources.map((s) => s.legiarti)).size !== d.sources.length)
    dire('source donnée deux fois')
  for (const s of d.sources) {
    const l = lues.get(s.legiarti)
    if (!l) dire(`${s.legiarti} : source absente`)
    else if (!l.segments) dire(`${s.legiarti} : le texte fourni n'a pas l'empreinte annoncée`)
    else if (l.sha256 !== s.sha256) dire(`${s.legiarti} : empreinte différente`)
    else if (l.date_debut !== s.date_debut || l.date_fin !== s.date_fin)
      dire(`${s.legiarti} : période différente`)
  }
  const bornes = [
    d.sources
      .map((s) => s.date_debut)
      .sort()
      .at(-1),
    d.sources.flatMap((s) => s.date_fin ?? []).sort()[0],
  ]
  if (bornes[0] && bornes[1] && bornes[0] >= bornes[1])
    dire('les versions citées ne sont jamais en vigueur ensemble')
  const declarees = new Set(d.sources.map((s) => s.legiarti))
  const tout = usages(d)
  for (const c of tout.passages) {
    const t = lues.get(c.legiarti)?.segments?.find((s) => s.id === c.segment)?.texte
    const coupe = (i: number) => /[\p{L}\p{N}]{2}/u.test(t?.slice(Math.max(0, i - 1), i + 1) ?? '')
    if (!declarees.has(c.legiarti) || t === undefined) dire(`${c.legiarti}/${c.segment} : segment inconnu`)
    else if (c.fin <= c.debut || t.slice(c.debut, c.fin) !== c.texte)
      dire(`« ${c.texte} » n'est pas à ${c.segment} [${c.debut}, ${c.fin}]`)
    else if (coupe(c.debut) || coupe(c.fin)) dire(`« ${c.texte} » coupe un mot de ${c.segment}`)
  }

  // Références et usages. Un fait que rien ne consulte est décoratif : il laisserait croire qu'il compte.
  for (const id of tout.concepts) if (!concepts.has(id)) dire(`concept « ${id} » non déclaré`)
  for (const id of tout.faits) if (!faits.has(id)) dire(`fait « ${id} » non déclaré`)
  for (const id of tout.noeuds) if (!noeuds.has(id)) dire(`nœud « ${id} » non déclaré`)
  const parNoeuds = usages([d.noeuds, d.domaine])
  for (const id of faits.keys())
    if (!parNoeuds.faits.has(id)) dire(`fait « ${id} » : aucun nœud ne le consulte`)
  for (const id of concepts.keys()) if (!tout.concepts.has(id)) dire(`concept « ${id} » : jamais employé`)

  // Constantes et durées : relues dans leurs propres mots, un seul passage chacune.
  for (const c of [...tout.constantes, ...tout.durees]) {
    const [seul, autre] = c.passages
    const m =
      !seul || autre ? 'une constante se lit dans un seul passage' : relire(c.valeur, c.unite, seul.texte)
    if (m) dire(m)
  }
  for (const c of tout.durees) {
    const v = lireQ(c.valeur)
    if (!v || v.d !== 1n || v.n <= 0n) dire(`durée « ${c.valeur} » : entier positif attendu`)
  }

  // Un fait ne peut pas être l'effet d'une norme : ce qu'une règle décide se cite par son nœud.
  for (const f of d.faits)
    for (const n of d.noeuds)
      if (n.effet.length && n.effet.every((e) => f.passages.some((p) => dans(p, e))))
        dire(
          `fait « ${f.id} » : ses mots sont l'effet du nœud « ${n.id} », à citer par « decide » ou « resultat »`,
        )

  // Une disposition visée se lit dans ses propres mots.
  for (const n of d.noeuds)
    for (const c of n.champ)
      for (const v of c.genre === 'dispositions' ? c.liste : []) {
        const t = v.passages.map((p) => p.texte).join(' ')
        const nu = t.replace(/\b([LRDA])\. ?/g, '$1')
        const attendu =
          v.genre === 'article'
            ? [v.article]
            : v.genre === 'plage'
              ? [`${v.premier} à ${v.dernier}`]
              : [...v.chemin]
        const dite = { legislative: 'partie législative', reglementaire: 'partie réglementaire' }
        if (v.genre === 'division' && v.partie) attendu.push(dite[v.partie])
        const lettre = (x: string | undefined) => !!x && /[\p{L}\p{N}-]/u.test(x)
        const present = (x: string) => {
          for (let k = nu.indexOf(x); k >= 0; k = nu.indexOf(x, k + 1))
            if (!lettre(nu[k - 1]) && !lettre(nu[k + x.length])) return true
          return false
        }
        const manque = attendu.find((x) => !present(x))
        if (v.genre === 'division' && !ordonne(v.chemin)) dire(`${n.id} : divisions en désordre ou répétées`)
        // Sans autre mention, un renvoi vise le code du texte qui l'écrit.
        const [code] = v.passages.map((p) => lues.get(p.legiarti)?.code)
        if (v.code !== code) dire(`${n.id} : « ${t} » vise le code ${code}, pas ${v.code}`)
        if (manque) dire(`${n.id} : « ${manque} » ne se lit pas dans « ${t} »`)
      }

  for (const x of d.faits) {
    const c = concepts.get(x.concept)
    if (
      x.genre === 'quantite' &&
      c &&
      c.nature !== 'grandeur' &&
      !(x.unite === 'nombre' && c.nature === 'personne')
    )
      dire(`fait « ${x.id} » : « ${c.id} » ne se mesure pas en ${x.unite}`)
    const juge = x.genre === 'appreciation' ? concepts.get(x.auteur) : undefined
    if (juge && juge.nature !== 'personne') dire(`fait « ${x.id} » : « ${juge.id} » n'apprécie rien`)
  }
  if (!defauts.length)
    for (const h of d.domaine)
      try {
        typerFormule(h.si, faits, noeuds)
        if (usages(h).noeuds.size) dire('une hypothèse du domaine ne dépend pas de ce que décide un nœud')
      } catch (e) {
        if (!(e instanceof Incompatible)) throw e
        dire(`domaine : ${e.message}`)
      }
  if (!defauts.length)
    for (const n of d.noeuds) {
      const evenement = (id: string) => {
        if (faits.get(id)?.genre !== 'evenement') dire(`${n.id} : « ${id} » n'est pas un événement`)
      }
      try {
        const u = [
          ...n.exceptions.map((e) => e.si),
          ...n.champ.flatMap((c) => (c.genre === 'condition' ? [c.si] : [])),
        ]
        if (n.genre === 'obligation' && n.declencheur) u.push(n.declencheur.si)
        if (n.genre === 'permission' && n.condition) u.push(n.condition.si)
        if (n.genre === 'definition') u.push(n.si)
        for (const f of u) typerFormule(f, faits, noeuds)
        if (n.genre === 'valeur' && typer(n.expression, faits, noeuds) !== n.unite)
          dire(`${n.id} : l'expression n'est pas en ${n.unite}`)
      } catch (e) {
        if (!(e instanceof Incompatible)) throw e
        dire(`${n.id} : ${e.message}`)
      }
      const nature = (id: string | null, admises: readonly Concept['nature'][], quoi: string) => {
        const c = id === null ? undefined : concepts.get(id)
        if (c && !admises.includes(c.nature)) dire(`${n.id} : « ${c.id} » est ${c.nature}, pas ${quoi}`)
      }
      if (n.genre === 'valeur') nature(n.concept, ['grandeur'], 'une grandeur')
      if ('acte' in n) {
        nature(n.acte.sujet, ['personne', 'document'], 'quelqu’un qui agit')
        nature(n.acte.destinataire, ['personne'], 'une personne')
        for (const o of n.acte.objets) evenement(o.accompli)
        if (new Set(n.acte.objets.map((o) => o.accompli)).size !== n.acte.objets.length)
          dire(`${n.id} : deux objets partagent le même événement`)
      }
      if (n.genre === 'prealable') {
        evenement(n.prealable)
        if (n.acte.objets.some((o) => o.accompli === n.prealable))
          dire(`${n.id} : l'acte est son propre préalable`)
      }
      if (n.genre === 'obligation' && n.delai) {
        const l = n.delai
        const reperes =
          l.genre === 'dans' ? [l.depuis] : l.genre === 'pendant' ? [l.depuis, l.cesse] : [l.evenement]
        for (const id of reperes) evenement(id)
        if (n.acte.objets.some((o) => reperes.includes(o.accompli)))
          dire(`${n.id} : l'acte est son propre repère de temps`)
      }
      if (n.genre === 'assimilation') {
        if (n.source === n.cible) dire(`${n.id} : assimilation d'un concept à lui-même`)
        // « Le débiteur est assimilé à un employeur » ne vaut que pour certaines règles : le dire partout étendrait la loi.
        if (n.champ.some((c) => c.genre === 'universel'))
          dire(`${n.id} : une assimilation n'est jamais universelle`)
      }
      if (n.champ.length > 1 && n.champ.some((c) => c.genre === 'universel'))
        dire(`${n.id} : un champ universel exclut toute autre restriction`)
    }

  // Cycles : une règle ne peut pas dépendre d'elle-même.
  const etat = new Map<string, 1 | 2>()
  const suivre = (id: string): boolean => {
    if (etat.get(id) === 2) return false
    if (etat.get(id) === 1) return true
    etat.set(id, 1)
    const n = noeuds.get(id)
    const boucle = !!n && [...usages(n).noeuds].some(suivre)
    etat.set(id, 2)
    return boucle
  }
  if ([...noeuds.keys()].some(suivre)) dire('les nœuds se citent en boucle')

  // Troisième question : chaque segment dit ce que l'hypothèse en représente.
  const cle = (l: string, s: string) => `${l}/${s}`
  const attendus = new Set(
    d.sources.flatMap((s) => lues.get(s.legiarti)?.segments?.map((g) => cle(s.legiarti, g.id)) ?? []),
  )
  const vus = new Set<string>()
  for (const c of d.couverture) {
    const k = cle(c.legiarti, c.segment)
    if (vus.has(k)) dire(`${k} : couverture donnée deux fois`)
    if (!attendus.has(k)) dire(`${k} : segment inconnu`)
    vus.add(k)
    const porte = d.noeuds.some((n) => n.effet.some((e) => cle(e.legiarti, e.segment) === k))
    if (['couvert', 'partiel'].includes(c.statut) !== porte)
      dire(
        `${k} : ${porte ? `un nœud y pose un effet, mais il est dit « ${c.statut} »` : `« ${c.statut} » sans aucun nœud`}`,
      )
  }
  for (const k of attendus) if (!vus.has(k)) dire(`${k} : couverture absente`)
  return defauts.length ? { ok: false, defauts } : { ok: true, document: d }
}
