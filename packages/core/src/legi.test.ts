import { describe, expect, test } from 'bun:test'
import { CODES, LEGITEXT_RE, normalizeLegalText } from './legi.ts'

describe('codes suivis', () => {
  test('chaque sigle désigne un LEGITEXT distinct et un titre de code', () => {
    const entries = Object.entries(CODES)
    for (const [key, code] of entries) {
      expect(code.short).toBe(key as typeof code.short)
      expect(code.id).toMatch(LEGITEXT_RE)
      expect(code.title).toStartWith('Code ')
    }
    expect(new Set(entries.map(([, code]) => code.id)).size).toBe(entries.length)
    expect(new Set(entries.map(([, code]) => code.title)).size).toBe(entries.length)
  })

  test('identifiants relevés dans le stock LEGI pour le travail et l’action sociale', () => {
    expect(CODES.CT.id).toBe('LEGITEXT000006072050')
    expect(CODES.CASF.id).toBe('LEGITEXT000006074069')
  })

  test('identifiants relevés dans le stock LEGI pour la route, la consommation et le monétaire et financier', () => {
    expect(CODES.CR.id).toBe('LEGITEXT000006074228')
    expect(CODES.CCONS.id).toBe('LEGITEXT000006069565')
    expect(CODES.CMF.id).toBe('LEGITEXT000006072026')
  })
})

test('un signe « < » du texte n’est pas une balise : la normalisation est stable quand on la répète', () => {
  const html = '<p>D&eacute;passement &lt; ou = 25 % du prix : 120 %. Entre 25 et &gt; 50 % : 150 %.</p>'
  const une = normalizeLegalText(html)
  expect(une).toContain('< ou = 25 %')
  expect(une).toContain('> 50 %')
  expect(normalizeLegalText(une)).toBe(une)
  expect(normalizeLegalText('a<br/>b<!-- c --><sup>2</sup>')).toBe('a b2')
})
