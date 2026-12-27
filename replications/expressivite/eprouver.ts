/**
 * Ce que des cas éprouvent vraiment. Deux questions : les réponses attendues distinguent-elles ce que la catégorie de l'effet annonce, et chaque pièce de
 * l'encodage décide-t-elle d'un cas au moins ? Sans la seconde, un encodage peut perdre un délai ou une exception sans qu'aucun rejeu ne le montre.
 */
import type { Document, Expression, Noeud } from '../../packages/noyau/norme/format.ts'
import { usages } from '../../packages/noyau/norme/lire.ts'
import { ecrireQ, lireQ, plus, q } from '../../packages/noyau/norme/nombre.ts'
import type { Attendu, Cas } from './mesurer.ts'
import type { Categorie } from './rapprocher.ts'

export const SORTIES = ['applicabilite', 'conformite', 'valeur', 'echeance', 'prealable'] as const
export type Sortie = (typeof SORTIES)[number]
export const INDETERMINES = ['indetermine', 'non_represente']

/** Réponse déterminée, écrite d'une seule façon, ou `null`. */
export function determinee(k: Sortie, v: string | null): string | null {
  if (v === null || INDETERMINES.includes(v)) return null
  if (k !== 'valeur') return v
  const n = lireQ(v)
  return n && ecrireQ(n)
}

/**
 * Par catégorie : les sorties où deux réponses doivent différer, ce qui peut aussi varier seul entre deux cas voisins, et les sorties où le texte peut
 * n'admettre qu'une réponse. Un délai, un ordre ou une condition en admettent toujours deux.
 */
const EXIGENCES: Record<
  Categorie,
  { sorties: readonly Sortie[]; seul: 'date' | 'quantite' | null; unique: readonly Sortie[] }
> = {
  calcul: { sorties: ['valeur'], seul: 'quantite', unique: ['valeur'] },
  temporalite: { sorties: ['echeance', 'conformite', 'prealable'], seul: 'date', unique: [] },
  condition_exception: { sorties: ['applicabilite', 'valeur'], seul: null, unique: [] },
  portee_renvoi: { sorties: SORTIES, seul: null, unique: ['applicabilite', 'conformite', 'valeur'] },
  modalite_acte: { sorties: ['conformite', 'prealable'], seul: null, unique: ['conformite'] },
}

const differents = (l: Attendu[], k: Sortie, sauf?: string) =>
  new Set(l.flatMap((a) => determinee(k, a[k]) ?? []).filter((v) => v !== sauf)).size > 1

/** La question du cas, où les dates, les quantités ou la disposition en jeu sont effacées. */
export function sans(c: Cas, quoi: 'date' | 'quantite' | 'disposition'): string {
  const { droit, au, disposition, faits } = c.question
  const l = Object.entries(faits).map(([k, v]) => {
    const o = v && typeof v === 'object' ? { ...(v as Record<string, unknown>) } : v
    if (o && typeof o === 'object' && typeof (o as Record<string, unknown>)[quoi] === 'string')
      Object.assign(o, { [quoi]: '*' })
    return [k, o]
  })
  return JSON.stringify([
    ...(quoi === 'date' ? [] : [droit, au]),
    quoi === 'disposition' ? '*' : disposition,
    l.sort(([a], [b]) => (String(a) < String(b) ? -1 : 1)),
  ])
}

/** Ces cas distinguent-ils ce que la catégorie annonce ? Un délai ne se montre pas par « applicable » et « non applicable ». */
export function distingue(l: Cas[], categorie: Categorie): boolean {
  const { sorties, seul } = EXIGENCES[categorie]
  const attendus = l.map((c) => c.attendu)
  // « Non pertinent » répète que la norme ne s'applique pas : cela ne dit rien d'un terme.
  const sauf = categorie === 'temporalite' ? 'non_pertinent' : undefined
  if (sorties.some((k) => differents(attendus, k, sauf))) return true
  if (!seul) return false
  const voisins = Map.groupBy(l, (c) => sans(c, seul))
  return [...voisins.values()].some((v) =>
    SORTIES.some((k) =>
      differents(
        v.map((c) => c.attendu),
        k,
      ),
    ),
  )
}

