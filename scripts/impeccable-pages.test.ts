import { expect, test } from 'bun:test'
import { join } from 'node:path'
import { fixtureRoutes } from './impeccable-fixtures.ts'
import { pageRoutes, partie } from './impeccable-pages.ts'

test('la base fictive couvre chaque route dynamique, dont le dossier RSA et APL', () => {
  const routes = pageRoutes(join(import.meta.dir, '..'), fixtureRoutes, true)
  expect(routes).toContain('/enquetes/falaise-rsa-apl')
  expect(routes.every((route) => !route.includes('['))).toBe(true)
})

test('la réunion des parties redonne toutes les pages, une seule fois', () => {
  const pages = Array.from({ length: 47 }, (_, i) => `/p${i}`)
  for (const n of [1, 2, 3, 5]) {
    const parties = Array.from({ length: n }, (_, i) => partie(pages, `${i + 1}/${n}`))
    expect(parties.flat().sort()).toEqual([...pages].sort())
  }
  expect(partie(pages, undefined)).toEqual(pages)
})

test('une partie illisible est refusée, jamais lue comme « aucune page »', () => {
  for (const mauvaise of ['', '0/2', '3/2', '1', 'a/b'])
    expect(() => partie(['/'], mauvaise)).toThrow('illisible')
})
