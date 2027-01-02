import { describe, expect, test } from 'bun:test'
import { createWriteStream } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import { pack } from 'tar-stream'
import {
  aJour,
  articlesCites,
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
      (v) =>
        `<VERSION etat="${v.etat}"><LIEN_ART debut="${v.debut}" etat="${v.etat}" fin="${v.fin}" id="${v.id}"/></VERSION>`,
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

  test('une version sans suite reste en vigueur', () => {
    const suivis = lus(xml(seule, [seule]))
    expect(verdict(suivis, '2027-01-01')).toMatchObject({ statut: 'en vigueur', texteDifferent: false })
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
    expect(aJour(constater(suivis, new Set([ancienne]), '2027-01-01'))).toBeFalse()
    expect(aJour(constater(suivis, new Set([ancienne]), '2026-07-01'))).toBeTrue()
  })

  test('une date de fin sans suite vaut abrogation', () => {
    const suivis = lus(xml(close, [close]))
    expect(verdict(suivis, '2026-09-30')?.statut).toBe('changement prévu')
    expect(verdict(suivis, '2026-10-01')?.statut).toBe('abrogée')
  })

  test('le Journal officiel et une version morte avant d’exister ne succèdent à rien', () => {
    const journal = version('JORFARTI999990000001', ouverte, ouverte, '')
    const morte = version(autre, '2026-01-01', '2025-12-31', 'MODIFIE_MORT_NE')
    expect(verdict(lus(xml(seule, [seule, journal, morte])), '2027-01-01')?.statut).toBe('en vigueur')
  })

  test('un article qui renvoie seulement à la version citée ne dit rien d’elle', () => {
    const tiers = version(autre, '2026-10-01')
    const suivis = lus(xml(tiers, [tiers], 'Voir cet article.', ancienne))
    expect(verdict(suivis, '2027-01-01')?.statut).toBe('non vue')
  })

  test('un texte qui diffère de la citation est signalé, sans compter balises ni blancs', () => {
    const suivis = lus(xml(seule, [seule]))
    const juste = { [ancienne]: 'Le plafond est de  10 euros.' }
    const faux = { [ancienne]: 'Le plafond est de 11 euros.' }
    expect(verdict(suivis, '2027-01-01', juste)?.texteDifferent).toBeFalse()
    expect(verdict(suivis, '2027-01-01', faux)?.texteDifferent).toBeTrue()
    expect(aJour(constater(suivis, new Set([ancienne]), '2027-01-01', faux))).toBeFalse()
  })

  test('la liste de suppression retire la version citée ou sa suite', () => {
    const chemin = (id: string) => `legi/global/code/article/LEGI/ARTI/00/${id}`
    const retiree = lus(xml(seule, [seule]))
    supprimer(retiree, chemin(ancienne))
    expect(verdict(retiree, '2027-01-01')?.statut).toBe('supprimée')
    const sansSuite = lus(xml(suite, [seule, suite]))
    supprimer(sansSuite, chemin(nouvelle))
    expect(verdict(sansSuite, '2027-01-01')?.statut).toBe('en vigueur')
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
