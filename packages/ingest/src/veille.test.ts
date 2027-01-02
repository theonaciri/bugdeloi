import { describe, expect, test } from 'bun:test'
import { createWriteStream } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import { pack } from 'tar-stream'
import {
  articlesCites,
  codeDeSortie,
  constater,
  lireDocument,
  noter,
  releverArchive,
  type Suivi,
  supprimer,
  type Version,
} from './veille.ts'

const ancienne = 'LEGIARTI999990000001'
const nouvelle = 'LEGIARTI999990000002'
const autre = 'LEGIARTI999990000009'
const ouverte = '2999-01-01'

const version = (id: string, debut: string, fin = ouverte, etat = 'VIGUEUR'): Version => ({
  id,
  debut,
  fin,
  etat,
})

function xml(propre: Version, versions: Version[], texte = 'Le plafond est de 10 euros.', renvoi = '') {
  const liens = versions
    .map(
      (v) => `<VERSION etat="${v.etat}"><LIEN_ART debut="${v.debut}" fin="${v.fin}" id="${v.id}"/></VERSION>`,
    )
    .join('')
  return `<?xml version="1.0" encoding="UTF-8"?>
<ARTICLE><META><META_COMMUN><ID>${propre.id}</ID></META_COMMUN><META_SPEC><META_ARTICLE><NUM>7</NUM>
<ETAT>${propre.etat}</ETAT><DATE_DEBUT>${propre.debut}</DATE_DEBUT><DATE_FIN>${propre.fin}</DATE_FIN>
</META_ARTICLE></META_SPEC></META><VERSIONS>${liens}</VERSIONS>
<BLOC_TEXTUEL><CONTENU><p>${texte}</p></CONTENU></BLOC_TEXTUEL>
<LIENS>${renvoi && `<LIEN id="${renvoi}"/>`}</LIENS></ARTICLE>`
}

function lus(...documents: string[]) {
  const suivis = new Map<string, Suivi>()
  for (const d of documents) noter(suivis, new Set([ancienne]), lireDocument(d))
  return suivis
}
const verdict = (suivis: Map<string, Suivi>, date: string, textes: Record<string, string> = {}) =>
  constater(suivis, new Set([ancienne]), date, textes)[0]

