import { afterAll, describe, expect, test } from 'bun:test'
import {
  chmodSync,
  cpSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { legalTextHash } from '../packages/core/src/legi.ts'
import type { TexteEpingle } from '../packages/noyau/src/certificat.ts'
import { appelerSite, ecarts, homonymes, verifier } from './noyau.ts'

const PUBLIE = resolve(import.meta.dir, '../certificats')
const dossiers: string[] = []
const copie = () => {
  const d = mkdtempSync(join(tmpdir(), 'noyau-'))
  dossiers.push(d)
  cpSync(PUBLIE, d, { recursive: true })
  return d
}
afterAll(() => {
  for (const d of dossiers) rmSync(d, { recursive: true, force: true })
})
const ID = 'LEGIARTI000032807208'
const lire = (d: string, f: string) => readFileSync(join(d, f), 'utf8')
const epingle = JSON.parse(lire(PUBLIE, `textes/${ID}.json`)) as TexteEpingle
const actuelle = { id: ID, etat: 'VIGUEUR', dateDebut: epingle.date_debut, dateFin: '2999-01-01' }
const legi = {
  id: ID,
  num: epingle.num,
  etat: 'VIGUEUR',
  dateDebut: epingle.date_debut,
  dateFin: '2999-01-01',
  textSha256: epingle.text_sha256,
  contentHtml: `<p><br/>${epingle.alineas.join('</p><p>')}</p>`,
  notaHtml: '\n',
  text: { id: epingle.code },
  versions: [actuelle],
}

describe('falsifications', () => {
  test('les certificats publiés se recalculent à l’identique', async () => {
    expect((await verifier()).erreurs).toEqual([])
  }, 60_000)

  test('un fichier retouché, en trop, ou un bilan faux est refusé', async () => {
    const d = copie()
    writeFileSync(
      join(d, ID, 'programme.catala_fr'),
      lire(d, `${ID}/programme.catala_fr`).replace('120 €', '130 €'),
    )
    writeFileSync(
      join(d, 'textes/LEGIARTI000000000001.json'),
      JSON.stringify({ ...epingle, legiarti: 'LEGIARTI000000000001' }),
    )
    writeFileSync(
      join(d, 'bilan.json'),
      lire(d, 'bilan.json').replace(/"certifies": \d+/, '"certifies": 3000'),
    )
    const { erreurs } = await verifier(d)
    expect(erreurs.some((e) => e.includes('programme différent'))).toBe(true)
    expect(erreurs.some((e) => e.includes("aucun certificat ne l'utilise"))).toBe(true)
    expect(erreurs.some((e) => e.includes('bilan.json'))).toBe(true)
  }, 60_000)

  test('un identifiant mal formé ou une date d’examen impossible est refusé', async () => {
    const d = copie()
    const court = 'LEGIARTI99999999999'
    cpSync(join(d, ID), join(d, court), { recursive: true })
    writeFileSync(
      join(d, 'bilan.json'),
      lire(d, 'bilan.json').replace(/"examines_le": "[^"]+"/, '"examines_le": "1900-01-01"'),
    )
    const { erreurs } = await verifier(d)
    expect(erreurs.some((e) => e.startsWith(court) && e.includes('nom de dossier'))).toBe(true)
    expect(erreurs.some((e) => e.includes('date d’examen'))).toBe(true)
    writeFileSync(join(d, 'bilan.json'), lire(d, 'bilan.json').replace('1900-01-01', '2026-11-31'))
    expect((await verifier(d)).erreurs.some((e) => e.includes('impossible'))).toBe(true)
    writeFileSync(join(d, `textes/${court}.json`), JSON.stringify({ ...epingle, legiarti: court }))
    await expect(verifier(d)).rejects.toThrow(court)
  }, 60_000)

  test('un lien symbolique est refusé', async () => {
    const d = copie()
    renameSync(join(d, ID, 'certificat.json'), join(d, 'ailleurs.json'))
    symlinkSync('../ailleurs.json', join(d, ID, 'certificat.json'))
    expect((await verifier(d)).erreurs.join()).toContain('lien ou fichier spécial')
    const e = copie()
    chmodSync(join(e, ID, 'programme.catala_fr'), 0o755)
    expect((await verifier(e)).erreurs.join()).toContain('exécutable')
  })

  test('un texte faux mais cohérent, ou une ancienne version, ne passe pas la comparaison à LEGI', () => {
    expect(ecarts(epingle, legi, '2026-12-22')).toEqual([])
    const alineas = epingle.alineas.map((x) => x.replace('120', '999'))
    const faux = { ...epingle, alineas, text_sha256: legalTextHash(alineas.join('\n')) }
    expect(ecarts(faux, legi, '2026-12-22').join()).toContain('empreinte')
    const ancienne = { ...legi, etat: 'MODIFIE', dateFin: '2025-02-16' }
    expect(ecarts({ ...epingle, date_fin: '2025-02-16' }, ancienne, '2026-12-22').join()).toContain(
      'pas en vigueur',
    )
    expect(
      ecarts(epingle, { ...legi, notaHtml: '<p>Applicable en 2030.</p>' }, '2026-12-22').join(),
    ).toContain('note')
    expect(
      ecarts(
        {
          ...epingle,
          alineas: [epingle.alineas.join(' ').slice(0, 20), epingle.alineas.join(' ').slice(21)],
        },
        legi,
        '2026-12-22',
      ).join(),
    ).toContain('alinéas')
    // Regroupement caché dans un saut de ligne : la même chaîne une fois jointe.
    const deux = { ...legi, contentHtml: '<p>Un.</p><p>Deux.</p>', textSha256: legalTextHash('Un. Deux.') }
    expect(
      ecarts(
        { ...epingle, alineas: ['Un.\nDeux.'], text_sha256: deux.textSha256 },
        deux,
        '2026-12-22',
      ).join(),
    ).toContain('alinéas')
    // D344-5-14 a deux versions en vigueur le même jour : aucune ne peut être choisie.
    expect(
      homonymes(epingle, [
        { id: ID, num: epingle.num },
        { id: 'LEGIARTI000000000002', num: 'D213-10' },
      ]),
    ).toEqual([])
    expect(
      homonymes(epingle, [
        { id: ID, num: epingle.num },
        { id: 'LEGIARTI000000000002', num: epingle.num },
      ]).join(),
    ).toContain('plusieurs versions')
    // L311-3 (sécurité sociale) : deux versions le 28/02/2025, une seule ensuite. La date d'examen décide.
    const ancien = {
      id: 'LEGIARTI000000000003',
      etat: 'MODIFIE',
      dateDebut: '2016-07-01',
      dateFin: '2025-03-01',
    }
    const chaine = { ...legi, versions: [actuelle, ancien] }
    expect(ecarts(epingle, chaine, '2025-02-28').join()).toContain('autres versions')
    expect(ecarts(epingle, chaine, '2025-03-01').join()).not.toContain('autres versions')
    const lire = (versions: (typeof legi)['versions'] | object[], jour = '2026-12-26') =>
      ecarts(epingle, { ...legi, versions } as typeof legi, jour).join()
    expect(lire([])).toContain('à l’identique')
    expect(lire([ancien])).toContain('à l’identique')
    expect(lire([{ ...actuelle, dateFin: '2027-01-01' }])).toContain('à l’identique')
    const vide = { id: 'LEGIARTI000000000004', etat: null, dateDebut: null, dateFin: null }
    expect(lire([actuelle, vide])).toContain('sans date connue')
    // Ces métadonnées suffisent à exclure un chevauchement.
    expect(lire([actuelle, { ...vide, dateFin: '2025-03-01' }])).toBe('')
    expect(lire([actuelle, { ...vide, etat: 'ABROGE_DIFF', dateDebut: '2030-01-01' }])).toBe('')
    const muet = { ...legi, versions: undefined } as unknown as typeof legi
    expect(ecarts(epingle, muet, '2025-03-01').join()).toContain('ne donne pas les versions')
    expect(homonymes(epingle, []).join()).toContain('introuvable')
    expect(ecarts(epingle, null, '2026-12-22')).toEqual(['inconnu de LEGI'])
  })

  test('une coupure du réseau est réessayée, une panne durable n’est pas un succès', async () => {
    let appels = 0
    const bon = () => new Response(JSON.stringify({ result: { content: [{ text: '{"id":"x"}' }] } }))
    const instable = async () => {
      if (++appels < 3) throw new Error('ECONNRESET')
      return bon()
    }
    expect(
      await appelerSite<{ id: string }>('http://essai', 'get_article', {}, instable, async () => {}),
    ).toEqual({ id: 'x' })
    expect(appels).toBe(3)
    const page = async () => new Response('<html>502</html>')
    await expect(appelerSite('http://essai', 'get_article', {}, page, async () => {})).rejects.toThrow(
      'illisible',
    )
    const mort = async () => new Response('', { status: 503 })
    await expect(appelerSite('http://essai', 'get_article', {}, mort, async () => {})).rejects.toThrow(
      'HTTP 503',
    )
  })
})
