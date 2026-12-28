import { describe, expect, test } from 'bun:test'
import contexte from '../../packages/noyau/norme/contexte.json'
import type { Contexte } from '../../packages/noyau/norme/question.ts'
import { controlerContexte, lireTrace, situerTitres, type Trace } from './contexte.ts'
import lot from './lot.json'

const trace = (titres: string[]): Trace => ({
  id: 'LEGIARTI000000000000',
  code: "Code de l'action sociale et des familles",
  num: 'D1',
  date_debut: '2000-01-01',
  date_fin: '2999-01-01',
  titres,
})

describe('situerTitres', () => {
  test('retire un niveau au numéro composé sans le tronquer', () => {
    const { version } = situerTitres(
      trace(['Partie réglementaire', 'Chapitre IV : A', 'Section 1-1 : B', 'Sous-section 2 : C']),
    )
    expect(version.chemin).toEqual(['chapitre IV', 'sous-section 2'])
    expect(version.complet).toBe(false)
  })

  test('garde un numéro entier suivi d’un tiret de ponctuation', () => {
    expect(situerTitres(trace(['Section 1 - Dispositions'])).version.chemin).toEqual(['section 1'])
  })
})

describe('contexte.json', () => {
  const publie = contexte as unknown as Contexte

  test('correspond à la trace dans les deux sens', () => {
    expect(controlerContexte(publie, lireTrace())).toEqual([])
  })

  test('refuse une entrée faussée dont la ligne de trace a été retirée', () => {
    const faux = structuredClone(publie)
    const version = faux.articles.CASF?.['D344-5-4']?.[0]
    if (!version) throw new Error('D344-5-4 absent')
    version.chemin = [...version.chemin.slice(0, 3), 'section 1', ...version.chemin.slice(3)]
    version.complet = true
    const trace = lireTrace().filter((l) => l.num !== 'D344-5-4')
    expect(controlerContexte(faux, trace)).toEqual(['entrée sans trace : CASF D344-5-4 2009-03-27'])
  })

  test('trace exactement les 58 articles du lot et leurs cibles, une fois chacun', () => {
    const cibles = lot.articles.flatMap((a) =>
      a.renvois.flatMap((r: { cibles: { legiarti: string }[] | null }) => r.cibles ?? []),
    )
    const attendus = new Set([...lot.articles, ...cibles].map((a) => a.legiarti))
    const traces = lireTrace().map((l) => l.id)
    expect(lot.articles).toHaveLength(58)
    expect(traces).toHaveLength(new Set(traces).size)
    expect(traces.toSorted()).toEqual([...attendus].toSorted())
  })

  test('situe les articles du lot à leur date', () => {
    const trace = new Map(lireTrace().map((l) => [l.id, l]))
    for (const a of lot.articles) {
      const ligne = trace.get(a.legiarti)
      expect([ligne?.num, ligne?.date_debut]).toEqual([a.num, a.date_debut])
    }
  })
})
