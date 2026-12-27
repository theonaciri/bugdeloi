import { describe, expect, test } from 'bun:test'
import verrou from './selection.lock.json'
import {
  type Article,
  type Constat,
  type Groupe,
  piecesDe,
  SELECTION,
  type Verrou,
  verifier,
} from './selection.ts'

const lu: Verrou = verrou
const tous = SELECTION.flatMap((g) => g.cas)
/** La base telle qu'elle a été lue : chaque version porte ses passages cités. */
const base = () => ({
  articles: new Map<string, Article>(
    Object.entries(lu.articles).map(([id, l]) => [
      id,
      {
        ...l,
        texte: tous
          .flatMap((c) => [c.citant, ...(c.vise ? [c.vise] : [])])
          .filter((p) => p.legiarti === id)
          .map((p) => p.texte)
          .join(' … '),
      },
    ]),
  ),
  constats: new Map<string, Constat>(
    Object.entries(lu.constats).map(([id, preuve]) => [id, { statut: 'candidate', preuve }]),
  ),
})
type Base = ReturnType<typeof base>
const affiches = (changer: (b: Base) => void = () => {}) => {
  const b = base()
  changer(b)
  const r = verifier(SELECTION, b.articles, b.constats, lu)
  return { ...r, ids: r.groupes.flatMap((g) => g.cas.flatMap((c) => c.constats)) }
}
const changer = (b: Base, id: string, x: Partial<Article>) =>
  b.articles.set(id, { ...(b.articles.get(id) as Article), ...x })

describe('constats choisis', () => {
  test('la base telle qu’elle a été lue affiche tous les cas', () => {
    const r = affiches()
    expect([r.affiches, r.retires]).toEqual([tous.length, 0])
  })
  test('chaque pièce compte : retirée, réécrite ou sortie de vigueur, elle retire ses cas', () => {
    for (const c of tous)
      for (const id of piecesDe(c))
        for (const alterer of [
          (b: Base) => void b.articles.delete(id),
          (b: Base) => void changer(b, id, { sha256: 'autre' }),
          (b: Base) => void changer(b, id, { enVigueur: !lu.articles[id]?.enVigueur }),
        ]) {
          const restants = affiches(alterer).groupes.flatMap((g) => g.cas.map((x) => x.titre))
          expect(restants).not.toContain(c.titre)
        }
  })
  // Relecture de #1675 par Dot, SHA 76b80b470 : ces quatre sources manquaient, et le cas restait affiché.
  test('les sources du second constat et la cible du renvoi sont des pièces', () => {
    for (const [constat, piece] of [
      ['F-2026-1507', 'LEGIARTI000038790609'],
      ['F-2026-4857', 'LEGIARTI000034696286'],
      ['F-2026-1482', 'LEGIARTI000044636876'],
      ['F-2026-3523', 'LEGIARTI000018520666'],
    ] as const) {
      expect(affiches().ids).toContain(constat)
      expect(affiches((b) => void b.articles.delete(piece)).ids).not.toContain(constat)
    }
  })
  test('un 4° rétabli dans R8242-1 retire le cas, même si le passage cité n’a pas bougé', () => {
    const id = 'LEGIARTI000031356460'
    const r = affiches((b) =>
      changer(b, id, { texte: `${b.articles.get(id)?.texte} 4° Nouveau point.`, sha256: 'autre' }),
    )
    expect(r.ids).not.toContain('F-2026-3522')
  })
  test('un constat retiré, ou dont la preuve a changé, retire son cas', () => {
    for (const id of Object.keys(lu.constats)) {
      expect(affiches((b) => void b.constats.delete(id)).ids).not.toContain(id)
      expect(
        affiches((b) => void b.constats.set(id, { statut: 'candidate', preuve: 'autre' })).ids,
      ).not.toContain(id)
    }
  })
  test('le fichier d’empreintes couvre exactement la sélection', () => {
    expect(Object.keys(lu.articles).sort()).toEqual([...new Set(tous.flatMap(piecesDe))].sort())
    expect(Object.keys(lu.constats).sort()).toEqual(tous.flatMap((c) => c.constats).sort())
    for (const c of tous)
      for (const p of [c.citant, ...(c.vise ? [c.vise] : [])])
        expect(lu.articles[p.legiarti]?.enVigueur).toBe(true)
  })
  test('un passage absent du texte retire le cas', () => {
    const faux: Groupe[] = SELECTION.map((g) => ({
      ...g,
      cas: g.cas.map((c) => ({ ...c, citant: { ...c.citant, texte: 'mots absents' } })),
    }))
    const b = base()
    expect(verifier(faux, b.articles, b.constats, lu).affiches).toBe(0)
  })
  test('aucun titre répété, aucun mot réservé, et une discussion pour un cas sans constat', () => {
    expect(new Set(tous.map((c) => c.titre)).size).toBe(tous.length)
    for (const c of tous) {
      expect(c.constats.length > 0 || c.issue).toBeTruthy()
      expect(`${c.titre} ${c.explication} ${c.reserve ?? ''}`).not.toMatch(
        /prouvé|vérifié|bug de la loi|absurde|erreur/iu,
      )
    }
  })
})