export interface ReponseUnique {
  sortie: Sortie
  reponse: string
  motif: string
}
/** Le nœud peut-il donner deux réponses déterminées selon les faits ? */
function varie(d: Document, id: string): boolean {
  const n = d.noeuds.find((x) => x.id === id)
  if (!n || n.exceptions.length || n.champ.some((c) => c.genre !== 'universel')) return true
  if (n.genre === 'obligation') return n.declencheur !== null || n.delai !== null
  if (n.genre !== 'valeur') return true
  const u = usages(n.expression)
  return u.faits.size > 0 || [...u.noeuds].some((x) => varie(d, x))
}
/** Pourquoi « le texte n'admet qu'une réponse » ne tient pas. `null` si rien ne le contredit. Les cas viennent des deux familles. */
export function defautUnique(
  lignes: {
    famille: string
    unique: ReponseUnique | null | undefined
    document: Document | string[]
    temoin: string | null
  }[],
  cas: { c: Cas; auteur: string }[],
  categories: Categorie[],
): string | null {
  const [premier] = lignes
  const u = premier?.unique
  if (!u || lignes.some((l) => !l.unique)) return 'une seule famille la déclare'
  const voulue = determinee(u.sortie, u.reponse)
  if (voulue === null) return `« ${u.reponse} » n'est pas une réponse déterminée`
  for (const { unique: x } of lignes)
    if (x?.sortie !== u.sortie || determinee(x.sortie, x.reponse) !== voulue)
      return 'les deux familles ne déclarent pas la même'
  const refuse = categories.find((k) => !EXIGENCES[k].unique.includes(u.sortie))
  if (refuse) return `un effet de catégorie ${refuse} ne l'admet pas sur « ${u.sortie} »`
  const attendus = cas.map(({ c }) => c.attendu)
  if (SORTIES.some((k) => differents(attendus, k))) return 'des cas attendent deux réponses différentes'
  for (const { famille, document, temoin } of lignes) {
    if (
      !cas.some(({ c, auteur }) => auteur === famille && determinee(u.sortie, c.attendu[u.sortie]) === voulue)
    )
      return `aucun cas de ${famille} n'attend « ${u.reponse} »`
    if (Array.isArray(document) || varie(document, temoin ?? ''))
      return `le nœud témoin de ${famille} peut répondre autrement`
  }
  return null
}

// ─── Pièces ─────────────────────────────────────────────────────────────────────────────────────

export type Chemin = (string | number)[]
/** Met `y` à cette place du nœud. */
export function poser(m: Noeud, chemin: Chemin, y: unknown): void {
  const cle = chemin.at(-1) as string
  const parent = chemin.slice(0, -1).reduce<unknown>((z, k) => (z as Record<string, unknown>)[k], m)
  ;(parent as Record<string, unknown>)[cle] = structuredClone(y)
}
/** Une pièce, et les documents où elle est neutralisée : un cas au moins doit échouer sur l'un d'eux. */
export interface Piece {
  quoi: string
  neutralises: Document[]
}
export const HORS_ECHELLE = ['1000000000000', '-1000000000000']

