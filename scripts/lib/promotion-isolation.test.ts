import { expect, test } from 'bun:test'
import { splitByLegi, suspiciousSetAside } from './promotion-isolation.ts'

const item = (legiarti: string, prose: string) => ({ file: `${legiarti}.catala_fr`, legiarti, prose })

test('un texte modifié par LEGI ou un article abrogé ne retient pas les autres', () => {
  const items = [
    item('A', 'Le taux est de 2 %.'),
    item('B', 'Ordures ménagères sauf cas prévu.'),
    item('C', 'Abrogé depuis.'),
    item('D', 'Titre\n\nLe délai est de  trois mois.'),
  ]
  const { valid, aside } = splitByLegi(
    items,
    new Map([
      ['A', { contentText: 'Le taux est de 2 %.', textSha256: 'a' }],
      ['B', { contentText: 'Ordures ménagères, sauf cas prévu.', textSha256: 'b' }],
      ['D', { contentText: 'Le délai est de trois mois.', textSha256: 'd' }],
    ]),
  )
  expect(valid.map((v) => v.legiarti)).toEqual(['A', 'D'])
  expect(aside.map((a) => [a.legiarti, a.reason])).toEqual([
    ['B', 'text_changed'],
    ['C', 'not_in_force'],
  ])
})

test('un alinéa retiré par LEGI met la traduction de côté, même si le reste est inclus', () => {
  const cited = { ...item('A', 'Le taux est de 2 %. Il est doublé la nuit.'), sheetSha256: 'ancienne' }
  const { valid, aside } = splitByLegi(
    [cited],
    new Map([['A', { contentText: 'Le taux est de 2 %.', textSha256: 'nouvelle' }]]),
  )
  expect(valid).toEqual([])
  expect(aside[0]?.reason).toBe('text_changed')
})

test('refuse un lot vide ou écarté à plus de 10 %, exclusions de fichiers comprises', () => {
  expect(suspiciousSetAside(0, 0)).toBe(true)
  expect(suspiciousSetAside(0, 100)).toBe(true)
  expect(suspiciousSetAside(80, 20)).toBe(true)
  expect(suspiciousSetAside(90, 10)).toBe(false)
  expect(suspiciousSetAside(3155, 1)).toBe(false)
})
