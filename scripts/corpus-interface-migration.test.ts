import { expect, test } from 'bun:test'
import { indexSheets, interfaceTarget, readCorpusBase, type SheetRef } from './corpus-interface-migration'

const id = 'LEGIARTI000000000001'
const v1: SheetRef = { version: 1, path: `corpus/analyses/${id}.md` }
const v2: SheetRef = { version: 2, path: `corpus/analyses/${id}.v2.md` }
const v3: SheetRef = { version: 3, path: `corpus/analyses/${id}.v3.md` }
const old = indexSheets([v1.path]).get(id)
const next = indexSheets([v1.path, v2.path]).get(id)
const latest = indexSheets([v1.path, v2.path, v3.path]).get(id)

test('N1 puis N2, jamais les deux dans la même PR', () => {
  expect(
    interfaceTarget({
      current: next,
      base: old,
      cites: 1,
      translationUnchanged: true,
      sameSheet: () => true,
    }),
  ).toEqual({ target: v1, pending: v2 })
  expect(
    interfaceTarget({
      current: next,
      base: next,
      cites: 2,
      translationUnchanged: false,
      sameSheet: () => true,
    }),
  ).toEqual({ target: v2 })
  expect(
    interfaceTarget({
      current: next,
      base: old,
      cites: 2,
      translationUnchanged: false,
      sameSheet: () => true,
    }).failure,
  ).toContain('déjà fusionnée')
  expect(
    interfaceTarget({ current: old, base: old, cites: 2, translationUnchanged: false, sameSheet: () => true })
      .failure,
  ).toContain('pas la dernière')
})

test('une traduction modifiée ne conserve pas un pin antérieur et ne le rétrograde pas', () => {
  expect(
    interfaceTarget({
      current: next,
      base: next,
      cites: 1,
      translationUnchanged: false,
      sameSheet: () => true,
    }).failure,
  ).toContain('pas la dernière')
  expect(
    interfaceTarget({
      current: latest,
      base: latest,
      cites: 2,
      translationUnchanged: false,
      sameSheet: () => true,
    }).failure,
  ).toContain('pas la dernière')
  expect(
    interfaceTarget({ current: old, base: next, cites: 1, translationUnchanged: true, sameSheet: () => true })
      .failure,
  ).toContain('retrait')
})

test('les fiches absentes, non approuvées ou modifiées ne servent pas de preuve', () => {
  expect(
    interfaceTarget({
      current: next,
      base: undefined,
      cites: 2,
      translationUnchanged: false,
      sameSheet: () => true,
    }).failure,
  ).toContain('aucune sur la base')
  expect(
    interfaceTarget({
      current: next,
      base: old,
      cites: 1,
      translationUnchanged: true,
      sameSheet: () => false,
    }).failure,
  ).toContain('historique')
  expect(
    interfaceTarget({
      current: next,
      base: next,
      cites: 2,
      translationUnchanged: false,
      sameSheet: () => false,
    }).failure,
  ).toContain('intacte')
  expect(() => readCorpusBase(['--base'])).toThrow('SHA de base complet')
  expect(() => readCorpusBase([], { CI: 'true', GITHUB_EVENT_NAME: 'pull_request' })).toThrow(
    'SHA de base complet',
  )
  expect(() => readCorpusBase(['--base', 'f'.repeat(40)])).toThrow()
})
