import { afterAll, describe, expect, test } from 'bun:test'
import { sha256Hex } from '@bugdeloi/core/legi'

import { attente, choisir, fiabilite } from './agents.ts'
import { soumettre } from './chaine.ts'
import { canonique, ouvrir } from './magasin.ts'
import type { Source } from './source.ts'

describe('routage', () => {
  const [a, b] = [{ nom: 'a' }, { nom: 'b' }]
  test('un profil sans assez d’essais est mesuré avant d’être jugé', () =>
    expect(choisir([a, b], [{ profil: 'a', essais: 50, admises: 50, cout: 1 }]).nom).toBe('b'))
  test('ensuite, fiabilité démontrée par dollar', () => {
    const l = [
      { profil: 'a', essais: 40, admises: 36, cout: 4 },
      { profil: 'b', essais: 40, admises: 20, cout: 0.4 },
    ]
    expect(choisir([a, b], l).nom).toBe('b')
    expect(
      choisir([a, b], [l[0] as (typeof l)[0], { profil: 'b', essais: 40, admises: 1, cout: 0.4 }]).nom,
    ).toBe('a')
  })
  test('l’attente annoncée est lue', () =>
    expect([attente('Resets in 2m16s.'), attente('limit')]).toEqual([141_000, undefined]))
  test('trois réussites sur trois ne valent pas la certitude', () =>
    expect(fiabilite(3, 3)).toBeLessThan(0.5))
  test('la même valeur a la même écriture', () =>
    expect(canonique({ b: 1, a: [{ d: 1, c: 2 }] })).toBe('{"a":[{"c":2,"d":1}],"b":1}'))
})

const url = process.env.TEST_DATABASE_URL
describe.skipIf(!url)('file et journal', async () => {
  if (!url) return
  const schema = `compilateur_test_${process.pid}`
  const m = await ouvrir(url, schema)
  afterAll(async () => {
    await m.sql.unsafe(`drop schema ${schema} cascade`)
    await m.fermer()
  })
  const html = 'La demande est écrite.'
  const source: Source = {
    legiarti: 'LEGIARTI000000000001',
    num: 'T1',
    code: 'C',
    date_debut: '2020-01-01',
    date_fin: null,
    html,
    sha256: sha256Hex(html),
    note: false,
    renvois: [],
  }

  test('plusieurs processus ouvrent la même base sans se gêner', async () => {
    const l = await Promise.all(Array.from({ length: 6 }, () => ouvrir(url, schema)))
    await Promise.all(l.map((x) => x.fermer()))
  })
  test('soumettre deux fois ne crée qu’un travail', async () => {
    expect(await soumettre(m, source)).toBe(true)
    expect(await soumettre(m, source)).toBe(false)
    expect((await m.sql`select 1 from travail`).length).toBe(2)
  })
  test('un travail n’a qu’un tenant, et un jeton périmé ne clôt rien', async () => {
    const t = await m.prendre(['proposer'], 9, 400)
    expect(await m.prendre(['proposer'], 9)).toBeNull()
    await Bun.sleep(450)
    const u = await m.prendre(['proposer'], 9)
    if (!t || !u) throw new Error('travail attendu')
    const sha = await m.deposer('proposition', { x: 1 })
    expect(u.cle).toBe(t.cle)
    expect(await m.finir(t, sha)).toBe(false)
    expect(await m.finir(u, sha)).toBe(true)
    expect(await m.finir(u, sha)).toBe(false)
  })
  test('une panne de quota ne coûte aucun essai', async () => {
    await m.demander('eprouver', 'Q', 'calcul', { q: 1 })
    let t = await m.prendre(['eprouver'], 9)
    while (t && t.article !== 'Q') t = await m.prendre(['eprouver'], 9)
    if (!t) throw new Error('travail attendu')
    await m.reporter(t, 'quota', 0)
    expect((await m.prendre(['eprouver'], 9))?.tentatives).toBe(1)
  })
  test('trop de vérifications en attente ferment les nouvelles propositions', async () => {
    await m.demander('proposer', 'B', 'calcul', { n: 1 })
    for (const n of [1, 2, 3]) await m.demander('verifier', 'A', 'calcul', { n })
    expect(await m.prendre(['proposer'], 2)).toBeNull()
    expect((await m.prendre(['proposer', 'verifier'], 2))?.genre).toBe('verifier')
    expect((await m.prendre(['proposer'], 3))?.genre).toBe('proposer')
  })
  test('journal et artefacts : ajout seul', async () => {
    await m.noter('essai', 'A', null, {})
    for (const x of ['journal', 'artefact'])
      expect(m.sql.unsafe(`delete from ${x}`).execute()).rejects.toThrow('ajout seul')
  })
  test('un état ne change pas sans trace', async () => {
    const r = await m.deposer('rapport', {})
    const j = (etat: 'admise' | 'contestee') => [{ cle: 'r', etat, motifs: [], empreinte: 'e' }]
    await m.etablir('A', r, j('contestee'))
    await m.etablir('A', r, j('admise'))
    await m.etablir('A', r, j('admise'))
    await m.perimer('A', ['r'], 'texte modifié')
    await m.etablir('A', r, [])
    const l =
      await m.sql`select type, donnees->>'vers' as v from journal where article = 'A' and sujet = 'r' order by id`
    expect(l.map((x) => x.v ?? x.type)).toEqual(['contestee', 'admise', 'perimee', 'retiree'])
  })
})
