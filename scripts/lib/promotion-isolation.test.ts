import { expect, test } from 'bun:test'
import { splitByLegi } from './promotion-isolation.ts'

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
      ['A', { contentText: 'Le taux est de 2 %.' }],
      ['B', { contentText: 'Ordures ménagères, sauf cas prévu.' }],
      ['D', { contentText: 'Le délai est de trois mois.' }],
    ]),
  )
  expect(valid.map((v) => v.legiarti)).toEqual(['A', 'D'])
  expect(aside.map((a) => [a.legiarti, a.reason])).toEqual([
    ['B', 'text_changed'],
    ['C', 'not_in_force'],
  ])
})
