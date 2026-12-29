import { describe, expect, test } from 'bun:test'
import { generateKeyPairSync } from 'node:crypto'
import {
  type Avis,
  type Entree,
  empreinteDiff,
  empreintePolitique,
  lireAvis,
  POLITIQUE,
  signerAvis,
} from './lib/avis.ts'
import { avisEnVigueur } from './lib/verdict.ts'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const cles = { openai: [publicKey.export({ format: 'der', type: 'spki' }).toString('base64')] }
const privee = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString()
const avis: Avis = {
  role: 'relecteur',
  depot: 'theonaciri/bugdeloi',
  pr: 7,
  commit: 'a'.repeat(40),
  base: 'b'.repeat(40),
  diff: '1'.repeat(64),
  politique: '2'.repeat(64),
  auteurs: ['anthropic', 'google'],
  famille: 'openai',
  avis: 'favorable',
  defauts: 0,
  date: '2026-12-29T10:00:00Z',
}
const bloc = signerAvis(avis, privee)

describe('bloc V2', () => {
  test('se relit à l’identique, dans son seul rôle', () => {
    expect(lireAvis(`Relu.\n\n${bloc}\n`, 'relecteur', cles)).toEqual(avis)
    expect(lireAvis(bloc, 'auteur', cles)).toBeNull()
    expect(lireAvis(bloc.replaceAll('VERDICT', 'AUTEUR'), 'auteur', cles)).toBeNull()
  })

  test('tout champ modifié fait tomber la signature', () => {
    const lignes = bloc.split('\n').slice(1, 12)
    expect(lignes).toHaveLength(11)
    for (const ligne of lignes) {
      const [cle = '', valeur = ''] = ligne.split(': ')
      const autre: Record<string, string> = {
        depot: 'theonaciri/autre',
        pr: '8',
        auteurs: 'anthropic',
        famille: 'mistral',
        avis: 'defavorable',
        defauts: '1',
        date: '2026-12-29T10:00:01Z',
      }
      const change = autre[cle] ?? `${valeur[0] === 'f' ? 'e' : 'f'}${valeur.slice(1)}`
      expect(change).not.toBe(valeur)
      const faux = bloc.replace(ligne, `${cle}: ${change}`)
      expect(lireAvis(faux, 'relecteur', { ...cles, mistral: cles.openai })).toBeNull()
    }
  })

  test('cité, caché ou répété, il ne compte pas', () => {
    for (const corps of [`\`\`\`\n${bloc}`, `<!--\n${bloc}`, `${bloc}\n${bloc}`, `${bloc}\nsuite`])
      expect(lireAvis(corps, 'relecteur', cles)).toBeNull()
  })

  test('un auteur ne relit pas et un autre n’atteste pas à sa place', () => {
    expect(() => signerAvis({ ...avis, auteurs: ['openai'] }, privee)).toThrow('ne relit pas')
    expect(() => signerAvis({ ...avis, role: 'auteur' }, privee)).toThrow('parmi les auteurs')
    expect(() => signerAvis({ ...avis, auteurs: ['google', 'anthropic'] }, privee)).toThrow('non triés')
  })

  test('un refus V2 suspend aussi un avis V1 : l’ancien circuit ne l’ignore pas', () => {
    const refus = signerAvis({ ...avis, avis: 'defavorable', defauts: 1 }, privee)
    const revue = { body: refus, submittedAt: avis.date, lastEditedAt: null, commit: { oid: avis.commit } }
    expect(avisEnVigueur([revue], { depot: avis.depot, pr: 7, famille: 'openai' }, cles)).toBeNull()
  })
})

describe('empreintes', () => {
  const e = (path: string, sha = 'x', mode = '100644'): Entree => ({ path, sha, mode })

  test('le diff ne dépend que de ce qui change, contenu, mode, ajout et retrait', () => {
    const base = [e('a'), e('b'), e('c')]
    const ref = empreinteDiff(base, [e('a', 'y'), e('b'), e('c')])
    expect(empreinteDiff([...base].reverse(), [e('c'), e('b'), e('a', 'y')])).toBe(ref)
    expect(empreinteDiff([e('a'), e('z')], [e('a', 'y'), e('z')])).toBe(ref)
    const autres = [
      [e('a', 'z'), e('b'), e('c')],
      [e('a', 'x', '100755'), e('b'), e('c')],
      [e('b'), e('c')],
      [...base, e('d')],
      base,
    ].map((tete) => empreinteDiff(base, tete))
    expect(new Set([ref, ...autres]).size).toBe(6)
  })

  test('la politique change avec chacune de ses pièces, et rien ne la remplace', () => {
    const tout = POLITIQUE.map((p) => e(p))
    const ref = empreintePolitique(tout)
    expect(ref).toMatch(/^[0-9a-f]{64}$/)
    expect(empreintePolitique([...tout, e('README.md')])).toBe(ref)
    for (const p of POLITIQUE) {
      expect(empreintePolitique(tout.map((x) => (x.path === p ? e(p, 'y') : x)))).not.toBe(ref)
      expect(empreintePolitique(tout.filter((x) => x.path !== p))).toBeNull()
    }
  })

  test('chaque pièce de la politique existe dans le dépôt', async () => {
    for (const p of POLITIQUE) expect(await Bun.file(new URL(`../${p}`, import.meta.url)).exists()).toBe(true)
  })
})
