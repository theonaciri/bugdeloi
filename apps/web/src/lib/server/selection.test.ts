import { expect, test } from 'bun:test'
import { type Groupe, SELECTION, verifier } from './selection.ts'

const cas = (x: Partial<Groupe['cas'][number]> = {}): Groupe['cas'][number] => ({
  constats: ['F-1'],
  titre: 'Cas',
  explication: 'Explication',
  citant: { code: 'CSS', num: 'D1', legiarti: 'A', texte: "Le délai prévu à l'article 2" },
  vise: { code: 'CSS', num: '2', legiarti: 'B', texte: 'Autre sujet' },
  ...x,
})
const groupe = (...l: Groupe['cas']): Groupe[] => [{ id: 'g', titre: 'G', chapeau: '', cas: l }]
const textes = new Map([
  ['A', 'Le  délai prévu à l’article 2 est de six mois.'],
  ['B', 'Autre sujet.'],
])
const actifs = new Map([['F-1', 'candidate']])

test('un cas dont les citations et le constat tiennent est affiché', () => {
  const r = verifier(groupe(cas()), textes, actifs)
  expect([r.affiches, r.retires]).toEqual([1, 0])
  expect(r.groupes[0]?.cas[0]?.statuts).toEqual([{ id: 'F-1', statut: 'candidate' }])
})
test('un texte changé, une cible changée ou un constat retiré font disparaître le cas', () => {
  for (const [t, a] of [
    [new Map([...textes, ['A', 'Le délai est supprimé.']]), actifs],
    [new Map([...textes, ['B', 'Nouveau texte.']]), actifs],
    [new Map([['A', textes.get('A') as string]]), actifs],
    [textes, new Map<string, string>()],
  ] as const) {
    const r = verifier(groupe(cas()), t, a)
    expect([r.affiches, r.retires, r.groupes.length]).toEqual([0, 1, 0])
  }
})
test('un cas relevé à la main n’a pas de constat, mais une issue', () => {
  expect(verifier(groupe(cas({ constats: [], issue: 1 })), textes, new Map()).affiches).toBe(1)
  for (const c of SELECTION.flatMap((g) => g.cas)) expect(c.constats.length > 0 || c.issue).toBeTruthy()
})
test('la sélection ne répète ni un titre ni un constat, et n’emploie aucun mot réservé', () => {
  const tous = SELECTION.flatMap((g) => g.cas)
  const constats = tous.flatMap((c) => c.constats)
  expect(new Set(constats).size).toBe(constats.length)
  expect(new Set(tous.map((c) => c.titre)).size).toBe(tous.length)
  for (const c of tous)
    expect(`${c.titre} ${c.explication} ${c.reserve ?? ''}`).not.toMatch(
      /prouvé|vérifié|bug de la loi|absurde|erreur/iu,
    )
})
