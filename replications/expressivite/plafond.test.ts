import { expect, test } from 'bun:test'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ecrire, empreinte, ICI, lireJson } from './commun.ts'
import { piecesChangees, plafonner } from './plafond.ts'
import type { Manifeste, Politique } from './rapprocher.ts'

const ici = (f: string) => join(ICI, f)
const politique = lireJson<Politique>(ici('politique.json'))
const effet = (n: number, divergent: boolean) =>
  ({
    id: `e${n}`,
    legiarti: 'LEGIARTI000000000001',
    volet: 'connu',
    categories: ['calcul'],
    capacites: [],
    divergence: divergent ? { cause: 'granularite', sans: 'openai' } : null,
  }) as unknown as Manifeste['effets'][number]
const sur = (divergents: number) =>
  plafonner(
    { effets: Array.from({ length: 1000 }, (_, i) => effet(i, i < divergents)) },
    { ...politique, structurants: [], capacites: [] },
    { articles: [] },
  ).criteres[0]

test('le seuil exact reste atteignable, un effet de moins ne l’est plus', () => {
  expect(sur(200)).toMatchObject({ confirmes: 800, plafond: 80, atteignable: true })
  expect(sur(201)).toMatchObject({ confirmes: 799, plafond: 79.9, atteignable: false })
})

test('un critère sans effet n’est pas atteint', () => {
  const { criteres, atteignable } = plafonner({ effets: [effet(1, false)] }, politique, { articles: [] })
  expect(atteignable).toBe(false)
  for (const c of criteres.filter((x) => x.effets === 0)) expect(c.atteignable).toBe(false)
})

test('le plafond publié se refait depuis le manifeste figé', () => {
  const { manifeste_sha256, version, ...publie } = lireJson<Record<string, unknown>>(ici('plafond.json'))
  expect(version).toBe(1)
  expect(manifeste_sha256).toBe(empreinte(ici('manifeste.json')))
  expect(plafonner(lireJson(ici('manifeste.json')), politique, lireJson(ici('lot.json')))).toEqual(
    publie as never,
  )
  expect(readFileSync(ici('manifeste.json'), 'utf8')).toBe(`${ecrire(lireJson(ici('manifeste.json')))}\n`)
})

test('un seuil, un lot ou un manifeste changé après le gel est refusé', () => {
  expect(piecesChangees()).toEqual([])
  const dossier = mkdtempSync(join(tmpdir(), 'plafond-'))
  try {
    for (const [f, avant, apres] of [
      ['politique.json', '"ensemble": 80', '"ensemble": 50'],
      ['lot.json', 'LEGIARTI', 'LEGIARTX'],
      ['manifeste.json', '"divergence": null', '"divergence":  null'],
    ] as const) {
      for (const g of ['politique.json', 'lot.json', 'manifeste.json', 'engagements.json'])
        cpSync(ici(g), join(dossier, g))
      const texte = readFileSync(ici(f), 'utf8')
      expect(texte).toContain(avant)
      writeFileSync(join(dossier, f), texte.replace(avant, apres))
      expect(piecesChangees(dossier)).toEqual([`${f} n’est pas celui qui a été figé`])
    }
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
})