/** Nœuds dont dépend le témoin, lui compris. */
export function atteints(d: Document, temoin: string): Set<string> {
  const vus = new Set<string>()
  const suivre = (id: string) => {
    const n = d.noeuds.find((x) => x.id === id)
    if (!n || vus.has(id)) return
    vus.add(id)
    for (const x of usages(n).noeuds) suivre(x)
  }
  suivre(temoin)
  return vus
}
/** Pièces des nœuds de l'effet dont dépend le témoin. Un nœud d'un autre effet se contrôle avec lui. */
export function pieces(d: Document, temoin: string, declares: string[]): Piece[] {
  const vus = atteints(d, temoin)
  return d.noeuds.filter((n) => vus.has(n.id) && declares.includes(n.id)).flatMap((n) => piecesDe(n, d))
}
function piecesDe(n: Noeud, d: Document): Piece[] {
  const out: Piece[] = []
  const piece = (quoi: string, ...changer: ((m: Noeud) => void)[]) => {
    const neutralises = changer.map((f) => {
      const m = structuredClone(n)
      f(m)
      return { ...d, noeuds: d.noeuds.map((x) => (x === n ? m : x)) }
    })
    out.push({ quoi: `${n.id}, ${quoi}`, neutralises })
  }
  n.exceptions.forEach((_, i) => {
    piece(`exception ${i + 1}`, (m) => void m.exceptions.splice(i, 1))
  })
  n.champ.forEach((c, i) => {
    if (c.genre !== 'universel')
      piece(
        `champ ${i + 1}`,
        (m) => void m.champ.splice(i, 1, { genre: 'universel', motif: '', passages: [] }),
      )
  })
  if ('acte' in n && n.acte.objets.length > 1)
    n.acte.objets.forEach((o, i) => {
      piece(`objet « ${o.accompli} »`, (m) => void ('acte' in m && m.acte.objets.splice(i, 1)))
    })
  if (n.genre === 'permission' && n.condition)
    piece('condition', (m) => void Object.assign(m, { condition: null }))
  if (n.genre === 'obligation' && n.declencheur)
    piece('déclencheur', (m) => void Object.assign(m, { declencheur: null }))
  if (n.genre === 'obligation' && n.delai) {
    piece('délai', (m) => void Object.assign(m, { delai: null }))
    if ('duree' in n.delai)
      for (const [quoi, pas] of [
        ['durée, terme juste avant', -1n],
        ['durée, terme juste après', 1n],
      ] as const)
        piece(quoi, (m) => {
          if (m.genre === 'obligation' && m.delai && 'duree' in m.delai)
            m.delai.duree.valeur = decaler(m.delai.duree.valeur, pas)
        })
  }
  // Opérateurs des formules et des expressions, où qu'ils soient.
  const visiter = (x: unknown, chemin: Chemin): void => {
    if (!x || typeof x !== 'object') return
    if ('op' in x) operateur(x as { op: string }, chemin)
    for (const [k, v] of Object.entries(x)) visiter(v, [...chemin, Array.isArray(x) ? Number(k) : k])
  }
  const operateur = (o: { op: string }, chemin: Chemin) => {
    const ou = `${chemin.join('.')}, ${o.op}`
    const mettre = (suite: Chemin, y: unknown) => (m: Noeud) => poser(m, [...chemin, ...suite], y)
    if (o.op === 'et' || o.op === 'ou') {
      const { liste } = o as { liste: unknown[] } & typeof o
      liste.forEach((_, i) => {
        piece(
          `${ou}, élément ${i + 1}`,
          mettre(
            ['liste'],
            liste.filter((_, k) => k !== i),
          ),
        )
      })
    }
    const e = o as Expression
    if (e.op === 'min' || e.op === 'max') {
      piece(`${ou}, premier terme`, mettre([], e.b))
      piece(`${ou}, second terme`, mettre([], e.a))
    }
    if (e.op === 'arrondi') piece(ou, mettre([], e.de))
    const loin = (suite: Chemin) =>
      HORS_ECHELLE.map((valeur) => mettre(suite, { op: 'constante', valeur, unite: 'nombre', passages: [] }))
    if (e.op === 'bareme')
      e.tranches.forEach((_, i) => {
        piece(`${ou}, tranche ${i + 1}`, ...loin(['tranches', i, 'taux']))
      })
    if (e.op === 'selon') {
      e.cas.forEach((_, i) => {
        piece(`${ou}, cas ${i + 1}`, ...loin(['cas', i, 'alors']))
      })
      if (e.sinon) piece(`${ou}, sinon`, ...loin(['sinon']))
    }
  }
  visiter(n, [])
  return out
}
const decaler = (valeur: string, pas: bigint) => ecrireQ(plus(lireQ(valeur) ?? q(0n), q(pas)))
