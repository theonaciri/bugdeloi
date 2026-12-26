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
  const verdict = (cle: string, etat: 'admise' | 'contestee') => ({ cle, etat, motifs: [], empreinte: 'e' })
  /** Une vérification neuve de cet article, prise pour `bailMs`. */
  const verification = async (article: string, n: number, bailMs?: number) => {
    await m.demander('verifier', article, 'calcul', { n })
    await m.sql`update travail set priorite = 1000 where article = ${article} and fini is null`
    const t = await m.prendre(['verifier'], 99, bailMs)
    if (t?.article !== article) throw new Error('travail attendu')
    return t
  }
  test('un état ne change pas sans trace', async () => {
    const r = await m.deposer('rapport', {})
    const etablir = async (n: number, l: ReturnType<typeof verdict>[]) =>
      expect(await m.conclure(await verification('E', n), r, l)).toBe(true)
    await etablir(1, [verdict('r', 'contestee')])
    await etablir(2, [verdict('r', 'admise')])
    await etablir(3, [verdict('r', 'admise')])
    await m.perimer('E', ['r'], 'texte modifié')
    await etablir(4, [])
    const l =
      await m.sql`select type, donnees->>'vers' as v from journal where article = 'E' and sujet = 'r' order by id`
    expect(l.map((x) => x.v ?? x.type)).toEqual(['contestee', 'admise', 'perimee', 'retiree'])
  })
  // Issue #1455 : un travail repris établissait ses états avant de découvrir que son jeton ne valait plus rien.
  test('une vérification au bail repris ne touche ni aux règles ni au journal', async () => {
    const [ancien, recent] = [await m.deposer('rapport', { n: 1 }), await m.deposer('rapport', { n: 2 })]
    const t1 = await verification('G', 1, 300)
    await Bun.sleep(350)
    const t2 = await m.prendre(['verifier'], 99)
    if (t2?.cle !== t1.cle) throw new Error('reprise attendue')
    expect(await m.conclure(t2, recent, [verdict('r', 'contestee')])).toBe(true)
    const t3 = await verification('G', 3)
    expect(await m.conclure(t3, recent, [verdict('r', 'admise'), verdict('s', 'admise')])).toBe(true)
    const photo = async () =>
      JSON.stringify([
        await m.sql`select cle, etat, rapport from regle where article = 'G' order by cle`,
        await m.sql`select id from journal where article = 'G' order by id`,
      ])
    const avant = await photo()
    expect(await m.conclure(t1, ancien, [])).toBe(false)
    expect(await photo()).toBe(avant)
  })
  test('une vérification valable, mais dépassée par une plus récente, se termine sans rien établir', async () => {
    const r = await m.deposer('rapport', { n: 3 })
    const lente = await verification('H', 1)
    const rapide = await verification('H', 2)
    expect(await m.conclure(rapide, r, [verdict('r', 'admise')])).toBe(true)
    expect(await m.conclure(lente, r, [])).toBe(false)
    expect((await m.sql`select etat from regle where article = 'H'`).map((x) => x.etat)).toEqual(['admise'])
    expect((await m.sql`select 1 from travail where article = 'H' and fini is null`).length).toBe(0)
  })
  test('deux vérifications créées dans la même milliseconde gardent leur ordre', async () => {
    const r = await m.deposer('rapport', { n: 5 })
    const [a, b] = [await verification('J', 1), await verification('J', 2)]
    await m.sql`update travail set cree = '2026-01-01 00:00:00.000100+00' where cle = ${a.cle}`
    await m.sql`update travail set cree = '2026-01-01 00:00:00.000500+00' where cle = ${b.cle}`
    expect(await m.conclure(a, r, [])).toBe(true)
    expect(await m.conclure(b, r, [verdict('r', 'admise')])).toBe(true)
    expect((await m.sql`select etat from regle where article = 'J'`).map((x) => x.etat)).toEqual(['admise'])
  })
  test('deux conclusions simultanées du même travail : une seule compte', async () => {
    const r = await m.deposer('rapport', { n: 4 })
    const t = await verification('I', 1)
    const l = await Promise.all([1, 2, 3].map(() => m.conclure(t, r, [verdict('r', 'admise')])))
    expect(l.filter(Boolean)).toHaveLength(1)
    expect((await m.sql`select 1 from journal where article = 'I' and type = 'verification'`).length).toBe(1)
  })
})