describe('veille des textes cités', () => {
  const seule = version(ancienne, '2025-09-10')
  const close = version(ancienne, '2025-09-10', '2026-10-01', 'MODIFIE')
  const suite = version(nouvelle, '2026-10-01')

  test('une version sans suite reste en vigueur, à partir de son premier jour seulement', () => {
    const suivis = lus(xml(seule, [seule]))
    expect(verdict(suivis, '2027-01-01')).toMatchObject({ statut: 'en vigueur', texte: 'sans citation' })
    expect(verdict(suivis, '2025-09-09')?.statut).toBe('pas encore en vigueur')
  })

  test('une version postérieure remplace la version citée à partir de son premier jour', () => {
    const suivis = lus(xml(suite, [close, suite]))
    expect(verdict(suivis, '2026-09-30')).toMatchObject({
      statut: 'changement prévu',
      successeur: { id: nouvelle },
    })
    for (const date of ['2026-10-01', '2027-01-01']) {
      expect(verdict(suivis, date)).toMatchObject({ statut: 'remplacée', successeur: { id: nouvelle } })
    }
    expect(codeDeSortie(constater(suivis, new Set([ancienne]), '2027-01-01'))).toBe(1)
    expect(codeDeSortie(constater(suivis, new Set([ancienne]), '2026-07-01'))).toBe(0)
  })

  test('une date de fin sans suite vaut abrogation, une suite expirée aussi', () => {
    const suivis = lus(xml(close, [close]))
    expect(verdict(suivis, '2026-09-30')?.statut).toBe('changement prévu')
    expect(verdict(suivis, '2026-10-01')?.statut).toBe('abrogée')
    const expiree = version(nouvelle, '2026-10-01', '2026-12-01', 'ABROGE')
    const apres = verdict(lus(xml(close, [close, expiree])), '2027-01-01')
    expect(apres).toMatchObject({ statut: 'abrogée' })
    expect(apres?.successeur).toBeUndefined()
  })

  test('un état jamais en vigueur ne passe pas pour à jour', () => {
    for (const etat of ['NON_VIGUEUR', 'ANNULE', 'MODIFIE_MORT_NE', 'MODIFIE']) {
      const citee = version(ancienne, '2025-09-10', ouverte, etat)
      const suivis = lus(xml(citee, [citee]))
      expect(verdict(suivis, '2027-01-01')?.statut).toBe('sans application')
      expect(codeDeSortie(constater(suivis, new Set([ancienne]), '2027-01-01'))).toBe(1)
    }
  })

  test('le Journal officiel et une version morte avant d’exister ne succèdent à rien', () => {
    const journal = version('JORFARTI999990000001', ouverte, ouverte, '')
    // L’état n’est porté que par VERSION : il doit y être lu.
    const morte = version(autre, '2026-01-01', '2025-12-31', 'MODIFIE_MORT_NE')
    const annulee = version(nouvelle, '2026-02-01', ouverte, 'ANNULE')
    expect(verdict(lus(xml(seule, [seule, journal, morte, annulee])), '2027-01-01')?.statut).toBe(
      'en vigueur',
    )
  })

  test('un article qui renvoie seulement à la version citée ne dit rien d’elle', () => {
    const tiers = version(autre, '2026-10-01')
    const suivis = lus(xml(tiers, [tiers], 'Voir cet article.', ancienne))
    expect(verdict(suivis, '2027-01-01')?.statut).toBe('non vue')
    expect(codeDeSortie(constater(suivis, new Set([ancienne]), '2027-01-01'))).toBe(2)
    expect(codeDeSortie([])).toBe(2)
  })

  test('un texte qui diffère de la citation est signalé, cellules comprises', () => {
    const juge = (texte: string, cite: string) =>
      verdict(lus(xml(seule, [seule], texte)), '2027-01-01', { [ancienne]: cite })?.texte
    expect(juge('Le plafond est de  10 euros.', 'Le plafond est de 10 euros.')).toBe('concordant')
    expect(juge('Le plafond est de 10 euros.', 'Le plafond est de 11 euros.')).toBe('différent')
    const tableau = '<table><tr><td>1</td><td>23</td></tr></table>'
    expect(juge(tableau, '1 23')).toBe('concordant')
    expect(juge(tableau, '12 3')).toBe('différent')
    expect(juge('<table><tr><td>12</td><td>3</td></tr></table>', '1 23')).toBe('différent')
    expect(juge('<p>le 1<sup>er</sup> janvier</p>', 'le 1er janvier')).toBe('concordant')
  })

  test('une version connue par sa seule sœur n’a pas de texte comparé', () => {
    const suivis = lus(xml(suite, [close, suite]))
    const textes = { [ancienne]: 'Texte ancien.' }
    expect(verdict(suivis, '2026-07-01', textes)).toMatchObject({
      statut: 'changement prévu',
      texte: 'non lu',
    })
    expect(codeDeSortie(constater(suivis, new Set([ancienne]), '2026-07-01', textes))).toBe(2)
  })

  test('la suppression d’une version citée se voit même sans l’avoir lue', () => {
    const chemin = (id: string) => `legi/global/code/article/LEGI/ARTI/00/${id}.xml`
    const cites = new Set([ancienne])
    const jamaisLue = new Map<string, Suivi>()
    supprimer(jamaisLue, cites, chemin(ancienne))
    expect(verdict(jamaisLue, '2027-01-01')?.statut).toBe('supprimée')
    expect(codeDeSortie(constater(jamaisLue, cites, '2027-01-01'))).toBe(1)
    const sansSuite = lus(xml(suite, [seule, suite]))
    supprimer(sansSuite, cites, chemin(nouvelle))
    expect(verdict(sansSuite, '2027-01-01')?.statut).toBe('en vigueur')
  })

  test('refuse un jour qui n’existe pas', () => {
    const essai = Bun.spawnSync(
      ['bun', join(import.meta.dir, 'veille.ts'), '--date', '2026-02-31', '--archive', 'absente.tar.gz'],
      { stderr: 'pipe' },
    )
    expect(essai.stderr.toString()).toContain('Date invalide')
    expect(essai.exitCode).not.toBe(0)
  })

  test('lit les archives dans l’ordre, la dernière l’emportant', async () => {
    const dossier = await mkdtemp(join(tmpdir(), 'veille-'))
    const archive = async (nom: string, membres: [string, string][]) => {
      const tar = pack()
      const fini = pipeline(tar, createGzip(), createWriteStream(join(dossier, nom)))
      for (const [chemin, contenu] of membres) tar.entry({ name: chemin }, contenu)
      tar.finalize()
      await fini
      return join(dossier, nom)
    }
    const chemin = (id: string) => `20260101/legi/global/TNC/article/LEGI/ARTI/00/00/${id}.xml`
    try {
      const avant = await archive('a.tar.gz', [[chemin(ancienne), xml(seule, [seule])]])
      const apres = await archive('b.tar.gz', [
        [chemin(ancienne), xml(close, [close, suite])],
        [chemin(nouvelle), xml(suite, [close, suite])],
        [chemin(autre), '<pas du XML'],
      ])
      const cites = new Set([ancienne])
      const suivis = new Map<string, Suivi>()
      await releverArchive(avant, cites, suivis)
      expect(constater(suivis, cites, '2027-01-01')[0]?.statut).toBe('en vigueur')
      await releverArchive(apres, cites, suivis)
      expect(constater(suivis, cites, '2027-01-01')[0]).toMatchObject({
        statut: 'remplacée',
        successeur: { id: nouvelle, debut: '2026-10-01' },
      })
      await writeFile(join(dossier, 'module.catala_fr'), `#### Article 7|${ancienne}\n`)
      await writeFile(join(dossier, 'module.test.ts'), autre)
      expect(await articlesCites(dossier)).toEqual(new Set([ancienne]))
    } finally {
      await rm(dossier, { recursive: true })
    }
  })
})
