import { expect, test } from 'bun:test'
import { resolveSandboxImage } from '../packages/runner/src/index.ts'
import { type Mutant, suitSaFiche, testSafeguards, waves } from './test-safeguards.ts'

// Sans image Catala (CI GitHub), le mutant qui modifie une valeur d'oracle n'est pas exécuté ici.
const withSandbox = await resolveSandboxImage().then(
  () => true,
  () => false,
)

test('les garde-fous du corpus rejettent chaque mutant', async () => {
  // Un mutant sans gravité, jugé dans la même vague que de vrais refus, doit apparaître comme survivant.
  const inoffensif: Mutant = {
    id: 'temoin:inoffensif',
    family: 'assertion',
    file: 'cgi/livre1/partie1/titre1/chapitre1/section1/ii/article_11.catala_fr',
    mutate: (raw) => `${raw}\n`,
    check: 'corpus',
    expect: /assertion/,
  }
  const result = await testSafeguards({ withSandbox, extra: [inoffensif] })
  expect(result.survivors).toEqual(['temoin:inoffensif'])
  expect(result.rejected).toBe(result.total - 1)
  expect(result.skipped).toBe(withSandbox ? 0 : 1)
}, 600_000)

test('une vague ne touche jamais deux fois le même fichier, et aucun mutant ne se perd', () => {
  const m = (id: string, family: Mutant['family'], file: string): Mutant => ({
    id,
    family,
    file,
    mutate: (raw) => raw,
    check: 'corpus',
    expect: /x/,
  })
  const l = [
    m('1', 'citation', 'a'),
    m('2', 'citation', 'b'),
    m('3', 'constante', 'b'),
    m('4', 'constante', 'b'),
    m('5', 'assertion', 'c'),
    m('6', 'assertion', 'c'),
    m('7', 'oracle', 'o'),
    m('8', 'oracle', 'o'),
  ]
  l.push({ ...m('9', 'constante', 'd'), check: 'oracles' })
  const v = waves(l)
  expect(
    v
      .flat()
      .map((x) => x.id)
      .sort(),
  ).toEqual(l.map((x) => x.id))
  for (const w of v) expect(new Set(w.map((x) => x.file)).size).toBe(w.length)
  // Le premier de chaque famille et tous les oracles passent seuls.
  for (const id of ['1', '3', '5', '7', '8', '9'])
    expect(v.find((w) => w.some((x) => x.id === id))).toHaveLength(1)
})

test('l’échantillon écarte une traduction dont la fiche a une version plus récente', () => {
  const t = (v: number) => `#### Article 1|LEGIARTI000000000001\n\nTexte.\n\nInterface \`Nom@v${v}\`.\n`
  const fiches = ['LEGIARTI000000000001.md', 'LEGIARTI000000000001.v2.md', 'LEGIARTI000000000002.v3.md']
  expect(suitSaFiche(t(1), fiches)).toBe(false)
  expect(suitSaFiche(t(2), fiches)).toBe(true)
  expect(suitSaFiche(t(1), fiches.slice(0, 1))).toBe(true)
  expect(suitSaFiche(t(1), [])).toBe(true)
})
