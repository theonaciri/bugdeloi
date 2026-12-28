import { describe, expect, test } from 'bun:test'
import contexte from '../../packages/noyau/norme/contexte.json'
import { lireTrace, situerTitres, type Trace } from './contexte.ts'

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
  test('porte pour chaque article de la trace ce que la dérivation donne', () => {
    const articles = contexte.articles as Record<string, Record<string, unknown[]>>
    const lignes = lireTrace()
    expect(lignes.length).toBeGreaterThan(0)
    for (const ligne of lignes) {
      const { code, version } = situerTitres(ligne)
      expect(articles[code]?.[ligne.num]).toContainEqual(version)
    }
  })
})
